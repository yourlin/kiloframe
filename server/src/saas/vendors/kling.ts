// Kling official API (api-singapore.klingai.com; mainland China api-beijing.klingai.com via the key's base URL).
// Omni image: POST {base}/v1/images/omni-image -> data.task_id; GET {base}/v1/images/omni-image/{id} -> task_status
// (submitted / processing / succeed / failed), images in task_result.images. References are cited as <<<image_1>>>.
// Video (3.0 unified API): POST {base}/omni-video/kling-3.0-omni {contents, settings, options} -> data.id; status via
// GET {base}/tasks?task_ids=<id> (list; succeeded / failed), video in outputs[type=video].url. First reference = first
// frame (no aspect_ratio then), the rest are reference elements cited as @image_N. Body {code, message, data}: code != 0 is
// an error. Auth: "Authorization: Bearer <api key>".
import {
  VendorError,
  baseUrl,
  firstImage,
  request,
  videoFile,
  videoRatio,
  videoResolution,
  videoSeconds,
  type GenAsk,
  type CatalogEntry,
  type Vendor,
} from './common.ts';

const DEFAULT_BASE = 'https://api-singapore.klingai.com';
const NAME = 'Kling';
const PATH = '/v1/images/omni-image';
const VIDEO_PATH = '/omni-video/kling-3.0-omni';
const headers = (k: string) => ({ Authorization: `Bearer ${k}` });

function check(d: Record<string, unknown>) {
  const code = Number(d.code ?? 0);
  if (!Number.isFinite(code) || code === 0) return d;
  const msg = `${NAME} returned ${code}: ${String(d.message ?? '').slice(0, 300)}`;
  if ((code >= 1000 && code <= 1004) || code === 1103) throw new VendorError(msg, 'invalid');
  if (code >= 1100 && code <= 1102) throw new VendorError(msg, 'exhausted');
  if (code >= 1302 && code <= 1304) throw new VendorError(msg, 'cooldown', true);
  if (code >= 5000) throw new VendorError(msg, null, true);
  throw new VendorError(msg); // bad request / content blocked: this generation failed, the key is fine
}

function video(info: CatalogEntry, ask: GenAsk) {
  const refs = ask.refUrls.slice(0, info.maxRefs ?? 4);
  let text = ask.prompt.slice(0, 3000);
  if (refs.length > 1 && !text.includes('@image_'))
    text = `${text} ${refs
      .slice(1)
      .map((_, i) => `@image_${i + 2}`)
      .join(' ')}`.slice(0, 3000);
  const contents: Record<string, unknown>[] = [{ type: 'prompt', text }];
  refs.forEach((u, i) => contents.push({ type: i === 0 ? 'first_frame' : 'refer_image', url: u, id: `image_${i + 1}` }));
  const settings: Record<string, unknown> = {
    multi_shot: false,
    resolution: videoResolution(info, ask.resolution),
    duration: videoSeconds(info, ask.seconds),
    audio: false,
    ...(info.params ?? {}),
  };
  if (!refs.length) settings.aspect_ratio = videoRatio(info, ask.ratio);
  return { endpoint: info.endpoint || VIDEO_PATH, body: { contents, settings, options: { watermark_info: { enabled: false } } } };
}

export const kling: Vendor = {
  name: NAME,
  build(info, ask) {
    if (ask.kind === 'video') return video(info, ask);
    if (ask.kind !== 'image') throw new VendorError(`${NAME} is only used for images and video here`);
    const refs = ask.refUrls.slice(0, info.maxRefs ?? 6);
    let text = ask.prompt.slice(0, 2500);
    // nosemgrep: html-in-template-string -- <<<image_N>>> are Kling prompt reference markers sent as JSON, not HTML
    if (refs.length && !text.includes('<<<image_')) text = `${text} ${refs.map((_, i) => `<<<image_${i + 1}>>>`).join(' ')}`.slice(0, 2500);
    const body: Record<string, unknown> = {
      model_name: info.modelName ?? 'kling-v3-omni',
      prompt: text,
      resolution: String(info.resolution ?? '1K').toLowerCase(),
      n: 1,
      aspect_ratio: ask.ratio ?? '16:9',
      ...(info.params ?? {}),
    };
    if (refs.length) body.image_list = refs.map((image) => ({ image }));
    return { endpoint: PATH, body };
  },
  async submit(info, endpoint, body, apiKey, base) {
    const b = baseUrl(base, DEFAULT_BASE);
    const d = check(await request('POST', b + endpoint, headers(apiKey), body, NAME));
    const data = (d.data ?? {}) as Record<string, unknown>;
    const tid = info.kind === 'video' ? (data.id ?? data.task_id) : data.task_id;
    if (!tid) throw new VendorError(`${NAME} returned no task id: ${JSON.stringify(d).slice(0, 200)}`);
    return {
      requestId: String(tid),
      statusUrl:
        info.kind === 'video'
          ? `${b}/tasks?task_ids=${encodeURIComponent(String(tid))}`
          : `${b}${endpoint}/${encodeURIComponent(String(tid))}`,
    };
  },
  async poll(_info, rec, apiKey) {
    const d = check(await request('GET', rec.statusUrl!, headers(apiKey), undefined, NAME, 30_000));
    const data = d.data as Record<string, unknown> | Record<string, unknown>[] | undefined;
    if (Array.isArray(data)) {
      const e = data[0] ?? {};
      const s = String(e.status ?? '').toLowerCase();
      if (s === 'failed') return { state: 'failed', error: String(e.message ?? 'generation failed').slice(0, 400) };
      if (s !== 'succeeded' && s !== 'succeed') return { state: 'running', status: s || 'submitted' };
      return { state: 'done', result: { outputs: e.outputs ?? [] } };
    }
    const s = String(data?.task_status ?? '').toLowerCase();
    if (s === 'failed') return { state: 'failed', error: String(data?.task_status_msg ?? 'generation failed').slice(0, 400) };
    if (s !== 'succeed' && s !== 'succeeded') return { state: 'running', status: s };
    return { state: 'done', result: data?.task_result ?? {} };
  },
  resultFile(_info, kind, res) {
    const r = res as { outputs?: { type?: string; url?: string }[]; images?: unknown[] };
    if (kind === 'video') return videoFile(r.outputs?.find((o) => o?.type === 'video' && o.url)?.url, NAME);
    return firstImage(r.images ?? [], NAME);
  },
};
