// Media operations that need ffmpeg / ffprobe, behind one interface. On this machine they run in the studio process
// (DirectMediaOps); the cloud API image has no ffmpeg, so there they are a synchronous call of the media Lambda
// (KILOFRAME_MEDIA_FUNCTION), which runs the same DirectMediaOps next to the S3 store. Each op names an asset; access
// is checked by the API route before it calls in.
import path from 'node:path';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { repo, json } from './repo/index.ts';
import { readablePath } from './blob.ts';
import { ensureThumb, setVideoPoster, statStored, storeWritten } from './media.ts';
import { extractFrame, probeMedia, type FrameAt, type MediaInfo } from './videotools.ts';
import { optionalCloudSetting } from './mode.ts';

export type MediaOp =
  | { op: 'media-info'; assetId: string }
  | { op: 'thumb'; assetId: string }
  | { op: 'poster'; assetId: string; time?: number; upload?: string }
  | { op: 'frame'; assetId: string; at: FrameAt; name: string };

export interface MediaOps {
  /** Codecs and bit rates of a video / audio asset (probed once, kept in its meta); null when it has no media file */
  mediaInfo(assetId: string): Promise<MediaInfo | null>;
  /** The asset's thumbnail as a stored path (made when missing), or null for kinds without one */
  thumb(assetId: string): Promise<string | null>;
  /** Custom video cover: the frame at `time`, or an uploaded image (`upload`: its stored path, removed afterwards) */
  poster(assetId: string, opts: { time?: number; upload?: string }): Promise<number>;
  /** Grab a frame of a video asset into a new image asset of the same project and task */
  frame(assetId: string, at: FrameAt, name: string): Promise<{ assetId: string; width: number; height: number }>;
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
    await storeWritten(out);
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
