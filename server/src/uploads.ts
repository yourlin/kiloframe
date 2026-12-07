// Direct uploads (cloud): the browser sends a file straight to S3 through CloudFront instead of through the API, which
// only returns JSON (Lambda request bodies are limited, and the API never handles media bytes).
//   1. POST /api/uploads registers it: access and the file's extension and size are checked here, a registration
//      record is stored next to where the file will go, and the answer has a signed PUT URL for exactly that object
//      (same origin, /media/...; CloudFront's OAC signs the request to S3).
//   2. The browser PUTs the file there.
//   3. Assets: an S3 event runs the media Lambda's ingest (media-lambda.ts -> ingestUpload), which checks the file
//      again, makes the asset (thumbnail, media info, faststart MP4) and writes the result; the browser polls
//      GET /api/uploads/status. Posters, covers and muser projects are finished by the call that uses them
//      (POST /api/assets/:id/poster, PUT /api/workflow-covers/..., POST /api/motion/muser/:taskId with { uploadId }).
// Layout, under the owner's prefix (p/<projectId>/ or u/<userId>/):
//   uploads/<id>/upload.json   the registration
//   uploads/<id>/file.<ext>    what the browser PUTs (the only key its URL can write)
//   uploads/<id>/media.<ext>   the stored asset file (copied with the right Content-Type, MP4s rewritten with faststart)
//   uploads/<id>/result.json   the ingest's outcome
// On this machine uploads stay multipart (POST /api/projects/:pid/assets/upload and the others), as before.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { repo, json } from './repo/index.ts';
import { requireUser, type User } from './auth.ts';
import { blobs, localBlobs, parseKey, readablePath, validKey } from './blob.ts';
import { projectFor } from './routes-ui.ts';
import { coverTarget } from './workflow-covers.ts';
import { MODE } from './mode.ts';
import { MediaSigner, mediaSigner, publicOrigin } from './media-cookies.ts';
import { ul } from './lang.ts';

export type UploadPurpose = 'asset' | 'poster' | 'cover' | 'muser';

const MB = 1024 * 1024;
/** Extensions and size limit per purpose: the same as the multipart routes (routes-extra.ts, routes.ts, workflow-covers.ts) */
export const UPLOAD_RULES: Record<UploadPurpose, { exts: string[]; maxBytes: number }> = {
  asset: { exts: ['.png', '.jpg', '.jpeg', '.webp', '.mp4', '.mov', '.webm', '.mp3', '.wav', '.flac', '.m4a', '.ogg'], maxBytes: 300 * MB },
  poster: { exts: ['.png', '.jpg', '.jpeg', '.webp'], maxBytes: 20 * MB },
  cover: { exts: ['.png', '.jpg', '.jpeg', '.webp'], maxBytes: 5 * MB },
  // The request body limit of the JSON route it replaces
  muser: { exts: ['.json'], maxBytes: 5 * MB },
};
/** Asset kind by extension (never the client's type) */
export const kindOfExt = (ext: string) =>
  ['.png', '.jpg', '.jpeg', '.webp'].includes(ext)
    ? 'image'
    : ['.mp4', '.mov', '.webm'].includes(ext)
      ? 'video'
      : ['.mp3', '.wav', '.flac', '.m4a', '.ogg'].includes(ext)
        ? 'audio'
        : null;
/** How long the ingest result may take before the upload counts as failed */
const PENDING_LIMIT_MS = 60 * 60_000;

export interface UploadRecord {
  id: string;
  purpose: UploadPurpose;
  userId: string;
  /** Key prefix the upload sits under: p/<projectId> or u/<userId> */
  prefix: string;
  projectId?: string;
  /** poster: the video; */
  assetId?: string;
  /** muser: the work */
  taskId?: string;
  /** cover: what it is the cover of */
  cover?: { kind: string; id: string };
  /** Original file name (without folders) and its lower-case extension */
  name: string;
  ext: string;
  size: number;
  createdAt: number;
}
export type UploadResult = { status: 'done'; assetId: string; kind: string } | { status: 'failed'; error: string } | { status: 'pending' };

const fail = (code: number, message: string) => Object.assign(new Error(message), { statusCode: code });
const ID = /^(?:p|u)\/[^/]+\/uploads\/[0-9a-f-]{36}$/;

