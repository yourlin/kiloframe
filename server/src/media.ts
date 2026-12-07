/**
 * Asset covers and cleanup:
 * - Thumbnails / covers: image -> 640px thumbnail; video -> first frame (or a user-chosen time / uploaded image). Made when
 *   the asset is saved and kept next to the file as <file>.thumb.jpg (blob key <file key>.thumb.jpg, served under /media);
 *   meta.thumb records that it exists. Older assets get one on first access to GET /api/assets/:id/thumb.
 * - Curation: delete the candidates that weren't kept (local file + cover + original file on S3).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { repo, json, MEDIA_KINDS, ACTIVE_STATUSES } from './repo/index.ts';
import { assetUrls, blobs, readablePath, removeStored } from './blob.ts';
import { ASSETS_DIR } from './config.ts';
import { MODE } from './mode.ts';
import { ll, userIdLang } from './lang.ts';

const projectLang = async (projectId: string) => userIdLang((await repo.projects.get(projectId))?.owner_id);
import { getSettings } from './settings.ts';
import { removeAssetText } from './asset-text.ts';
import { s3Client } from './providers/aws.ts';

export interface AssetFileRow {
  id: string;
  project_id: string;
  task_id: string | null;
  kind: string;
  file_path: string | null;
  meta_json: string;
  size: number;
}

const THUMB_WIDTH = 640;
const inAssets = (p: string) => path.resolve(p).startsWith(path.resolve(ASSETS_DIR) + path.sep);
const thumbPathOf = (file: string) => `${file}.thumb.jpg`;

export function ffmpeg(args: string[], timeoutMs = 60_000) {
  return new Promise<void>((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(err.trim().split('\n').pop() || `ffmpeg exited with ${code}`));
    });
  });
}

const inflight = new Map<string, Promise<string | null>>();
// A merge, not read-modify-write: the asset's meta may be updated meanwhile
const markThumb = (id: string) => repo.assets.mergeMeta(id, { thumb: true });

/** Size and modification time of a stored path: the object for files in the store, else the local file */
export async function statStored(file: string): Promise<{ size: number; mtimeMs: number } | null> {
  const key = blobs.keyOf(file);
  if (key) return blobs.stat(key);
  try {
    const s = fs.statSync(file);
    return s.isFile() ? { size: s.size, mtimeMs: s.mtimeMs } : null;
  } catch {
    return null;
  }
}

/** Store a file written next to a stored path (a thumbnail, a frame): uploaded when it belongs to the store */
export async function storeWritten(file: string) {
  const key = blobs.keyOf(file);
  if (key) await blobs.putFile(key, file);
}

/**
 * Return the thumbnail / cover path, generating it if missing (videos default to the first frame). Returns null for
 * kinds without covers, e.g. audio. The path is a local file (in the cloud the S3 store's cached copy of
 * <file key>.thumb.jpg, which the generated one is uploaded to).
 */
export async function ensureThumb(a: AssetFileRow): Promise<string | null> {
  if (!a.file_path || (a.kind !== 'image' && a.kind !== 'video')) return null;
  const src = await statStored(a.file_path);
  if (!src) return null;
  const out = thumbPathOf(a.file_path);
  const have = await statStored(out);
  if (have && have.mtimeMs >= src.mtimeMs) {
    if (!json<{ thumb?: boolean }>(a.meta_json, {}).thumb) await markThumb(a.id); // made before meta.thumb existed
    return readablePath(out);
  }
  const key = a.id;
  if (!inflight.has(key))
    inflight.set(
      key,
      (async () => {
        const meta = JSON.parse(a.meta_json || '{}');
        const input = await readablePath(a.file_path!);
        const scale = `scale='min(${THUMB_WIDTH},iw)':-2`;
        fs.mkdirSync(path.dirname(out), { recursive: true });
        if (a.kind === 'image') await ffmpeg(['-i', input, '-vf', scale, '-frames:v', '1', '-q:v', '4', out]);
        else {
          const t = Number(meta.posterTime ?? 0) || 0;
          // The first frame may be a black fade-in frame: default to 0.1s; a user-chosen time is grabbed exactly.
          // Code animations draw their picture over time (a whiteboard starts empty): their cover is a frame from 60% in
          const drawn = !t && (meta.motion || meta.compose) && Number(meta.seconds) > 1;
          const at = t || (drawn ? Math.round(Number(meta.seconds) * 0.6 * 10) / 10 : 0.1);
          await ffmpeg(['-ss', String(at), '-i', input, '-frames:v', '1', '-vf', scale, '-q:v', '4', out]);
        }
        await storeWritten(out);
        await markThumb(a.id);
        return out;
      })().finally(() => inflight.delete(key)),
    );
  return inflight.get(key)!;
}

