// Media operations that need ffmpeg / ffprobe, behind one interface. On this machine they run in the studio process
// (DirectMediaOps); the cloud API image has no ffmpeg, so there they are a synchronous call of the media Lambda
// (KILOFRAME_MEDIA_FUNCTION), which runs the same DirectMediaOps next to the S3 store. Each op names an asset; access
// is checked by the API route before it calls in.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { repo, json } from './repo/index.ts';
import { readablePath } from './blob.ts';
import { ensureThumb, ffmpeg, setVideoPoster, statStored } from './media.ts';
import { extractFrame, probeMedia, probeSeconds, type FrameAt, type MediaInfo } from './videotools.ts';
import { optionalCloudSetting } from './mode.ts';

export type MediaOp =
  | { op: 'media-info'; assetId: string }
  | { op: 'thumb'; assetId: string }
  | { op: 'poster'; assetId: string; time?: number; upload?: string }
  | { op: 'frame'; assetId: string; at: FrameAt; name: string }
  | { op: 'view'; assetId: string; frames?: number };

/** What the agent sees of an image or video: JPEGs scaled to fit 1024 px (an image: one; a video: frames spread through it) */
export type ViewImage = { mime: 'image/jpeg'; base64: string };

export interface MediaOps {
  /** Codecs and bit rates of a video / audio asset (probed once, kept in its meta); null when it has no media file */
  mediaInfo(assetId: string): Promise<MediaInfo | null>;
  /** The asset's thumbnail as a stored path (made when missing), or null for kinds without one */
  thumb(assetId: string): Promise<string | null>;
  /** Custom video cover: the frame at `time`, or an uploaded image (`upload`: its stored path, removed afterwards) */
  poster(assetId: string, opts: { time?: number; upload?: string }): Promise<number>;
  /** Grab a frame of a video asset into a new image asset of the same project and task */
  frame(assetId: string, at: FrameAt, name: string): Promise<{ assetId: string; width: number; height: number }>;
  /** The image (or up to 4 frames of the video) the agent's view_asset shows; [] when the file is gone or not visual */
  view(assetId: string, frames?: number): Promise<ViewImage[]>;
}

const notFound = () => Object.assign(new Error('asset not found'), { statusCode: 404 });
async function asset(id: string) {
  const a = await repo.assets.get(id);
  if (!a) throw notFound();
  return a;
}

/** ffmpeg in this process, reading and writing through the blob store */
export class DirectMediaOps implements MediaOps {
  async mediaInfo(assetId: string) {
    const a = await asset(assetId);
    const meta = json<Record<string, unknown>>(a.meta_json, {});
    if (meta.mediaInfo) return meta.mediaInfo as MediaInfo;
    if (!a.file_path || !['video', 'audio'].includes(a.kind) || !(await statStored(a.file_path))) return null;
    const info = probeMedia(await readablePath(a.file_path));
    await repo.assets.mergeMeta(a.id, { mediaInfo: info });
    return info;
  }

  async thumb(assetId: string) {
    return ensureThumb(await asset(assetId));
  }

  async poster(assetId: string, opts: { time?: number; upload?: string }) {
    const a = await asset(assetId);
    return setVideoPoster(a, opts.upload ? { uploadPath: opts.upload } : { time: opts.time });
  }

  async frame(assetId: string, at: FrameAt, name: string) {
    const v = await asset(assetId);
    if (v.kind !== 'video' || !v.file_path) throw Object.assign(new Error('not a video'), { statusCode: 400 });
    const out = path.join(path.dirname(v.file_path), `frame-${Date.now()}.png`);
    const f = await extractFrame(await readablePath(v.file_path), at, out);
    const { createAsset } = await import('./tasks.ts');
    const id = await createAsset({
      projectId: v.project_id,
      taskId: v.task_id ?? undefined,
      kind: 'image',
      name,
      filePath: out,
      mime: 'image/png',
      meta: { module: 'image', frame: { from: v.id, at: f.at }, width: f.width, height: f.height, format: 'png' },
    });
    return { assetId: id, width: f.width, height: f.height };
  }

