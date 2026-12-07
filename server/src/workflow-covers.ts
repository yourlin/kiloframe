import type { FastifyInstance } from 'fastify';
import { WORKFLOW_COVERS } from '@kiloframe/shared';
import { repo, now, uid } from './repo/index.ts';
import { requireUser, type User } from './auth.ts';
import { projectFor } from './routes-ui.ts';
import { findTemplate } from './usertemplates.ts';
import fs from 'node:fs';
import { blobs, readablePath, userKey } from './blob.ts';
import { finishedUpload } from './uploads.ts';

const fail = (code: number, message: string) => Object.assign(new Error(message), { statusCode: code });
const MAX_BYTES = 5 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
/** Upload row behind a cover URL: /media/u/<userId>/covers/<id>.<ext> (blob) or /api/workflow-cover-images/<id> (older rows) */
async function uploadOf(value: string) {
  const media = /^\/media\/u\/([^/]+)\/covers\/([a-zA-Z0-9-]+)\.(png|jpg|webp)$/.exec(value);
  const legacy = /^\/api\/workflow-cover-images\/([a-zA-Z0-9-]+)$/.exec(value);
  const id = media?.[2] ?? legacy?.[1];
  const row = id ? await repo.coverUploads.get(id) : undefined;
  if (!row) return null;
  if (media ? row.blob_key !== value.slice('/media/'.length) : row.blob_key) return null;
  return row;
}

export function imageMime(data: Buffer): string {
  if (
    data.length >= 24 &&
    data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    data.toString('ascii', 12, 16) === 'IHDR'
  )
    return 'image/png';
  if (data.length >= 4 && data[0] === 255 && data[1] === 216 && data[2] === 255) return 'image/jpeg';
  if (data.length >= 16 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  throw fail(400, 'Please upload a PNG, JPEG or WebP image');
}

export async function validateCoverUrl(user: Pick<User, 'id' | 'role'>, value: unknown): Promise<string | null> {
  if (value === null) return null;
  if (typeof value !== 'string') throw fail(400, 'Invalid cover');
  if (WORKFLOW_COVERS.some((cover) => cover.url === value)) return value;
  const upload = await uploadOf(value);
  if (!upload || (upload.user_id !== user.id && user.role !== 'admin')) throw fail(400, 'Invalid cover');
  return value;
}

export async function coverTarget(user: User, kind: string, id: string) {
  if (kind === 'workflow') {
    const workflow = await repo.workflows.get(id);
    if (!workflow) throw fail(404, 'Workflow not found');
    return { ownerId: (await projectFor(user, workflow.project_id)).owner_id };
  }
  if (kind !== 'template' || !(await findTemplate(user.id, id))) throw fail(404, 'Template not found');
  return { ownerId: user.id };
}

export async function persistCover(user: User, kind: string, id: string, coverUrl: string | null) {
  await coverTarget(user, kind, id);
  const url = await validateCoverUrl(user, coverUrl);
  if (kind === 'workflow') await repo.workflows.update(id, { cover_url: url, updated_at: now() });
  else if (id.startsWith('u:')) {
    // coverTarget found it among this user's templates
    const t = await repo.userTemplates.get(id);
    if (t?.user_id === user.id) await repo.userTemplates.update(id, { cover_url: url, updated_at: now() });
  } else await repo.templateCovers.set({ user_id: user.id, template_id: id, cover_url: url });
  return { coverUrl: url };
}

/** Store an uploaded cover image in the owner's blob space (readable by the owner and admins, like the workflow); the row keeps the key */
async function storeCover(ownerId: string, data: Buffer) {
  const mime = imageMime(data);
  const imageId = uid();
  const key = userKey(ownerId, 'covers', `${imageId}.${EXT[mime]}`);
  await blobs.put(key, data);
  await repo.coverUploads.create({
    id: imageId,
    user_id: ownerId,
    mime,
    data: new Uint8Array(0),
    blob_key: key,
    created_at: now(),
  });
  return blobs.url(key);
}

export function registerWorkflowCoverRoutes(app: FastifyInstance) {
  app.put('/api/workflow-covers/:kind/:id', { preHandler: requireUser }, async (req) => {
    const { kind, id } = req.params as { kind: string; id: string };
    const target = await coverTarget(req.user!, kind, id);
    let url: string | null;
    const body = (req.isMultipart() ? {} : (req.body ?? {})) as { coverUrl?: unknown; uploadId?: unknown };
    if (req.isMultipart()) {
      const file = await req.file({ limits: { fileSize: MAX_BYTES, files: 1 } });
      if (!file) throw fail(400, 'Image required');
      const data = await file.toBuffer();
      if (file.file.truncated || data.length > MAX_BYTES) throw fail(413, 'Image exceeds 5 MB');
      url = await storeCover(target.ownerId, data);
    } else if (body.uploadId !== undefined) {
      // Cloud: the image was PUT to S3 after POST /api/uploads (purpose cover); it is checked and stored like a multipart one
      const up = await finishedUpload(req.user!, String(body.uploadId), { purpose: 'cover', cover: { kind, id } });
      const data = fs.readFileSync(await readablePath(up.file));
      await blobs.delete(up.key);
      if (data.length > MAX_BYTES) throw fail(413, 'Image exceeds 5 MB');
      url = await storeCover(target.ownerId, data);
    } else url = await validateCoverUrl(req.user!, body.coverUrl);
    return persistCover(req.user!, kind, id, url);
  });
  // Kept for covers uploaded before they became blobs (their image is in the row); newer uploads are /media URLs
  app.get('/api/workflow-cover-images/:id', { preHandler: requireUser }, async (req, reply) => {
    const image = await repo.coverUploads.get((req.params as { id: string }).id);
    if (!image || image.blob_key || (image.user_id !== req.user!.id && req.user!.role !== 'admin')) throw fail(404, 'Image not found');
    return reply
      .type(image.mime)
      .header('Cache-Control', 'private, max-age=86400')
      .header('X-Content-Type-Options', 'nosniff')
      .send(Buffer.from(image.data));
  });
}
