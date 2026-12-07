import type {
  GenerationProgress,
  ModuleKind,
  MusicRequest,
  ImageRequest,
  VideoRequest,
  UpscaleRequest,
  LipsyncRequest,
  TtsRequest,
  AsrRequest,
  CutoutRequest,
  SeparateRequest,
} from '@kiloframe/shared';

/** Local assets used as conditioning inputs (video first/last frames / references, image-edit source); the provider uploads them. */
export interface LocalCondition {
  type: 'image' | 'video' | 'audio';
  role: 'keyframe' | 'reference';
  frame_index?: number;
  localPath: string;
}

/** endpointName: multi-Endpoint assignment (defaults to the module's primary Endpoint). */
export type ProviderJob = { endpointName?: string } & (
  | { module: 'music'; jobId: string; outDir: string; request: MusicRequest; resume?: Record<string, unknown> }
  | { module: 'image'; jobId: string; outDir: string; request: ImageRequest; editImage?: string; resume?: Record<string, unknown> }
  /** Upscale: runs on the image Endpoint or the "Video · generate + upscale" Endpoint; source = local image / video to upscale. */
  | { module: 'image' | 'video'; jobId: string; outDir: string; request: UpscaleRequest; source: string; resume?: Record<string, unknown> }
  /** Voice-over: text -> speech; ref = local reference audio (voice cloning). */
  | { module: 'video'; jobId: string; outDir: string; request: TtsRequest; ref?: string; resume?: Record<string, unknown> }
  /** Speech recognition (video Endpoint) / cutout (image Endpoint): source = local file. */
  | {
      module: 'video' | 'image';
      jobId: string;
      outDir: string;
      request: AsrRequest | CutoutRequest | SeparateRequest;
      source: string;
      resume?: Record<string, unknown>;
    }
  /** Lip-sync: source = local video, audio = local speech / song file. */
  | {
      module: 'video';
      jobId: string;
      outDir: string;
      request: LipsyncRequest;
      source: string;
      audio: string;
      resume?: Record<string, unknown>;
    }
  | {
      module: 'video';
      jobId: string;
      outDir: string;
      request: Omit<VideoRequest, 'conditions'>;
      conditions: LocalCondition[];
      resume?: Record<string, unknown>;
    }
);

export interface ProviderCallbacks {
  onProgress(p: GenerationProgress): void;
  /** Persist cloud inference state so it can be re-attached after a restart. */
  onResumeState(state: Record<string, unknown>): void;
  log(message: string, level?: 'info' | 'warn' | 'error'): void;
  /**
   * Cloud task steps: return right after the async request is submitted (DetachedError) instead of waiting for it.
   * The completion notification starts a later step, which runs the node again and re-attaches through the resume state.
   */
  detachAfterSubmit?: boolean;
}

/** The job was submitted and the caller asked not to wait for it (ProviderCallbacks.detachAfterSubmit) */
export class DetachedError extends Error {
  constructor(public inferenceId: string) {
    super(`detached from ${inferenceId}`);
    this.name = 'DetachedError';
  }
}

/**
 * Cloud task steps: how the state machine continues a node that stopped before it finished (../sfn/definition.ts)
 *   poll    run the node again after `seconds` (a job polled at an external service, another task to finish)
 *   review  wait for a person's decision, at most `seconds`, then run the node again
 *   render  run these renders (render Lambda / Fargate), then run the node again with their results
 */
export type Park =
  | { kind: 'poll'; seconds: number }
  | { kind: 'review'; seconds: number }
  | { kind: 'render'; renders: { target: 'lambda' | 'fargate'; event: Record<string, unknown> }[] };

/** The node stopped for the state machine to continue it (`park`); its state holds what the next run needs */
export class ParkedError extends DetachedError {
  constructor(public park: Park) {
    super(`park:${park.kind}`);
    this.name = 'ParkedError';
  }
}

export interface OutputFile {
  /** Role within a multi-file result, e.g. vocals / instrumental from separation. */
  name?: string;
  path: string;
  kind: 'audio' | 'image' | 'video';
  format: string;
  seconds?: number;
  width?: number;
  height?: number;
  sampleRate?: number;
  fps?: number;
  /** Original cloud location (the S3 copy is cleaned up when the work is deleted). */
  s3Uri?: string;
}

export interface ProviderResult {
  files: OutputFile[];
  abc?: string | null;
  meta?: Record<string, unknown>;
}

export interface GenerationProvider {
  kind: string;
  run(job: ProviderJob, cb: ProviderCallbacks, signal: AbortSignal): Promise<ProviderResult>;
}

export const MODULE_OF_MODEL: Record<string, ModuleKind> = { image: 'image', video: 'video', music: 'music', h3: 'video', yue2: 'music' };

/** The current Endpoint failed to scale (no capacity); reroute to another Endpoint. */
export class RerouteError extends Error {
  constructor(
    public endpointName: string,
    message: string,
  ) {
    super(message);
  }
}

export class CancelledError extends Error {
  constructor() {
    super('cancelled');
    this.name = 'CancelledError';
  }
}

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new CancelledError());
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new CancelledError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

/** The cloud result is "cancelled" but the user did not cancel (e.g. a marker left by a crashed server): clear it and resubmit the node. */
export class ResubmitError extends Error {}