  async view(assetId: string, frames?: number) {
    const a = await asset(assetId);
    if (!['image', 'video'].includes(a.kind) || !a.file_path || !(await statStored(a.file_path))) return [];
    const src = await readablePath(a.file_path);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-view-'));
    try {
      const shots: string[] = [];
      const scale = 'scale=w=1024:h=1024:force_original_aspect_ratio=decrease';
      if (a.kind === 'image') {
        const out = path.join(dir, 'v.jpg');
        await ffmpeg(['-i', src, '-vf', scale, '-frames:v', '1', '-q:v', '4', out], 30_000);
        shots.push(out);
      } else {
        // Uploaded videos have no seconds in their meta: read the length from the file (frames past the end come out empty)
        const secs = Number(json<Record<string, unknown>>(a.meta_json, {}).seconds) || probeSeconds(src) || 4;
        const n = Math.min(4, Math.max(1, Math.round(Number(frames) || 4)));
        for (let i = 0; i < n; i++) {
          const out = path.join(dir, `f${i}.jpg`);
          await ffmpeg(['-ss', (((i + 0.5) / n) * secs).toFixed(2), '-i', src, '-vf', scale, '-frames:v', '1', '-q:v', '5', out], 30_000);
          if (fs.existsSync(out)) shots.push(out);
        }
      }
      return shots.map((f) => ({ mime: 'image/jpeg' as const, base64: fs.readFileSync(f).toString('base64') }));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  /** Run one op (the media Lambda's synchronous entry) */
  run(e: MediaOp): Promise<unknown> {
    switch (e.op) {
      case 'media-info':
        return this.mediaInfo(e.assetId);
      case 'thumb':
        return this.thumb(e.assetId);
      case 'poster':
        return this.poster(e.assetId, { time: e.time, upload: e.upload });
      case 'frame':
        return this.frame(e.assetId, e.at, e.name);
      case 'view':
        return this.view(e.assetId, e.frames);
      default:
        return Promise.reject(Object.assign(new Error('unknown media op'), { statusCode: 400 }));
    }
  }
}

/** What the media Lambda answers a synchronous op with */
export type MediaOpResult = { ok: true; result: unknown } | { ok: false; error: string; statusCode: number };

/** The Lambda calls this makes: the SDK client, or a fake in tests */
export interface LambdaLike {
  send(cmd: InvokeCommand): Promise<{ Payload?: Uint8Array; FunctionError?: string }>;
}

/** Cloud: each op is one synchronous invocation of the media Lambda */
export class LambdaMediaOps implements MediaOps {
  private readonly client: LambdaLike;
  constructor(
    private readonly functionName: string,
    client?: LambdaLike,
  ) {
    this.client = client ?? new LambdaClient({});
  }

  private async call<T>(e: MediaOp): Promise<T> {
    const r = await this.client.send(
      new InvokeCommand({ FunctionName: this.functionName, InvocationType: 'RequestResponse', Payload: Buffer.from(JSON.stringify(e)) }),
    );
    const text = r.Payload ? Buffer.from(r.Payload).toString('utf8') : '';
    const body = (text ? JSON.parse(text) : null) as MediaOpResult | { errorMessage?: string } | null;
    if (r.FunctionError || !body || !('ok' in body))
      throw new Error(
        `media function failed: ${(body as { errorMessage?: string } | null)?.errorMessage ?? r.FunctionError ?? 'no answer'}`,
      );
    if (!body.ok) throw Object.assign(new Error(body.error), { statusCode: body.statusCode });
    return body.result as T;
  }

  mediaInfo(assetId: string) {
    return this.call<MediaInfo | null>({ op: 'media-info', assetId });
  }
  thumb(assetId: string) {
    return this.call<string | null>({ op: 'thumb', assetId });
  }
  poster(assetId: string, opts: { time?: number; upload?: string }) {
    return this.call<number>({ op: 'poster', assetId, ...opts });
  }
  frame(assetId: string, at: FrameAt, name: string) {
    return this.call<{ assetId: string; width: number; height: number }>({ op: 'frame', assetId, at, name });
  }
  view(assetId: string, frames?: number) {
    return this.call<ViewImage[]>({ op: 'view', assetId, frames });
  }
}

export const directMediaOps = new DirectMediaOps();
const mediaFunction = optionalCloudSetting('MEDIA_FUNCTION');
/**
 * This mode's media ops: the media Lambda when KILOFRAME_MEDIA_FUNCTION is set (the cloud API), else this process
 * (this machine, and the media Lambda itself)
 */
export let mediaOps: MediaOps = mediaFunction ? new LambdaMediaOps(mediaFunction) : directMediaOps;

/** For tests: replace the media ops */
export function setMediaOps(ops: MediaOps) {
  mediaOps = ops;
}
