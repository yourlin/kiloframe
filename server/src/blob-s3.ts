// Cloud BlobStore: objects in the main bucket under media/<key>, served to browsers by CloudFront's /media/* (OAC, signed
// cookies), so a key's URL is the same /media/<key> as on this machine. Code that needs a file on disk (ffmpeg,
// providers, zips) gets one through localPath(), which downloads the object into a local cache laid out like the local
// store (DATA_DIR/assets/<projectId>/..., DATA_DIR/users/<userId>/...), so keyOf() maps a cached path back to its key
// and a stored file_path means the same object on every instance.
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { envVar } from './config.ts';
import { cloudSetting } from './mode.ts';
import { encodeKey, folderPrefix, mimeOf, parseKey, type BlobEntry, type BlobStat, type BlobStore } from './blob-keys.ts';
import type { LocalBlobStore } from './blob.ts';

/** The S3 calls this store makes: the SDK client, or a fake in tests */
export interface S3Like {
  send(
    cmd: HeadObjectCommand | GetObjectCommand | PutObjectCommand | DeleteObjectCommand | ListObjectsV2Command | CopyObjectCommand,
  ): Promise<any>;
}

/** S3 prefix of every BlobStore key (deploy/cdk: the /media/* behavior maps the URL path onto it) */
export const MEDIA_PREFIX = 'media/';
/** Lifecycle tag of objects deleted after a day (deploy/cdk/lib/data.ts EXPIRE_TAG) */
export const EXPIRE_TAGGING = `${encodeURIComponent('kiloframe:expire')}=1d`;
/** Keys that expire after a day: a project's JianYing draft packages */
export const expiresInADay = (key: string) => /^p\/[^/]+\/exports\//.test(key);

const DEFAULT_CACHE_BYTES = 2 * 1024 ** 3;

const notFound = (e: any) => e?.name === 'NotFound' || e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404;

export interface S3BlobStoreOptions {
  bucket: string;
  client?: S3Like;
  /** Layout of the local cache (keyOf / where a key's file goes on disk) */
  cache: LocalBlobStore;
  /** Bytes of downloaded objects kept on disk; the least recently used go first (default 2 GiB) */
  maxCacheBytes?: number;
}

export class S3BlobStore implements BlobStore {
  readonly bucket: string;
  private readonly client: S3Like;
  private readonly cache: LocalBlobStore;
  private readonly maxCacheBytes: number;
  /** Cached files this store wrote or downloaded, least recently used first, with the object's ETag */
  private readonly cached = new Map<string, { etag: string; size: number }>();
  private cachedBytes = 0;
  private readonly downloads = new Map<string, Promise<string>>();

  constructor(opts: S3BlobStoreOptions) {
    this.bucket = opts.bucket;
    this.client = opts.client ?? new S3Client({});
    this.cache = opts.cache;
    this.maxCacheBytes = opts.maxCacheBytes ?? DEFAULT_CACHE_BYTES;
  }

  /** KILOFRAME_BUCKET, cache cap KILOFRAME_BLOB_CACHE_MB */
  static fromEnv(cache: LocalBlobStore) {
    const mb = Number(envVar('BLOB_CACHE_MB'));
    return new S3BlobStore({ bucket: cloudSetting('BUCKET'), cache, maxCacheBytes: mb > 0 ? mb * 1024 ** 2 : undefined });
  }

  /** S3 object key of a BlobStore key */
  objectKey(key: string) {
    if (!parseKey(key)) throw Object.assign(new Error('invalid key'), { statusCode: 400 });
    return MEDIA_PREFIX + key;
  }

  keyOf(file: string) {
    return this.cache.keyOf(file);
  }

  /**
   * /media/<key>; a download asks S3 (through CloudFront, which forwards only this query string) to send the object as
   * an attachment with the saved file name
   */
  url(key: string, opts: { download?: string } = {}) {
    const u = `/media/${encodeKey(key)}`;
    if (!opts.download) return u;
    const disposition = `attachment; filename*=UTF-8''${encodeURIComponent(opts.download)}`;
    return `${u}?response-content-disposition=${encodeURIComponent(disposition)}`;
  }

