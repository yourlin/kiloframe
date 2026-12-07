// Blob storage behind one interface, so the same studio runs on this machine (files under DATA_DIR) and in the cloud
// (S3 behind CloudFront, blob-s3.ts). Callers work with object keys and media URLs, never with how they are stored.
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
import { MODE } from './mode.ts';
import { encodeKey, folderPrefix, parseKey, type BlobEntry, type BlobStat, type BlobStore, type KeyScope } from './blob-keys.ts';

export * from './blob-keys.ts';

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

  /** Where a key's file is on this disk (whether or not it exists); a key prefix maps to its folder */
  pathOf(key: string): string {
    const k = parseKey(key);
    if (!k) throw Object.assign(new Error('invalid key'), { statusCode: 400 });
    return path.join(this.roots[k.scope], ...(k.owner ? [k.owner] : []), ...k.rest.split('/'));
  }

  statSync(key: string): BlobStat | null {
    try {
      const s = fs.statSync(this.pathOf(key));
      return s.isFile() ? { size: s.size, mtimeMs: s.mtimeMs } : null;
    } catch {
      return null;
    }
  }

  putSync(key: string, data: Buffer | string) {
    const file = this.pathOf(key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  }

  putFileSync(key: string, src: string, opts: { link?: boolean } = {}) {
    const file = this.pathOf(key);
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

  async localPath(key: string) {
    return this.pathOf(key);
  }
  async exists(key: string) {
    return this.statSync(key) !== null;
  }
  async stat(key: string) {
    return this.statSync(key);
  }
  async put(key: string, data: Buffer | string) {
    this.putSync(key, data);
  }
  async putFile(key: string, src: string, opts: { link?: boolean } = {}) {
    this.putFileSync(key, src, opts);
  }
  async delete(key: string) {
    fs.rmSync(this.pathOf(key), { force: true });
  }
  async list(prefix: string): Promise<BlobEntry[]> {
    const base = folderPrefix(prefix);
    const out: BlobEntry[] = [];
    // Regular files only: a symlink is never followed out of the store
    const walk = (dir: string, rel: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const r = rel + e.name;
        if (e.isDirectory()) walk(path.join(dir, e.name), `${r}/`);
        else if (e.isFile() && parseKey(base + r)) {
          const s = fs.statSync(path.join(dir, e.name));
          out.push({ key: base + r, size: s.size, mtimeMs: s.mtimeMs });
        }
      }
    };
    const dir = this.pathOf(base.slice(0, -1));
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) walk(dir, '');
    return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }
}

/** The files of this machine (also the S3 store's local cache layout). Local-only features (deploy logs) use it directly */
export const localBlobs = new LocalBlobStore();

/**
 * The store of this mode: local files, or S3 (KILOFRAME_MODE=cloud, bucket KILOFRAME_BUCKET) behind CloudFront.
 * Only the implementation of the current mode is loaded.
 */
export const blobs: BlobStore = MODE === 'cloud' ? lazyS3((await import('./blob-s3.ts')).S3BlobStore) : localBlobs;

let cloudStore: BlobStore | undefined;
/** The S3 store, built on first use (a cloud module that never touches files needs no bucket setting) */
function lazyS3(S3: typeof import('./blob-s3.ts').S3BlobStore): BlobStore {
  return new Proxy({} as BlobStore, {
    get: (_t, name) => {
      const s = (cloudStore ??= S3.fromEnv(localBlobs));
      const v = s[name as keyof BlobStore];
      return typeof v === 'function' ? v.bind(s) : v;
    },
  });
}
/** For cloud-mode tests: the store `blobs` stands for (an S3 store with a fake client) */
export function setBlobStore(s: BlobStore) {
  if (MODE !== 'cloud') throw new Error('setBlobStore is for cloud mode; the local store is the files themselves');
  cloudStore = s;
}

/**
 * A stored path (an asset's file_path, a character image) as a file that can be read now: files in the store go through
 * localPath (the S3 store downloads them), other paths are returned as they are
 */
export async function readablePath(file: string): Promise<string> {
  const key = blobs.keyOf(file);
  return key ? blobs.localPath(key) : file;
}

/** Remove a stored path: the object when it is in the store, else the local file */
export async function removeStored(file: string) {
  const key = blobs.keyOf(file);
  if (key) await blobs.delete(key);
  else fs.rmSync(file, { force: true });
}

/**
 * The URLs of an asset's file: a media URL when the file is in the store, otherwise (files kept elsewhere) the
 * per-asset file route. `downloadUrl` saves it as "<asset name><extension>".
 */
export function assetUrls(a: { id: string; name: string; file_path: string | null }): { url: string | null; downloadUrl: string | null } {
  if (!a.file_path) return { url: null, downloadUrl: null };
  const key = blobs.keyOf(a.file_path);
  // Cloud: there is no file route (every stored file is in the store, task outputs included)
  if (!key && MODE === 'cloud') return { url: null, downloadUrl: null };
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
