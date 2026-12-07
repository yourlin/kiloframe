// Files tasks write and the stored files they read, in either store (blob.ts). A node writes its outputs under
// ASSETS_DIR/<projectId>/<taskId>/<nodeId>/<run>/ in both modes: on this machine that is the file itself; in the cloud
// it is the S3 store's local cache (/tmp/kiloframe/assets/... on Lambda), so keyOf() maps it to p/<projectId>/... and
// storeOutput() uploads it as media/p/<projectId>/.... Reads go through readableStored(), which downloads in the cloud.
import fs from 'node:fs';
import path from 'node:path';
import { blobs, readablePath } from './blob.ts';
import { MODE } from './mode.ts';
import { folderPrefix } from './blob-keys.ts';
import { json } from './repo/index.ts';
import { statStored } from './media.ts';
import { parseS3Uri } from './providers/aws.ts';

/**
 * Put a file a task wrote into the store and return its size. Local: the file already is the stored file. Cloud: it
 * is uploaded under its key; a file only the bucket holds (a result copied in server-side, importResult) is checked
 * there. Cloud files outside the store are refused: nothing could serve them (the API sends no files).
 */
export async function storeOutput(file: string): Promise<number> {
  const key = blobs.keyOf(file);
  const local = fs.statSync(file, { throwIfNoEntry: false });
  if (MODE !== 'cloud') {
    if (!local) throw new Error(`output file missing: ${file}`);
    return local.size;
  }
  if (!key) throw new Error(`output file is outside the blob store: ${file}`);
  if (local?.isFile()) {
    await blobs.putFile(key, file);
    return local.size;
  }
  const st = await blobs.stat(key);
  if (!st) throw new Error(`output file missing: ${file}`);
  return st.size;
}

/**
 * Cloud: upload the other files a node wrote next to an asset file (the muser project of a procedural song, the
 * views / model of a 3D asset), recursively. `except` are paths stored on their own (the asset file); thumbnails are
 * uploaded by the thumbnail code. Local: nothing to do.
 */
export async function storeTree(dir: string, except: string[] = []) {
  if (MODE !== 'cloud' || !fs.existsSync(dir)) return;
  const skip = new Set(except.map((f) => path.resolve(f)));
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const file = path.resolve(e.parentPath, e.name);
    const key = blobs.keyOf(file);
    if (!key || skip.has(file) || file.endsWith('.thumb.jpg') || /\.part-\d+-\d+$/.test(file)) continue;
    await blobs.putFile(key, file);
  }
}

/** A stored path (an asset's file_path, a character's image or voice sample) as a local file to read, or null when it is gone */
export async function readableStored(file: string | null | undefined): Promise<string | null> {
  if (!file || !(await statStored(file))) return null;
  return readablePath(file);
}

/**
 * An asset's file as a local file to read, like readableStored; for a 3D asset (meta.model3d) in the cloud every other
 * object of its folder is downloaded next to it first (its model code and meta, views, GLB: what scenes read from the
 * folder). Only objects under the asset file's own folder prefix are fetched.
 */
export async function readableStoredAsset(a: { file_path: string | null; meta_json?: string | null } | undefined): Promise<string | null> {
  const key = a?.file_path ? blobs.keyOf(a.file_path) : null;
  if (MODE === 'cloud' && key?.includes('/') && json<{ model3d?: unknown }>(a?.meta_json, {}).model3d)
    for (const e of await blobs.list(folderPrefix(key.slice(0, key.lastIndexOf('/') + 1))))
      if (e.key !== key && !/\.part-\d+-\d+$/.test(e.key)) await blobs.localPath(e.key);
  // The asset file last: the most recently used entry of the download cache
  return readableStored(a?.file_path);
}

/**
 * Cloud: copy a result object (s3:// URI of SageMaker's output, in the main bucket) into the store under the key of
 * `dest`, server-side; the file is not on this disk afterwards (readablePath downloads it when a node needs it).
 * False when it has to be downloaded: this machine, another bucket, or a destination outside the store.
 */
export async function importResult(uri: string, dest: string): Promise<boolean> {
  if (MODE !== 'cloud' || !blobs.importObject) return false;
  const key = blobs.keyOf(dest);
  if (!key) return false;
  const src = parseS3Uri(uri);
  return blobs.importObject(src.bucket, src.key, key);
}
