// BytePlus ModelArk (ark.ap-southeast.bytepluses.com; Europe ark.eu-west.bytepluses.com via the key's base URL).
// Images are synchronous: POST {base}/api/v3/images/generations -> data[0].url (valid 24 h). size is "WxH" by area tier
// (Seedream 5.0 Lite has a minimum area). Video (Seedance) is async: POST {base}/api/v3/contents/generations/tasks
// {model, content: [text, image_url role=reference_image ...], resolution, ratio, duration} -> {id}; GET .../tasks/{id}
// (queued / running / succeeded / failed / cancelled / expired), video in content.video_url. References are multimodal
// references (first/last-frame mode is not used: Seedance reviews non-Seedream first frames strictly).
// Errors are {error: {code, message}}. Auth: "Authorization: Bearer <api key>".
import {
  VendorError,
  areaSize,
  baseUrl,
  firstImage,
  request,
  videoFile,
  videoRatio,
  videoResolution,
  videoSeconds,
  type Vendor,
} from './common.ts';

const DEFAULT_BASE = 'https://ark.ap-southeast.bytepluses.com';
const NAME = 'BytePlus';
const PATH = '/api/v3/images/generations';
const VIDEO_PATH = '/api/v3/contents/generations/tasks';
const headers = (k: string) => ({ Authorization: `Bearer ${k}` });

function checkError(d: Record<string, unknown>) {
  const err = d.error as { code?: string; message?: string } | undefined;
  if (!err || typeof err !== 'object') return;
  const code = String(err.code ?? '');
  const msg = String(err.message ?? '');
  const low = `${code} ${msg}`.toLowerCase();
  if (/overdue|balance|quota/.test(low)) throw new VendorError(`${NAME} returned ${code}: ${msg.slice(0, 300)}`, 'exhausted');
  if (/ratelimit|rate limit/.test(low)) throw new VendorError(`${NAME} rate limited: ${msg.slice(0, 300)}`, 'cooldown', true);
  if (/auth|api key/.test(low)) throw new VendorError(`${NAME} rejected the API key: ${msg.slice(0, 300)}`, 'invalid');
  throw new VendorError(`${NAME} returned ${code}: ${msg.slice(0, 300)}`);
}

export const byteplus: Vendor = {
  name: NAME,
  build(info, ask) {
    const model = info.modelName ?? info.endpoint;
    const refs = ask.refUrls.slice(0, info.maxRefs ?? 9);
    if (ask.kind === 'video') {
      const content: Record<string, unknown>[] = [{ type: 'text', text: ask.prompt.slice(0, 3000) }];
      for (const url of refs) content.push({ type: 'image_url', image_url: { url }, role: 'reference_image' });
      return {
        endpoint: VIDEO_PATH,
        body: {
          model,
          content,
          resolution: videoResolution(info, ask.resolution),
          ratio: videoRatio(info, ask.ratio),
          duration: videoSeconds(info, ask.seconds),
          watermark: false,
          generate_audio: false,
          ...(info.params ?? {}),
        },
      };
    }
    if (ask.kind !== 'image') throw new VendorError(`${NAME} is only used for images and video here`);
    const sz = areaSize(ask.ratio ?? '16:9', info.resolution ?? '2K');
    const body: Record<string, unknown> = {
      model,
      prompt: ask.prompt,
      size: `${sz.width}x${sz.height}`,
      output_format: info.format ?? 'png',
      response_format: 'url',
      watermark: false,
      ...(info.params ?? {}),
    };
    if (refs.length) body.image = refs;
    return { endpoint: PATH, body };
  },
  async submit(_info, endpoint, body, apiKey, base) {
    const b = baseUrl(base, DEFAULT_BASE);
    if (endpoint === VIDEO_PATH) {
      const d = await request('POST', b + endpoint, headers(apiKey), body, NAME);
      checkError(d);
      if (!d.id) throw new VendorError(`${NAME} returned no task id: ${JSON.stringify(d).slice(0, 200)}`);
      return { requestId: String(d.id), statusUrl: `${b}${VIDEO_PATH}/${d.id}` };
    }
    const d = await request('POST', b + endpoint, headers(apiKey), body, NAME, 180_000);
    checkError(d);
    const first = (d.data as Record<string, unknown>[] | undefined)?.[0];
    if (first?.error) {
      const e = first.error as { message?: string } | string;
      return { error: `${NAME}: ${String(typeof e === 'object' ? e.message : e).slice(0, 300)}` };
    }
    return { done: d };
  },
  async poll(_info, rec, apiKey) {
    if (!rec.statusUrl) throw new VendorError(`${NAME} images are synchronous: nothing to poll`);
    const d = await request('GET', rec.statusUrl, headers(apiKey), undefined, NAME, 30_000);
    const status = String(d.status ?? '').toLowerCase();
    if (!status) {
      checkError(d);
      throw new VendorError(`${NAME}: unexpected task status ${JSON.stringify(d).slice(0, 200)}`, null, true);
    }
    if (['failed', 'cancelled', 'expired'].includes(status)) {
      const err = (d.error ?? {}) as { code?: string; message?: string };
      return { state: 'failed', error: `${err.code ?? ''} ${err.message ?? status}`.trim().slice(0, 400) };
    }
    if (status !== 'succeeded') return { state: 'running', status };
    return { state: 'done', result: { video_url: (d.content as { video_url?: string } | undefined)?.video_url } };
  },
  resultFile(_info, kind, res) {
    const r = res as { video_url?: string; data?: { url?: string; size?: string }[] };
    if (kind === 'video') return videoFile(r.video_url, NAME);
    const items = (r.data ?? []).filter((x) => x && typeof x === 'object');
    const f = firstImage(items, NAME);
    const m = /^(\d+)x(\d+)$/i.exec(String(items[0]?.size ?? ''));
    if (m) Object.assign(f, { width: Number(m[1]), height: Number(m[2]) });
    return f;
  },
};
