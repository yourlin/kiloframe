// Third-party generation services (ported from Slate backend/lambdas/gen/vendors, Apache-2.0). One module per vendor with
// the same shape: build -> submit -> poll -> resultFile. Each uses one Bearer-style API key; regional / proxy endpoints come
// from the key's base URL.

export type GenKind = 'image' | 'video' | 'music';

export interface CatalogEntry {
  kind: GenKind;
  label: string;
  provider: VendorName;
  vendor: string;
  endpoint: string;
  editEndpoint?: string;
  modelName?: string;
  dialect?: string;
  resolution?: string;
  resolutions?: string[];
  ratios?: string[];
  format?: string;
  maxRefs?: number;
  sizeField?: string;
  size?: string;
  refField?: string;
  seconds?: { min: number; max: number; default: number };
  params?: Record<string, unknown>;
  price: { unit: 'image' | 'clip' | 'second' | 'minute'; usd: number; note?: string };
  notes?: string;
  pollEvery?: number;
  timeout?: number;
}

export type VendorName = 'fal' | 'kie' | 'kling' | 'byteplus';

/** What the node asks for, in vendor-neutral terms */
export interface GenAsk {
  kind: GenKind;
  prompt: string;
  ratio?: string;
  seconds?: number;
  /** Video resolution wanted (480p / 720p / 1080p); the model's default when it doesn't offer it */
  resolution?: string;
  /** Publicly fetchable (short-lived) reference URLs; for video the first one is the first frame */
  refUrls: string[];
  /** Music: style tags and lyrics (empty lyrics = instrumental) */
  style?: string;
  lyrics?: string;
}

/** Async job handle (persisted so a restart can resume polling) or a synchronous result */
export interface Submitted {
  requestId?: string;
  statusUrl?: string;
  responseUrl?: string;
  done?: unknown;
  error?: string;
}

export type PollResult =
  { state: 'running'; status?: string; position?: unknown } | { state: 'done'; result: unknown } | { state: 'failed'; error: string };

export interface ResultFile {
  url: string;
  width?: number;
  height?: number;
  seconds?: number;
  contentType?: string | null;
}

export interface Vendor {
  name: string;
  build(info: CatalogEntry, ask: GenAsk): { endpoint: string; body: Record<string, unknown> };
  submit(info: CatalogEntry, endpoint: string, body: Record<string, unknown>, apiKey: string, baseUrl: string): Promise<Submitted>;
  poll(info: CatalogEntry, rec: Submitted, apiKey: string): Promise<PollResult>;
  resultFile(info: CatalogEntry, kind: GenKind, res: unknown): ResultFile;
}

/** verdict = what happened to the key: invalid (rejected), exhausted (out of credit), cooldown (rate limited) */
export class VendorError extends Error {
  constructor(
    message: string,
    public verdict: 'invalid' | 'exhausted' | 'cooldown' | null = null,
    public transient = false,
  ) {
    super(message);
  }
}

export const RATIOS: Record<string, [number, number]> = {
  '16:9': [16, 9],
  '9:16': [9, 16],
  '1:1': [1, 1],
  '4:3': [4, 3],
  '3:4': [3, 4],
  '4:5': [4, 5],
  '21:9': [21, 9],
  '3:2': [3, 2],
  '2:3': [2, 3],
};
const LONG_SIDE: Record<string, number> = { '0.5K': 512, '1K': 1024, '2K': 2048 };
const AREA: Record<string, number> = { '0.5K': 512 * 512, '1K': 1024 * 1024, '2K': 2048 * 2048 };

/** Nearest supported ratio for a width x height */
export function nearestRatio(width: number, height: number, allowed = Object.keys(RATIOS)) {
  const r = width / height;
  return allowed.reduce((best, k) => {
    const [a, b] = RATIOS[k] ?? [1, 1];
    const [c, d] = RATIOS[best] ?? [1, 1];
    return Math.abs(Math.log(a / b / r)) < Math.abs(Math.log(c / d / r)) ? k : best;
  }, allowed[0]);
}

/** Long side by tier (1K = 1024, 2K = 2048), short side by ratio, multiples of 16 (fal image_size) */
export function imageSize(ratio: string, tier: string) {
  const [a, b] = RATIOS[ratio] ?? [16, 9];
  const long = LONG_SIDE[tier] ?? 1024;
  const [w, h] = a >= b ? [long, (long * b) / a] : [(long * a) / b, long];
  return { width: Math.round(w / 16) * 16, height: Math.round(h / 16) * 16 };
}

