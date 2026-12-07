import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3';
import { isAsr, isCutout, isLipsync, isTts, isUpscale } from '@kiloframe/shared';
import { alternativeEndpoint, diagnoseScaling } from '../resources.ts';
import { InvokeEndpointAsyncCommand } from '@aws-sdk/client-sagemaker-runtime';
import type { GenerationProgress, ModuleKind } from '@kiloframe/shared';
import { getSettings, moduleEndpoints } from '../settings.ts';
import { tl } from '../lang.ts';
import { s3Client, smRuntimeClient, parseS3Uri } from './aws.ts';
import { waitForNotification, notificationStatus } from './notifications.ts';
import { importResult } from '../task-outputs.ts';
import { blobs, readablePath } from '../blob.ts';
import { MODE } from '../mode.ts';
import {
  type GenerationProvider,
  type ProviderJob,
  type ProviderResult,
  type OutputFile,
  CancelledError,
  RerouteError,
  sleep,
  ResubmitError,
  DetachedError,
} from './types.ts';

/** InferenceId a job is submitted under: the job id cut to SageMaker's 64 characters */
export const inferenceIdOf = (jobId: string) => jobId.slice(0, 64);

/** Ask the container to stop a submitted job (the cancel marker it checks in its inference loop); never rejects */
export async function cancelCloudJob(resume: Record<string, unknown> | undefined) {
  const st = resume as Partial<SmResume> | undefined;
  if (!st?.bucket || !st.cancelKey) return;
  await s3Client()
    .send(new PutObjectCommand({ Bucket: st.bucket, Key: st.cancelKey, Body: 'cancel' }))
    .catch(() => {});
}

interface SmResume {
  inferenceId: string;
  outputLocation: string;
  failureLocation?: string;
  progressKey: string;
  cancelKey: string;
  bucket: string;
  invokedAt: number;
}

const MODEL: Record<ModuleKind, string> = { music: 'music', image: 'image', video: 'video' };
const isMissing = (e: any) => e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404;
/** Local network down / DNS failure / connection reset: the cloud job is unaffected, so keep polling once the network is back instead of failing the node. */
export const isTransientNetworkError = (e: any) =>
  ['EADDRNOTAVAIL', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'EPIPE'].includes(
    e?.code ?? e?.cause?.code,
  ) ||
  ['TimeoutError', 'NetworkingError', 'RequestTimeout', 'RequestTimeoutException'].includes(e?.name) ||
  /socket hang up|getaddrinfo|network|EADDRNOTAVAIL/i.test(String(e?.message ?? ''));
/** AWS credentials missing or expired (e.g. the Midway session behind `ada credentials` ran out): not a network blip */
export const isCredentialError = (e: any) =>
  ['CredentialsProviderError', 'ExpiredToken', 'ExpiredTokenException', 'InvalidClientTokenId', 'UnrecognizedClientException'].includes(
    e?.name,
  ) ||
  /could not load credentials|security token included in the request is (expired|invalid)|token has expired/i.test(
    String(e?.message ?? ''),
  );
/** How long polling waits for credentials to come back (time to sign in again) before the node fails */
const CREDENTIAL_GRACE_MS = 10 * 60_000;
const emptyToNull = (o: unknown) => (o && typeof o === 'object' && Object.keys(o).length ? o : null);
const CT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
};