/** Keys of one upload; `base` is its id (<prefix>/uploads/<uuid>) */
export const uploadKeys = (base: string, ext: string) => ({
  record: `${base}/upload.json`,
  file: `${base}/file${ext}`,
  media: `${base}/media${ext}`,
  result: `${base}/result.json`,
});

/** The pieces of an upload's PUT key media/<prefix>/uploads/<id>/file.<ext> (S3 object key), or null for any other key */
export function parseUploadObject(objectKey: string): { base: string; ext: string } | null {
  const m = /^media\/((?:p|u)\/[^/]+\/uploads\/[0-9a-f-]{36})\/file(\.[a-z0-9]+)$/.exec(objectKey);
  return m && validKey(m[1]) ? { base: m[1], ext: m[2] } : null;
}

export async function readJson<T>(key: string): Promise<T | null> {
  if (!(await blobs.exists(key))) return null;
  return json<T | null>(fs.readFileSync(await blobs.localPath(key), 'utf8'), null);
}

async function checkAccess(user: User, rec: Pick<UploadRecord, 'prefix' | 'userId'>) {
  const k = parseKey(`${rec.prefix}/x`)!;
  if (k.scope === 'p') await projectFor(user, k.owner);
  else if (rec.userId !== user.id && user.role !== 'admin') throw fail(404, 'upload not found');
}

/** A registered upload the user may use */
export async function uploadRecord(user: User, uploadId: string): Promise<UploadRecord> {
  if (!ID.test(uploadId) || !validKey(uploadId)) throw fail(404, 'upload not found');
  const rec = await readJson<UploadRecord>(`${uploadId}/upload.json`);
  if (!rec || `${rec.prefix}/uploads/${rec.id}` !== uploadId) throw fail(404, 'upload not found');
  await checkAccess(user, rec);
  return rec;
}

/**
 * A finished PUT the calling route consumes: registered by this user for this purpose and target, and in S3 within
 * the size limit. `file` is its stored path (readablePath gives a local copy).
 */
export async function finishedUpload(
  user: User,
  uploadId: string,
  expect: { purpose: UploadPurpose; assetId?: string; taskId?: string; cover?: { kind: string; id: string } },
): Promise<{ record: UploadRecord; key: string; file: string }> {
  const rec = await uploadRecord(user, uploadId);
  const same =
    rec.purpose === expect.purpose &&
    rec.assetId === expect.assetId &&
    rec.taskId === expect.taskId &&
    (!expect.cover || (rec.cover?.kind === expect.cover.kind && rec.cover.id === expect.cover.id));
  if (!same) throw fail(400, 'the upload was registered for something else');
  const key = uploadKeys(uploadId, rec.ext).file;
  const st = await blobs.stat(key);
  if (!st) throw fail(409, 'the file has not been uploaded yet');
  if (st.size > UPLOAD_RULES[rec.purpose].maxBytes) {
    await blobs.delete(key);
    throw fail(413, 'file too large');
  }
  return { record: rec, key, file: localBlobs.pathOf(key) };
}

/** Where an asset upload stands (written by the ingest; pending until then, failed after an hour) */
export async function uploadStatus(rec: UploadRecord): Promise<UploadResult> {
  const r = await readJson<UploadResult>(uploadKeys(`${rec.prefix}/uploads/${rec.id}`, rec.ext).result);
  if (r) return r;
  if (Date.now() - rec.createdAt > PENDING_LIMIT_MS) return { status: 'failed', error: 'the upload did not arrive' };
  return { status: 'pending' };
}

interface RegisterBody {
  purpose?: unknown;
  filename?: unknown;
  size?: unknown;
  projectId?: unknown;
  assetId?: unknown;
  taskId?: unknown;
  coverKind?: unknown;
  coverId?: unknown;
}

