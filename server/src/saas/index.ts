// Third-party generation services as another source for the image / video / song nodes (ported from Slate's gen
// pipeline, Apache-2.0). Optional module: loaded only when present.
//  - Model catalog: catalog.json (Slate gen_catalog: fal.ai, kie.ai, Kling, BytePlus ModelArk).
//  - Keys come from the SecretStore (../secrets.ts: the environment locally, Secrets Manager in the cloud; never
//    stored, logged, or shown to the agent): FAL_KEY, KIE_API_KEY,
//    KLING_API_KEY, ARK_API_KEY; optional base URLs KIE_BASE_URL, KLING_BASE_URL, ARK_BASE_URL (regional sites / proxies).
//  - References are uploaded to the studio's S3 bucket and handed to the vendor as short-lived presigned URLs.
//  - Async jobs are polled with the request id persisted in the node state, so a restart resumes instead of resubmitting.
//  - Per vendor x kind concurrency caps; 429 / 5xx on submit back off and retry; cost is charged at the catalog price.
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getSetting } from '../settings.ts';
import { s3Client } from '../providers/aws.ts';
import { probeImage, probeVideo } from '../videotools.ts';
import { projectBudget, recordTaskUsd } from '../cost.ts';
import type { OutputFile, ProviderJob, ProviderResult } from '../providers/types.ts';
import { ParkedError, sleep } from '../providers/types.ts';
import { secrets } from '../secrets.ts';
import { semaphore } from '../semaphore.ts';
import {
  VendorError,
  nearestRatio,
  type CatalogEntry,
  type GenAsk,
  type GenKind,
  type Submitted,
  type Vendor,
  type VendorName,
} from './vendors/common.ts';
import { fal } from './vendors/fal.ts';
import { kie } from './vendors/kie.ts';
import { kling } from './vendors/kling.ts';
import { byteplus } from './vendors/byteplus.ts';

export const CATALOG: Record<string, CatalogEntry> = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'catalog.json'), 'utf8'));
const VENDORS: Record<VendorName, Vendor> = { fal, kie, kling, byteplus };
const KEY_ENV: Record<VendorName, { key: string; base?: string; label: string }> = {
  fal: { key: 'FAL_KEY', label: 'fal.ai' },
  kie: { key: 'KIE_API_KEY', base: 'KIE_BASE_URL', label: 'kie.ai' },
  kling: { key: 'KLING_API_KEY', base: 'KLING_BASE_URL', label: 'Kling' },
  byteplus: { key: 'ARK_API_KEY', base: 'ARK_BASE_URL', label: 'BytePlus ModelArk' },
};
const keyOf = async (v: VendorName) => (await secrets.get(KEY_ENV[v].key)) ?? '';
const baseOf = async (v: VendorName) => (KEY_ENV[v].base ? ((await secrets.get(KEY_ENV[v].base!)) ?? '') : '');

/** Vendors and whether a key is configured (last 4 characters only) */
export function vendorStatus() {
  return Promise.all(
    (Object.keys(KEY_ENV) as VendorName[]).map(async (v) => {
      const k = await keyOf(v);
      return {
        id: v,
        label: KEY_ENV[v].label,
        env: KEY_ENV[v].key,
        configured: !!k,
        hint: k ? `…${k.slice(-4)}` : null,
        baseUrl: (await baseOf(v)) || null,
        models: Object.values(CATALOG).filter((m) => m.provider === v).length,
      };
    }),
  );
}

/** Sources offered on a node: catalog models of that kind whose vendor has a key */
export async function sourcesFor(kind: GenKind) {
  const has = Object.fromEntries(await Promise.all((Object.keys(KEY_ENV) as VendorName[]).map(async (v) => [v, !!(await keyOf(v))])));
  return Object.entries(CATALOG)
    .filter(([, m]) => m.kind === kind && has[m.provider])
    .map(([id, m]) => ({
      id,
      label: m.label,
      vendor: m.vendor,
      price: m.price,
      notes: m.notes ?? '',
      seconds: m.seconds,
      resolutions: m.resolutions,
    }));
}

/** Price of one generation (USD) at the catalog price */
export function priceOf(model: string, seconds?: number) {
  const m = CATALOG[model];
  if (!m) return 0;
  const s = seconds ?? m.seconds?.default ?? 5;
  switch (m.price.unit) {
    case 'second':
      return m.price.usd * s;
    case 'minute':
      return (m.price.usd * s) / 60;
    default:
      return m.price.usd;
  }
}

/** Node type -> generation kind (the nodes with a source param) */
export const KIND_OF_NODE: Record<string, GenKind> = {
  'image.generate': 'image',
  'video.generate': 'video',
  'music.generate': 'music',
};

