// Media Lambda (cloud): the one image with ffmpeg / ffprobe (media/Dockerfile), three functions:
//   ingest  S3 "Object Created" (EventBridge) of a direct upload's PUT key -> ingestUpload (ingest.ts)
//   ops     a synchronous op from the API (media-ops.ts LambdaMediaOps): media info, thumbnail, poster, frame grab
//   step    the task steps of nodes that run ffmpeg (sfn/step.ts MEDIA_NODES), forwarded by the step Lambda: the same
//           handler, so these nodes run exactly as on this machine; it answers the state machine's token itself
// All run with KILOFRAME_MODE=cloud: the S3 BlobStore and the DynamoDB repository, as the API.
import { SFNClient } from '@aws-sdk/client-sfn';
import { ingestUpload } from './ingest.ts';
import { directMediaOps, type MediaOp, type MediaOpResult } from './media-ops.ts';
import { cloudSetting } from './mode.ts';
import { loadSettings } from './settings.ts';
import type { StepEvent } from './sfn/definition.ts';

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

let stepReady: Promise<{ sfn: SFNClient; pump: () => Promise<void> }> | null = null;
export async function step(event: StepEvent) {
  stepReady ??= (async () => {
    await import('./models-config.ts');
    await loadSettings();
    const sfn = new SFNClient({});
    const { createSfnTaskRunner } = await import('./sfn/runner.ts');
    return { sfn, pump: createSfnTaskRunner({ stateMachineArn: cloudSetting('STATE_MACHINE'), client: sfn }).pump };
  })();
  const deps = await stepReady;
  const { handleStep } = await import('./sfn/step.ts');
  // No mediaStep: this is the media step
  return handleStep(event, deps);
}
