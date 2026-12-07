// kie.ai unified task API: POST {base}/api/v1/jobs/createTask {model, input} -> data.taskId; GET
// {base}/api/v1/jobs/recordInfo?taskId= (waiting / queuing / generating / success / fail). data.resultJson is a JSON string:
// images / video in resultUrls; music (Suno, model ai-music-api/generate) is {data: [{audio_url, duration, title}, ...]}
// (two takes, the first is used). Every body is {code, msg, data}: HTTP 200 with code != 200 is an error.
// Auth: "Authorization: Bearer <api key>". Video dialects: seedance (reference_image_urls), kling-omni (image-to-video,
// image_urls first frame, aspect_ratio auto), minimax-h3 (reference-to-video, at most 3 references).
import {
  VendorError,
  baseUrl,
  firstImage,
  request,
  videoFile,
  videoRatio,
  videoResolution,
  videoSeconds,
  type CatalogEntry,
  type GenAsk,
  type Vendor,
} from './common.ts';

const DEFAULT_BASE = 'https://api.kie.ai';
const NAME = 'kie.ai';
const headers = (k: string) => ({ Authorization: `Bearer ${k}` });

function check(d: Record<string, unknown>) {
  const code = Number(d.code ?? 200);
  if (!Number.isFinite(code) || code === 200 || code === 201) return d;
  const msg = `${NAME} returned ${code}: ${String(d.msg ?? d.message ?? '').slice(0, 300)}`;
  if (code === 401) throw new VendorError(msg, 'invalid');
  if (code === 402) throw new VendorError(msg, 'exhausted');
  if (code === 429) throw new VendorError(msg, 'cooldown', true);
  if (code >= 500) throw new VendorError(msg, null, true);
  throw new VendorError(msg);
}

function video(info: CatalogEntry, ask: GenAsk) {
  const refs = ask.refUrls;
  const body: Record<string, unknown> = {
    prompt: ask.prompt.slice(0, 3000),
    aspect_ratio: videoRatio(info, ask.ratio),
    duration: videoSeconds(info, ask.seconds),
    resolution: videoResolution(info, ask.resolution),
    ...(info.params ?? {}),
  };
  if (info.dialect === 'minimax-h3') {
    if (!refs.length) return { endpoint: info.endpoint, body };
    body.reference_image_urls = refs.slice(0, info.maxRefs ?? 3);
    return { endpoint: info.editEndpoint ?? info.endpoint, body };
  }
  if (info.dialect === 'kling-omni') {
    body.audio ??= false;
    body.customize_multi_shots ??= false;
    if (!refs.length) return { endpoint: info.endpoint, body };
    body.image_urls = [refs[0]];
    body.aspect_ratio = 'auto';
    return { endpoint: info.editEndpoint ?? info.endpoint, body };
  }
  body.generate_audio ??= false;
  if (refs.length) body.reference_image_urls = refs.slice(0, info.maxRefs ?? 9);
  return { endpoint: info.endpoint, body };
}

export const kie: Vendor = {
  name: NAME,
  build(info, ask) {
    if (ask.kind === 'music') {
      const r = info.seconds ?? { min: 10, max: 360, default: 60 };
      const s = Math.round(Math.min(r.max, Math.max(r.min, ask.seconds ?? r.default)));
      const lyrics = (ask.lyrics ?? '').trim();
      // Suno custom mode: style = tags, prompt = lyrics; no lyrics = instrumental
      const body: Record<string, unknown> = {
        custom_mode: true,
        instrumental: !lyrics,
        title: 'Kiloframe',
        style: (ask.style ?? ask.prompt).slice(0, 1000),
        duration: s,
        ...(info.params ?? {}),
      };
      if (lyrics) body.prompt = lyrics.slice(0, 5000);
      return { endpoint: info.endpoint, body };
    }
    if (ask.kind === 'video') return video(info, ask);
    const refs = ask.refUrls;
    const endpoint = refs.length && info.editEndpoint ? info.editEndpoint : info.endpoint;
    const body: Record<string, unknown> = { prompt: ask.prompt, aspect_ratio: ask.ratio ?? '16:9', ...(info.params ?? {}) };
    if (info.sizeField) body[info.sizeField] = info.size ?? '2K';
    if (refs.length) body[info.refField ?? 'image_urls'] = refs.slice(0, info.maxRefs ?? 6);
    return { endpoint, body };
  },
  async submit(_info, endpoint, body, apiKey, base) {
    const b = baseUrl(base, DEFAULT_BASE);
    const d = check(await request('POST', `${b}/api/v1/jobs/createTask`, headers(apiKey), { model: endpoint, input: body }, NAME));
    const tid = (d.data as { taskId?: string } | undefined)?.taskId;
    if (!tid) throw new VendorError(`${NAME} returned no task id: ${JSON.stringify(d).slice(0, 200)}`);
    return { requestId: String(tid), statusUrl: `${b}/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(String(tid))}` };
  },
  async poll(_info, rec, apiKey) {
    const d = check(await request('GET', rec.statusUrl!, headers(apiKey), undefined, NAME, 30_000));
    const data = (d.data ?? {}) as Record<string, unknown>;
    const state = String(data.state ?? '').toLowerCase();
    if (state === 'fail' || state === 'failed')
      return { state: 'failed', error: `${data.failCode ?? ''} ${data.failMsg ?? 'generation failed'}`.trim().slice(0, 400) };
    if (state !== 'success') return { state: 'running', status: state, position: data.progress };
    let res: Record<string, unknown> = {};
    try {
      res = typeof data.resultJson === 'string' ? JSON.parse(data.resultJson) : ((data.resultJson as Record<string, unknown>) ?? {});
    } catch {
      /* empty result */
    }
    const urls = (res.resultUrls as string[]) ?? (res.resultUrl ? [res.resultUrl as string] : []);
    const tracks = (Array.isArray(res.data) ? res.data : [])
      .filter((t: Record<string, unknown>) => t && t.audio_url)
      .map((t: Record<string, unknown>) => ({ url: t.audio_url as string, seconds: t.duration as number | undefined }));
    return { state: 'done', result: { urls, tracks } };
  },
  resultFile(_info, kind, res) {
    const r = res as { urls?: unknown[]; tracks?: { url: string; seconds?: number }[] };
    if (kind === 'music') {
      const t = r.tracks?.[0];
      if (!t) throw new VendorError(`${NAME}: the result has no audio`);
      return { url: t.url, seconds: t.seconds, contentType: null };
    }
    const urls = (r.urls ?? []).filter((u): u is string => typeof u === 'string');
    if (kind === 'video') return videoFile(urls[0], NAME);
    return firstImage(
      urls.map((url) => ({ url })),
      NAME,
    );
  },
};
