// Blob storage behind one interface, so the same studio runs on this machine (files under DATA_DIR) and, later, in
// the cloud (S3 behind CloudFront). Callers work with object keys and media URLs, never with how they are stored.
//
// Key layout (also the URL layout, served under /media/):
//   p/<projectId>/...   files of one project (everything under ASSETS_DIR/<projectId>/)
//   u/<userId>/...      files of one user, outside any project (USERS_DIR/<userId>/): character images, covers
//   admin/...           files only admins may read (ADMIN_DIR/): deploy logs
// Access is decided per key prefix: p/ by the project owner and admins, u/<userId>/ by that user and admins,
// admin/ by admins only. The owner is part of the key, so a key names whose file it is.
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ADMIN_DIR, ASSETS_DIR, USERS_DIR } from './config.ts';

export interface BlobStat {
  size: number;
  mtimeMs: number;
}

export interface BlobStore {
  /** The object key of a stored file, or null when the file is not in the store */
  keyOf(file: string): string | null;
  /** Media URL of a key (same origin as the studio). `download` sets the saved file name */
  url(key: string, opts?: { download?: string }): string;
  /** A local path that can be read (ffmpeg, providers). For the local store this is the file itself */
  localPath(key: string): string;
  exists(key: string): boolean;
  stat(key: string): BlobStat | null;
  /** Store bytes under a key (replaces an existing object) */
  put(key: string, data: Buffer | string): void;
  /** Store a local file under a key; `link` hard-links it when the store can (same disk), else copies */
  putFile(key: string, src: string, opts?: { link?: boolean }): void;
}

export type KeyScope = 'p' | 'u' | 'admin';
/** The scope of a key, its owner (project id for p/, user id for u/, '' for admin/) and the rest of it */
export function parseKey(key: string): { scope: KeyScope; owner: string; rest: string } | null {
  if (!validKey(key)) return null;
  const m = /^(p|u)\/([^/]+)\/(.+)$/.exec(key);
  if (m) return { scope: m[1] as KeyScope, owner: m[2], rest: m[3] };
  const a = /^admin\/(.+)$/.exec(key);
  return a ? { scope: 'admin', owner: '', rest: a[1] } : null;
}

/** A project key and the rest of it, or null for keys that are not project files */
export function parseProjectKey(key: string): { projectId: string; rest: string } | null {
  const m = /^p\/([^/]+)\/(.+)$/.exec(key);
  return m ? { projectId: m[1], rest: m[2] } : null;
}

/** Rejects empty segments, '.', '..', backslashes and NUL: a key never leaves its prefix */
export function validKey(key: string): boolean {
  if (!key || key.length > 1024 || key.includes('\\') || key.includes('\0')) return false;
  return key.split('/').every((s) => s !== '' && s !== '.' && s !== '..');
}

const encodeKey = (key: string) => key.split('/').map(encodeURIComponent).join('/');

/** Key of a user's file: u/<userId>/<parts...> (each part one or more path segments) */
export const userKey = (userId: string, ...parts: string[]) => ['u', userId, ...parts].join('/');

export class LocalBlobStore implements BlobStore {
  private readonly roots: Record<KeyScope, string>;
  constructor(roots: Partial<Record<KeyScope, string>> = {}) {
    this.roots = { p: ASSETS_DIR, u: USERS_DIR, admin: ADMIN_DIR, ...roots };
  }

  keyOf(file: string): string | null {
    const abs = path.resolve(file);
    for (const scope of ['p', 'u', 'admin'] as const) {
      const root = path.resolve(this.roots[scope]) + path.sep;
      if (!abs.startsWith(root)) continue;
      const key = `${scope}/` + abs.slice(root.length).split(path.sep).join('/');
      return parseKey(key) ? key : null;
    }
    return null;
  }

  url(key: string, opts: { download?: string } = {}): string {
    const u = `/media/${encodeKey(key)}`;
    return opts.download ? `${u}?download=${encodeURIComponent(opts.download)}` : u;
  }

  localPath(key: string): string {
    const k = parseKey(key);
    if (!k) throw Object.assign(new Error('invalid key'), { statusCode: 400 });
    return path.join(this.roots[k.scope], ...(k.owner ? [k.owner] : []), ...k.rest.split('/'));
  }

  exists(key: string): boolean {
    return this.stat(key) !== null;
  }

  stat(key: string): BlobStat | null {
    try {
      const s = fs.statSync(this.localPath(key));
      return s.isFile() ? { size: s.size, mtimeMs: s.mtimeMs } : null;
    } catch {
      return null;
    }
  }

  put(key: string, data: Buffer | string) {
    const file = this.localPath(key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  }

  putFile(key: string, src: string, opts: { link?: boolean } = {}) {
    const file = this.localPath(key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (path.resolve(src) === path.resolve(file)) return;
    fs.rmSync(file, { force: true });
    if (opts.link)
      try {
        fs.linkSync(src, file);
        return;
      } catch {
        /* another disk, or links not supported: copy */
      }
    fs.copyFileSync(src, file);
  }
}

export const blobs: BlobStore = new LocalBlobStore();

/**
 * The URLs of an asset's file: a media URL when the file is in the store, otherwise (files kept elsewhere) the
 * per-asset file route. `downloadUrl` saves it as "<asset name><extension>".
 */
export function assetUrls(a: { id: string; name: string; file_path: string | null }): { url: string | null; downloadUrl: string | null } {
  if (!a.file_path) return { url: null, downloadUrl: null };
  const key = blobs.keyOf(a.file_path);
  if (!key) return { url: `/api/assets/${a.id}/file`, downloadUrl: `/api/assets/${a.id}/file?download=1` };
  return { url: blobs.url(key), downloadUrl: blobs.url(key, { download: a.name + path.extname(a.file_path) }) };
}

/**
 * Stream a local file with Range support. Content-Type comes from the caller's extension allowlist and is never
 * sniffed; opened directly, the file gets no script context (sandbox CSP).
 */
export function sendLocalFile(req: FastifyRequest, reply: FastifyReply, file: string, opts: { contentType: string; download?: string }) {
  const stat = fs.statSync(file);
  const range = req.headers.range;
  reply
    .header('Accept-Ranges', 'bytes')
    .header('Content-Type', opts.contentType)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Content-Security-Policy', "sandbox; default-src 'none'")
    .header('Cache-Control', 'private, max-age=3600');
  if (opts.download) reply.header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(opts.download)}`);
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const start = m?.[1] ? Number(m[1]) : 0;
    const end = m?.[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) return reply.code(416).header('Content-Range', `bytes */${stat.size}`).send();
    reply
      .code(206)
      .header('Content-Range', `bytes ${start}-${end}/${stat.size}`)
      .header('Content-Length', end - start + 1);
    // nosemgrep: direct-response-write -- streams a stored file, not request input; Content-Type is set from an extension allowlist (else application/octet-stream) with nosniff and a sandbox CSP
    return reply.send(fs.createReadStream(file, { start, end }));
  }
  reply.header('Content-Length', stat.size);
  // nosemgrep: direct-response-write -- streams a stored file, not request input; Content-Type is set from an extension allowlist (else application/octet-stream) with nosniff and a sandbox CSP
  return reply.send(fs.createReadStream(file));
}
