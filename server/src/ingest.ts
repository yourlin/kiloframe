// Upload ingest (cloud, in the media Lambda): runs on the S3 "Object Created" event of a direct upload's PUT key
// (uploads.ts) and turns an asset upload into an asset. Checked again here because the PUT itself is not: the key must
// have a registration, the extension must be the registered (allowlisted) one, the size within the purpose's limit and
// ffprobe must find the media the extension promises. Anything else is deleted. The kind comes from the extension.
// The stored file is media.<ext> next to it (Content-Type from the extension, MP4 / MOV rewritten with +faststart,
// streams copied), so the browser's own Content-Type never reaches a viewer and a re-run on the same event is a no-op.
import fs from 'node:fs';
import path from 'node:path';
import { blobs, localBlobs, mimeOf } from './blob.ts';
import { ffmpeg } from './media.ts';
import { directMediaOps, type MediaOps } from './media-ops.ts';
import { probeMedia } from './videotools.ts';
import { UPLOAD_RULES, kindOfExt, parseUploadObject, readJson, uploadKeys, type UploadRecord, type UploadResult } from './uploads.ts';

const FASTSTART = new Set(['.mp4', '.mov']);

/** Container names ffprobe reports for each allowed extension (a text file still probes as "tty" with a video stream) */
const CONTAINERS: Record<string, RegExp> = {
  '.png': /\bpng_pipe\b/,
  '.jpg': /\b(jpeg_pipe|image2)\b/,
  '.jpeg': /\b(jpeg_pipe|image2)\b/,
  '.webp': /\bwebp_pipe\b/,
  '.mp4': /\bmp4\b/,
  '.mov': /\bmov\b/,
  '.m4a': /\b(m4a|mp4)\b/,
  '.webm': /\bwebm\b/,
  '.mp3': /\bmp3\b/,
  '.wav': /\bwav\b/,
  '.flac': /\bflac\b/,
  '.ogg': /\bogg\b/,
};

/** Does the file hold what its extension says: that container, with a picture / video stream, or audio for audio? */
function playable(file: string, ext: string, kind: string) {
  const info = probeMedia(file);
  if (!CONTAINERS[ext]?.test(info.container ?? '')) return false;
  return kind === 'audio' ? !!info.audio : !!info.video;
}

/**
 * Handle one uploaded object (S3 key media/...). Returns the result written for an asset upload, null when there is
 * nothing to do (another key, a result already there, a poster / cover / muser upload its route finishes).
 */
export async function ingestUpload(objectKey: string, ops: MediaOps = directMediaOps): Promise<UploadResult | null> {
  const at = parseUploadObject(objectKey);
  if (!at) return null;
  const keys = uploadKeys(at.base, at.ext);
  const rec = await readJson<UploadRecord>(keys.record);
  const st = await blobs.stat(keys.file);
  if (!st) return null; // gone already (a retried event)
  if (!rec || rec.ext !== at.ext || `${rec.prefix}/uploads/${rec.id}` !== at.base) {
    await blobs.delete(keys.file); // nobody registered this key
    return null;
  }
  if (await blobs.exists(keys.result)) return null;
  const failed = async (error: string): Promise<UploadResult> => {
    await blobs.delete(keys.file);
    const r: UploadResult = { status: 'failed', error };
    if (rec.purpose === 'asset') await blobs.put(keys.result, JSON.stringify(r));
    return r;
  };
  if (st.size > UPLOAD_RULES[rec.purpose].maxBytes) return failed('file too large');
  if (rec.purpose !== 'asset' || !rec.projectId) return null;

  const kind = kindOfExt(rec.ext);
  if (!kind) return failed('unsupported file type');
  const src = await blobs.localPath(keys.file);
  try {
    if (!playable(src, rec.ext, kind)) return failed(`not a readable ${rec.ext.slice(1)} file`);
    const out = localBlobs.pathOf(keys.media);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    // Moves the index to the front so playback starts before the whole file is in; no re-encode
    if (FASTSTART.has(rec.ext)) await ffmpeg(['-i', src, '-map', '0', '-c', 'copy', '-movflags', '+faststart', out], 10 * 60_000);
    else fs.copyFileSync(src, out);
    await blobs.putFile(keys.media, out);
    await blobs.delete(keys.file);
    const { createAsset } = await import('./tasks.ts');
    const assetId = await createAsset({
      projectId: rec.projectId,
      kind,
      name: path.basename(rec.name, path.extname(rec.name)).slice(0, 120) || kind,
      filePath: out,
      mime: mimeOf(rec.ext.slice(1)),
      meta: { uploaded: true, originalName: rec.name },
      stored: true, // uploaded above
    });
    // Made here rather than left to the asset's first view; a failure leaves the thumbnail route to retry
    await Promise.allSettled([kind !== 'audio' ? ops.thumb(assetId) : null, kind !== 'image' ? ops.mediaInfo(assetId) : null]);
    const r: UploadResult = { status: 'done', assetId, kind };
    await blobs.put(keys.result, JSON.stringify(r));
    return r;
  } catch (e) {
    return failed((e as Error).message);
  }
}
