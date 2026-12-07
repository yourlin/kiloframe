// Cloud RenderRunner: the studio prepares the scene project as it does locally, scans it, uploads it to S3 and has the
// render Lambda (lambda.ts) render it; a scene whose time limit does not fit one Lambda invocation runs as a Fargate
// task from the same image. Results are cached in S3 by the same content hash as the local cache:
//   render/in/<hash>.json.gz       the project (written by the studio)
//   render/cache/<hash>.mp4        a scene video
//   render/cache/<hash>/still-N.png stills (Remotion: <hash> of the stills render; HTML: of the video they come from)
//   render/result/<hash>.json      a Fargate task's result
// Everything sits under render/, the only prefix the render functions' role can read and write.
import fs from 'node:fs';
import path from 'node:path';
import { HeadObjectCommand, PutObjectCommand, GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { DescribeTasksCommand, ECSClient, RunTaskCommand, StopTaskCommand } from '@aws-sdk/client-ecs';
import { TMP_DIR } from '../config.ts';
import {
  checkDuration,
  prepareRender,
  renderKey,
  SceneScanError,
  stillFrames,
  stillsMode,
  type PreparedRender,
  type RenderOpts,
  type SceneJob,
  type StillsMode,
} from './render.ts';
import { RUNTIME_SRC } from './runtime.ts';
import { packProject, scanOptions, type RenderEvent, type RenderResult, type ScanFn } from './lambda.ts';
import { routeRender, type RenderedFile, type RenderPark, type RenderRunner, type SceneRender } from './runner.ts';
import { ParkedError } from '../providers/types.ts';

type Sender = { send(command: any, options?: any): Promise<any> };
export interface FargateConfig {
  cluster: string;
  taskDefinition: string;
  subnets: string[];
  securityGroups: string[];
  /** Container name in the task definition */
  container: string;
}
export interface CloudRunnerDeps {
  s3: Sender;
  lambda: Sender;
  /** Needed only when a scene goes to Fargate */
  ecs?: Sender;
  bucket: string;
  functionName: string;
  fargate: FargateConfig | null;
  /** Fargate status polling interval (default 10 s) */
  pollMs?: number;
  /** Project preparation (default: the local renderer's prepareRender) */
  prepare?: (job: SceneJob, dir: string, opts: RenderOpts, stills?: StillsMode) => Promise<PreparedRender>;
  /** Static scan before upload (default: motion-runtime/scan.mjs) */
  scan?: ScanFn;
  /** Where projects are prepared (default DATA_DIR/tmp/motion-cloud) */
  workDir?: string;
}

/** Time a Fargate task may take on top of the render limit: scheduling, image pull, start-up, upload */
const FARGATE_EXTRA_MS = 10 * 60_000;

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('cancelled'));
    const t = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener('abort', stop);
      resolve();
    }
    function stop() {
      clearTimeout(t);
      reject(new Error('cancelled'));
    }
    signal?.addEventListener('abort', stop, { once: true });
  });

export class CloudRenderRunner implements RenderRunner {
  private readonly d: CloudRunnerDeps;
  constructor(deps: CloudRunnerDeps) {
    this.d = deps;
  }

  async renderScene(job: SceneJob, opts: RenderOpts & { park?: RenderPark } = {}): Promise<SceneRender> {
    checkDuration(job);
    const key = renderKey(job);
    const output = `render/cache/${key}.mp4`;
    if (await this.exists(output)) return { out: { key: output }, cached: true, seconds: 0 };
    const r = await this.submit(job, opts, key, output, undefined, opts.park);
    return { out: { key: output }, cached: false, seconds: r.seconds };
  }