async function readText(bucket: string, key: string): Promise<string | null> {
  try {
    return await (await s3Client().send(new GetObjectCommand({ Bucket: bucket, Key: key }))).Body!.transformToString('utf-8');
  } catch (e) {
    if (isMissing(e)) return null;
    throw e;
  }
}
async function exists(bucket: string, key: string) {
  try {
    await s3Client().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (e) {
    if (isMissing(e)) return false;
    throw e;
  }
}
/**
 * Whether a submitted job (its resume state) has ended, from S3 alone: 'Completed' when its output object is there,
 * 'Failed' when its failure object is, else null. For the cloud sweep that answers a node whose notification never came.
 */
export async function inferenceOutcome(resume: Record<string, unknown> | undefined): Promise<'Completed' | 'Failed' | null> {
  const st = resume as Partial<SmResume> | undefined;
  if (!st?.outputLocation) return null;
  const out = parseS3Uri(st.outputLocation);
  if (await exists(out.bucket, out.key)) return 'Completed';
  if (st.failureLocation) {
    const f = parseS3Uri(st.failureLocation);
    if (await exists(f.bucket, f.key)) return 'Failed';
  }
  return null;
}

/**
 * When the cloud job ran: submitted (Studio's invoke), started (the container's progress file: last update − elapsed),
 * finished (the output object's LastModified). wait = queue + cold start, run = the container's own work.
 */
async function cloudTiming(st: { bucket: string; progressKey: string; outputLocation: string; invokedAt?: number }) {
  const out = parseS3Uri(st.outputLocation);
  const head = await s3Client()
    .send(new HeadObjectCommand({ Bucket: out.bucket, Key: out.key }))
    .catch(() => null);
  const finishedAt = head?.LastModified?.getTime() ?? Date.now();
  let startedAt: number | undefined;
  try {
    const prog = JSON.parse((await readText(st.bucket, st.progressKey)) ?? '{}') as { updated_at?: string; elapsed?: number };
    const at = prog.updated_at ? Date.parse(prog.updated_at) : NaN;
    if (Number.isFinite(at) && Number(prog.elapsed) >= 0) startedAt = Math.round(at - Number(prog.elapsed) * 1000);
  } catch {
    /* no progress file */
  }
  const submittedAt = st.invokedAt;
  if (startedAt !== undefined && submittedAt !== undefined) startedAt = Math.max(submittedAt, Math.min(startedAt, finishedAt));
  const sec = (ms: number) => Math.round(ms / 100) / 10;
  return {
    submittedAt,
    startedAt,
    finishedAt,
    fetchedAt: Date.now(),
    waitSeconds: startedAt !== undefined && submittedAt !== undefined ? sec(startedAt - submittedAt) : undefined,
    runSeconds: startedAt !== undefined ? sec(finishedAt - startedAt) : undefined,
    totalSeconds: submittedAt !== undefined ? sec(finishedAt - submittedAt) : undefined,
  };
}

/**
 * An input file as an object of the SageMaker bucket. In the cloud a stored file (an asset: a first / last frame, a
 * reference) is copied there from media/ server-side, so it is neither downloaded nor uploaded by this process; any
 * other file (or another bucket) is uploaded, downloaded from the store first when it is not on this disk.
 */
async function upload(bucket: string, key: string, stored: string) {
  let file = stored;
  if (MODE === 'cloud') {
    const blobKey = blobs.keyOf(stored);
    if (blobKey && (await blobs.exportObject?.(blobKey, bucket, key))) return `s3://${bucket}/${key}`;
    file = await readablePath(stored);
  }
  await s3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: fs.createReadStream(file),
      ContentLength: fs.statSync(file).size,
      ContentType: CT[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    }),
  );
  return `s3://${bucket}/${key}`;
}
/** Download a result file; onProgress reports downloaded / total size every 2 s (so users see progress on big files or slow networks). */
async function download(uri: string, dest: string, onProgress?: (done: number, total: number) => void) {
  const { bucket, key } = parseS3Uri(uri);
  const r = await s3Client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const total = Number(r.ContentLength ?? 0);
  let done = 0;
  let last = 0;
  const body = r.Body as Readable;
  body.on('data', (chunk: Buffer) => {
    done += chunk.length;
    if (onProgress && Date.now() - last > 2000) {
      last = Date.now();
      onProgress(done, total);
    }
  });
  await pipeline(body, fs.createWriteStream(dest));
}
const mb = (n: number) => (n / 1e6).toFixed(1);