/** Make the thumbnail of a just-saved asset; resolves when it is made (kinds without covers and failures are ignored:
 * on this machine the thumbnail route makes it on first access then) */
export async function thumbOnSave(id: string) {
  const a: AssetFileRow | undefined = await repo.assets.get(id);
  if (a?.file_path && blobs.keyOf(a.file_path) && (a.kind === 'image' || a.kind === 'video'))
    await (await import('./media-ops.ts')).mediaOps.thumb(id).catch(() => {});
}

/**
 * Thumbnail URL for asset JSON: the media URL once the thumbnail exists, else the thumbnail route, which makes it (older
 * assets, or the save-time thumbnail is not ready yet). ?v=posterV changes after a new cover so browsers drop the old one.
 */
export function thumbUrlOf(a: { id: string; kind: string; file_path: string | null; meta_json: string | null }): string | null {
  if (!a.file_path || (a.kind !== 'image' && a.kind !== 'video')) return null;
  const meta = json<{ thumb?: boolean; posterV?: number }>(a.meta_json, {});
  const v = meta.posterV ? `?v=${meta.posterV}` : '';
  const key = meta.thumb ? blobs.keyOf(thumbPathOf(a.file_path)) : null;
  if (key) return blobs.url(key) + v;
  if (MODE !== 'cloud') return `/api/assets/${a.id}/thumb${v}`;
  // Cloud: no thumbnail route (the API sends no files). Every save makes the thumbnail; should that have failed, an
  // image shows itself and a video the media URL its thumbnail would have
  const file = blobs.keyOf(a.file_path);
  if (!file) return null;
  return a.kind === 'image' ? blobs.url(file) : blobs.url(`${file}.thumb.jpg`) + v;
}

/**
 * Media URLs of a 3D asset's files, which sit next to its turntable video (names as in MODEL3D_FILES of
 * motion/model3d-agent.ts: views/<angle>.png, actions.mp4, model.glb). From meta.model3d, so no file is checked.
 */
export function model3dUrlsOf(a: { file_path: string | null; meta_json: string | null }) {
  const m = json<{ model3d?: { views?: unknown; glb?: boolean; actionsVideo?: boolean } }>(a.meta_json, {}).model3d;
  const key = m && a.file_path ? blobs.keyOf(a.file_path) : null;
  if (!m || !key) return undefined;
  const dir = key.slice(0, key.lastIndexOf('/'));
  const views = Array.isArray(m.views) ? m.views.filter((x): x is string => /^\d{1,3}$/.test(String(x))) : [];
  return {
    views: Object.fromEntries(views.map((x) => [x, blobs.url(`${dir}/views/${x}.png`)])),
    glb: m.glb ? blobs.url(`${dir}/model.glb`) : null,
    glbDownload: m.glb ? blobs.url(`${dir}/model.glb`, { download: 'model.glb' }) : null,
    actions: m.actionsVideo ? blobs.url(`${dir}/actions.mp4`) : null,
  };
}

/** Every media URL of an asset for its JSON: file, download, thumbnail and (3D assets) the model's files */
export function assetMediaUrls(a: { id: string; name: string; kind: string; file_path: string | null; meta_json: string | null }) {
  return { ...assetUrls(a), thumbUrl: thumbUrlOf(a), model3dUrls: model3dUrlsOf(a) };
}