  private async head(key: string): Promise<{ size: number; mtimeMs: number; etag: string } | null> {
    try {
      const r = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: this.objectKey(key) }));
      return { size: Number(r.ContentLength ?? 0), mtimeMs: r.LastModified ? new Date(r.LastModified).getTime() : 0, etag: String(r.ETag) };
    } catch (e) {
      if (notFound(e)) return null;
      throw e;
    }
  }

  async stat(key: string): Promise<BlobStat | null> {
    const h = await this.head(key);
    return h && { size: h.size, mtimeMs: h.mtimeMs };
  }

  async exists(key: string) {
    return (await this.head(key)) !== null;
  }

  /** The object as a local file: the cached copy while its ETag still matches, else a fresh download */
  async localPath(key: string): Promise<string> {
    const file = this.cache.pathOf(key);
    const h = await this.head(key);
    if (!h) throw Object.assign(new Error(`no such object: ${key}`), { statusCode: 404 });
    const hit = this.cached.get(key);
    if (hit?.etag === h.etag && fs.existsSync(file)) {
      this.touch(key, hit);
      return file;
    }
    const running = this.downloads.get(key);
    if (running) return running;
    const p = (async () => {
      this.forget(key);
      this.makeRoom(h.size);
      const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.objectKey(key), IfMatch: h.etag }));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const part = `${file}.part-${process.pid}-${Date.now()}`;
      try {
        await pipeline(r.Body as Readable, fs.createWriteStream(part));
        fs.renameSync(part, file);
      } catch (e) {
        fs.rmSync(part, { force: true });
        throw e;
      }
      this.remember(key, String(r.ETag ?? h.etag), fs.statSync(file).size);
      return file;
    })().finally(() => this.downloads.delete(key));
    this.downloads.set(key, p);
    return p;
  }

  async put(key: string, data: Buffer | string) {
    this.cache.putSync(key, data);
    await this.upload(key, typeof data === 'string' ? Buffer.from(data) : data, Buffer.byteLength(data));
  }

  async putFile(key: string, src: string, opts: { link?: boolean } = {}) {
    const file = this.cache.pathOf(key);
    this.cache.putFileSync(key, src, { link: opts.link });
    await this.upload(key, fs.createReadStream(file), fs.statSync(file).size);
  }

  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.objectKey(key) }));
    this.forget(key);
  }

  /**
   * Server-side copy of another object of this bucket (a SageMaker async result) under a key: the bytes never pass
   * through this process and nothing is cached. Content-Type from the key's extension, as for put; false for another bucket.
   * shortcut: one CopyObject call copies at most 5 GB; generation results are far smaller (switch to UploadPartCopy if not)
   */
  async importObject(bucket: string, srcKey: string, key: string) {
    if (bucket !== this.bucket) return false;
    const objectKey = this.objectKey(key);
    await this.client.send(
      new CopyObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
        CopySource: `${this.bucket}/${encodeKey(srcKey)}`,
        MetadataDirective: 'REPLACE',
        ContentType: mimeOf(path.extname(key).slice(1)),
        ...(expiresInADay(key) ? { TaggingDirective: 'REPLACE' as const, Tagging: EXPIRE_TAGGING } : {}),
      }),
    );
    this.forget(key);
    return true;
  }

  /**
   * Server-side copy of a stored object to another key of this bucket outside media/ (a SageMaker input). A local file
   * at the key that is not this store's copy of the object (a file a node just wrote) may differ from it: false, so the
   * caller uploads that file. shortcut: one CopyObject call copies at most 5 GB, as importObject
   */
  async exportObject(key: string, bucket: string, destKey: string) {
    if (bucket !== this.bucket) return false;
    if (fs.existsSync(this.cache.pathOf(key)) && !this.cached.has(key)) return false;
    try {
      await this.client.send(
        new CopyObjectCommand({ Bucket: this.bucket, Key: destKey, CopySource: `${this.bucket}/${encodeKey(this.objectKey(key))}` }),
      );
    } catch (e) {
      if (notFound(e)) return false;
      throw e;
    }
    return true;
  }

  async list(prefix: string): Promise<BlobEntry[]> {
    const base = MEDIA_PREFIX + folderPrefix(prefix);
    const out: BlobEntry[] = [];
    let token: string | undefined;
    do {
      const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: base, ContinuationToken: token }));
      for (const o of page.Contents ?? []) {
        const key = String(o.Key ?? '').slice(MEDIA_PREFIX.length);
        if (!String(o.Key).startsWith(base) || !parseKey(key)) continue;
        out.push({ key, size: Number(o.Size ?? 0), mtimeMs: o.LastModified ? new Date(o.LastModified).getTime() : 0 });
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }

  private async upload(key: string, body: Buffer | Readable, size: number) {
    const r = await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.objectKey(key),
        Body: body,
        ContentLength: size,
        ContentType: mimeOf(path.extname(key).slice(1)),
        ...(expiresInADay(key) ? { Tagging: EXPIRE_TAGGING } : {}),
      }),
    );
    this.untrack(key);
    this.makeRoom(size);
    this.remember(key, String(r?.ETag ?? ''), size);
  }

  // ---- local cache bookkeeping
  private touch(key: string, e: { etag: string; size: number }) {
    this.cached.delete(key);
    this.cached.set(key, e);
  }
  private remember(key: string, etag: string, size: number) {
    this.cached.set(key, { etag, size });
    this.cachedBytes += size;
  }
  /** Stop counting a key, keeping its file (it is about to be replaced) */
  private untrack(key: string) {
    const e = this.cached.get(key);
    if (!e) return;
    this.cached.delete(key);
    this.cachedBytes -= e.size;
  }
  /** Drop a key's cached file */
  private forget(key: string) {
    this.untrack(key);
    fs.rmSync(this.cache.pathOf(key), { force: true });
  }
  /** Evict the least recently used files until `incoming` more bytes fit (a file bigger than the cap still goes in) */
  private makeRoom(incoming: number) {
    for (const key of [...this.cached.keys()]) {
      if (this.cachedBytes + incoming <= this.maxCacheBytes) return;
      this.forget(key);
    }
  }

  /** For tests: bytes of cached files the store keeps count of */
  get cacheBytes() {
    return this.cachedBytes;
  }
}
