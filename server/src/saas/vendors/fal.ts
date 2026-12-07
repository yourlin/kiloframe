// fal.ai queue API: POST queue.fal.run/<model> -> request_id / status_url / response_url; GET status_url
// (IN_QUEUE / IN_PROGRESS / COMPLETED), then GET response_url for the result. Auth: "Authorization: Key <api key>".
// Image: prompt / image_size / output_format, references via editEndpoint + image_urls. Video by dialect: seedance
// (reference-to-video, image_urls) or kling-omni (image-to-video, first reference = first frame). Music: ElevenLabs
// (prompt / music_length_ms / force_instrumental).
import {
  VendorError,
  firstImage,
  imageSize,
  request,
  videoRatio,
  videoResolution,
  videoSeconds,
  type CatalogEntry,
  type GenAsk,
  type Vendor,
} from './common.ts';

const QUEUE = 'https://queue.fal.run';
const NAME = 'fal.ai';
const headers = (k: string) => ({ Authorization: `Key ${k}` });

export const fal: Vendor = {
  name: NAME,
  build(info: CatalogEntry, ask: GenAsk) {
    const params = { ...(info.params ?? {}) };
    const refs = ask.refUrls;
    const endpoint = refs.length && info.editEndpoint ? info.editEndpoint : info.endpoint;
    if (ask.kind === 'image') {
      const body: Record<string, unknown> = {
        prompt: ask.prompt,
        output_format: info.format ?? 'png',
        image_size: imageSize(ask.ratio ?? '16:9', info.resolution ?? '2K'),
        ...params,
      };
      if (refs.length) body.image_urls = refs.slice(0, info.maxRefs ?? 6);
      return { endpoint, body };
    }
    if (ask.kind === 'music') {
      const r = info.seconds ?? { min: 3, max: 300, default: 60 };
      const s = Math.min(r.max, Math.max(r.min, ask.seconds ?? r.default));
      const lyrics = (ask.lyrics ?? '').trim();
      const prompt = lyrics ? `${ask.style ?? ''}\n\nLyrics:\n${lyrics}` : (ask.style ?? ask.prompt);
      return {
        endpoint,
        body: { ...params, prompt: prompt.slice(0, 4000), music_length_ms: Math.round(s * 1000), force_instrumental: !lyrics },
      };
    }
    // Sound comes from the studio's own mix: clips are generated without audio
    const body: Record<string, unknown> = {
      prompt: ask.prompt.slice(0, 3000),
      duration: String(videoSeconds(info, ask.seconds)),
      generate_audio: false,
      ...params,
    };
    if (info.dialect === 'kling-omni' && refs.length) {
      body.image_url = refs[0];
      return { endpoint, body };
    }
    body.aspect_ratio = videoRatio(info, ask.ratio);
    if (info.resolutions) body.resolution = videoResolution(info, ask.resolution);
    if (refs.length) body.image_urls = refs.slice(0, info.maxRefs ?? 9);
    return { endpoint, body };
  },
  async submit(_info, endpoint, body, apiKey) {
    const d = await request('POST', `${QUEUE}/${endpoint}`, headers(apiKey), body, NAME);
    const rid = d.request_id as string | undefined;
    if (!rid) throw new VendorError(`${NAME} returned no request id: ${JSON.stringify(d).slice(0, 200)}`);
    const b = `${QUEUE}/${endpoint.split('/').slice(0, 2).join('/')}/requests/${rid}`;
    return { requestId: rid, statusUrl: (d.status_url as string) || `${b}/status`, responseUrl: (d.response_url as string) || b };
  },
  async poll(_info, rec, apiKey) {
    const st = await request('GET', rec.statusUrl!, headers(apiKey), undefined, NAME, 30_000);
    const status = String(st.status ?? '');
    if (status !== 'COMPLETED') return { state: 'running', status, position: st.queue_position };
    try {
      return { state: 'done', result: await request('GET', rec.responseUrl!, headers(apiKey), undefined, NAME) };
    } catch (e) {
      // 4xx on the result: this generation itself failed (reference not reachable, prompt blocked, ...)
      if (e instanceof VendorError && !e.transient) return { state: 'failed', error: e.message.slice(0, 400) };
      throw e;
    }
  },
  resultFile(_info, kind, res) {
    const r = res as Record<string, unknown>;
    if (kind === 'image') return firstImage((r.images as unknown[]) ?? [], NAME);
    const v = r[kind === 'music' ? 'audio' : 'video'] as { url?: string; content_type?: string } | string | undefined;
    const url = typeof v === 'string' ? v : v?.url;
    if (!url) throw new VendorError(`${NAME}: the result has no ${kind === 'music' ? 'audio' : 'video'}`);
    return { url, contentType: typeof v === 'object' ? v.content_type : null };
  },
};