/** Estimate for one node routed to a source (cost dialog) */
export function estimateNode(type: string, params: Record<string, unknown>) {
  const src = typeof params.source === 'string' ? params.source : '';
  if (!src || !CATALOG[src] || !KIND_OF_NODE[type]) return null;
  const secs = Number(params.duration_seconds) || undefined;
  return priceOf(src, secs);
}

// ---------------- Concurrency (per vendor x kind) ----------------
const CAPS: Record<GenKind, number> = { image: 10, video: 4, music: 5 };

// ---------------- References (S3 presigned URLs) ----------------
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
async function shareRefs(files: string[], prefix: string): Promise<{ urls: string[]; cleanup: () => Promise<void> }> {
  if (!files.length) return { urls: [], cleanup: async () => {} };
  const bucket = getSetting('aws').bucket;
  if (!bucket) throw new Error('Reference images need the S3 bucket (Settings → AWS) to hand them to the service');
  const keys: string[] = [];
  const urls: string[] = [];
  for (const [i, f] of files.entries()) {
    const ext = path.extname(f).slice(1).toLowerCase();
    const key = `${prefix}/ref-${i + 1}.${ext || 'png'}`;
    await s3Client().send(
      new PutObjectCommand({ Bucket: bucket, Key: key, Body: fs.readFileSync(f), ContentType: MIME[ext] ?? 'application/octet-stream' }),
    );
    keys.push(key);
    // Long enough for the vendor's queue to reach the job; private object, link expires
    // (cast: the presigner and the client may resolve different @smithy/types copies; identical at runtime)
    urls.push(await getSignedUrl(s3Client() as never, new GetObjectCommand({ Bucket: bucket, Key: key }) as never, { expiresIn: 3600 }));
  }
  return {
    urls,
    cleanup: async () => {
      for (const key of keys)
        await s3Client()
          .send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
          .catch(() => {});
    },
  };
}

// ---------------- Download ----------------
const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
  'audio/ogg': 'ogg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};
