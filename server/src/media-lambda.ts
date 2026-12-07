// Media Lambda (cloud): the one image with ffmpeg / ffprobe (media/Dockerfile), two functions:
//   ingest  S3 "Object Created" (EventBridge) of a direct upload's PUT key -> ingestUpload (ingest.ts)
//   ops     a synchronous op from the API (media-ops.ts LambdaMediaOps): media info, thumbnail, poster, frame grab
// Both run with KILOFRAME_MODE=cloud: the S3 BlobStore and the DynamoDB repository, as the API.
import { ingestUpload } from './ingest.ts';
import { directMediaOps, type MediaOp, type MediaOpResult } from './media-ops.ts';

/** The part of an EventBridge S3 event this reads */
interface S3ObjectCreated {
  'detail-type'?: string;
  detail?: { bucket?: { name?: string }; object?: { key?: string } };
}

export async function ingest(event: S3ObjectCreated) {
  const key = event.detail?.object?.key;
  if (event['detail-type'] !== 'Object Created' || typeof key !== 'string') return { skipped: true };
  // Upload keys are plain ASCII (uploads.ts), so there is nothing to decode; anything else is not an upload
  return (await ingestUpload(key)) ?? { skipped: true };
}

export async function ops(event: MediaOp): Promise<MediaOpResult> {
  try {
    return { ok: true, result: await directMediaOps.run(event) };
  } catch (e) {
    const err = e as Error & { statusCode?: number };
    const statusCode = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (statusCode === 500) console.error(err);
    return { ok: false, error: err.message, statusCode };
  }
}