/** Build the per-module payload expected by the sagemaker/ runtime; local inputs are uploaded to S3 first. */
export async function buildPayload(job: ProviderJob, bucket: string, prefix: string) {
  const common = {
    task_id: job.jobId,
    model: MODEL[job.module],
    output: { bucket, prefix: `${prefix}/outputs/${job.jobId}` },
    progress: { bucket, key: `${prefix}/progress/${job.jobId}.json` },
    cancel: { bucket, key: `${prefix}/cancel/${job.jobId}` },
  };
  if (job.module === 'music') {
    const r = job.request;
    return {
      ...common,
      mode: r.mode ?? 'generate',
      request: {
        style: r.style,
        lyrics: r.lyrics,
        cot: r.cot,
        seed: r.seed,
        abc: r.abc ?? null,
        cfg_scale: r.cfg_scale ?? null,
        ...(r.duration_seconds ? { duration_seconds: r.duration_seconds } : {}),
      },
      abc_sampling: emptyToNull(r.abc_sampling),
      semantic_sampling: emptyToNull(r.semantic_sampling),
      output_format: r.output_format ?? 'flac',
    };
  }
  if ('audio' in job) {
    const uri = await upload(bucket, `${prefix}/conditions/${job.jobId}/source${path.extname(job.source)}`, job.source);
    const audio = await upload(bucket, `${prefix}/conditions/${job.jobId}/voice${path.extname(job.audio)}`, job.audio);
    return { ...common, request: { ...job.request, input: { uri }, audio: { uri: audio } } };
  }
  if ('source' in job) {
    const uri = await upload(bucket, `${prefix}/conditions/${job.jobId}/source${path.extname(job.source)}`, job.source);
    return { ...common, request: { ...job.request, input: { uri, kind: 'kind' in job.request ? job.request.kind : undefined } } };
  }
  if (isTts(job.request)) {
    const { refText, ...rest } = job.request;
    if (!('ref' in job) || !job.ref) return { ...common, request: rest };
    const uri = await upload(bucket, `${prefix}/conditions/${job.jobId}/ref${path.extname(job.ref)}`, job.ref);
    return { ...common, request: { ...rest, ref: { uri, text: refText ?? '' } } };
  }
  if (job.module === 'image') {
    const image =
      'editImage' in job && job.editImage
        ? await upload(bucket, `${prefix}/conditions/${job.jobId}/edit${path.extname(job.editImage)}`, job.editImage)
        : null;
    return { ...common, request: { ...job.request, image } };
  }
  if (!('conditions' in job)) throw new Error('unsupported job');
  const conditions = [];
  for (const [i, c] of job.conditions.entries()) {
    const uri = await upload(bucket, `${prefix}/conditions/${job.jobId}/${i}-${c.type}${path.extname(c.localPath)}`, c.localPath);
    conditions.push({ type: c.type, uri, role: c.role, ...(c.frame_index !== undefined ? { frame_index: c.frame_index } : {}) });
  }
  return { ...common, request: { ...job.request, conditions } };
}

/**
 * Amazon SageMaker async inference (one Endpoint per module):
 *  upload payload -> InvokeEndpointAsync(InferenceId=jobId) -> poll the S3 progress object;
 *  completion comes from SNS->SQS notifications first, with S3 output polling as fallback -> download results to the local library.
 * Cancel = write a cancel marker object, which the container checks in its inference loop.
 */