async function download(url: string, dir: string, base: string, limit: number, signal: AbortSignal) {
  if (!/^https:\/\//i.test(url)) throw new VendorError('The result link is not https');
  const r = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(300_000)]) });
  if (!r.ok || !r.body) throw new VendorError(`Downloading the result failed (${r.status})`, null, r.status >= 500);
  if (Number(r.headers.get('content-length')) > limit) throw new VendorError('The result file is too large');
  const ctype = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const ext =
    EXT[ctype] ?? /\.(png|jpe?g|webp|mp3|wav|flac|ogg|mp4|webm)(?:\?|$)/i.exec(url)?.[1].toLowerCase().replace('jpeg', 'jpg') ?? 'bin';
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${base}.${ext}`);
  let size = 0;
  const src = Readable.fromWeb(r.body as never);
  src.on('data', (c: Buffer) => {
    size += c.length;
    if (size > limit) src.destroy(new VendorError('The result file is too large'));
  });
  await pipeline(src, fs.createWriteStream(file));
  return { file, ext };
}

const TIMING: Record<GenKind, { every: number; timeout: number }> = {
  image: { every: 3, timeout: 30 * 60 },
  music: { every: 5, timeout: 40 * 60 },
  video: { every: 10, timeout: 90 * 60 },
};

export interface SaasCtx {
  taskId: string;
  projectId: string;
  nodeId: string;
  outDir: string;
  state: { resume?: Record<string, unknown> };
  signal: AbortSignal;
  /**
   * Cloud task steps: submit or poll once, then park the node (ParkedError poll) for a state machine Wait instead of
   * sleeping here; the request id and the failed-poll count are in the resume state, the vendor place is held by name
   */
  detach?: boolean;
  update(p: { stage?: string; message?: string; progress?: number }): void;
  saveResume(s: Record<string, unknown> | undefined): void;
  log(m: string, level?: 'info' | 'warn' | 'error'): void;
  tl(zh: string, en: string): string;
}

/** The vendor-neutral ask built from the node's provider job */
function askOf(job: ProviderJob): { ask: Omit<GenAsk, 'refUrls'>; refs: string[] } {
  const r = job.request as unknown as Record<string, unknown>;
  if (job.module === 'image' && 'width' in r) {
    const j = job as Extract<ProviderJob, { editImage?: string }>;
    return {
      ask: { kind: 'image', prompt: String(r.prompt), ratio: nearestRatio(Number(r.width), Number(r.height)) },
      refs: j.editImage ? [j.editImage] : [],
    };
  }
  if (job.module === 'music') {
    return {
      ask: {
        kind: 'music',
        prompt: String(r.style ?? ''),
        style: String(r.style ?? ''),
        lyrics: String(r.lyrics ?? ''),
        seconds: Number(r.duration_seconds) || undefined,
      },
      refs: [],
    };
  }
  if ('conditions' in job && 'target' in r) {
    const t = r.target as { short_edge: number; aspect_ratio: string; duration_seconds: number };
    // First frame first, then the other images; the services take images only
    const conds = [...job.conditions]
      .filter((c) => c.type === 'image')
      .sort((a, b) => (a.frame_index === 0 ? -1 : b.frame_index === 0 ? 1 : 0));
    const res = t.short_edge >= 1080 ? '1080p' : t.short_edge >= 720 ? '720p' : '480p';
    return {
      ask: { kind: 'video', prompt: String(r.prompt), ratio: t.aspect_ratio, seconds: t.duration_seconds, resolution: res },
      refs: conds.map((c) => c.localPath),
    };
  }
  throw new Error('This node cannot use an external service');
}

/** Run one node on an external service; returns files like a cloud provider */
export async function runSaas(ctx: SaasCtx, model: string, job: ProviderJob): Promise<ProviderResult> {
  const info = CATALOG[model];
  if (!info) throw new Error(ctx.tl(`不认识的外部模型：${model}`, `Unknown external model: ${model}`));
  const vendor = VENDORS[info.provider];
  const apiKey = await keyOf(info.provider);
  if (!apiKey)
    throw new Error(
      ctx.tl(
        `没有配置 ${KEY_ENV[info.provider].label} 的 Key（环境变量 ${KEY_ENV[info.provider].key}）`,
        `No ${KEY_ENV[info.provider].label} key configured (environment variable ${KEY_ENV[info.provider].key})`,
      ),
    );
  const { ask, refs } = askOf(job);
  if (ask.kind !== info.kind) throw new Error(ctx.tl(`${info.label} 不能用于这个节点`, `${info.label} cannot be used on this node`));
  const est = priceOf(model, ask.seconds);
  const label = `${info.label} · ${info.vendor}`;
  let rec = ctx.state.resume?.saas as (Submitted & { model: string }) | undefined;
  if (rec && rec.model !== model) rec = undefined;

  const capKey = `saas:${info.provider}:${info.kind}`;
  const t = TIMING[info.kind];
  const every = (info.pollEvery ?? t.every) * 1000;
  const timeoutMs = (info.timeout ?? t.timeout) * 1000;
  // Cloud: the place at the vendor is held by the job's name across the steps that poll it (an hour past its time-out
  // when a step never comes back to give it up)
  const holder = `${ctx.taskId}.${ctx.nodeId}`;
  let release: () => void;
  if (ctx.detach) {
    if (!(await semaphore.hold(capKey, CAPS[info.kind], holder, timeoutMs + 3600_000))) {
      ctx.update({ stage: 'queued', message: ctx.tl(`等待 ${label} 的并发名额`, `Waiting for a free ${label} slot`), progress: 0 });
      throw new ParkedError({ kind: 'poll', seconds: Math.max(5, Math.ceil(every / 1000)) });
    }
    release = () => void semaphore.drop(capKey, holder).catch(() => {});
  } else release = await semaphore.acquire(capKey, CAPS[info.kind], ctx.signal);
  let cleanup = async () => {};
  // Parked: the job runs on at the vendor; its place and the shared reference images stay (the outbound bucket
  // removes those after a day)
  let parked = false;
  const park = () => {
    parked = true;
    return new ParkedError({ kind: 'poll', seconds: Math.max(1, Math.ceil(every / 1000)) });
  };
  try {
    let result: unknown;
    let submittedNow = false;
    if (!rec) {
      const b = await projectBudget(ctx.projectId);
      if (b.budgetUsd && b.spentUsd + est > b.budgetUsd)
        throw new Error(
          ctx.tl(
            `项目预算不够：已用 $${b.spentUsd.toFixed(2)} / 预算 $${b.budgetUsd.toFixed(2)}，这次约 $${est.toFixed(2)}`,
            `Project budget exceeded: $${b.spentUsd.toFixed(2)} of $${b.budgetUsd.toFixed(2)} spent, this one is about $${est.toFixed(2)}`,
          ),
        );
      if (ask.kind === 'image' && refs.length > (info.maxRefs ?? 6)) refs.length = info.maxRefs ?? 6;
      const shared = await shareRefs(refs, `saas/refs/${ctx.taskId}/${ctx.nodeId}/${Date.now()}`);
      cleanup = shared.cleanup;
      const { endpoint, body } = vendor.build(info, { ...ask, refUrls: shared.urls });
      ctx.update({ stage: 'submitting', message: ctx.tl(`提交到 ${label}`, `Submitting to ${label}`), progress: 0.02 });
      ctx.log(ctx.tl(`外部服务 ${label}，预计 $${est.toFixed(3)}`, `External service ${label}, about $${est.toFixed(3)}`));
      for (let attempt = 0; ; attempt++) {
        try {
          const s = await vendor.submit(info, endpoint, body, apiKey, await baseOf(info.provider));
          if (s.error) throw new VendorError(s.error);
          if (s.done !== undefined) {
            result = s.done;
          } else {
            rec = { model, requestId: s.requestId, statusUrl: s.statusUrl, responseUrl: s.responseUrl };
            ctx.saveResume({ saas: { ...rec, submittedAt: Date.now() } });
            submittedNow = true;
          }
          break;
        } catch (e) {
          if (!(e instanceof VendorError) || !e.transient || attempt >= 3) throw e;
          const wait = e.verdict === 'cooldown' ? 30_000 * (attempt + 1) : 2000 * 2 ** attempt;
          ctx.log(ctx.tl(`${e.message}，${wait / 1000} 秒后重试`, `${e.message}; retrying in ${wait / 1000} s`), 'warn');
          await sleep(wait, ctx.signal);
        }
      }
    } else ctx.log(ctx.tl(`接着等 ${label} 的任务 ${rec.requestId}`, `Resuming ${label} job ${rec.requestId}`));

    if (result === undefined && rec) {
      const saved = ctx.state.resume?.saas as { submittedAt?: number; misses?: number } | undefined;
      const started = Number(saved?.submittedAt) || Date.now();
      // Cloud: the first poll is a step after the submit (the state machine waits `every` before it)
      if (ctx.detach && submittedNow) throw park();
      let misses = Number(saved?.misses) || 0;
      const saveMisses = () => ctx.saveResume({ saas: { ...rec, submittedAt: started, misses } });
      for (;;) {
        if (!ctx.detach) await sleep(every, ctx.signal);
        if (Date.now() - started > timeoutMs)
          throw new Error(ctx.tl(`${label} 一直没有出结果，已放弃等待`, `${label} produced no result in time; gave up waiting`));
        let p;
        try {
          p = await vendor.poll(info, rec, apiKey);
          misses = 0;
        } catch (e) {
          // The job keeps running at the vendor: don't give up (and pay twice) on a few failed status checks
          if (++misses >= 30 || (e instanceof VendorError && !e.transient)) throw e;
          if (ctx.detach) {
            saveMisses();
            throw park();
          }
          continue;
        }
        if (p.state === 'failed') throw new Error(`${label}: ${p.error}`);
        if (p.state === 'done') {
          result = p.result;
          break;
        }
        const el = (Date.now() - started) / 1000;
        ctx.update({
          stage: 'running',
          message: ctx.tl(
            `${label} 生成中${p.status ? `（${p.status}）` : ''} · ${Math.round(el)}s`,
            `${label} generating${p.status ? ` (${p.status})` : ''} · ${Math.round(el)}s`,
          ),
          progress: Math.min(0.9, 0.05 + el / (info.kind === 'video' ? 300 : info.kind === 'music' ? 120 : 40)),
        });
        if (ctx.detach) {
          if (saved?.misses) saveMisses();
          throw park();
        }
      }
    }

    ctx.update({ stage: 'downloading', message: ctx.tl('下载结果', 'Downloading the result'), progress: 0.95 });
    const rf = vendor.resultFile(info, info.kind, result);
    const limit = info.kind === 'video' ? 400 * 1024 * 1024 : 80 * 1024 * 1024;
    const { file, ext } = await download(rf.url, ctx.outDir, info.kind === 'music' ? 'audio' : info.kind, limit, ctx.signal);
    let out: OutputFile;
    if (info.kind === 'image') {
      const d = probeImage(file);
      out = { path: file, kind: 'image', format: ext, width: d.width || rf.width, height: d.height || rf.height };
    } else {
      const d = probeVideo(file);
      out =
        info.kind === 'video'
          ? { path: file, kind: 'video', format: ext, seconds: d.seconds, width: d.width, height: d.height, fps: d.fps }
          : { path: file, kind: 'audio', format: ext, seconds: d.seconds || rf.seconds };
    }
    const usd = priceOf(model, info.kind === 'image' ? undefined : info.kind === 'video' ? ask.seconds : (out.seconds ?? ask.seconds));
    await recordTaskUsd(ctx.taskId, usd);
    ctx.saveResume(undefined);
    ctx.log(ctx.tl(`${label} 完成，按目录价计 $${usd.toFixed(3)}`, `${label} done, $${usd.toFixed(3)} at the catalog price`));
    return { files: [out], meta: { source: model, vendor: info.vendor, model: info.label, costUsd: usd } };
  } finally {
    if (!parked) {
      release();
      await cleanup();
    }
  }
}

export { CatalogEntry, GenKind };
