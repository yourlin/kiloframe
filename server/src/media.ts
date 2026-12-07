/**
 * Asset covers and cleanup:
 * - Thumbnails / covers: image -> 640px thumbnail; video -> first frame (or a user-chosen time / uploaded image). Generated
 *   on first access and cached, so older assets get one too.
 * - Curation: delete the candidates that weren't kept (local file + cover + original file on S3).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { get, run, all } from './db.ts';
import { ASSETS_DIR } from './config.ts';
import { ll, userIdLang } from './lang.ts';

const projectLang = (projectId: string) =>
  userIdLang(get<{ owner_id: string }>('SELECT owner_id FROM projects WHERE id = ?', projectId)?.owner_id);
import { getSettings } from './settings.ts';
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

/** Return the thumbnail / cover path, generating it if missing (videos default to the first frame). Returns null for kinds without covers, e.g. audio. */
export async function ensureThumb(a: AssetFileRow): Promise<string | null> {
  if (!a.file_path || !fs.existsSync(a.file_path) || (a.kind !== 'image' && a.kind !== 'video')) return null;
  const out = thumbPathOf(a.file_path);
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(a.file_path).mtimeMs) return out;
  const key = a.id;
  if (!inflight.has(key))
    inflight.set(
      key,
      (async () => {
        const meta = JSON.parse(a.meta_json || '{}');
        const scale = `scale='min(${THUMB_WIDTH},iw)':-2`;
        if (a.kind === 'image') await ffmpeg(['-i', a.file_path!, '-vf', scale, '-frames:v', '1', '-q:v', '4', out]);
        else {
          const t = Number(meta.posterTime ?? 0) || 0;
          // The first frame may be a black fade-in frame: default to 0.1s; a user-chosen time is grabbed exactly.
          // Code animations draw their picture over time (a whiteboard starts empty): their cover is a frame from 60% in
          const drawn = !t && (meta.motion || meta.compose) && Number(meta.seconds) > 1;
          const at = t || (drawn ? Math.round(Number(meta.seconds) * 0.6 * 10) / 10 : 0.1);
          await ffmpeg(['-ss', String(at), '-i', a.file_path!, '-frames:v', '1', '-vf', scale, '-q:v', '4', out]);
        }
        return out;
      })().finally(() => inflight.delete(key)),
    );
  return inflight.get(key)!;
}

/** Custom video cover: the frame at a given time, or an uploaded image (already saved to uploadPath) */
export async function setVideoPoster(a: AssetFileRow, opts: { time?: number; uploadPath?: string }) {
  if (a.kind !== 'video' || !a.file_path)
    throw Object.assign(new Error(ll(projectLang(a.project_id), '只有视频可以设置封面', 'Only videos can have a cover')), {
      statusCode: 400,
    });
  const out = thumbPathOf(a.file_path);
  const meta = JSON.parse(a.meta_json || '{}');
  if (opts.uploadPath) {
    await ffmpeg(['-i', opts.uploadPath, '-vf', `scale='min(${THUMB_WIDTH * 2},iw)':-2`, '-frames:v', '1', '-q:v', '3', out]);
    fs.rmSync(opts.uploadPath, { force: true });
    meta.posterTime = null;
    meta.posterCustom = 'upload';
  } else {
    const t = Math.max(0, Number(opts.time ?? 0));
    await ffmpeg(['-ss', String(t), '-i', a.file_path, '-frames:v', '1', '-vf', `scale='min(${THUMB_WIDTH},iw)':-2`, '-q:v', '4', out]);
    meta.posterTime = t;
    meta.posterCustom = 'frame';
  }
  meta.posterV = Date.now();
  run('UPDATE assets SET meta_json = ? WHERE id = ?', JSON.stringify(meta), a.id);
  return meta.posterV as number;
}

function parseS3(uri?: string) {
  const m = uri?.match(/^s3:\/\/([^/]+)\/(.+)$/);
  return m ? { bucket: m[1], key: m[2] } : null;
}

/** Delete an asset: local file, cover, original on S3 (only outputs under the yue2/ h3/ image/ prefixes of Studio's own bucket), then the record */
export async function purgeAsset(a: AssetFileRow) {
  let freed = 0;
  if (a.file_path && inAssets(a.file_path)) {
    for (const f of [a.file_path, thumbPathOf(a.file_path)])
      if (fs.existsSync(f)) {
        freed += fs.statSync(f).size;
        fs.rmSync(f, { force: true });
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
  run('DELETE FROM assets WHERE id = ?', a.id);
  return { freed, s3Deleted };
}

/**
 * Curation: keep the assets in `keep`, delete those in `discard`; finished tasks whose assets were all deleted are removed
 * too (keeps the library tidy). All ids must belong to the same project (the caller checks project access).
 */
export async function curate(projectId: string, keep: string[], discard: string[]) {
  const keepSet = new Set(keep);
  const rows = discard.length
    ? all<AssetFileRow>(
        'SELECT id, project_id, task_id, kind, file_path, meta_json, size FROM assets WHERE project_id = ? AND id IN (SELECT value FROM json_each(?))',
        projectId,
        JSON.stringify(discard),
      ).filter((r) => !keepSet.has(r.id))
    : [];
  let freed = 0,
    s3 = 0;
  const touched = new Set<string>();
  for (const r of rows) {
    const res = await purgeAsset(r);
    freed += res.freed;
    if (res.s3Deleted) s3++;
    if (r.task_id) touched.add(r.task_id);
  }
  if (keep.length)
    run('UPDATE assets SET favorite = 1 WHERE project_id = ? AND id IN (SELECT value FROM json_each(?))', projectId, JSON.stringify(keep));
  let tasksRemoved = 0;
  for (const tid of touched) {
    const left = get<{ c: number }>("SELECT COUNT(*) AS c FROM assets WHERE task_id = ? AND kind IN ('audio','image','video')", tid)!.c;
    const t = get<{ status: string }>('SELECT status FROM tasks WHERE id = ?', tid);
    if (!left && t && !['queued', 'running'].includes(t.status)) {
      run('DELETE FROM task_logs WHERE task_id = ?', tid);
      run('DELETE FROM assets WHERE task_id = ?', tid);
      run('DELETE FROM tasks WHERE id = ?', tid);
      tasksRemoved++;
    }
  }
  return { deleted: rows.length, kept: keep.length, freedBytes: freed, s3Deleted: s3, tasksRemoved };
}