export const sagemakerProvider: GenerationProvider = {
  kind: 'sagemaker',
  async run(job, cb, signal): Promise<ProviderResult> {
    const s = getSettings();
    const mod = s.modules[job.module];
    // Multiple Endpoints: the task assignment decides which Endpoint to submit to; without one, use the module's primary Endpoint.
    const endpointName = job.endpointName || mod.endpointName;
    if (!endpointName || !s.aws.bucket)
      throw new Error(
        tl(
          job.jobId,
          `请先在「设置 → 云端推理」中配置${job.module}模块的 Endpoint 名称与 S3 桶`,
          `Configure the Endpoint name and S3 bucket for the ${job.module} module in "Settings → Cloud inference" first`,
        ),
      );
    // Each Endpoint records its own S3 prefix (pre-rename deploys use the old prefix); fall back to the module prefix.
    const entry = moduleEndpoints(job.module, s).find((e) => e.endpointName === endpointName);
    const prefix = (entry?.prefix || mod.prefix).replace(/\/+$/, '');
    let st = job.resume as SmResume | undefined;

    if (!st?.inferenceId) {
      const payload = await buildPayload(job, s.aws.bucket, prefix);
      // Resubmits (retry / re-roll / after an unexpected cancel) reuse the same jobId: clear any leftover cancel marker first.
      await s3Client()
        .send(new DeleteObjectCommand({ Bucket: s.aws.bucket, Key: payload.cancel.key }))
        .catch(() => {});
      const inputKey = `${prefix}/input/${job.jobId}.json`;
      await s3Client().send(
        new PutObjectCommand({ Bucket: s.aws.bucket, Key: inputKey, Body: JSON.stringify(payload), ContentType: 'application/json' }),
      );
      const res = await smRuntimeClient().send(
        new InvokeEndpointAsyncCommand({
          EndpointName: endpointName,
          InputLocation: `s3://${s.aws.bucket}/${inputKey}`,
          ContentType: 'application/json',
          InvocationTimeoutSeconds: 3600,
          RequestTTLSeconds: 6 * 3600,
          InferenceId: inferenceIdOf(job.jobId),
        }),
      );
      st = {
        inferenceId: res.InferenceId ?? inferenceIdOf(job.jobId),
        outputLocation: res.OutputLocation!,
        failureLocation: res.FailureLocation,
        progressKey: payload.progress.key,
        cancelKey: payload.cancel.key,
        bucket: s.aws.bucket,
        invokedAt: Date.now(),
      };
      cb.onResumeState(st as unknown as Record<string, unknown>);
      cb.log(
        tl(
          job.jobId,
          `已提交到 ${endpointName}（InferenceId ${st.inferenceId}）`,
          `Submitted to ${endpointName} (InferenceId ${st.inferenceId})`,
        ),
      );
      cb.onProgress({
        stage: 'queued',
        progress: 0,
        message: tl(
          job.jobId,
          '已进入云端异步队列（若 Endpoint 缩容到 0，冷启动需数分钟）',
          'Queued in the cloud (a cold start takes a few minutes when the endpoint is at 0)',
        ),
      });
      if (cb.detachAfterSubmit) throw new DetachedError(st.inferenceId);
    } else {
      cb.log(
        tl(
          job.jobId,
          `服务重启后重新挂接云端推理 ${st.inferenceId}`,
          `Re-attached to cloud inference ${st.inferenceId} after a service restart`,
        ),
      );
    }

    const out = parseS3Uri(st.outputLocation);
    const fail = st.failureLocation ? parseS3Uri(st.failureLocation) : undefined;
    const notifyOn = notificationStatus().enabled;
    const ac = new AbortController();
    const notified = waitForNotification(st.inferenceId, ac.signal).then((n) => n);
    let done: { ok: boolean; reason?: string } | null = null;
    notified.then((n) => {
      done = { ok: n.invocationStatus === 'Completed', reason: n.failureReason };
    });
    let lastAt = '',
      cancelSent = false;
    const onAbort = () => {
      if (cancelSent) return;
      cancelSent = true;
      s3Client()
        .send(new PutObjectCommand({ Bucket: st!.bucket, Key: st!.cancelKey, Body: 'cancel' }))
        .catch(() => {});
    };
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      let offlineSince = 0;
      let noCredsSince = 0;
      for (let i = 0; ; i++) {
        try {
          const checkOutputs = !!done || !notifyOn || i % 5 === 0; // poll S3 less often when notifications are on
          if (checkOutputs) {
            if (await exists(out.bucket, out.key)) {
              const doc = JSON.parse((await readText(out.bucket, out.key)) ?? '{}');
              if (doc.status === 'cancelled' && !signal.aborted) {
                // Not cancelled by the user (e.g. a crashed previous server process left a cancel marker): delete it and resubmit the node.
                await s3Client()
                  .send(new DeleteObjectCommand({ Bucket: st.bucket, Key: st.cancelKey }))
                  .catch(() => {});
                throw new ResubmitError(
                  tl(
                    job.jobId,
                    '云端任务被意外取消（服务异常退出时留下的取消标记），重新提交',
                    'The cloud job was cancelled unexpectedly (cancel marker left by a crashed server); resubmitting',
                  ),
                );
              }
              // How long it queued (incl. cold start) and ran in the cloud: kept with the result and logged
              const cloud = await cloudTiming(st).catch(() => null);
              if (cloud) {
                doc.cloud = cloud;
                const f = (x?: number) => (x === undefined ? '?' : `${x}s`);
                cb.log(
                  tl(
                    job.jobId,
                    `云端用时：排队 / 冷启动 ${f(cloud.waitSeconds)}，执行 ${f(cloud.runSeconds)}，共 ${f(cloud.totalSeconds)}`,
                    `Cloud time: queued / cold start ${f(cloud.waitSeconds)}, ran ${f(cloud.runSeconds)}, ${f(cloud.totalSeconds)} in all`,
                  ),
                );
              }
              return await finish(job, doc, cb);
            }
            if (fail && (await exists(fail.bucket, fail.key))) {
              const reason = (await readText(fail.bucket, fail.key)) ?? '';
              // SageMaker async inference is capped at 1 hour per request: after that it drops the response, but the container still finishes and writes results to the artifacts prefix.
              const salvaged = /timed out/i.test(reason) ? await salvageTimedOut(st, job) : null;
              if (salvaged) {
                cb.log(
                  tl(
                    job.jobId,
                    '云端推理超过 SageMaker 异步推理 1 小时上限，但容器已跑完并上传结果，直接取回',
                    'Cloud inference exceeded the 1-hour SageMaker async limit, but the container finished and uploaded results; fetching them',
                  ),
                );
                return await finish(job, salvaged, cb);
              }
              if (/timed out/i.test(reason) && !salvaged) {
                // The container may still be running: wait for it to write results (the progress file keeps updating), up to 30 minutes.
                const prog = JSON.parse((await readText(st.bucket, st.progressKey)) ?? '{}');
                if (prog.status === 'running' && Date.now() - (st.invokedAt ?? 0) < 90 * 60_000) {
                  if (i % 20 === 0)
                    cb.log(
                      tl(
                        job.jobId,
                        '已超过 SageMaker 异步推理 1 小时上限，容器仍在运行，等它把结果写到 S3',
                        'Past the 1-hour SageMaker async limit; the container is still running, waiting for it to write results to S3',
                      ),
                    );
                  await sleep(10_000).catch(() => {});
                  continue;
                }
              }
              throw new Error(tl(job.jobId, `云端推理失败：${reason.slice(0, 2000)}`, `Cloud inference failed: ${reason.slice(0, 2000)}`));
            }
            const d = done as { ok: boolean; reason?: string } | null;
            if (d && !d.ok)
              throw new Error(tl(job.jobId, `云端推理失败：${d.reason ?? 'unknown'}`, `Cloud inference failed: ${d.reason ?? 'unknown'}`));
          }
          const p = await readText(st.bucket, st.progressKey);
          if (p) {
            const prog = JSON.parse(p) as GenerationProgress & { updated_at?: string };
            if (prog.updated_at !== lastAt) {
              lastAt = prog.updated_at ?? '';
              cb.onProgress(prog);
            }
          }
          // While there is no progress (instance not up), inspect scaling activity once a minute:
          // insufficient capacity -> reroute to another Endpoint with the same capability (write a cancel marker first so the old request never runs); quota exhausted -> tell the user to wait.
          if (!lastAt && Date.now() - (st.invokedAt ?? Date.now()) > 3 * 60_000 && i % 20 === 19) {
            const prob = await diagnoseScaling(endpointName);
            if (prob?.kind === 'capacity') {
              const alt = alternativeEndpoint(
                job.module,
                isUpscale(job.request)
                  ? 'upscale'
                  : isLipsync(job.request)
                    ? 'lipsync'
                    : isTts(job.request)
                      ? 'tts'
                      : isAsr(job.request)
                        ? 'asr'
                        : isCutout(job.request)
                          ? 'cutout'
                          : 'generate',
                endpointName,
              );
              if (alt) {
                await s3Client()
                  .send(new PutObjectCommand({ Bucket: st.bucket, Key: st.cancelKey, Body: 'cancel' }))
                  .catch(() => {});
                throw new RerouteError(alt.endpointName, prob.message);
              }
              cb.onProgress({
                stage: 'queued',
                progress: 0,
                message: tl(
                  job.jobId,
                  'AWS 该机型容量暂时不足，自动扩容会持续重试',
                  'AWS is short of this instance type; scaling keeps retrying',
                ),
              });
            } else if (prob?.kind === 'quota') {
              cb.onProgress({
                stage: 'queued',
                progress: 0,
                message: tl(
                  job.jobId,
                  '账号实例配额已用满，等待其他实例释放后自动启动',
                  'Instance quota in use; starts when another instance is released',
                ),
              });
            }
          }
          if (signal.aborted && i > 25) throw new CancelledError();
          if (noCredsSince) {
            cb.log(tl(job.jobId, 'AWS 凭证已恢复，继续跟踪云端任务', 'AWS credentials are back; tracking the cloud job again'));
            noCredsSince = 0;
          }
          if (offlineSince) {
            const secs = Math.round((Date.now() - offlineSince) / 1000);
            cb.log(
              tl(
                job.jobId,
                `网络已恢复（中断约 ${secs} 秒），继续跟踪云端任务`,
                `Network restored (down for about ${secs} s); tracking the cloud job again`,
              ),
            );
            offlineSince = 0;
          }
        } catch (e) {
          // Credentials gone: the cloud job runs on, but this machine cannot see it. Wait a little for a new sign-in,
          // then fail clearly (the node keeps its resume state, so a retry picks the same cloud job up again)
          if (isCredentialError(e)) {
            if (!noCredsSince) {
              noCredsSince = Date.now();
              cb.log(
                tl(
                  job.jobId,
                  'AWS 凭证失效（Midway 过期？）：云端任务不受影响，请重新登录（mwinit），10 分钟内恢复会自动接着跟踪',
                  'AWS credentials expired (Midway session ended?): the cloud job is unaffected; sign in again (mwinit) within 10 minutes and tracking resumes',
                ),
                'warn',
              );
              cb.onProgress({
                stage: 'queued',
                progress: 0,
                message: tl(job.jobId, 'AWS 凭证失效：请重新登录（mwinit）', 'AWS credentials expired: sign in again (mwinit)'),
              } as GenerationProgress);
            }
            if (Date.now() - noCredsSince > CREDENTIAL_GRACE_MS)
              throw new Error(
                tl(
                  job.jobId,
                  'AWS 凭证失效超过 10 分钟，已停止跟踪。重新登录（mwinit）后点「重试」，会接上同一个云端任务，不会重新付费生成',
                  'AWS credentials expired for over 10 minutes; tracking stopped. Sign in again (mwinit) and press Retry: it picks up the same cloud job, nothing is generated again',
                ),
                { cause: e },
              );
            if (signal.aborted) throw new CancelledError();
            await sleep(15_000).catch(() => {});
            continue;
          }
          if (!isTransientNetworkError(e)) throw e;
          if (!offlineSince) {
            offlineSince = Date.now();
            const why = (e as any)?.code ?? (e as Error).message;
            cb.log(
              tl(
                job.jobId,
                `网络中断（${why}），云端任务不受影响，网络恢复后继续`,
                `Network down (${why}); the cloud job is unaffected and tracking resumes when it is back`,
              ),
            );
            cb.onProgress({
              stage: 'queued',
              progress: 0,
              message: tl(
                job.jobId,
                '本机网络中断：云端仍在运行，网络恢复后自动继续',
                'Local network down: the cloud job keeps running and resumes when the network is back',
              ),
            } as GenerationProgress);
          }
          if (signal.aborted) throw new CancelledError();
          await sleep(10_000).catch(() => {});
          continue;
        }
        await sleep(i < 10 ? 2000 : 3000).catch(() => {});
      }
    } finally {
      ac.abort();
      signal.removeEventListener('abort', onAbort);
    }
  },
};

