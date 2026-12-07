// Key helpers, content types and the BlobStore interface: shared by the local store (blob.ts) and the S3 store
// (blob-s3.ts) without either importing the other at run time.
const MIME: Record<string, string> = {
  flac: 'audio/flac',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  glb: 'model/gltf-binary',
};
/** Content type by file extension (never the client-supplied type: an uploaded SVG / HTML must not be served as such). */
export const mimeOf = (fmt: string) => MIME[fmt.toLowerCase()] ?? 'application/octet-stream';

export interface BlobStat {
  size: number;
  mtimeMs: number;
}

export interface BlobEntry extends BlobStat {
  key: string;
}

export interface BlobStore {
  /** The object key of a stored file, or null when the file is not in the store */
  keyOf(file: string): string | null;
  /** Media URL of a key (same origin as the studio). `download` sets the saved file name */
  url(key: string, opts?: { download?: string }): string;
  /**
   * A local path that can be read (ffmpeg, providers). For the local store this is the file itself; the S3 store
   * downloads the object into its local cache first (the same path keyOf maps back to the key)
   */
  localPath(key: string): Promise<string>;
  exists(key: string): Promise<boolean>;
  stat(key: string): Promise<BlobStat | null>;
  /** Store bytes under a key (replaces an existing object) */
  put(key: string, data: Buffer | string): Promise<void>;
  /** Store a local file under a key; `link` hard-links it when the store can (same disk), else copies */
  putFile(key: string, src: string, opts?: { link?: boolean }): Promise<void>;
  /** Remove an object (no error when it is not there) */
  delete(key: string): Promise<void>;
  /** Every object under a folder prefix (a key ending in '/', e.g. p/<projectId>/workspace/), sorted by key */
  list(prefix: string): Promise<BlobEntry[]>;
  /**
   * Copy an object of another prefix of the same bucket under a key without passing it through this process (S3 store
   * only: a SageMaker async result into media/). False when the store cannot (another bucket): download it instead
   */
  importObject?(bucket: string, srcKey: string, key: string): Promise<boolean>;
  /**
   * The other way: copy a stored object to a key of the same bucket outside the store (S3 store only: a SageMaker
   * input under its conditions/ prefix), server-side. False when it cannot (another bucket, no such object, a local
   * file at that key this store did not write or download): upload the file instead
   */
  exportObject?(key: string, bucket: string, destKey: string): Promise<boolean>;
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

/** A folder prefix for list(): a valid key followed by '/', else a 400 */
export function folderPrefix(prefix: string): string {
  if (!prefix.endsWith('/') || !parseKey(prefix.slice(0, -1))) throw Object.assign(new Error('invalid key prefix'), { statusCode: 400 });
  return prefix;
}

export const encodeKey = (key: string) => key.split('/').map(encodeURIComponent).join('/');
