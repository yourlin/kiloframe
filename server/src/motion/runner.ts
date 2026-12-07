// Code-animation rendering behind one interface, so the same studio renders on this machine (the worker process in
// data/motion-runtime, results in DATA_DIR/motion-cache) or in the cloud (a render Lambda, or a Fargate task for long
// scenes, results in S3 under render/cache/). Callers get a file: a local path, or an S3 object key.
import { envVar } from '../config.ts';
import { renderScene, renderStills, renderTimeoutMs, STILLS_TIMEOUT_MS, type RenderOpts, type SceneJob } from './render.ts';

/** Where a render landed: a file on this machine, or an object key in the render bucket */
export type RenderedFile = { file: string; key?: undefined } | { key: string; file?: undefined };
export interface SceneRender {
  out: RenderedFile;
  cached: boolean;
  /** Seconds the render took (0 when cached) */
  seconds: number;
}

/**
 * Cloud task steps: hand a render that is not cached to the state machine (ParkedError render) instead of running it
 * here; `results` are the Render state's results when the node runs again after one
 */
export interface RenderPark {
  results?: {
    event?: { output?: unknown };
    target?: string;
    out?: { result?: unknown; fargate?: unknown; Error?: string; Cause?: string };
  }[];
}

export interface RenderRunner {
  /** One scene as MP4 */
  renderScene(job: SceneJob, opts?: RenderOpts & { park?: RenderPark }): Promise<SceneRender>;
  /** A rendered object (RenderedFile.key) copied to a local file */
  download?(key: string, file: string): Promise<void>;
  /** A few frames of a scene as PNG, in time order (`times` in seconds) */
  renderStills(job: SceneJob, times: number[], opts?: RenderOpts): Promise<RenderedFile[]>;
}

/** This machine: the existing worker, behaviour unchanged */
export const localRunner: RenderRunner = {
  async renderScene(job, opts) {
    const r = await renderScene(job, opts);
    return { out: { file: r.file }, cached: r.cached, seconds: r.seconds };
  },
  async renderStills(job, times, opts) {
    return (await renderStills(job, times, opts)).map((file) => ({ file }));
  },
};

// ---- Lambda or Fargate ----
/** Lambda's hard limit */
export const LAMBDA_MAX_MS = 15 * 60_000;
/** Headroom inside one invocation for downloading the project, uploading the result and a cold start */
export const ROUTE_MARGIN_MS = 60_000;
/** A render whose worker time limit is above this goes to Fargate */
export const LAMBDA_RENDER_LIMIT_MS = LAMBDA_MAX_MS - ROUTE_MARGIN_MS;
export type RenderTarget = 'lambda' | 'fargate';

/**
 * Lambda or Fargate for one render, from the worker time limit the local renderer would give it (at least 300 s,
 * 0.4 s a frame, 2 s a frame for 3D; stills 300 s). A limit of exactly LAMBDA_RENDER_LIMIT_MS still fits Lambda.
 */
export function routeRender(r: { frames: number; heavy: boolean; stills?: boolean; timeoutMs?: number }): RenderTarget {
  const limit = r.timeoutMs ?? (r.stills ? STILLS_TIMEOUT_MS : renderTimeoutMs(r.frames, r.heavy));
  return limit <= LAMBDA_RENDER_LIMIT_MS ? 'lambda' : 'fargate';
}

// ---- which runner ----
/**
 * Cloud when KILOFRAME_MODE=cloud and KILOFRAME_RENDER_FUNCTION names the render Lambda, else this machine.
 * Cloud settings: KILOFRAME_RENDER_BUCKET (required); for long scenes KILOFRAME_RENDER_CLUSTER,
 * KILOFRAME_RENDER_TASK_DEFINITION, KILOFRAME_RENDER_SUBNETS and KILOFRAME_RENDER_SECURITY_GROUPS (comma lists),
 * KILOFRAME_RENDER_CONTAINER (default "render").
 */
export function cloudRenderConfig(env: (name: string) => string | undefined = envVar) {
  if (env('MODE') !== 'cloud' || !env('RENDER_FUNCTION')) return null;
  const bucket = env('RENDER_BUCKET');
  if (!bucket) throw new Error('KILOFRAME_MODE=cloud with KILOFRAME_RENDER_FUNCTION needs KILOFRAME_RENDER_BUCKET');
  const list = (v: string | undefined) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  const cluster = env('RENDER_CLUSTER');
  const taskDefinition = env('RENDER_TASK_DEFINITION');
  return {
    bucket,
    functionName: env('RENDER_FUNCTION')!,
    fargate:
      cluster && taskDefinition
        ? {
            cluster,
            taskDefinition,
            subnets: list(env('RENDER_SUBNETS')),
            securityGroups: list(env('RENDER_SECURITY_GROUPS')),
            container: env('RENDER_CONTAINER') ?? 'render',
          }
        : null,
  };
}

let current: Promise<RenderRunner> | null = null;
export function renderRunner(): Promise<RenderRunner> {
  current ??= (async () => {
    const cfg = cloudRenderConfig();
    if (!cfg) return localRunner;
    // Loaded only in cloud mode: the local studio never pulls in the Lambda / ECS clients
    const { createCloudRunner } = await import('./runner-cloud.ts');
    return createCloudRunner(cfg);
  })();
  return current;
}