  async download(key: string, file: string) {
    const r = await this.d.s3.send(new GetObjectCommand({ Bucket: this.d.bucket, Key: key }));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(await r.Body.transformToByteArray()));
  }

  /**
   * The state machine rendered this output and it is still missing: what the render said. A Fargate task wrote its
   * result to S3; a render Lambda's result (or its error) is in the Render state's output.
   */
  private async parkedResult(done: NonNullable<RenderPark['results']>[number], key: string): Promise<RenderResult> {
    const out = done.out ?? {};
    if (out.Error) throw new Error(`Render failed: ${[out.Error, out.Cause].filter(Boolean).join(': ').slice(0, 3000)}`);
    if (done.target === 'fargate') {
      const body = await this.d.s3
        .send(new GetObjectCommand({ Bucket: this.d.bucket, Key: `render/result/${key}.json` }))
        .catch(() => null);
      if (!body) throw new Error('Render task stopped without a result');
      return JSON.parse(await body.Body.transformToString()) as RenderResult;
    }
    return out.result as RenderResult;
  }

  async renderStills(job: SceneJob, times: number[], opts: RenderOpts = {}): Promise<RenderedFile[]> {
    checkDuration(job);
    const frames = stillFrames(job, times);
    if (job.engine === 'html') {
      // As locally: the scene video (cached like any render), then frames grabbed from it with ffmpeg
      const video = (await this.renderScene(job, opts)).out.key!;
      const prefix = `${video.replace(/\.mp4$/, '')}/`;
      const keys = frames.map((f) => `${prefix}still-${f}.png`);
      if (!(await this.allExist(keys)))
        check(
          await this.invoke(
            { kind: 'frames', bucket: this.d.bucket, video, frames, fps: job.fps, seconds: job.seconds, output: prefix },
            opts,
          ),
        );
      return keys.map((key) => ({ key }));
    }
    const mode = stillsMode(job, frames);
    const key = renderKey(job, mode);
    const prefix = `render/cache/${key}/`;
    const keys = frames.map((f) => `${prefix}still-${f}.png`);
    if (!(await this.allExist(keys))) await this.submit(job, opts, key, prefix, mode);
    return keys.map((k) => ({ key: k }));
  }

  /** Prepare + scan + upload the project, then render it on Lambda or Fargate */
  private async submit(job: SceneJob, opts: RenderOpts, key: string, output: string, stills?: StillsMode, park?: RenderPark) {
    const done = park?.results?.find((x) => x.event?.output === output);
    if (done) {
      check(await this.parkedResult(done, key));
      throw new Error('The render finished but its video is missing');
    }
    const root = this.d.workDir ?? path.join(TMP_DIR, 'motion-cloud');
    fs.mkdirSync(root, { recursive: true });
    const dir = fs.mkdtempSync(path.join(root, `${key.slice(0, 16)}-`));
    try {
      const prep = await (this.d.prepare ?? prepareRender)(job, dir, opts, stills);
      const target = routeRender(prep);
      if (target === 'fargate' && !(this.d.fargate && this.d.ecs))
        throw new Error(
          `This scene needs up to ${Math.round(prep.timeoutMs / 60_000)} min to render, longer than one Lambda invocation, and no Fargate task is configured (KILOFRAME_RENDER_CLUSTER, KILOFRAME_RENDER_TASK_DEFINITION)`,
        );
      const workerJob = JSON.parse(fs.readFileSync(prep.jobFile, 'utf8')) as Record<string, unknown>;
      // Scan before anything leaves this machine; the Lambda and the worker scan again
      const scan = this.d.scan ?? (await import(path.join(RUNTIME_SRC, 'scan.mjs'))).scan;
      const findings = scan(dir, scanOptions(workerJob));
      if (findings.length) throw new SceneScanError(findings);
      const input = `render/in/${key}.json.gz`;
      await this.d.s3.send(
        new PutObjectCommand({ Bucket: this.d.bucket, Key: input, Body: packProject(dir, workerJob), ContentType: 'application/gzip' }),
      );
      const event: RenderEvent = { kind: 'render', bucket: this.d.bucket, input, output, timeoutMs: prep.timeoutMs };
      opts.log?.(`Rendering in the cloud (${target})`);
      if (park) {
        const ev = target === 'fargate' ? { ...event, result: `render/result/${key}.json` } : event;
        throw new ParkedError({ kind: 'render', renders: [{ target, event: ev as unknown as Record<string, unknown> }] });
      }
      const r = target === 'lambda' ? await this.invoke(event, opts) : await this.fargate(event, key, prep.timeoutMs, opts);
      return check(r);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  private async invoke(event: RenderEvent, opts: RenderOpts): Promise<RenderResult> {
    const r = await this.d.lambda.send(
      new InvokeCommand({ FunctionName: this.d.functionName, Payload: Buffer.from(JSON.stringify(event)) }),
      {
        abortSignal: opts.signal,
      },
    );
    const text = r?.Payload ? Buffer.from(r.Payload).toString('utf8') : '';
    if (r?.FunctionError) {
      let msg = text;
      try {
        msg = JSON.parse(text).errorMessage ?? text;
      } catch {
        /* not JSON */
      }
      throw new Error(`Render Lambda failed: ${String(msg).slice(0, 3000)}`);
    }
    try {
      return JSON.parse(text) as RenderResult;
    } catch {
      throw new Error(`Render Lambda returned no result: ${text.slice(0, 500)}`);
    }
  }

  private async fargate(event: RenderEvent, key: string, timeoutMs: number, opts: RenderOpts): Promise<RenderResult> {
    const f = this.d.fargate!;
    const ecs = this.d.ecs!;
    const result = `render/result/${key}.json`;
    const run = await ecs.send(
      new RunTaskCommand({
        cluster: f.cluster,
        taskDefinition: f.taskDefinition,
        launchType: 'FARGATE',
        count: 1,
        networkConfiguration: { awsvpcConfiguration: { subnets: f.subnets, securityGroups: f.securityGroups, assignPublicIp: 'DISABLED' } },
        overrides: {
          containerOverrides: [{ name: f.container, environment: [{ name: 'RENDER_EVENT', value: JSON.stringify({ ...event, result }) }] }],
        },
      }),
    );
    const arn: string | undefined = run?.tasks?.[0]?.taskArn;
    if (!arn)
      throw new Error(
        `Render task did not start: ${(run?.failures ?? []).map((x: any) => `${x.arn ?? ''} ${x.reason ?? ''}`.trim()).join('; ') || 'no task'}`,
      );
    const deadline = Date.now() + timeoutMs + FARGATE_EXTRA_MS;
    const stop = (reason: string) => ecs.send(new StopTaskCommand({ cluster: f.cluster, task: arn, reason })).catch(() => {});
    try {
      for (;;) {
        await sleep(this.d.pollMs ?? 10_000, opts.signal);
        const t = (await ecs.send(new DescribeTasksCommand({ cluster: f.cluster, tasks: [arn] })))?.tasks?.[0];
        if (t?.lastStatus === 'STOPPED') {
          const body = await this.d.s3.send(new GetObjectCommand({ Bucket: this.d.bucket, Key: result })).catch((e: any) => {
            if (e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404) return null;
            throw e;
          });
          if (!body) {
            const exit = t.containers?.find((c: any) => c.name === f.container)?.exitCode;
            throw new Error(
              `Render task stopped without a result: ${t.stoppedReason ?? 'unknown reason'}${exit != null ? ` (exit ${exit})` : ''}`,
            );
          }
          return JSON.parse(await body.Body.transformToString()) as RenderResult;
        }
        if (Date.now() > deadline) {
          await stop('render timed out');
          throw new Error(`Render task timed out after ${Math.round((timeoutMs + FARGATE_EXTRA_MS) / 1000)}s`);
        }
      }
    } catch (e) {
      if (opts.signal?.aborted) await stop('cancelled');
      throw e;
    }
  }

  private async exists(key: string) {
    try {
      await this.d.s3.send(new HeadObjectCommand({ Bucket: this.d.bucket, Key: key }));
      return true;
    } catch (e: any) {
      if (e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404) return false;
      throw e;
    }
  }
  private async allExist(keys: string[]) {
    for (const k of keys) if (!(await this.exists(k))) return false;
    return true;
  }
}

/** A failed render as the local renderer reports it: SceneScanError for scan findings, Error otherwise */
function check(r: RenderResult): { seconds: number; keys: string[] } {
  if (r?.ok) return r;
  if (r?.error === 'scan') throw new SceneScanError(r.findings);
  throw new Error(String((r as { message?: string })?.message ?? 'Render failed'));
}

export function createCloudRunner(cfg: { bucket: string; functionName: string; fargate: FargateConfig | null }): RenderRunner {
  return new CloudRenderRunner({
    ...cfg,
    s3: new S3Client({}),
    lambda: new LambdaClient({}),
    ecs: cfg.fargate ? new ECSClient({}) : undefined,
  });
}