/** Check a registration and work out whose prefix it goes under */
async function registration(user: User, b: RegisterBody): Promise<UploadRecord> {
  const purpose = String(b.purpose ?? '') as UploadPurpose;
  const rule = Object.hasOwn(UPLOAD_RULES, purpose) ? UPLOAD_RULES[purpose] : null;
  if (!rule) throw fail(400, 'unknown upload purpose');
  const name = path.basename(String(b.filename ?? '').replace(/\\/g, '/')).slice(0, 200);
  const ext = path.extname(name).toLowerCase();
  if (!rule.exts.includes(ext))
    throw fail(
      400,
      ul(user, `不支持的文件类型（可用：${rule.exts.join(' ')}）`, `Unsupported file type (allowed: ${rule.exts.join(' ')})`),
    );
  const size = Number(b.size);
  if (!Number.isInteger(size) || size <= 0) throw fail(400, 'size required');
  if (size > rule.maxBytes)
    throw fail(413, ul(user, `文件过大（上限 ${rule.maxBytes / MB}MB）`, `File too large (${rule.maxBytes / MB} MB max)`));
  const base = { id: randomUUID(), purpose, userId: user.id, name, ext, size, createdAt: Date.now() };
  if (purpose === 'asset') {
    const p = await projectFor(user, String(b.projectId ?? ''));
    return { ...base, prefix: `p/${p.id}`, projectId: p.id };
  }
  if (purpose === 'poster') {
    const a = await repo.assets.get(String(b.assetId ?? ''));
    if (!a) throw fail(404, 'not found');
    const p = await projectFor(user, a.project_id);
    if (a.kind !== 'video') throw fail(400, ul(user, '只有视频可以设置封面', 'Only videos can have a cover'));
    return { ...base, prefix: `p/${p.id}`, projectId: p.id, assetId: a.id };
  }
  if (purpose === 'muser') {
    const t = await repo.tasks.get(String(b.taskId ?? ''));
    if (!t) throw fail(404, 'not found');
    const p = await projectFor(user, t.project_id);
    return { ...base, prefix: `p/${p.id}`, projectId: p.id, taskId: t.id };
  }
  const cover = { kind: String(b.coverKind ?? ''), id: String(b.coverId ?? '') };
  const target = await coverTarget(user, cover.kind, cover.id);
  return { ...base, prefix: `u/${target.ownerId}`, cover };
}

export function registerUploadRoutes(app: FastifyInstance) {
  /**
   * Signed cookies for /media/* (cloud): the user's own prefix (and admin/ for admins), plus a project's when
   * `projectId` is given and the user may open it. Answers { expiresAt } (epoch ms); the web app asks again before
   * then. On this machine nothing is set ({ expiresAt: null }): /media/* checks the session.
   */
  app.post('/api/media/cookies', { preHandler: requireUser }, async (req, reply) => {
    const signer = mediaSigner();
    if (!signer) return { expiresAt: null };
    const projectId = (req.body as { projectId?: unknown } | null)?.projectId;
    const projects = typeof projectId === 'string' && projectId ? [(await projectFor(req.user!, projectId)).id] : [];
    return { expiresAt: await signer.setCookies(reply, publicOrigin(req), MediaSigner.prefixes(req.user!, projects)) };
  });

  /** Register a direct upload (cloud only): { purpose, filename, size, projectId | assetId | taskId | coverKind + coverId } */
  app.post('/api/uploads', { preHandler: requireUser }, async (req, reply) => {
    const signer = mediaSigner();
    if (MODE !== 'cloud' || !signer) return reply.code(400).send({ error: 'direct uploads are only used in the cloud' });
    const rec = await registration(req.user!, (req.body ?? {}) as RegisterBody);
    const base = `${rec.prefix}/uploads/${rec.id}`;
    const keys = uploadKeys(base, rec.ext);
    await blobs.put(keys.record, JSON.stringify(rec));
    const put = await signer.uploadUrl(publicOrigin(req), keys.file);
    return {
      uploadId: base,
      key: keys.file,
      method: 'PUT',
      url: put.url,
      expiresAt: put.expiresAt,
      maxBytes: UPLOAD_RULES[rec.purpose].maxBytes,
    };
  });

  /** Where an asset upload stands: { status: pending | done (assetId, kind) | failed (error) } */
  app.get('/api/uploads/status', { preHandler: requireUser }, async (req) => {
    const rec = await uploadRecord(req.user!, String((req.query as { id?: unknown }).id ?? ''));
    if (rec.purpose !== 'asset') throw fail(400, 'only asset uploads have a status');
    return uploadStatus(rec);
  });
}

/** Text of a finished upload (muser projects) */
export async function uploadText(file: string) {
  return fs.readFileSync(await readablePath(file), 'utf8');
}