/** Custom video cover: the frame at a given time, or an uploaded image (already saved to uploadPath) */
export async function setVideoPoster(a: AssetFileRow, opts: { time?: number; uploadPath?: string }) {
  if (a.kind !== 'video' || !a.file_path)
    throw Object.assign(new Error(ll(await projectLang(a.project_id), '只有视频可以设置封面', 'Only videos can have a cover')), {
      statusCode: 400,
    });
  const out = thumbPathOf(a.file_path);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const meta: Record<string, unknown> = {};
  if (opts.uploadPath) {
    const upload = await readablePath(opts.uploadPath);
    await ffmpeg(['-i', upload, '-vf', `scale='min(${THUMB_WIDTH * 2},iw)':-2`, '-frames:v', '1', '-q:v', '3', out]);
    await removeStored(opts.uploadPath);
    meta.posterTime = null;
    meta.posterCustom = 'upload';
  } else {
    const t = Math.max(0, Number(opts.time ?? 0));
    const input = await readablePath(a.file_path);
    await ffmpeg(['-ss', String(t), '-i', input, '-frames:v', '1', '-vf', `scale='min(${THUMB_WIDTH},iw)':-2`, '-q:v', '4', out]);
    meta.posterTime = t;
    meta.posterCustom = 'frame';
  }
  await storeWritten(out);
  meta.posterV = Date.now();
  meta.thumb = true;
  await repo.assets.mergeMeta(a.id, meta);
  return meta.posterV as number;
}

function parseS3(uri?: string) {
  const m = uri?.match(/^s3:\/\/([^/]+)\/(.+)$/);
  return m ? { bucket: m[1], key: m[2] } : null;
}

/** Delete an asset: local file, cover, original on S3 (only outputs under the yue2/ h3/ image/ prefixes of Studio's own bucket), then the record */
export async function purgeAsset(a: AssetFileRow) {
  let freed = 0;
  if (a.file_path && (inAssets(a.file_path) || blobs.keyOf(a.file_path)?.startsWith('p/'))) {
    for (const f of [a.file_path, thumbPathOf(a.file_path)]) {
      const st = await statStored(f);
      if (!st) continue;
      freed += st.size;
      await removeStored(f);
    }
  }
  const s3 = parseS3(JSON.parse(a.meta_json || '{}').s3Uri);
  const bucket = getSettings().aws.bucket;
  let s3Deleted = false;
  if (s3 && bucket && s3.bucket === bucket && /^(image|video|music|h3|yue2)\/async\//.test(s3.key)) {
    try {
      await s3Client().send(new DeleteObjectCommand({ Bucket: s3.bucket, Key: s3.key }));
      s3Deleted = true;
    } catch {
      /* Deleting locally is enough; S3 lifecycle rules clean up the copy */
    }
  }
  await removeAssetText(a);
  await repo.assets.delete(a.id);
  return { freed, s3Deleted };
}

/**
 * Curation: keep the assets in `keep`, delete those in `discard`; finished tasks whose assets were all deleted are removed
 * too (keeps the library tidy). All ids must belong to the same project (the caller checks project access).
 */
export async function curate(projectId: string, keep: string[], discard: string[]) {
  const keepSet = new Set(keep);
  const rows: AssetFileRow[] = discard.length ? (await repo.assets.getMany(projectId, discard)).filter((r) => !keepSet.has(r.id)) : [];
  let freed = 0,
    s3 = 0;
  const touched = new Set<string>();
  for (const r of rows) {
    const res = await purgeAsset(r);
    freed += res.freed;
    if (res.s3Deleted) s3++;
    if (r.task_id) touched.add(r.task_id);
  }
  if (keep.length) await repo.assets.setFavorite(projectId, keep);
  let tasksRemoved = 0;
  for (const tid of touched) {
    const left = await repo.assets.countByTask(tid, MEDIA_KINDS);
    const t = await repo.tasks.get(tid);
    if (left || !t || ACTIVE_STATUSES.includes(t.status)) continue;
    // Deleted only while still inactive (a retry may have queued it meanwhile); its logs go with it, then its other assets
    if (await repo.tasks.deleteIfInactive(tid)) {
      await repo.assets.deleteByTask(tid);
      tasksRemoved++;
    }
  }
  return { deleted: rows.length, kept: keep.length, freedBytes: freed, s3Deleted: s3, tasksRemoved };
}
