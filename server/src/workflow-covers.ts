import type { FastifyInstance } from 'fastify';
import { WORKFLOW_COVERS } from '@kiloframe/shared';
import { get, now, run, uid } from './db.ts';
import { requireUser, type User } from './auth.ts';
import { projectFor } from './routes-ui.ts';
import { findTemplate } from './usertemplates.ts';
import { blobs, userKey } from './blob.ts';

const fail = (code: number, message: string) => Object.assign(new Error(message), { statusCode: code });
const MAX_BYTES = 5 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
/** Upload row behind a cover URL: /media/u/<userId>/covers/<id>.<ext> (blob) or /api/workflow-cover-images/<id> (older rows) */
function uploadOf(value: string) {
  const media = /^\/media\/u\/([^/]+)\/covers\/([a-zA-Z0-9-]+)\.(png|jpg|webp)$/.exec(value);
  const legacy = /^\/api\/workflow-cover-images\/([a-zA-Z0-9-]+)$/.exec(value);
  const id = media?.[2] ?? legacy?.[1];
  const row =
    id && get<{ user_id: string; blob_key: string | null }>('SELECT user_id, blob_key FROM workflow_cover_uploads WHERE id = ?', id);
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

export function validateCoverUrl(user: Pick<User, 'id' | 'role'>, value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw fail(400, 'Invalid cover');
  if (WORKFLOW_COVERS.some((cover) => cover.url === value)) return value;
  const upload = uploadOf(value);
  if (!upload || (upload.user_id !== user.id && user.role !== 'admin')) throw fail(400, 'Invalid cover');
  return value;
}

export function coverTarget(user: User, kind: string, id: string) {
  if (kind === 'workflow') {
    const workflow = get<{ project_id: string }>('SELECT project_id FROM workflows WHERE id = ?', id);
    if (!workflow) throw fail(404, 'Workflow not found');
    return { ownerId: projectFor(user, workflow.project_id).owner_id };
  }
  if (kind !== 'template' || !findTemplate(user.id, id)) throw fail(404, 'Template not found');
  return { ownerId: user.id };
}

export function persistCover(user: User, kind: string, id: string, coverUrl: string | null) {
  coverTarget(user, kind, id);
  const url = validateCoverUrl(user, coverUrl);
  if (kind === 'workflow') run('UPDATE workflows SET cover_url = ?, updated_at = ? WHERE id = ?', url, now(), id);
  else if (id.startsWith('u:'))
    run('UPDATE user_templates SET cover_url = ?, updated_at = ? WHERE id = ? AND user_id = ?', url, now(), id, user.id);
  else
    run(
      'INSERT INTO template_cover_settings (user_id, template_id, cover_url) VALUES (?, ?, ?) ON CONFLICT(user_id, template_id) DO UPDATE SET cover_url = excluded.cover_url',
      user.id,
      id,
      url,
    );
  return { coverUrl: url };
}

export function registerWorkflowCoverRoutes(app: FastifyInstance) {
  app.put('/api/workflow-covers/:kind/:id', { preHandler: requireUser }, async (req) => {
    const { kind, id } = req.params as { kind: string; id: string };
    const target = coverTarget(req.user!, kind, id);
    let url: string | null;
    if (req.isMultipart()) {
      const file = await req.file({ limits: { fileSize: MAX_BYTES, files: 1 } });
      if (!file) throw fail(400, 'Image required');
      const data = await file.toBuffer();
      if (file.file.truncated || data.length > MAX_BYTES) throw fail(413, 'Image exceeds 5 MB');
      const mime = imageMime(data);
      const imageId = uid();
      // Stored in the owner's blob space (readable by the owner and admins, like the workflow); the row keeps the key
      const key = userKey(target.ownerId, 'covers', `${imageId}.${EXT[mime]}`);
      blobs.put(key, data);
      run(
        'INSERT INTO workflow_cover_uploads (id, user_id, mime, data, blob_key, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        imageId,
        target.ownerId,
        mime,
        new Uint8Array(0),
        key,
        now(),
      );
      url = blobs.url(key);
    } else url = validateCoverUrl(req.user!, (req.body as { coverUrl?: unknown })?.coverUrl);
    return persistCover(req.user!, kind, id, url);
  });
  // Kept for covers uploaded before they became blobs (their image is in the row); newer uploads are /media URLs
  app.get('/api/workflow-cover-images/:id', { preHandler: requireUser }, async (req, reply) => {
    const image = get<{ user_id: string; mime: string; data: Uint8Array }>(
      'SELECT user_id, mime, data FROM workflow_cover_uploads WHERE id = ? AND blob_key IS NULL',
      (req.params as { id: string }).id,
    );
    if (!image || (image.user_id !== req.user!.id && req.user!.role !== 'admin')) throw fail(404, 'Image not found');
    return reply
      .type(image.mime)
      .header('Cache-Control', 'private, max-age=86400')
      .header('X-Content-Type-Options', 'nosniff')
      .send(Buffer.from(image.data));
  });
}