/** Area by tier (1K ≈ 1 MP, 2K ≈ 4.2 MP) split by ratio, multiples of 16 (ModelArk prices by pixels and has a minimum area) */
export function areaSize(ratio: string, tier: string) {
  const [a, b] = RATIOS[ratio] ?? [16, 9];
  const area = AREA[tier] ?? AREA['1K'];
  const w = Math.sqrt((area * a) / b);
  return { width: Math.round(w / 16) * 16, height: Math.round(area / w / 16) * 16 };
}

export const baseUrl = (url: string, d: string) => url.trim().replace(/\/+$/, '') || d;

/** Clip length: whole seconds within the entry's min..max (default when not asked) */
export function videoSeconds(info: CatalogEntry, seconds?: number) {
  const r = info.seconds ?? { min: 5, max: 5, default: 5 };
  const s = seconds ?? r.default;
  return Math.round(Math.min(r.max, Math.max(r.min, s)));
}

export function videoRatio(info: CatalogEntry, ratio?: string) {
  const allowed = info.ratios ?? ['16:9', '9:16', '1:1'];
  return ratio && allowed.includes(ratio) ? ratio : allowed[0];
}

export function videoResolution(info: CatalogEntry, want?: string) {
  const list = info.resolutions ?? [];
  if (want && list.some((r) => r.toLowerCase() === want.toLowerCase())) return list.find((r) => r.toLowerCase() === want.toLowerCase())!;
  return info.resolution ?? list[0] ?? '720p';
}

export function videoFile(url: unknown, vendor: string): ResultFile {
  if (!url || typeof url !== 'string') throw new VendorError(`${vendor}: the result has no video`);
  return { url, contentType: null };
}

export function firstImage(images: unknown[], vendor: string): ResultFile {
  const im = images[0] as { url?: string; width?: number; height?: number; content_type?: string } | undefined;
  if (!im?.url) throw new VendorError(`${vendor}: the result has no image`);
  return { url: im.url, width: im.width, height: im.height, contentType: im.content_type };
}

function detail(text: string) {
  try {
    const d = JSON.parse(text);
    if (Array.isArray(d.detail))
      return d.detail
        .map((x: { loc?: unknown[]; msg?: string }) => `${(x.loc ?? []).join('/')}: ${x.msg}`)
        .join('; ')
        .slice(0, 400);
    if (d.error && typeof d.error === 'object') return String(d.error.message ?? JSON.stringify(d.error)).slice(0, 400);
    return String(d.detail ?? d.msg ?? d.message ?? text).slice(0, 400);
  } catch {
    return text.slice(0, 400);
  }
}

/** JSON request. Generic key verdicts by HTTP status (401 rejected, 402 out of credit, 403 by body, 429 rate limit, 5xx transient) */
export async function request(
  method: 'GET' | 'POST',
  url: string,
  headers: Record<string, string>,
  body: unknown,
  vendor: string,
  timeoutMs = 60_000,
): Promise<Record<string, unknown>> {
  let r: Response;
  try {
    r = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'kiloframe-gen/1', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new VendorError(`Cannot reach ${vendor}: ${(e as Error).message}`, null, true);
  }
  const text = (await r.text()).slice(0, 200_000);
  if (!r.ok) {
    const snippet = text.slice(0, 600);
    const low = snippet.toLowerCase();
    if (r.status === 401) throw new VendorError(`${vendor} rejected the API key (401): ${snippet}`, 'invalid');
    if (r.status === 402) throw new VendorError(`${vendor} returned 402 (insufficient balance): ${snippet}`, 'exhausted');
    if (r.status === 403)
      throw new VendorError(
        `${vendor} returned 403: ${snippet}`,
        /balance|locked|exhausted|overdue|quota|insufficient/.test(low) ? 'exhausted' : 'invalid',
      );
    if (r.status === 429) throw new VendorError(`${vendor} rate limited (429): ${snippet}`, 'cooldown', true);
    if (r.status >= 500) throw new VendorError(`${vendor} service error (${r.status}): ${snippet}`, null, true);
    throw new VendorError(`${vendor} returned ${r.status}: ${detail(snippet)}`);
  }
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new VendorError(`${vendor} did not return JSON`, null, true);
  }
}