/** Fetch results after the async inference time limit: when the progress file says succeeded and the artifacts prefix has outputs, rebuild the result document from them. */
async function salvageTimedOut(st: { bucket: string; progressKey: string; inferenceId: string }, job: ProviderJob) {
  const prog = JSON.parse((await readText(st.bucket, st.progressKey)) ?? '{}');
  if (prog.status !== 'succeeded') return null;
  const prefix = st.progressKey.replace(/\/progress\/.*$/, `/outputs/${st.inferenceId}/`);
  const listed = await s3Client().send(new ListObjectsV2Command({ Bucket: st.bucket, Prefix: prefix }));
  const keys = (listed.Contents ?? []).map((o) => o.Key!).filter(Boolean);
  const uri = (k: string) => `s3://${st.bucket}/${k}`;
  const video = keys.find((k) => /\.(mp4|webm)$/.test(k));
  const audio = keys.find((k) => /\.(wav|mp3|flac)$/.test(k));
  const images = keys.filter((k) => /\.(png|jpe?g|webp)$/.test(k));
  if (!video && !audio && !images.length) return null;
  return {
    status: 'succeeded',
    task_id: st.inferenceId,
    salvaged: true,
    artifacts_prefix: uri(prefix),
    timing: { e2e_seconds: prog.elapsed },
    video: video ? { s3_uri: uri(video), format: video.split('.').pop() } : null,
    audio: audio ? { s3_uri: uri(audio), format: audio.split('.').pop() } : null,
    images: images.map((k) => ({ s3_uri: uri(k), format: k.split('.').pop() })),
    _module: job.module,
  };
}

async function finish(
  job: ProviderJob,
  result: any,
  cb: { log(m: string): void; onProgress?: (p: GenerationProgress) => void },
): Promise<ProviderResult> {
  // Cloud: the result is already in the main bucket, so it is copied into media/ there instead of downloaded
  const dl = async (uri: string, dest: string) =>
    (await importResult(uri, dest)) ||
    download(uri, dest, (d, t) =>
      cb.onProgress?.({
        stage: 'downloading',
        progress: 0.99,
        message: tl(
          job.jobId,
          `下载结果中 ${mb(d)}${t ? ` / ${mb(t)}` : ''} MB`,
          `Downloading result ${mb(d)}${t ? ` / ${mb(t)}` : ''} MB`,
        ),
      } as GenerationProgress),
    );
  if (result.status === 'cancelled') throw new CancelledError();
  if (result.status !== 'succeeded') throw new Error(result.error || tl(job.jobId, '云端生成失败', 'Cloud generation failed'));
  fs.mkdirSync(job.outDir, { recursive: true });
  const files: OutputFile[] = [];
  const meta: Record<string, unknown> = {
    timing: result.timing,
    cloud: result.cloud,
    truncated: result.truncated,
    artifacts: result.artifacts_prefix,
  };
  if (Array.isArray(result.warnings) && result.warnings.length) meta.warnings = result.warnings;
  if (result.engine) meta.engine = result.engine;
  if (job.module === 'music') {
    if (result.audio?.s3_uri) {
      const f = path.join(job.outDir, `audio.${result.audio.format}`);
      await dl(result.audio.s3_uri, f);
      files.push({
        path: f,
        kind: 'audio',
        format: result.audio.format,
        s3Uri: result.audio.s3_uri,
        seconds: result.audio.seconds,
        sampleRate: result.audio.sample_rate,
      });
    }
    return { files, abc: result.abc, meta };
  }
  if (job.module === 'image' && result.video?.s3_uri) {
    // (video upscaling on the image Endpoint; upscaling on the video Endpoint takes the generic video branch below)
    // Video upscaling runs on the image Endpoint and returns a video.
    const f = path.join(job.outDir, 'video.mp4');
    await dl(result.video.s3_uri, f);
    files.push({
      path: f,
      kind: 'video',
      format: 'mp4',
      s3Uri: result.video.s3_uri,
      seconds: result.video.seconds,
      width: result.video.width,
      height: result.video.height,
      fps: result.video.fps,
    });
    return { files, meta: { ...meta, task: 'upscale' } };
  }
  if (job.module === 'image') {
    for (const [i, img] of (result.images ?? []).entries()) {
      const f = path.join(job.outDir, `image_${i}.${img.format ?? 'png'}`);
      await dl(img.s3_uri, f);
      files.push({ path: f, kind: 'image', format: img.format ?? 'png', width: img.width, height: img.height, s3Uri: img.s3_uri });
    }
    return { files, meta };
  }
  // Voice-over / speech recognition results (video Endpoint): audio file / subtitle text.
  if (result.audio?.s3_uri) {
    const f = path.join(job.outDir, `voice.${result.audio.format ?? 'wav'}`);
    await dl(result.audio.s3_uri, f);
    files.push({
      path: f,
      kind: 'audio',
      format: result.audio.format ?? 'wav',
      s3Uri: result.audio.s3_uri,
      seconds: result.audio.seconds,
      sampleRate: result.audio.sample_rate,
    });
  }
  for (const st of result.stems ?? []) {
    const f = path.join(job.outDir, `${st.name}.${st.format ?? 'wav'}`);
    await dl(st.s3_uri, f);
    files.push({
      path: f,
      kind: 'audio',
      name: st.name,
      format: st.format ?? 'wav',
      s3Uri: st.s3_uri,
      seconds: st.seconds,
      sampleRate: st.sample_rate,
    });
  }
  if (result.transcript) meta.transcript = result.transcript;
  if (result.ref_text) meta.refText = result.ref_text;
  if (result.engine_fallback) meta.engineFallback = result.engine_fallback;
  if (result.tts?.engine) meta.ttsEngine = result.tts.engine; // engine actually used: qwen3-tts / cosyvoice3 / qwen3-tts-base
  if (result.video?.s3_uri) {
    const f = path.join(job.outDir, 'video.mp4');
    await dl(result.video.s3_uri, f);
    files.push({
      path: f,
      kind: 'video',
      format: 'mp4',
      s3Uri: result.video.s3_uri,
      seconds: result.video.seconds,
      width: result.video.width,
      height: result.video.height,
      fps: result.video.fps,
    });
  }
  cb.log(tl(job.jobId, `已下载 ${files.length} 个结果文件`, `Downloaded ${files.length} result file(s)`));
  return { files, meta: { ...meta, task: result.mode } };
}
