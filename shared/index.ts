// Shared types and the workflow node registry (used by both server and web).
// Three modules: image, video, music. Models come from the built-in catalog (permissively licensed open models) and the local model config (config/models.local.yaml).

/** Bilingual text */
const L = (zh: string, en: string) => ({ zh, en });

export type ModuleKind = 'music' | 'video' | 'image';
export type Cot = 'full' | 'melody' | 'off';
export type AudioFormat = 'flac' | 'wav' | 'mp3';
export type TaskStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
export type NodeRunStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped' | 'cancelled';

/** State of a human-review (human-in-the-loop) node, stored in the node run state */
export interface ReviewState {
  status: 'waiting' | 'approved' | 'rejected' | 'expired';
  instructions?: string;
  allowEdit?: boolean;
  /** Content under review: upstream text or a media reference (MediaRef) */
  input?: unknown;
  /** Content released after review (text may have been edited) */
  output?: unknown;
  comment?: string;
  reviewer?: string;
  requestedAt?: number;
  decidedAt?: number;
  deadline?: number | null;
}
/** Execution backend: SageMaker asynchronous inference in the cloud, or mock (offline demo). */
export type ProviderKind = 'sagemaker' | 'mock';

export const MODULES: { id: ModuleKind; model: string; title: { zh: string; en: string }; prefix: string; color: string }[] = [
  { id: 'image', model: 'image', title: { zh: '图像', en: 'Image' }, prefix: 'image', color: '#2F6F62' },
  { id: 'video', model: 'video', title: { zh: '视频', en: 'Video' }, prefix: 'video', color: '#2C4A8A' },
  { id: 'music', model: 'music', title: { zh: '音乐', en: 'Music' }, prefix: 'music', color: '#D9432B' },
];
/** Per-module S3 prefix / module segment of endpoint names: the first is used for new deployments, the rest are legacy names (still recognised) */
// The second entries are S3 prefixes / endpoint-name segments written by earlier versions of the studio (still read).
export const MODULE_PREFIXES: Record<ModuleKind, string[]> = { image: ['image'], video: ['video', 'h3'], music: ['music', 'yue2'] };
/** Endpoint names created by the studio: <kiloframe|muse>-<module segment>-YYYYMMDD-HHMMSS */
export const STUDIO_ENDPOINT_RE = /^(?:kiloframe|muse)-(image|video|music|h3|yue2)-\d{8}-\d{6}$/;
export function moduleOfPrefix(p: string): ModuleKind | null {
  return (Object.keys(MODULE_PREFIXES) as ModuleKind[]).find((m) => MODULE_PREFIXES[m].includes(p)) ?? null;
}
export function moduleOfEndpoint(name: string): ModuleKind | null {
  const m = STUDIO_ENDPOINT_RE.exec(name);
  return m ? moduleOfPrefix(m[1]) : null;
}

// ---------------- Music ----------------
export interface Sampling {
  temperature?: number;
  top_p?: number;
  top_k?: number;
  repetition_penalty?: number;
  penalty_window?: number;
  min_tokens?: number;
  max_tokens?: number;
}
/** Default sampling parameters for song generation (used by some music models) */
export const DEFAULT_ABC_SAMPLING: Required<Sampling> = {
  temperature: 0.7,
  top_p: 0.9,
  top_k: 30,
  repetition_penalty: 1.005,
  penalty_window: 100,
  min_tokens: 32,
  max_tokens: 4096,
};
export const DEFAULT_SEMANTIC_SAMPLING: Required<Sampling> = {
  temperature: 1.0,
  top_p: 0.95,
  top_k: 100,
  repetition_penalty: 1.2,
  penalty_window: 50,
  min_tokens: 200,
  max_tokens: 9000,
};

export interface MusicRequest {
  /** Style tags (comma-separated); ACE-Step uses them as caption / tags */
  style: string;
  lyrics: string;
  /** cot / abc / cfg_scale / *_sampling / mode=plan below are only supported by some music models (runtimes with score planning); other runtimes ignore them and return a warning */
  cot: Cot;
  seed: number;
  /** Target duration in seconds; when omitted the model decides (some estimate it from the lyrics) */
  duration_seconds?: number | null;
  abc?: string | null;
  cfg_scale?: number | null;
  abc_sampling?: Sampling | null;
  semantic_sampling?: Sampling | null;
  output_format?: AudioFormat;
  mode?: 'generate' | 'plan';
}
/** @deprecated Alias kept for compatibility */
export type GenerationRequest = MusicRequest;

// ---------------- Video ----------------
export type VideoTask = 'auto' | 't2va' | 'fl2va' | 'ref2va';
export interface VideoCondition {
  type: 'image' | 'video' | 'audio';
  uri: string;
  role: 'keyframe' | 'reference';
  frame_index?: number;
}
export interface VideoRequest {
  task: VideoTask;
  prompt: string;
  conditions: VideoCondition[];
  target: { short_edge: number; aspect_ratio: string; duration_seconds: number };
  seed: number;
}
export const VIDEO_ASPECTS = ['auto', '16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9'];

/** Aspect-ratio presets for the visual picker: standard landscape / portrait plus common platforms */
export const FRAME_PRESETS: { ratio: string; name: { zh: string; en: string }; platforms: { zh: string; en: string } }[] = [
  { ratio: '16:9', name: L('横屏', 'Landscape'), platforms: L('B站 · YouTube · 西瓜 · 电视', 'YouTube · TV') },
  { ratio: '9:16', name: L('竖屏', 'Vertical'), platforms: L('抖音 · 快手 · 视频号 · TikTok · Reels', 'TikTok · Reels · Shorts') },
  { ratio: '1:1', name: L('方形', 'Square'), platforms: L('朋友圈 · Instagram · 头像', 'Instagram · avatars') },
  { ratio: '3:4', name: L('竖版', 'Portrait'), platforms: L('小红书 · 淘宝主图', 'Xiaohongshu · product') },
  { ratio: '4:5', name: L('竖图', 'Portrait'), platforms: L('Instagram 竖图', 'Instagram portrait') },
  { ratio: '4:3', name: L('经典', 'Classic'), platforms: L('PPT · 平板 · 老电视', 'Slides · tablets') },
  { ratio: '2:3', name: L('海报', 'Poster'), platforms: L('海报 · 书封 · Pinterest', 'Posters · Pinterest') },
  { ratio: '3:2', name: L('摄影', 'Photo'), platforms: L('相机原生 · 博客头图', 'Camera · blog headers') },
  { ratio: '21:9', name: L('电影', 'Cinema'), platforms: L('宽银幕 · 带鱼屏 · Banner', 'Cinemascope · banners') },
];

/** Video resolutions (short edge); what a model supports natively is given by its maxShortEdge */
export const VIDEO_RESOLUTIONS = [
  { shortEdge: 480, name: L('标清 480p', 'SD 480p'), note: L('所有视频模型都支持，最快', 'Every video model, fastest') },
  { shortEdge: 720, name: L('高清 720p', 'HD 720p'), note: L('需要模型支持、机型内存 ≥ 128GB', 'Model support and ≥128 GB host memory') },
];
/** The aspect ratio closest to w×h (Extend keeps the previous clip's aspect ratio) */
export function nearestAspect(w: number, h: number, keys: string[]): string {
  if (!w || !h) return keys[0] ?? '16:9';
  const r = Math.log(w / h);
  let best = keys[0] ?? '16:9',
    d = Infinity;
  for (const k of keys) {
    const [a, b] = IMAGE_ASPECTS[k] ?? [16, 9];
    const x = Math.abs(Math.log(a / b) - r);
    if (x < d) [best, d] = [k, x];
  }
  return best;
}
/** Video size from aspect ratio and short edge (multiples of 32, matching the video runtime) */
export function videoSize(aspect: string, shortEdge: number): [number, number] {
  const [a, b] = IMAGE_ASPECTS[aspect === 'auto' ? '16:9' : aspect] ?? [16, 9];
  const r32 = (x: number) => Math.max(32, Math.round(x / 32) * 32);
  return a >= b ? [r32((shortEdge * a) / b), r32(shortEdge)] : [r32(shortEdge), r32((shortEdge * b) / a)];
}

// ---------------- Multiple endpoints: capability profiles and task routing ----------------
/** Capabilities an endpoint can provide */
export type Capability = 'generate' | 'upscale' | 'lipsync' | 'tts' | 'asr' | 'cutout' | 'separate' | 'wan' | 'avatar' | 'score';
/** Capabilities with inference code in a runtime image; custom profiles can only pick from these (the tag comes from the image, not the model) */
export const CAPABILITIES: Capability[] = ['generate', 'upscale', 'lipsync', 'tts', 'asr', 'cutout', 'separate', 'wan', 'avatar', 'score'];
/** Capability profile: which image to deploy and which capabilities it provides (a module can have several endpoints with different profiles) */
export interface EndpointProfile {
  id: string;
  module: ModuleKind;
  title: { zh: string; en: string };
  note: { zh: string; en: string };
  capabilities: Capability[];
  /** Whether it can be deployed yet (unimplemented profiles are shown but not selectable) */
  available: boolean;
  /** Model families this profile can deploy; when omitted: built-in rules for video, unrestricted for other modules */
  families?: string[];
  /** Runtime image to use; inferred from the model variant when omitted (deployPlan) */
  flavor?: ImageFlavor;
  source?: 'builtin' | 'local';
}
export const ENDPOINT_PROFILES: EndpointProfile[] = [
  {
    id: 'image',
    module: 'image',
    title: L('图像 · 生成 + 超分 + 抠图', 'Image · generate + upscale + cutout'),
    note: L('生图、图像编辑与图片 / 视频超分', 'Image generation, editing and image / video upscaling'),
    capabilities: ['generate', 'upscale', 'cutout'],
    available: true,
  },
  {
    id: 'video-wan',
    module: 'video',
    title: L('视频 · Wan2.2（中文最强 · Apache-2.0）', 'Video · Wan2.2 (best Chinese · Apache-2.0)'),
    note: L(
      'Wan2.2 A14B 文生视频 / 图生视频（GGUF Q8，单卡 32GB + 内存卸载，480p / 720p，16fps，单段 ≤5 秒，没有原生声音）；同一台实例还带超分、对口型、配音、字幕、人声分离。' +
        '中文提示词理解在开源模型里最好，许可证 Apache-2.0 可商用',
      'Wan2.2 A14B text / image → video (GGUF Q8, 32 GB + CPU offload, 480p / 720p, 16 fps, ≤5 s per clip, no native audio); the same instance also upscales, lip-syncs, speaks, transcribes and separates. ' +
        'Best Chinese prompt understanding among open models; Apache-2.0, commercial use allowed',
    ),
    capabilities: ['wan', 'upscale', 'lipsync', 'tts', 'asr', 'separate'],
    available: true,
    families: ['wan'],
    flavor: 'video-plus',
  },
  {
    id: 'video-avatar',
    module: 'video',
    title: L('视频 · 数字人（InfiniteTalk）', 'Video · digital human (InfiniteTalk)'),
    note: L(
      '一张人像 + 一段语音 / 歌声 → 会说话、会唱歌的视频（头部和上身自然动作，支持长音频）。InfiniteTalk（Apache-2.0）HDTF 口型同步 Sync-C 9.18，可商用开源模型中最高；中文音频编码器。需要 96GB 显存（ml.g7e），权重约 93 GB',
      'Portrait + speech / vocals → talking or singing video with natural head and upper-body motion, long audio. InfiniteTalk (Apache-2.0), HDTF Sync-C 9.18 — best among permissive open models; Chinese audio encoder. Needs 96 GB (ml.g7e), ~93 GB of weights',
    ),
    capabilities: ['avatar'],
    available: true,
    families: ['infinitetalk'],
    flavor: 'avatar',
  },
  {
    id: 'music',
    module: 'music',
    title: L('音乐 · 歌曲生成', 'Music · song generation'),
    note: L(
      '歌词 + 曲风标签 → 带人声的完整歌曲（ACE-Step 1.5，MIT，支持中文歌词，单曲最长 10 分钟）',
      'Lyrics + style tags → full song with vocals (ACE-Step 1.5, MIT, Chinese lyrics, up to 10 minutes)',
    ),
    capabilities: ['generate'],
    available: true,
    // No image here: built-in variants use the music image; variants from the local config set deploy.flavor (a profile flavor would override them)
    families: ['ace-step'],
  },
];
export const profilesOf = (m: ModuleKind) => ENDPOINT_PROFILES.filter((p) => p.module === m);
export const defaultProfile = (m: ModuleKind) => profilesOf(m)[0].id;
/** A profile can only deploy the families it accepts; a profile without families accepts any model of its module */
export const profileAllowsVariant = (profile: string | undefined, v: { module: ModuleKind; family: string }) => {
  const p = ENDPOINT_PROFILES.find((x) => x.id === profile);
  if (p && p.module !== v.module) return false;
  return !p?.families || p.families.includes(v.family);
};
export const capsOf = (profile: string) => ENDPOINT_PROFILES.find((p) => p.id === profile)?.capabilities ?? ['generate'];
/**
 * Extra capabilities a variant's runtime provides beyond its profile (e.g. score planning in music runtimes with symbolic
 * planning); declared by the variant (`capabilities` in the local model config).
 */
export const variantCaps = (v: { capabilities?: Capability[]; runtime?: string } | undefined): Capability[] => v?.capabilities ?? [];
/** Capabilities recorded on the endpoint at deploy time: the profile's capabilities plus the variant runtime's extras */
export const deployCaps = (profile: string, v?: { capabilities?: Capability[]; runtime?: string }): Capability[] => [
  ...new Set([...capsOf(profile), ...variantCaps(v)]),
];

/** A deployed endpoint */
export interface EndpointEntry {
  endpointName: string;
  profile: string;
  variantId: string;
  instanceType: string;
  createdAt?: number;
  /** S3 prefix of this endpoint (inputs / progress / outputs live under it); older records without it use the module prefix */
  prefix?: string;
  /** Capabilities the image actually had at deploy time (if the profile grows later, older endpoints are still routed by what they had); defaults to the profile */
  capabilities?: Capability[];
  /** SageMaker instance pools in priority order (primary first) when fallbacks were selected at deploy time */
  instancePools?: string[];
}
/** Capabilities actually available on an endpoint */
export const entryCaps = (e: EndpointEntry): Capability[] => {
  const base = e.capabilities ?? capsOf(e.profile);
  // Endpoints deployed before the score capability existed: add the runtime extras from their model variant
  const extra = variantCaps(MODEL_VARIANTS.find((v) => v.id === e.variantId)).filter((c) => !base.includes(c));
  return extra.length ? [...base, ...extra] : base;
};

/** Cloud capabilities a node needs, in priority order (the first available one wins) */
export const NODE_CAPS: Record<string, { module: ModuleKind; cap: Capability }[]> = {
  'image.generate': [{ module: 'image', cap: 'generate' }],
  'image.upscale': [{ module: 'image', cap: 'upscale' }],
  // Generic video node: use whichever video generation capability exists (the payload is built for the endpoint it is routed to)
  'video.generate': [
    { module: 'video', cap: 'generate' },
    { module: 'video', cap: 'wan' },
  ],
  // Video upscaling prefers the video endpoint (same instance as generation) and falls back to the image endpoint
  'video.upscale': [
    { module: 'video', cap: 'upscale' },
    { module: 'image', cap: 'upscale' },
  ],
  'video.lipsync': [{ module: 'video', cap: 'lipsync' }],
  'video.extend': [
    { module: 'video', cap: 'generate' },
    { module: 'video', cap: 'wan' },
  ],
  'video.wan': [{ module: 'video', cap: 'wan' }],
  'video.avatar': [{ module: 'video', cap: 'avatar' }],
  'audio.separate': [{ module: 'video', cap: 'separate' }],
  'audio.tts': [{ module: 'video', cap: 'tts' }],
  'audio.transcribe': [{ module: 'video', cap: 'asr' }],
  'image.cutout': [{ module: 'image', cap: 'cutout' }],
  'image.outpaint': [{ module: 'image', cap: 'generate' }],
  'music.generate': [{ module: 'music', cap: 'generate' }],
  // Score planning is only provided by music runtimes with symbolic planning (their /ping reports score); ACE-Step has none
  'music.plan': [{ module: 'music', cap: 'score' }],
};

/**
 * Node context toolbar: with a node selected, create a connected downstream node in one click.
 * from = type of the upstream output port; to / toPort = new node type and the input port it connects to; params = initial params of the new node.
 */
export interface QuickAction {
  id: string;
  from: PortType;
  to: string;
  toPort: string;
  params?: Record<string, unknown>;
  /** Chinese variant of params (merged over params when the UI language is zh) */
  paramsZh?: Record<string, unknown>;
  label: { zh: string; en: string };
  icon: 'upscale' | 'lipsync' | 'frame-first' | 'frame-last' | 'extend' | 'trim' | 'video' | 'image' | 'grid' | 'edit';
}
export const QUICK_ACTIONS: QuickAction[] = [
  { id: 'v-upscale', from: 'video', to: 'video.upscale', toPort: 'video', label: L('超分', 'Upscale'), icon: 'upscale' },
  { id: 'v-lipsync', from: 'video', to: 'video.lipsync', toPort: 'video', label: L('对口型', 'Lip-sync'), icon: 'lipsync' },
  { id: 'v-extend', from: 'video', to: 'video.extend', toPort: 'video', label: L('续写', 'Extend'), icon: 'extend' },
  {
    id: 'v-first',
    from: 'video',
    to: 'video.frame',
    toPort: 'video',
    params: { at: 'first' },
    label: L('截首帧', 'First frame'),
    icon: 'frame-first',
  },
  {
    id: 'v-last',
    from: 'video',
    to: 'video.frame',
    toPort: 'video',
    params: { at: 'last' },
    label: L('截尾帧', 'Last frame'),
    icon: 'frame-last',
  },
  { id: 'v-trim', from: 'video', to: 'video.trim', toPort: 'video', label: L('截取片段', 'Trim'), icon: 'trim' },
  { id: 'v-compose', from: 'video', to: 'edit.compose', toPort: 'clip_1', label: L('做成片', 'Compose'), icon: 'video' },
  { id: 'i-upscale', from: 'image', to: 'image.upscale', toPort: 'image', label: L('超分', 'Upscale'), icon: 'upscale' },
  {
    id: 'i-first',
    from: 'image',
    to: 'video.generate',
    toPort: 'first_frame',
    params: { task: 'fl2va' },
    label: L('做首帧生视频', 'Animate (first frame)'),
    icon: 'video',
  },
  {
    id: 'i-ref',
    from: 'image',
    to: 'video.generate',
    toPort: 'ref_image',
    params: { task: 'ref2va' },
    label: L('做参考生视频', 'Video from reference'),
    icon: 'video',
  },
  { id: 'i-edit', from: 'image', to: 'image.generate', toPort: 'image', label: L('编辑这张图', 'Edit image'), icon: 'edit' },
  { id: 'i-grid', from: 'image', to: 'image.grid_split', toPort: 'image', label: L('宫格切分', 'Split grid'), icon: 'grid' },
  { id: 'i-cutout', from: 'image', to: 'image.cutout', toPort: 'image', label: L('抠图', 'Cut out'), icon: 'edit' },
  { id: 'i-outpaint', from: 'image', to: 'image.outpaint', toPort: 'image', label: L('扩图', 'Outpaint'), icon: 'image' },
  {
    id: 'i-erase',
    from: 'image',
    to: 'image.generate',
    toPort: 'image',
    params: {
      prompt:
        'Remove [the thing to erase] from the image, fill the area naturally with the surrounding background, and keep everything else exactly the same',
    },
    paramsZh: { prompt: '移除画面中的【要擦除的东西】，用周围的背景自然补全，其余内容保持完全不变' },
    label: L('擦除', 'Erase'),
    icon: 'edit',
  },
  { id: 'v-asr', from: 'video', to: 'audio.transcribe', toPort: 'video', label: L('识别字幕', 'Subtitles'), icon: 'trim' },
  { id: 'a-asr', from: 'audio', to: 'audio.transcribe', toPort: 'audio', label: L('识别字幕', 'Subtitles'), icon: 'trim' },
  { id: 'a-sep', from: 'audio', to: 'audio.separate', toPort: 'audio', label: L('人声分离', 'Separate'), icon: 'trim' },
  { id: 'i-wan', from: 'image', to: 'video.wan', toPort: 'first_frame', label: L('Wan 图生视频', 'Wan image → video'), icon: 'video' },
  { id: 'i-avatar', from: 'image', to: 'video.avatar', toPort: 'image', label: L('做数字人', 'Digital human'), icon: 'lipsync' },
  { id: 't-wan', from: 'text', to: 'video.wan', toPort: 'prompt', label: L('Wan 生视频', 'Wan video'), icon: 'video' },
  { id: 't-tts', from: 'text', to: 'audio.tts', toPort: 'text', label: L('配音', 'Speak'), icon: 'lipsync' },
  { id: 'a-lipsync', from: 'audio', to: 'video.lipsync', toPort: 'audio', label: L('给视频对口型', 'Lip-sync a video'), icon: 'lipsync' },
  { id: 't-image', from: 'text', to: 'image.generate', toPort: 'prompt', label: L('生图', 'Generate image'), icon: 'image' },
  { id: 't-video', from: 'text', to: 'video.generate', toPort: 'prompt', label: L('生视频', 'Generate video'), icon: 'video' },
];
/** Quick actions available for a node type (by output port type; media ports are skipped because their type is only known at runtime) */
export function quickActionsFor(nodeType: string): (QuickAction & { fromPort: string })[] {
  const spec = NODE_TYPE_MAP[nodeType];
  if (!spec) return [];
  const out: (QuickAction & { fromPort: string })[] = [];
  for (const a of QUICK_ACTIONS) {
    const port = spec.outputs.find((p) => p.type === a.from);
    if (port && NODE_TYPE_MAP[a.to]) out.push({ ...a, fromPort: port.id });
  }
  return out;
}

export interface RoutePlan {
  routes: Record<string, { module: ModuleKind; endpointName: string; cap: Capability }>;
  /** User-facing notes (e.g. the run is split across endpoints, or a capability is missing) */
  notes: string[];
}
/**
 * Route a whole run to endpoints: capabilities needed on the same module go to one endpoint where possible (a single cold start);
 * when several qualify, prefer one that is already running (warm), otherwise the cheapest.
 * `lang` selects the language of the user-facing notes (default English).
 */
export function planRoutes(
  graph: WorkflowGraph,
  endpoints: Partial<Record<ModuleKind, EndpointEntry[]>>,
  warm: Set<string>,
  priceOf: (instanceType: string) => number = () => 0,
  lang: 'zh' | 'en' = 'en',
): RoutePlan {
  const notes: string[] = [];
  const zh = lang === 'zh';
  const has = (m: ModuleKind, cap: Capability) => (endpoints[m] ?? []).some((e) => entryCaps(e).includes(cap));
  // First pick the module and capability for each node
  const picks: { nodeId: string; module: ModuleKind; cap: Capability; variant?: string }[] = [];
  for (const n of graph.nodes) {
    const opts = NODE_CAPS[n.type];
    if (!opts) continue;
    // Routed to another source (e.g. an external service): no endpoint needed
    if (typeof n.data?.params?.source === 'string' && n.data.params.source) continue;
    const o = opts.find((x) => has(x.module, x.cap)) ?? opts[0];
    // The node pins a model variant (several models deployed for one capability, e.g. built-in Wan Q8 and a local Wan Q4): only use endpoints running that variant
    const variant = typeof n.data?.params?.variant === 'string' && n.data.params.variant ? String(n.data.params.variant) : undefined;
    picks.push({ nodeId: n.id, module: o.module, cap: o.cap, variant });
    // Switching capability within a module (generic video node routed to Wan) is normal; only a cross-module fallback (video upscale on the image endpoint) gets a note
    if (opts.length > 1 && o !== opts[0] && o.module !== opts[0].module)
      notes.push(
        zh
          ? `${n.id}：没有带「${opts[0].cap}」的${opts[0].module} Endpoint，改用 ${o.module} Endpoint`
          : `${n.id}: no ${opts[0].module} endpoint with "${opts[0].cap}", using the ${o.module} endpoint instead`,
      );
  }
  const rank = (a: EndpointEntry, b: EndpointEntry) =>
    Number(warm.has(b.endpointName)) - Number(warm.has(a.endpointName)) || priceOf(a.instanceType) - priceOf(b.instanceType);
  const routes: RoutePlan['routes'] = {};
  for (const m of [...new Set(picks.map((p) => p.module))]) {
    const list = [...(endpoints[m] ?? [])];
    // Nodes that pin a variant are routed individually
    for (const p of picks.filter((x) => x.module === m && x.variant)) {
      const e = list.filter((x) => x.variantId === p.variant && entryCaps(x).includes(p.cap)).sort(rank)[0];
      if (e) routes[p.nodeId] = { module: m, endpointName: e.endpointName, cap: p.cap };
      else
        notes.push(
          zh
            ? `${p.nodeId}：没有部署模型版本「${p.variant}」并提供「${p.cap}」能力的 Endpoint`
            : `${p.nodeId}: no endpoint runs model variant "${p.variant}" with the "${p.cap}" capability`,
        );
    }
    const mine = picks.filter((p) => p.module === m && !p.variant);
    if (!mine.length) continue;
    const need = [...new Set(mine.map((p) => p.cap))];
    const full = list.filter((e) => need.every((c) => entryCaps(e).includes(c))).sort(rank);
    if (full.length) {
      for (const p of mine) routes[p.nodeId] = { module: m, endpointName: full[0].endpointName, cap: p.cap };
      continue;
    }
    // No endpoint has every capability: route node by node (costs an extra cold start)
    if (need.length > 1)
      notes.push(
        zh
          ? `${m} 模块没有同时具备 ${need.join(' + ')} 的 Endpoint，任务会分到多个 Endpoint 执行`
          : `No ${m} endpoint has ${need.join(' + ')} together; the run will be split across several endpoints`,
      );
    for (const p of mine) {
      const e = list.filter((x) => entryCaps(x).includes(p.cap)).sort(rank)[0];
      if (e) routes[p.nodeId] = { module: m, endpointName: e.endpointName, cap: p.cap };
      else
        notes.push(
          zh
            ? `${p.nodeId}：${m} 模块没有提供「${p.cap}」能力的 Endpoint`
            : `${p.nodeId}: no ${m} endpoint provides the "${p.cap}" capability`,
        );
    }
  }
  return { routes, notes };
}

// ---------------- Work feedback (thumbs-down reasons → improve the generation skills) ----------------
export type FeedbackSkill = 'image' | 'video' | 'lyrics' | 'style';
export interface FeedbackReason {
  id: string;
  label: { zh: string; en: string };
  /** Improvement instruction for the matching skill (image prompt / video director / lyricist / music style); without one the reason is only counted (e.g. image or audio quality) */
  guide?: string;
  /** Chinese version of `guide` for the feedback panel (prompts to the agent use the English `guide`) */
  guideZh?: string;
  skill?: FeedbackSkill;
}
export const FEEDBACK_REASONS: Record<ModuleKind, FeedbackReason[]> = {
  image: [
    {
      id: 'off_prompt',
      label: L('不符合描述', 'Off prompt'),
      skill: 'image',
      guide: 'Cover every subject, count, action and setting from the user description; do not drop or invent major elements',
      guideZh: '逐项覆盖用户描述里的主体、数量、动作和场景，不要遗漏或擅自添加主要元素',
    },
    {
      id: 'text_wrong',
      label: L('文字错误', 'Wrong text'),
      skill: 'image',
      guide: 'When the image needs text, quote the exact wording and state its position, font style and size; keep the text short',
      guideZh: '画面需要文字时，用引号写出完整原文，说明文字的位置、字体风格和大小，文字尽量短',
    },
    {
      id: 'anatomy',
      label: L('人物 / 手部畸形', 'Bad anatomy'),
      skill: 'image',
      guide:
        'For people, state the pose and what the hands do (e.g. hands in pockets, holding an object); avoid intertwined fingers and overlapping limbs',
      guideZh: '有人物时写明姿势和手部动作（如双手插兜、手持物体），避免复杂的手指交缠和多人肢体重叠',
    },
    {
      id: 'composition',
      label: L('构图不好', 'Composition'),
      skill: 'image',
      guide:
        'State the shot size (close-up / medium / wide), where the subject sits in the frame and the viewpoint; leave sensible negative space',
      guideZh: '明确写出景别（特写/中景/全景）、主体在画面中的位置和视角，留出合理的负空间',
    },
    {
      id: 'style_off',
      label: L('风格不对', 'Wrong style'),
      skill: 'image',
      guide:
        'Use concrete, visual style words (medium, era, photographic or painting school, texture) instead of vague words like "beautiful" or "premium"',
      guideZh: '用具体、可视化的风格词（媒介、年代、摄影或绘画流派、参考质感）代替笼统的“好看”“高级”',
    },
    {
      id: 'color',
      label: L('色彩 / 光线不佳', 'Colour / light'),
      skill: 'image',
      guide: 'State the key light direction, the light type (e.g. soft side light, neon backlight) and 2–3 main colours',
      guideZh: '写清主光方向、光线类型（如柔和侧光、霓虹逆光）和 2–3 个主色调',
    },
    { id: 'blurry', label: L('画质模糊 / 噪点', 'Blurry / noisy') },
    {
      id: 'inappropriate',
      label: L('内容不当', 'Inappropriate'),
      skill: 'image',
      guide: 'Avoid sensitive content such as violence, nudity, real celebrities and brand logos',
      guideZh: '避免暴力、裸露、真实名人与品牌标识等敏感内容',
    },
    { id: 'other', label: L('其他', 'Other') },
  ],
  video: [
    {
      id: 'off_prompt',
      label: L('不符合描述', 'Off prompt'),
      skill: 'video',
      guide: 'Cover every subject, action and setting from the user idea; do not drop or invent major elements',
    },
    {
      id: 'motion',
      label: L('动作不自然 / 变形', 'Unnatural motion'),
      skill: 'video',
      guide: 'Describe one clear, physically plausible action per shot with its pace; avoid many simultaneous movements',
    },
    {
      id: 'flicker',
      label: L('画面闪烁 / 不连贯', 'Flicker / jumps'),
      skill: 'video',
      guide: 'Keep subject appearance, wardrobe and lighting consistent across shots; prefer fewer shots with smooth transitions',
    },
    {
      id: 'character',
      label: L('人物崩坏 / 不一致', 'Character drift'),
      skill: 'video',
      guide: 'Give each character a fixed, specific description (face, hair, clothing) and repeat it identically in every shot',
    },
    {
      id: 'camera',
      label: L('镜头运动不对', 'Wrong camera'),
      skill: 'video',
      guide: 'State camera movement explicitly per shot (static, slow push-in, pan left …) and keep it simple',
    },
    {
      id: 'audio',
      label: L('声音 / 音画不同步', 'Audio / sync'),
      skill: 'video',
      guide: 'Specify the soundscape and timing of sound events; keep dialogue or sung lines short enough for the duration',
    },
    {
      id: 'pacing',
      label: L('节奏 / 时长不对', 'Pacing'),
      skill: 'video',
      guide: 'Distribute shots evenly across the target duration and make every timestamp fit inside it',
    },
    { id: 'low_res', label: L('画质低', 'Low quality') },
    { id: 'other', label: L('其他', 'Other') },
  ],
  music: [
    {
      id: 'style_off',
      label: L('风格不对', 'Wrong genre'),
      skill: 'style',
      guide: 'Lead the style prompt with the 1–2 core genres, then vocals, lead instruments, mood and tempo; avoid conflicting genres',
      guideZh: '风格提示里先写最核心的 1–2 个流派，再写人声、主奏乐器、情绪和速度，避免互相冲突的流派',
    },
    {
      id: 'vocal',
      label: L('人声不清 / 走调', 'Vocals'),
      skill: 'style',
      guide:
        'Describe the vocals explicitly (gender, timbre such as airy / warm / powerful, singing style) and trim overly dense accompaniment descriptions',
      guideZh: '明确人声描述（性别、音色如 airy / warm / powerful、演唱方式），并减少过于密集的伴奏描述',
    },
    {
      id: 'pronunciation',
      label: L('歌词发音 / 吐字错误', 'Pronunciation'),
      skill: 'lyrics',
      guide:
        'Use common words and short lines in the lyrics; avoid rare characters, piles of ambiguous-pronunciation characters and frequent language switching',
      guideZh: '歌词用常用字词、短句，避免生僻字、多音字堆叠和中英频繁切换',
    },
    {
      id: 'melody',
      label: L('旋律不好听', 'Melody'),
      skill: 'lyrics',
      guide:
        'Give the chorus repeated short lines with a consistent rhyme, and keep verse and chorus line lengths symmetrical so a memorable melody can form',
      guideZh: '副歌用重复的短句和统一的押韵，主歌与副歌字数对称，便于形成记忆点旋律',
    },
    {
      id: 'structure',
      label: L('结构不完整', 'Structure'),
      skill: 'lyrics',
      guide: 'Follow the section order strictly, 2–4 lines per section, the chorus at least twice, and end with [Outro]',
      guideZh: '严格按段落顺序输出，每段 2–4 行，副歌至少出现两次，结尾有 [Outro]',
    },
    {
      id: 'mood',
      label: L('情绪与歌词不符', 'Mood mismatch'),
      skill: 'style',
      guide: 'Mood words in the style prompt must match the lyric theme (e.g. sad lyrics → melancholic, slow)',
      guideZh: '风格提示中的情绪词要与歌词主题一致（如伤感歌词配 melancholic, slow）',
    },
    { id: 'audio_quality', label: L('音质差 / 杂音', 'Audio quality') },
    { id: 'other', label: L('其他', 'Other') },
  ],
};

// ---------------- Upscaling (Real-ESRGAN etc. on the image endpoint) ----------------
export interface UpscaleRequest {
  task: 'upscale';
  kind: 'image' | 'video';
  /** Model id (UPSCALE_MODELS); defaults per kind when omitted */
  model?: string;
  /** ×2 / ×4; mutually exclusive with target */
  scale?: 2 | 4;
  /** Target long edge in pixels (images up to 8192 = 8K, videos up to 3840 = 4K) */
  target?: number;
}

export interface UpscaleModel {
  id: string;
  kinds: ('image' | 'video')[];
  name: string;
  title: { zh: string; en: string };
  note: { zh: string; en: string };
  license: string;
  speed: 1 | 2 | 3; // 1 slow … 3 fast
  /** Per-kind long-edge cap tighter than the global one (SeedVR2; matches max_edge in upscale.py) */
  maxEdge?: { image?: number; video?: number };
}
/** Upscale model catalog (matches MODELS in sagemaker/image/upscale.py; Real-ESRGAN / SwinIR weights are baked into the
 * images, SeedVR2 weights are downloaded at pinned revisions on first start) */
export const UPSCALE_MODELS: UpscaleModel[] = [
  {
    id: 'realesrgan-x4plus',
    kinds: ['image', 'video'],
    name: 'Real-ESRGAN x4plus',
    title: L('通用 · 照片', 'General · photo'),
    note: L(
      '最常用，锐利、细节补充明显（推荐）；用于视频时为高质量逐帧（较慢）',
      'Most popular, sharp (recommended); slow high-quality mode for video',
    ),
    license: 'BSD-3-Clause',
    speed: 2,
  },
  {
    id: 'swinir-l-x4',
    kinds: ['image'],
    name: 'SwinIR-L Real-SR',
    title: L('写实 · 更自然', 'Realistic · natural'),
    note: L('Transformer 超分，纹理更自然、少「油画感」；速度最慢', 'Transformer SR, more natural textures; slowest'),
    license: 'Apache-2.0',
    speed: 1,
  },
  {
    id: 'realesrgan-anime6b',
    kinds: ['image'],
    name: 'Real-ESRGAN anime 6B',
    title: L('插画 · 动漫', 'Illustration · anime'),
    note: L('线条干净、色块平整，适合插画、海报、二次元', 'Clean lines and flat colours'),
    license: 'BSD-3-Clause',
    speed: 3,
  },
  {
    id: 'realesr-general-x4v3',
    kinds: ['image', 'video'],
    name: 'Real-ESRGAN general v3',
    title: L('快速 · 通用', 'Fast · general'),
    note: L('轻量模型，速度快、时序稳定（视频推荐）', 'Lightweight, fast and temporally stable (recommended for video)'),
    license: 'BSD-3-Clause',
    speed: 3,
  },
  {
    id: 'realesr-general-wdn-x4v3',
    kinds: ['video'],
    name: 'Real-ESRGAN general v3 (denoise)',
    title: L('快速 · 降噪', 'Fast · denoise'),
    note: L('带降噪，适合噪点、压缩痕迹明显的画面', 'With denoising, for noisy / compressed footage'),
    license: 'BSD-3-Clause',
    speed: 3,
  },
  {
    id: 'realesr-animevideov3',
    kinds: ['video'],
    name: 'Real-ESRGAN anime video v3',
    title: L('动画视频', 'Anime video'),
    note: L('针对动画优化，速度最快', 'Optimised for animation, fastest'),
    license: 'BSD-3-Clause',
    speed: 3,
  },
  {
    id: 'seedvr2-3b',
    kinds: ['image', 'video'],
    name: 'SeedVR2 3B',
    title: L('扩散修复 · 高清', 'Diffusion restore · sharp'),
    note: L(
      '单步扩散修复 + 超分，对模糊、压缩、低清素材提升最明显，时序一致；比 Real-ESRGAN 慢一个量级（图片长边 ≤ 4096，视频 ≤ 2560）',
      'One-step diffusion restoration + upscaling; biggest gain on soft / compressed / low-res sources, temporally consistent; ~10× slower than Real-ESRGAN (image ≤ 4096, video ≤ 2560 long edge)',
    ),
    license: 'Apache-2.0',
    speed: 1,
    maxEdge: { image: 4096, video: 2560 },
  },
  {
    id: 'seedvr2-7b',
    kinds: ['image', 'video'],
    name: 'SeedVR2 7B (FP8)',
    title: L('扩散修复 · 最强', 'Diffusion restore · best'),
    note: L(
      '7B 版本细节更丰富，速度最慢；首次使用会下载约 8 GB 权重（图片长边 ≤ 4096，视频 ≤ 1920）',
      '7B variant with richer detail, slowest; downloads ~8 GB of weights on first use (image ≤ 4096, video ≤ 1920 long edge)',
    ),
    license: 'Apache-2.0',
    speed: 1,
    maxEdge: { image: 4096, video: 1920 },
  },
];
/** Long-edge cap for an upscale: 8192 for images / 3840 for video, tightened by the model's own cap */
export function upscaleMaxEdge(kind: 'image' | 'video', model?: string): number {
  const cap = kind === 'video' ? 3840 : 8192;
  const own = UPSCALE_MODELS.find((m) => m.id === model)?.maxEdge?.[kind];
  return own ? Math.min(cap, own) : cap;
}
/** Upscale size options: ×2 / ×4, or a target long edge (images 2K/4K/8K, videos 1080p/2K/4K) */
export const UPSCALE_SIZES = {
  image: [
    { value: 'x2', label: L('×2', '×2') },
    { value: 'x4', label: L('×4', '×4') },
    { value: '2048', label: L('2K（长边 2048）', '2K (2048)') },
    { value: '3840', label: L('4K（长边 3840）', '4K (3840)') },
    { value: '7680', label: L('8K（长边 7680）', '8K (7680)') },
    { value: '8192', label: L('8K 方图（长边 8192）', '8K square (8192)') },
  ],
  video: [
    { value: 'x2', label: L('×2', '×2') },
    { value: '1920', label: L('1080p（长边 1920）', '1080p (1920)') },
    { value: '2560', label: L('2K（长边 2560）', '2K (2560)') },
    { value: '3840', label: L('4K（长边 3840）', '4K (3840)') },
  ],
};
/** 'x2' | 'x4' | '<px>' → request fields */
export function upscaleSizeOf(v: unknown): { scale?: 2 | 4; target?: number } {
  const s = String(v ?? 'x2');
  if (s === 'x4' || s === '4') return { scale: 4 };
  if (s === 'x2' || s === '2') return { scale: 2 };
  const n = Number(s);
  return Number.isFinite(n) && n >= 256 ? { target: Math.trunc(n) } : { scale: 2 };
}
export const isUpscale = (r: unknown): r is UpscaleRequest => !!r && typeof r === 'object' && (r as any).task === 'upscale';

// ---------------- Prompt presets / camera moves / virtual camera (they only insert text into prompts) ----------------
export interface PromptSnippet {
  id: string;
  group: string;
  label: { zh: string; en: string };
  /** Text inserted into the prompt (English) */
  text: string;
  /** Chinese version of text, for the zh UI */
  textZh?: string;
}
/** Image prompt presets */
export const PROMPT_PRESETS: PromptSnippet[] = [
  {
    id: 'turnaround',
    group: 'design',
    label: L('角色三视图', 'Character turnaround'),
    text: 'Character design sheet: front, side and back views of the same character side by side, full body, natural standing pose, plain white background, consistent proportions, clear clothing and hair details, no text',
    textZh: '角色设定图，同一角色的正面、侧面、背面三视图并排，全身，站姿自然，纯白背景，比例一致，服装与发型细节清晰，无文字',
  },
  {
    id: 'face-sheet',
    group: 'design',
    label: L('表情九宫格', 'Expression sheet'),
    text: 'Facial expression sheet of the same character in a 3×3 grid: happy, sad, surprised, angry, shy, thoughtful, determined, tired, laughing; same lighting and angle, plain background',
    textZh: '同一角色的面部表情九宫格：开心、难过、惊讶、生气、害羞、思考、坚定、疲惫、大笑，3×3 排列，相同光线与角度，纯色背景',
  },
  {
    id: 'scene-sheet',
    group: 'design',
    label: L('场景设定图', 'Scene concept'),
    text: 'Environment concept art, wide establishing shot, clearly showing the spatial layout and light direction, no people, film production design style',
    textZh: '场景设定图，广角全景，清晰交代空间结构与光源方向，无人物，电影美术概念图风格',
  },
  {
    id: 'product-sheet',
    group: 'design',
    label: L('产品设定图', 'Product sheet'),
    text: 'Product sheet: front, 45°, side and back views, plain white background, soft studio lighting, clear material details',
    textZh: '产品设定图：正面、45°、侧面、背面四个角度，纯白背景，柔和棚拍布光，材质细节清晰',
  },
  {
    id: 'multicam-9',
    group: 'story',
    label: L('多机位九宫格', '9-angle contact sheet'),
    text: 'Nine camera angles of the same scene at the same moment in a 3×3 grid: extreme wide, wide, medium, medium close-up, close-up, over-the-shoulder, high angle, low angle, side tracking; consistent characters, clothing and lighting, thin white lines between panels',
    textZh:
      '同一场景同一时刻的九个机位，3×3 宫格：远景、全景、中景、近景、特写、过肩、俯拍、仰拍、侧面跟拍；人物、服装、光线保持一致，每格之间细白线分隔',
  },
  {
    id: 'story-4',
    group: 'story',
    label: L('四宫格剧情推演', '4-panel story'),
    text: 'Four-panel storyboard in a 2×2 grid showing setup, development, climax and resolution in order, same character in the same outfit, cinematic framing, thin white lines between panels',
    textZh: '四宫格分镜，2×2 排列，按时间顺序表现起因、发展、高潮、结局，同一角色同一服装，电影画面感，每格之间细白线分隔',
  },
  {
    id: 'storyboard-6',
    group: 'story',
    label: L('六格故事板', '6-panel storyboard'),
    text: 'Six-panel film storyboard in a 2×3 grid, shot size moving from wide to close panel by panel, consistent characters and setting, thin white lines between panels',
    textZh: '六格电影故事板，2×3 排列，景别由远到近逐格推进，角色与场景保持一致，每格之间细白线分隔',
  },
  {
    id: 'cine-light',
    group: 'look',
    label: L('电影级光影', 'Cinematic lighting'),
    text: 'Cinematic lighting: side backlight outlining the subject, soft key light, detail kept in the shadows, subtle volumetric light, low saturation, teal shadows and warm highlights, shallow depth of field',
    textZh: '电影级布光：侧逆光勾勒轮廓，柔和主光，暗部保留细节，轻微体积光，低饱和、暗部偏青、高光偏暖，浅景深',
  },
  {
    id: 'portrait-skin',
    group: 'look',
    label: L('人像质感', 'Portrait texture'),
    text: 'Realistic skin texture with fine pores and peach fuzz, clear catchlights, soft window light, 85mm portrait lens, blurred background',
    textZh: '真实皮肤质感，可见细微毛孔与绒毛，眼神光清晰，柔和窗光，85mm 人像镜头，背景虚化',
  },
  {
    id: 'teal-orange',
    group: 'look',
    label: L('青橙色调', 'Teal & orange'),
    text: 'Teal and orange grade: teal-blue sky and shadows, warm orange skin tones and highlights, moderate contrast',
    textZh: '青橙色调：天空与暗部偏青蓝，肤色与高光偏暖橙，对比适中',
  },
];
export const PRESET_GROUPS: Record<string, { zh: string; en: string }> = {
  design: L('设定图', 'Design sheets'),
  story: L('分镜叙事', 'Storyboards'),
  look: L('质感与光影', 'Look & light'),
};
/** Camera move library (video prompts use English) */
export const CAMERA_MOVES: PromptSnippet[] = [
  { id: 'static', group: 'basic', label: L('固定镜头', 'Static'), text: 'static locked-off camera' },
  { id: 'push', group: 'basic', label: L('缓慢前推', 'Slow push in'), text: 'slow steady dolly push-in toward the subject' },
  { id: 'pull', group: 'basic', label: L('缓慢后拉', 'Slow pull out'), text: 'slow dolly pull-out revealing the surroundings' },
  { id: 'pan', group: 'basic', label: L('水平摇', 'Pan'), text: 'smooth slow pan from left to right' },
  { id: 'tilt', group: 'basic', label: L('上下摇', 'Tilt'), text: 'slow tilt up from the feet to the face' },
  { id: 'truck', group: 'basic', label: L('横移', 'Truck'), text: 'lateral tracking shot moving alongside the subject' },
  { id: 'follow', group: 'motion', label: L('跟随', 'Follow'), text: 'camera follows behind the subject at walking pace' },
  { id: 'orbit', group: 'motion', label: L('环绕', 'Orbit'), text: 'slow 180-degree orbit around the subject' },
  { id: 'crane-up', group: 'motion', label: L('升镜头', 'Crane up'), text: 'crane shot rising up and tilting down over the scene' },
  {
    id: 'drone',
    group: 'motion',
    label: L('无人机航拍', 'Drone aerial'),
    text: 'high aerial drone shot gliding forward over the landscape',
  },
  { id: 'fpv', group: 'motion', label: L('第一视角穿梭', 'FPV fly-through'), text: 'fast FPV drone fly-through weaving between objects' },
  { id: 'handheld', group: 'style', label: L('手持跟拍', 'Handheld'), text: 'subtle handheld camera with natural micro-shake' },
  {
    id: 'dolly-zoom',
    group: 'style',
    label: L('希区柯克变焦', 'Dolly zoom'),
    text: 'dolly zoom (vertigo effect): the camera pulls back while zooming in, background stretches',
  },
  {
    id: 'rack-focus',
    group: 'style',
    label: L('焦点转移', 'Rack focus'),
    text: 'rack focus from the foreground object to the face in the background',
  },
  { id: 'snap-zoom', group: 'style', label: L('急推变焦', 'Snap zoom'), text: 'sudden fast snap zoom into the eyes' },
];
export const MOVE_GROUPS: Record<string, { zh: string; en: string }> = {
  basic: L('基础运镜', 'Basic'),
  motion: L('运动镜头', 'Moving camera'),
  style: L('风格化', 'Stylised'),
};
/** Virtual camera: body / lens / focal length / aperture → one photographic phrase */
export const CAMERA_RIG = {
  bodies: [
    'ARRI Alexa 35',
    'Sony Venice 2',
    'RED V-Raptor',
    'Panavision DXL2',
    '16mm film camera',
    '35mm film (Kodak Vision3 500T)',
    'iPhone',
  ],
  lenses: ['Cooke S4/i prime', 'ARRI Signature Prime', 'anamorphic lens', 'vintage Helios 44-2', 'Canon K35'],
  focals: [14, 24, 35, 50, 85, 135],
  apertures: ['f/1.4', 'f/2', 'f/2.8', 'f/5.6', 'f/11'],
};
export function cameraPhrase(r: { body?: string; lens?: string; focal?: number; aperture?: string }) {
  const lens = [r.lens, r.focal ? `${r.focal}mm` : ''].filter(Boolean).join(' ');
  const parts = [r.body ? `shot on ${r.body}` : '', lens ? `${lens}${r.lens ? '' : ' lens'}` : '', r.aperture ?? ''].filter(Boolean);
  if (r.aperture && /1\.4|\/2$|2\.8/.test(r.aperture)) parts.push('shallow depth of field');
  if (r.aperture && /11|5\.6/.test(r.aperture)) parts.push('deep focus');
  return parts.join(', ');
}

// ---------------- Speech / cutout requests ----------------
export interface TtsRequest {
  task: 'tts';
  text: string;
  voice: string;
  speed?: number;
  instruct?: string;
  /** qwen: preset voice; cosyvoice / qwen-clone: clone the voice from a reference recording */
  engine?: 'qwen' | 'cosyvoice' | 'qwen-clone';
  /** Cloning: transcript of the reference audio (when empty the endpoint transcribes it with Qwen3-ASR first) */
  refText?: string;
}
export interface AsrRequest {
  task: 'asr';
  language?: string | null;
}
export interface AvatarRequest {
  task: 'avatar';
  prompt?: string;
  resolution?: 480 | 720;
  steps?: number;
  seed?: number;
}
export interface SeparateRequest {
  task: 'separate';
  mode?: 'vocals' | '4stems';
}
export const isSeparate = (r: unknown): r is SeparateRequest => !!r && typeof r === 'object' && (r as any).task === 'separate';
export interface CutoutRequest {
  task: 'cutout';
  /** general: BiRefNet_dynamic (objects / products, any resolution); portrait: BiRefNet_HR-matting (people and hair, soft alpha edges) */
  mode?: 'general' | 'portrait';
}
export const isTts = (r: unknown): r is TtsRequest => !!r && typeof r === 'object' && (r as any).task === 'tts';
export const isAsr = (r: unknown): r is AsrRequest => !!r && typeof r === 'object' && (r as any).task === 'asr';
export const isCutout = (r: unknown): r is CutoutRequest => !!r && typeof r === 'object' && (r as any).task === 'cutout';

// ---------------- TTS voices (match sagemaker/video/sdcpp/speech.py) ----------------
export const TTS_VOICES: { value: string; label: { zh: string; en: string } }[] = [
  { value: 'Vivian', label: L('Vivian · 明亮俏皮的年轻女声（中文）', 'Vivian · bright young female (Chinese)') },
  { value: 'Serena', label: L('Serena · 温柔的年轻女声（中文）', 'Serena · warm gentle female (Chinese)') },
  { value: 'Uncle_Fu', label: L('Uncle Fu · 低沉醇厚的成熟男声（中文）', 'Uncle Fu · low mellow male (Chinese)') },
  { value: 'Dylan', label: L('Dylan · 清亮的北京青年男声（京腔）', 'Dylan · young Beijing male (dialect)') },
  { value: 'Eric', label: L('Eric · 活泼的成都男声（川话）', 'Eric · lively Chengdu male (Sichuan dialect)') },
  { value: 'Ryan', label: L('Ryan · 节奏感强的男声（英文）', 'Ryan · dynamic male (English)') },
  { value: 'Aiden', label: L('Aiden · 阳光的美式男声（英文）', 'Aiden · sunny American male (English)') },
  { value: 'Ono_Anna', label: L('Ono Anna · 灵动的女声（日语）', 'Ono Anna · playful female (Japanese)') },
  { value: 'Sohee', label: L('Sohee · 温暖的女声（韩语）', 'Sohee · warm female (Korean)') },
];
/** TTS model (see docs/models.md for why it was chosen) */
export const TTS_LICENSE = L(
  'Qwen3-TTS-12Hz-1.7B-CustomVoice（Apache-2.0）：Seed-TTS-eval 中文 CER 0.77，可商用开源模型中中文最好的一档',
  'Qwen3-TTS-12Hz-1.7B-CustomVoice (Apache-2.0): Seed-TTS-eval zh CER 0.77, among the best permissive open models for Chinese',
);

// ---------------- Lip-sync (LatentSync 1.6 + MediaPipe, runs on the video endpoint) ----------------
export interface LipsyncRequest {
  task: 'lipsync';
  /** video: keep the video length, trim / pad the audio with silence (default); audio: follow the audio length, ping-pong loop the video */
  fit?: 'video' | 'audio';
  /** Start offset into the audio in seconds (e.g. one section of a song for a music video) */
  audio_offset?: number;
  steps?: number;
  guidance?: number;
  seed?: number;
}
export const isLipsync = (r: unknown): r is LipsyncRequest => !!r && typeof r === 'object' && (r as any).task === 'lipsync';
/** Maximum lip-sync length per run in seconds (matches LIPSYNC_MAX_SECONDS in sagemaker/video/sdcpp/lipsync.py) */
export const LIPSYNC_MAX_SECONDS = 60;
export const LIPSYNC_LICENSE = L(
  'LatentSync 1.6（ByteDance）：代码 Apache-2.0，权重 CreativeML OpenRAIL++-M（可商用；禁止冒充他人、制造虚假信息、未经同意使用他人肖像等）；人脸关键点 MediaPipe（Apache-2.0）；Whisper tiny（MIT）；VAE sd-vae-ft-mse（MIT）',
  'LatentSync 1.6 (ByteDance): code Apache-2.0, weights CreativeML OpenRAIL++-M (commercial use allowed; no impersonation, disinformation or use of a likeness without consent); face landmarks MediaPipe (Apache-2.0); Whisper tiny (MIT); VAE sd-vae-ft-mse (MIT)',
);

// ---------------- Image: diffusers ----------------
export interface ImageModelPreset {
  id: string;
  name: string;
  license: string;
  /** An image model marked default in the local config goes first (new image nodes select it) */
  default?: boolean;
  /** builtin = permissively licensed model shipped with the code; local = from the local YAML config */
  source?: 'builtin' | 'local';
  steps: number;
  guidance: number | null;
  maxEdge: number;
  supportsEdit: boolean;
  /** false: the model's pipeline takes no negative prompt, so none is sent (default: it does) */
  negativePrompt?: boolean;
  note: { zh: string; en: string };
  /** For models without a built-in runtime preset: which diffusers pipeline class to use; modular = ModularPipeline */
  pipeline?: string;
  modular?: boolean;
}
export const IMAGE_MODELS: ImageModelPreset[] = [
  {
    id: 'Tongyi-MAI/Z-Image-Turbo',
    name: 'Z-Image Turbo',
    license: 'Apache-2.0',
    steps: 9,
    guidance: 0,
    maxEdge: 1536,
    supportsEdit: false,
    note: { zh: '8 步出图，速度快、显存小。', en: '8-step distilled, fast and light.' },
  },
  {
    id: 'black-forest-labs/FLUX.2-klein-4B',
    name: 'FLUX.2 klein 4B',
    license: 'Apache-2.0',
    steps: 4,
    guidance: null,
    maxEdge: 1536,
    supportsEdit: false,
    // Flux2KleinPipeline has no negative_prompt argument: sending one fails the whole inference
    negativePrompt: false,
    note: { zh: '轻量 FLUX.2，少步数高质量。', en: 'Compact FLUX.2, few-step quality.' },
  },
];
export interface ImageRequest {
  model_id: string;
  prompt: string;
  negative_prompt?: string | null;
  width: number;
  height: number;
  steps: number;
  guidance_scale?: number | null;
  seed: number;
  num_images: number;
  image?: string | null;
}
export const IMAGE_ASPECTS: Record<string, [number, number]> = {
  '1:1': [1, 1],
  '4:3': [4, 3],
  '3:4': [3, 4],
  '16:9': [16, 9],
  '9:16': [9, 16],
  '3:2': [3, 2],
  '2:3': [2, 3],
  '21:9': [21, 9],
  '4:5': [4, 5],
};
/** Size from aspect ratio and long edge (multiples of 32: diffusion models align to VAE × patch size, so the output matches the request) */
export function imageSize(aspect: string, longEdge: number): [number, number] {
  const [a, b] = IMAGE_ASPECTS[aspect] ?? [1, 1];
  const r32 = (x: number) => Math.max(256, Math.round(x / 32) * 32);
  return a >= b ? [r32(longEdge), r32((longEdge * b) / a)] : [r32((longEdge * a) / b), r32(longEdge)];
}

// ---------------- Progress ----------------
export interface GenerationProgress {
  model?: string;
  stage: string;
  stage_label?: string;
  progress: number;
  completed?: number;
  total?: number | null;
  unit?: string | null;
  tokens_per_second?: number | null;
  elapsed?: number;
  message?: string;
}

// ---------------- Workflow graph ----------------
export type PortType = 'text' | 'style' | 'lyrics' | 'abc' | 'int' | 'audio' | 'image' | 'video' | 'media' | 'any';
export interface PortSpec {
  id: string;
  type: PortType;
  label: { zh: string; en: string };
  optional?: boolean;
}
export type ParamKind =
  | 'text'
  | 'textarea'
  | 'number'
  | 'slider'
  | 'select'
  | 'switch'
  | 'seed'
  | 'tags'
  | 'lyrics'
  | 'abc'
  | 'sampling'
  | 'asset'
  | 'prompt'
  | 'character'
  /** Source code (monospace editor) */
  | 'code';
export interface ParamSpec {
  id: string;
  kind: ParamKind;
  label: { zh: string; en: string };
  help?: { zh: string; en: string };
  default?: unknown;
  /** Chinese variant of default for example text (used by defaultParams(type, 'zh')) */
  defaultZh?: unknown;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: { zh: string; en: string } }[];
  advanced?: boolean;
  /** Hide this param when the input port with this id is connected */
  overriddenBy?: string;
  /** Media kinds an asset param accepts */
  accept?: ('image' | 'video' | 'audio')[];
  /** Prompt params: which insert tools to show (image: presets + camera; video: camera moves + camera) */
  promptFor?: 'image' | 'video';
  /** Select params whose options also come from the server (motion-styles: official + custom animation styles) */
  optionsFrom?: 'motion-styles' | 'gen-sources:image' | 'gen-sources:video' | 'gen-sources:music';
}
export type NodeCategory = 'input' | 'agent' | 'text' | 'music' | 'video' | 'image' | 'motion' | 'human' | 'output';
export interface NodeTypeSpec {
  type: string;
  category: NodeCategory;
  module?: ModuleKind;
  title: { zh: string; en: string };
  description: { zh: string; en: string };
  inputs: PortSpec[];
  outputs: PortSpec[];
  params: ParamSpec[];
}
export interface WorkflowNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: { params: Record<string, unknown>; label?: string };
}
export interface WorkflowEdge {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}
export interface WorkflowGraph {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface NodeRunState {
  status: NodeRunStatus;
  progress?: number;
  stage?: string;
  message?: string;
  error?: string;
  outputs?: Record<string, unknown>;
  startedAt?: number;
  finishedAt?: number;
  /** Resumable state of the cloud async inference (InferenceId, OutputLocation, …) */
  resume?: Record<string, unknown>;
  detail?: GenerationProgress;
  /** Human-review node: waiting / approved / rejected */
  review?: ReviewState;
  /** Cloud task steps: the decision submitted for a waiting review, until the node's next step applies it */
  reviewDecision?: { decision: 'approve' | 'reject'; value?: unknown; comment?: string; reviewer?: string };
  /** Quality-check node: number of automatic redraws so far */
  attempts?: number;
  /** Output subdirectory of this run (different on every re-run so earlier files are not overwritten) */
  runDir?: string;
  /** Multiple endpoints: the endpoint this node was routed to (kept across server restarts so it reattaches to the same one) */
  route?: { module: ModuleKind; endpointName: string; cap?: Capability };
  /** What this node cost (cloud instance time x price), for the performance view */
  costUsd?: number;
  /** Cloud task steps: when instance time started counting for a submitted job a later step completes (epoch ms) */
  billedFrom?: number;
  /** Kept from an earlier run of the workflow (that run's id): nothing about it changed, so it was not made again */
  reusedFrom?: string;
}
export interface MediaRef {
  assetId: string;
  kind: 'audio' | 'image' | 'video';
  name: string;
  seconds?: number;
  width?: number;
  height?: number;
  format?: string;
}
/** @deprecated */
export type AudioRef = MediaRef;

const COT_OPTIONS = [
  { value: 'full', label: L('完整规划（旋律+和弦）', 'Full (melody + chords)') },
  { value: 'melody', label: L('仅旋律（翻唱推荐）', 'Melody only (covers)') },
  { value: 'off', label: L('不规划，直接生成', 'Off (no symbolic plan)') },
];
const FORMAT_OPTIONS = [
  { value: 'flac', label: L('FLAC 无损', 'FLAC') },
  { value: 'wav', label: L('WAV', 'WAV') },
  { value: 'mp3', label: L('MP3', 'MP3') },
];
const ASPECT_OPTS = (list: string[]) =>
  list.map((a) => ({ value: a, label: L(a === 'auto' ? '自动（跟随参考图）' : a, a === 'auto' ? 'Auto (follow reference)' : a) }));

/** Params only some music models support (runtimes with score planning); other models ignore them */
const PARTIAL = L('（部分模型支持）', ' (some models only)');
const partial = (l: { zh: string; en: string }) => ({ zh: l.zh + PARTIAL.zh, en: l.en + PARTIAL.en });
const musicParams: ParamSpec[] = [
  { id: 'seed', kind: 'seed', label: L('随机种子', 'Seed'), default: 831001, overriddenBy: 'seed' },
  {
    id: 'cot',
    kind: 'select',
    label: partial(L('规划模式 CoT', 'Planning (CoT)')),
    default: 'full',
    options: COT_OPTIONS,
    advanced: true,
    help: L(
      'full：先写带和弦的 ABC 乐谱再生成；melody：只写旋律；off：不写乐谱。ACE-Step 不使用此项。',
      'full: chord-annotated ABC plan first; melody: melody only; off: none. Ignored by ACE-Step.',
    ),
  },
  {
    id: 'cfg_scale',
    kind: 'slider',
    label: partial(L('文本引导 CFG', 'Text guidance (CFG)')),
    default: null,
    min: 0,
    max: 3,
    step: 0.01,
    advanced: true,
    help: L('留空使用默认（full/melody=1.0，off=1.01），1.2 可增强风格贴合度。', 'Empty = default (1.0 / 1.01 for off). Try 1.2.'),
  },
  { id: 'abc_sampling', kind: 'sampling', label: partial(L('乐谱采样参数', 'Score sampling')), default: {}, advanced: true },
  { id: 'semantic_sampling', kind: 'sampling', label: partial(L('音频语义采样参数', 'Semantic sampling')), default: {}, advanced: true },
];
/** Song duration: 0 = decided by the model from the lyrics */
/**
 * Who generates this node: '' = the studio's own endpoint (default); other values come from optional source modules
 * (GET /api/gen-sources?kind=). The control is hidden when no other source is available.
 */
const genSource = (kind: 'image' | 'video' | 'music'): ParamSpec => ({
  id: 'source',
  kind: 'select',
  label: L('来源', 'Source'),
  default: '',
  optionsFrom: `gen-sources:${kind}`,
  options: [{ value: '', label: L('自托管 Endpoint', 'Own endpoint') }],
});
const MUSIC_DURATION: ParamSpec = {
  id: 'duration_seconds',
  kind: 'number',
  label: L('时长（秒，0 = 自动）', 'Duration (s, 0 = auto)'),
  default: 0,
  min: 0,
  max: 600,
  step: 5,
  help: L(
    'ACE-Step：10–600 秒，0 = 按歌词长度自动估计；不支持时长的模型忽略此项。',
    'ACE-Step: 10–600 s, 0 = estimated from the lyrics; ignored by models without a duration control.',
  ),
};

// ---------------- Short-video safe zones ----------------
/**
 * Where a short-video app's own UI covers a vertical video (status bar and tabs on top, title / music / nav bar at the
 * bottom, like / comment / share buttons on the right). Approximate insets on a 1080 x 1920 frame, scaled to other
 * sizes; captions and key visuals stay inside. `strict` is the largest of all of them, for posting everywhere.
 */
export const SAFE_ZONES: { id: string; label: { zh: string; en: string }; top: number; bottom: number; left: number; right: number }[] = [
  { id: 'douyin', label: L('抖音 / TikTok', 'TikTok / Douyin'), top: 150, bottom: 420, left: 60, right: 150 },
  { id: 'kuaishou', label: L('快手', 'Kuaishou'), top: 170, bottom: 420, left: 60, right: 150 },
  { id: 'xiaohongshu', label: L('小红书', 'Xiaohongshu (RED)'), top: 160, bottom: 420, left: 60, right: 120 },
  { id: 'channels', label: L('微信视频号', 'WeChat Channels'), top: 160, bottom: 360, left: 60, right: 140 },
  { id: 'reels', label: L('Instagram Reels', 'Instagram Reels'), top: 220, bottom: 420, left: 60, right: 140 },
  { id: 'shorts', label: L('YouTube Shorts', 'YouTube Shorts'), top: 150, bottom: 380, left: 60, right: 180 },
  { id: 'strict', label: L('各平台通用（取最严）', 'All platforms (strictest)'), top: 220, bottom: 440, left: 60, right: 180 },
];
export type SafeInsets = { top: number; bottom: number; left: number; right: number };
/** Insets in pixels of a w x h frame for a safe-zone id; null for none / unknown / a landscape or square frame */
export function safeInsets(id: unknown, w: number, h: number): SafeInsets | null {
  const z = SAFE_ZONES.find((x) => x.id === id);
  if (!z || !(h > w)) return null;
  const sx = w / 1080;
  const sy = h / 1920;
  return { top: Math.round(z.top * sy), bottom: Math.round(z.bottom * sy), left: Math.round(z.left * sx), right: Math.round(z.right * sx) };
}

// ---------------- Code-generated animation ----------------
/** Visual styles shipped in server/motion-styles (Remotion component kits) */
export const MOTION_STYLES: { id: string; kit: string; label: { zh: string; en: string } }[] = [
  { id: 'iso-infographic', kit: 'iso', label: L('等距信息图', 'Isometric infographic') },
  { id: 'dataviz', kit: 'dataviz', label: L('数据叙事', 'Data story') },
  { id: 'dark-keynote', kit: 'dark-keynote', label: L('暗色科技发布', 'Dark tech keynote') },
  { id: 'whiteboard', kit: 'whiteboard', label: L('白板讲解', 'Whiteboard') },
  { id: 'watercolor', kit: 'watercolor', label: L('水彩笔刷', 'Watercolor') },
  { id: '3d-product', kit: 'product-3d', label: L('3D 产品展示', '3D product') },
  { id: '3d-stage', kit: 'stage-3d', label: L('科技商务舞台', '3D business stage') },
  { id: 'exec-brief', kit: 'exec-brief', label: L('商务简报', 'Executive brief') },
  { id: 'exec-dark', kit: 'exec-dark', label: L('深色管理简报', 'Dark executive brief') },
  { id: '3d-city', kit: 'city-3d', label: L('3D 城市', '3D city') },
  { id: 'pixel-rpg', kit: 'pixel-rpg', label: L('16-bit 像素 RPG', 'Pixel RPG') },
  { id: 'living-screencast', kit: 'living-screencast', label: L('活体实机录屏', 'Living screencast') },
  { id: 'hologram-hud', kit: 'hologram-hud', label: L('科幻全息界面', 'Hologram HUD') },
  { id: 'swiss-motion', kit: 'swiss-motion', label: L('瑞士动态排版', 'Swiss motion') },
  { id: 'blueprint', kit: 'blueprint', label: L('蓝图 / 工程制图', 'Blueprint') },
  { id: 'pictogram-motion', kit: 'pictogram-motion', label: L('象形运动图形', 'Pictogram motion') },
  { id: 'art-deco', kit: 'art-deco', label: L('装饰艺术', 'Art deco') },
  { id: 'ascii-crt', kit: 'ascii-crt', label: L('ASCII / CRT 终端', 'ASCII CRT') },
  { id: 'spy-titles', kit: 'spy-titles', label: L('60s 间谍片头', 'Spy titles') },
  { id: 'stained-glass', kit: 'stained-glass', label: L('彩色玻璃窗', 'Stained glass') },
  { id: 'crayon-book', kit: 'crayon-book', label: L('蜡笔儿童绘本', 'Crayon book') },
  { id: 'impasto', kit: 'impasto', label: L('油画厚涂', 'Impasto') },
  { id: 'ink-wash', kit: 'ink-wash', label: L('中国水墨', 'Ink wash') },
  { id: 'one-line', kit: 'one-line', label: L('一笔画', 'One line') },
  { id: 'urban-sketch', kit: 'urban-sketch', label: L('钢笔淡彩', 'Urban sketch') },
  { id: 'paper-lantern', kit: 'paper-lantern', label: L('纸雕灯影', 'Paper lantern') },
  { id: 'papercut-red', kit: 'papercut-red', label: L('红色窗花剪纸', 'Red papercut') },
  { id: 'shadow-puppet', kit: 'shadow-puppet', label: L('皮影戏', 'Shadow puppet') },
  { id: 'ukiyoe', kit: 'ukiyoe', label: L('浮世绘', 'Ukiyo-e') },
  { id: 'engraving', kit: 'engraving', label: L('铜版画', 'Engraving') },
  { id: 'halftone-dossier', kit: 'halftone-dossier', label: L('复古半调案卷', 'Halftone dossier') },
  { id: 'risograph', kit: 'risograph', label: L('Risograph 孔版印刷', 'Risograph') },
  { id: 'silkscreen-poster', kit: 'silkscreen-poster', label: L('丝印旅行海报', 'Silkscreen poster') },
  { id: 'woodcut', kit: 'woodcut', label: L('木刻版画', 'Woodcut') },
  { id: 'glass-product', kit: 'glass-product', label: L('玻璃质感产品', 'Glass product') },
  { id: 'brick-toy', kit: 'brick-toy', label: L('积木玩具', 'Brick toy') },
  { id: 'lowpoly-island', kit: 'lowpoly-island', label: L('低多边形等距', 'Low-poly island') },
  { id: 'paper-popup', kit: 'paper-popup', label: L('纸片立体书', 'Paper pop-up') },
  { id: 'tilt-shift', kit: 'tilt-shift', label: L('移轴微缩', 'Tilt-shift') },
  { id: 'game-show', kit: 'game-show', label: L('综艺节奏扁平', 'Game show') },
  { id: 'hd-2d', kit: 'hd-2d', label: L('HD-2D', 'HD-2D') },
  { id: 'microgame', kit: 'microgame', label: L('微游戏快闪', 'Microgame') },
  { id: 'backrooms', kit: 'backrooms', label: L('后室 / 新怪谈', 'Backrooms') },
  { id: 'silent-film', kit: 'silent-film', label: L('1920s 默片', 'Silent film') },
  { id: 'cel-anime-80s', kit: 'cel-anime-80s', label: L('80 年代赛璐璐动画', '80s cel anime') },
  { id: 'midcentury-toon', kit: 'midcentury-toon', label: L('50s 扁平卡通', 'Mid-century toon') },
  { id: 'rubber-hose', kit: 'rubber-hose', label: L('1930s 橡皮管卡通', 'Rubber hose') },
  { id: 'scifi-toon', kit: 'scifi-toon', label: L('科幻情景喜剧卡通', 'Sci-fi toon') },
];

// nosemgrep: html-in-template-string -- default Remotion scene source (TSX), filled only with the constant strings below
const motionDefault = (title: string, sub: string) => `import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

// Every value is a function of the current frame: no randomness, no clock, no network.
export default function Scene({ text }: { text?: string }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const ease = Easing.out(Easing.cubic);
  const fade = (start: number, dur = 0.6) =>
    interpolate(t, [start, start + dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const out = interpolate(frame, [durationInFrames - fps * 0.5, durationInFrames], [1, 0], { extrapolateLeft: "clamp" });
  return (
    <AbsoluteFill style={{ background: "#0f1115", color: "#f3efe6", justifyContent: "center", padding: 160, opacity: out }}>
      <div style={{ fontSize: 96, fontWeight: 700, opacity: fade(0.2), transform: \`translateY(\${40 * (1 - fade(0.2))}px)\` }}>
        {text?.split("\\n")[0] || ${JSON.stringify(title)}}
      </div>
      <div style={{ marginTop: 24, fontSize: 40, color: "#c9a35b", opacity: fade(0.6) }}>${sub}</div>
      <div style={{ marginTop: 48, height: 8, width: 900 * fade(1, 1.2), background: "#c0392b", borderRadius: 4 }} />
    </AbsoluteFill>
  );
}
`;
export const MOTION_DEFAULT_CODE = {
  zh: motionDefault('代码生成动画', '把文字连到「文字」输入，标题就会换成它'),
  en: motionDefault('Code-generated animation', 'Connect text to the Text input to replace this title'),
};

export const NODE_TYPES: NodeTypeSpec[] = [
  // ----- Inputs -----
  {
    type: 'input.text',
    category: 'input',
    title: L('文本', 'Text'),
    description: L('任意文本：主题、提示词或给 Agent 的指令。', 'Any text: theme, prompt or instruction.'),
    inputs: [],
    outputs: [{ id: 'text', type: 'text', label: L('文本', 'Text') }],
    params: [{ id: 'text', kind: 'textarea', label: L('文本', 'Text'), default: '' }],
  },
  {
    type: 'input.image',
    category: 'input',
    title: L('图片素材', 'Image'),
    description: L('从作品库选择或上传图片。', 'Pick or upload an image.'),
    inputs: [],
    outputs: [{ id: 'image', type: 'image', label: L('图片', 'Image') }],
    params: [{ id: 'assetId', kind: 'asset', accept: ['image'], label: L('图片', 'Image'), default: null }],
  },
  {
    type: 'input.video',
    category: 'input',
    title: L('视频素材', 'Video'),
    description: L('参考视频（2–15 秒）。', 'Reference video (2–15 s).'),
    inputs: [],
    outputs: [{ id: 'video', type: 'video', label: L('视频', 'Video') }],
    params: [{ id: 'assetId', kind: 'asset', accept: ['video'], label: L('视频', 'Video'), default: null }],
  },
  {
    type: 'input.audio',
    category: 'input',
    title: L('音频素材', 'Audio'),
    description: L('参考音频/配乐/音色（2–15 秒用于视频参考）。', 'Reference audio (2–15 s for video).'),
    inputs: [],
    outputs: [{ id: 'audio', type: 'audio', label: L('音频', 'Audio') }],
    params: [{ id: 'assetId', kind: 'asset', accept: ['audio'], label: L('音频', 'Audio'), default: null }],
  },
  {
    type: 'input.seed',
    category: 'input',
    title: L('种子', 'Seed'),
    description: L('固定或随机整数种子，可连接多个生成节点。', 'Fixed or random seed.'),
    inputs: [],
    outputs: [{ id: 'seed', type: 'int', label: L('种子', 'Seed') }],
    params: [
      { id: 'seed', kind: 'seed', label: L('种子', 'Seed'), default: 12300 },
      { id: 'randomize', kind: 'switch', label: L('每次运行随机', 'Randomize'), default: false },
    ],
  },
  {
    type: 'input.style',
    category: 'input',
    module: 'music',
    title: L('音乐风格', 'Music Style'),
    description: L('逗号分隔：流派、人声、乐器、情绪。', 'Genre, vocal, instruments, mood.'),
    inputs: [],
    outputs: [{ id: 'style', type: 'style', label: L('风格', 'Style') }],
    params: [{ id: 'style', kind: 'tags', label: L('风格', 'Style'), default: 'Mandopop, female vocal, warm, piano, strings, romantic' }],
  },
  {
    type: 'input.lyrics',
    category: 'input',
    module: 'music',
    title: L('歌词', 'Lyrics'),
    description: L('用 [Verse] [Chorus] 等段落标签组织的完整歌词。', 'Sectioned lyrics.'),
    inputs: [],
    outputs: [{ id: 'lyrics', type: 'lyrics', label: L('歌词', 'Lyrics') }],
    params: [{ id: 'lyrics', kind: 'lyrics', label: L('歌词', 'Lyrics'), default: '[Verse]\n\n[Chorus]\n' }],
  },
  {
    type: 'input.abc',
    category: 'input',
    module: 'music',
    title: L('ABC 乐谱', 'ABC Score'),
    description: L('自带旋律/和弦乐谱，用于编辑或翻唱。', 'Bring your own ABC score.'),
    inputs: [],
    outputs: [{ id: 'abc', type: 'abc', label: L('乐谱', 'Score') }],
    params: [{ id: 'abc', kind: 'abc', label: L('ABC 乐谱', 'ABC'), default: 'X:1\nL:1/8\nM:4/4\nK:C\n' }],
  },

  // ----- Agents (local coding agent over ACP) -----
  {
    type: 'agent.lyrics',
    category: 'agent',
    module: 'music',
    title: L('Agent 写词', 'Agent · Lyricist'),
    description: L('根据主题创作分段歌词。', 'Write sectioned lyrics from a theme.'),
    inputs: [{ id: 'theme', type: 'text', label: L('主题', 'Theme'), optional: true }],
    outputs: [{ id: 'lyrics', type: 'lyrics', label: L('歌词', 'Lyrics') }],
    params: [
      {
        id: 'theme',
        kind: 'textarea',
        label: L('主题', 'Theme'),
        default: 'A summer-night love story in a seaside city',
        defaultZh: '夏夜海边的城市恋爱',
        overriddenBy: 'theme',
      },
      {
        id: 'language',
        kind: 'select',
        label: L('语言', 'Language'),
        default: 'zh',
        options: [
          { value: 'zh', label: L('中文', 'Chinese') },
          { value: 'en', label: L('英文', 'English') },
          { value: 'mixed', label: L('中英混合', 'Mixed') },
        ],
      },
      {
        id: 'structure',
        kind: 'text',
        label: L('段落结构', 'Structure'),
        default: 'Intro, Verse, Pre-Chorus, Chorus, Verse, Chorus, Bridge, Chorus, Outro',
      },
      { id: 'extra', kind: 'textarea', label: L('额外要求', 'Extra'), default: '', advanced: true },
    ],
  },
  {
    type: 'agent.style',
    category: 'agent',
    module: 'music',
    title: L('Agent 曲风', 'Agent · Music Style'),
    description: L('把口语描述扩写为歌曲风格提示。', 'Casual brief → song style prompt.'),
    inputs: [{ id: 'brief', type: 'text', label: L('描述', 'Brief'), optional: true }],
    outputs: [{ id: 'style', type: 'style', label: L('风格', 'Style') }],
    params: [
      {
        id: 'brief',
        kind: 'textarea',
        label: L('描述', 'Brief'),
        default: 'Gentle female vocal, perfect for a rainy day',
        defaultZh: '温柔的女声，适合下雨天听',
        overriddenBy: 'brief',
      },
    ],
  },
  {
    type: 'agent.abc_edit',
    category: 'agent',
    module: 'music',
    title: L('Agent 改谱', 'Agent · Score Editor'),
    description: L('按指令修改 ABC 乐谱（重配和声、改旋律）。', 'Revise an ABC score.'),
    inputs: [
      { id: 'abc', type: 'abc', label: L('乐谱', 'Score') },
      { id: 'instruction', type: 'text', label: L('指令', 'Instruction'), optional: true },
    ],
    outputs: [{ id: 'abc', type: 'abc', label: L('新乐谱', 'Revised') }],
    params: [
      {
        id: 'instruction',
        kind: 'textarea',
        label: L('修改指令', 'Instruction'),
        default: 'Keep the melody pitches and rhythm; reharmonize with jazz chords',
        defaultZh: '保持旋律音高和节奏，改为爵士和声',
        overriddenBy: 'instruction',
      },
    ],
  },
  {
    type: 'agent.image_prompt',
    category: 'agent',
    module: 'image',
    title: L('Agent 画面描述', 'Agent · Image Prompt'),
    description: L('把一句话扩写为高质量生图提示词。', 'Expand a brief into a rich image prompt.'),
    inputs: [{ id: 'brief', type: 'text', label: L('描述', 'Brief'), optional: true }],
    outputs: [{ id: 'text', type: 'text', label: L('提示词', 'Prompt') }],
    params: [
      {
        id: 'brief',
        kind: 'textarea',
        label: L('描述', 'Brief'),
        default: 'A city-pop album cover, neon rainy night',
        defaultZh: '一张城市流行唱片封面，霓虹雨夜',
        overriddenBy: 'brief',
      },
      { id: 'style', kind: 'text', label: L('画风', 'Art style'), default: '', advanced: true },
    ],
  },
  {
    type: 'agent.storyboard',
    category: 'agent',
    module: 'video',
    title: L('Agent 分镜脚本', 'Agent · Storyboard'),
    description: L(
      '把一个故事拆成多镜头分镜脚本：每镜的景别、运镜、动作、台词，以及首帧生图提示词和视频提示词。运行后在节点参数里点「按镜头展开」，画布会自动生成「首帧 → 视频 → 成片」整条流程。',
      'Breaks a story into a multi-shot storyboard (size, camera, action, line, first-frame prompt, video prompt). After running, click “Expand shots” to build the whole first frame → video → film pipeline on the canvas.',
    ),
    inputs: [
      { id: 'brief', type: 'text', label: L('故事', 'Story'), optional: true },
      { id: 'character', type: 'text', label: L('角色设定', 'Character'), optional: true },
      { id: 'lyrics', type: 'lyrics', label: L('歌词（MV）', 'Lyrics (MV)'), optional: true },
    ],
    outputs: [
      { id: 'script', type: 'text', label: L('镜头表', 'Shot list') },
      { id: 'shots', type: 'text', label: L('分镜 JSON', 'Shots JSON') },
    ],
    params: [
      { id: 'brief', kind: 'textarea', label: L('故事', 'Story'), default: '', overriddenBy: 'brief' },
      { id: 'total_seconds', kind: 'slider', label: L('总时长（秒）', 'Total length (s)'), default: 30, min: 8, max: 120, step: 2 },
      {
        id: 'shots',
        kind: 'select',
        label: L('镜头数', 'Shots'),
        default: 'auto',
        options: [
          { value: 'auto', label: L('自动', 'Auto') },
          ...[2, 3, 4, 5, 6, 8].map((n) => ({ value: String(n), label: L(`${n} 镜`, `${n} shots`) })),
        ],
      },
      {
        id: 'aspect_ratio',
        kind: 'select',
        label: L('画幅', 'Aspect'),
        default: '16:9',
        options: ASPECT_OPTS(VIDEO_ASPECTS.filter((a) => a !== 'auto')),
      },
      { id: 'style', kind: 'text', label: L('整体风格', 'Style'), default: '' },
    ],
  },
  {
    type: 'agent.video_director',
    category: 'agent',
    module: 'video',
    title: L('Agent 视频导演', 'Agent · Video Director'),
    description: L(
      '按当前视频模型的提示词规范，把创意写成分镜、运镜、光线（模型支持声音时还有声音设计）的视频提示词。',
      'Turns an idea into a shot-by-shot video prompt in the format of the deployed video model.',
    ),
    inputs: [
      { id: 'brief', type: 'text', label: L('创意', 'Brief'), optional: true },
      { id: 'lyrics', type: 'lyrics', label: L('歌词（MV）', 'Lyrics (MV)'), optional: true },
      { id: 'image', type: 'image', label: L('首帧图', 'First frame'), optional: true },
    ],
    outputs: [{ id: 'text', type: 'text', label: L('视频提示词', 'Video prompt') }],
    params: [
      {
        id: 'brief',
        kind: 'textarea',
        label: L('创意', 'Brief'),
        default: 'A neon-lit street on a rainy night; a female singer with a clear umbrella walks slowly toward the camera; slow push-in',
        defaultZh: '雨夜霓虹街头，一位女歌手撑着透明伞缓缓走来，镜头慢推',
        overriddenBy: 'brief',
      },
      { id: 'duration', kind: 'number', label: L('时长（秒）', 'Duration (s)'), default: 8, min: 4, max: 15 },
      {
        id: 'mode',
        kind: 'select',
        label: L('模式', 'Mode'),
        default: 'auto',
        options: [
          { value: 'auto', label: L('自动', 'Auto') },
          { value: 't2va', label: L('文生视频 T2VA', 'Text → video') },
          { value: 'i2va', label: L('首帧生视频 I2VA', 'First frame → video') },
          { value: 'fl2va', label: L('首尾帧 FL2VA', 'First+last frame') },
          { value: 'ref2va', label: L('全参考 Ref2VA', 'Full reference') },
        ],
      },
      { id: 'dialogue_language', kind: 'text', label: L('对白/歌唱语言', 'Dialogue language'), default: 'Chinese', advanced: true },
    ],
  },
  {
    type: 'text.template',
    category: 'text',
    title: L('文本模板', 'Text Template'),
    description: L('用 {a} {b} {c} 拼接文本。', 'Combine texts with {a} {b} {c}.'),
    inputs: [
      { id: 'a', type: 'text', label: L('a', 'a'), optional: true },
      { id: 'b', type: 'text', label: L('b', 'b'), optional: true },
      { id: 'c', type: 'text', label: L('c', 'c'), optional: true },
    ],
    outputs: [{ id: 'text', type: 'text', label: L('文本', 'Text') }],
    params: [{ id: 'template', kind: 'textarea', label: L('模板', 'Template'), default: '{a}, {b}' }],
  },

  // ----- Image module -----
  {
    type: 'image.generate',
    category: 'image',
    module: 'image',
    title: L('生成图像', 'Generate Image'),
    description: L('开源生图模型（如 Z-Image Turbo / FLUX.2 klein），云上异步执行。', 'Open image models, run async in the cloud.'),
    inputs: [
      { id: 'prompt', type: 'text', label: L('提示词', 'Prompt'), optional: true },
      { id: 'image', type: 'image', label: L('待编辑图', 'Edit source'), optional: true },
      { id: 'seed', type: 'int', label: L('种子', 'Seed'), optional: true },
    ],
    outputs: [{ id: 'image', type: 'image', label: L('图片', 'Image') }],
    params: [
      genSource('image'),
      {
        id: 'prompt',
        kind: 'prompt',
        label: L('提示词', 'Prompt'),
        default: 'A neon-lit city street on a rainy night, cinematic, 35mm',
        defaultZh: '霓虹雨夜的城市街景，电影感，35mm',
        overriddenBy: 'prompt',
        promptFor: 'image',
      },
      {
        id: 'model_id',
        kind: 'select',
        label: L('模型', 'Model'),
        // The default and options are refreshed by registerModels() after local models are merged
        default: IMAGE_MODELS[0]?.id ?? '',
        options: IMAGE_MODELS.map((m) => ({ value: m.id, label: L(m.name, m.name) })),
      },
      { id: 'aspect', kind: 'select', label: L('画幅', 'Aspect'), default: '1:1', options: ASPECT_OPTS(Object.keys(IMAGE_ASPECTS)) },
      {
        id: 'long_edge',
        kind: 'select',
        label: L('长边像素', 'Long edge'),
        default: '1328',
        options: ['1024', '1328', '1536', '2048'].map((v) => ({ value: v, label: L(v, v) })),
      },
      { id: 'num_images', kind: 'number', label: L('张数', 'Images'), default: 1, min: 1, max: 4 },
      { id: 'seed', kind: 'seed', label: L('种子', 'Seed'), default: 42, overriddenBy: 'seed' },
      { id: 'negative_prompt', kind: 'textarea', label: L('反向提示词', 'Negative prompt'), default: '', advanced: true },
      {
        id: 'steps',
        kind: 'number',
        label: L('步数（0=模型默认）', 'Steps (0 = model default)'),
        default: 0,
        min: 0,
        max: 100,
        advanced: true,
      },
      {
        id: 'guidance_scale',
        kind: 'slider',
        label: L('引导系数（留空=默认）', 'Guidance (empty = default)'),
        default: null,
        min: 0,
        max: 10,
        step: 0.1,
        advanced: true,
      },
    ],
  },

  // ----- Video module -----
  {
    type: 'video.generate',
    category: 'video',
    module: 'video',
    title: L('生成视频', 'Generate Video'),
    description: L(
      '文 / 首帧 → 视频；部分模型还支持尾帧、多模态参考和原生声音。时长与分辨率取决于部署的视频模型（例如 Wan2.2 单段 ≤5 秒）。',
      'Text / first frame → video; some models also take a last frame, references and generate audio. Duration and resolution depend on the deployed model (Wan2.2: text or first frame, up to 5 s, 720p).',
    ),
    inputs: [
      { id: 'prompt', type: 'text', label: L('提示词', 'Prompt'), optional: true },
      { id: 'first_frame', type: 'image', label: L('首帧', 'First frame'), optional: true },
      { id: 'last_frame', type: 'image', label: L('尾帧', 'Last frame'), optional: true },
      { id: 'ref_image', type: 'image', label: L('参考图', 'Ref image'), optional: true },
      { id: 'ref_video', type: 'video', label: L('参考视频', 'Ref video'), optional: true },
      { id: 'ref_audio', type: 'audio', label: L('参考音频', 'Ref audio'), optional: true },
      { id: 'seed', type: 'int', label: L('种子', 'Seed'), optional: true },
    ],
    outputs: [{ id: 'video', type: 'video', label: L('视频', 'Video') }],
    params: [
      genSource('video'),
      {
        id: 'prompt',
        kind: 'prompt',
        label: L('提示词', 'Prompt'),
        default: '',
        overriddenBy: 'prompt',
        promptFor: 'video',
        help: L(
          '建议连接「Agent 视频导演」，按当前视频模型的规范写提示词。',
          'Connect the Video Director agent to write the prompt in the deployed model’s format.',
        ),
      },
      {
        id: 'task',
        kind: 'select',
        label: L('任务', 'Task'),
        default: 'auto',
        options: [
          { value: 'auto', label: L('自动判断', 'Auto') },
          { value: 't2va', label: L('文生视频', 'Text → video') },
          { value: 'fl2va', label: L('首/尾帧生视频', 'First/last frame') },
          { value: 'ref2va', label: L('多模态参考', 'References') },
        ],
        help: L(
          '部署的模型不支持的任务会自动回退并在任务日志里提示（Wan2.2 只支持文生视频和首帧生视频）。',
          'Tasks the deployed model does not support fall back automatically, with a note in the task log (Wan2.2: text or first frame only).',
        ),
      },
      {
        id: 'duration_seconds',
        kind: 'slider',
        label: L('时长（秒）', 'Duration (s)'),
        default: 8,
        min: 4,
        max: 15,
        step: 1,
        help: L('超过模型单段上限时按上限生成（Wan2.2 为 5 秒）。', 'Clamped to the model’s per-clip limit (Wan2.2: 5 s).'),
      },
      { id: 'aspect_ratio', kind: 'select', label: L('画幅', 'Aspect'), default: '16:9', options: ASPECT_OPTS(VIDEO_ASPECTS) },
      {
        id: 'short_edge',
        kind: 'select',
        label: L('短边分辨率', 'Short edge'),
        default: 'auto',
        options: [
          { value: 'auto', label: L('自动（按部署的模型）', 'Auto (per deployed model)') },
          { value: '480', label: L('480p', '480p') },
          { value: '720', label: L('720p（需要更大内存的机型）', '720p (needs a larger instance)') },
          { value: '768', label: L('768p', '768p') },
        ],
        advanced: true,
      },
      { id: 'seed', kind: 'seed', label: L('种子', 'Seed'), default: 0, overriddenBy: 'seed' },
    ],
  },

  // ----- Music module -----
  {
    type: 'music.plan',
    category: 'music',
    module: 'music',
    title: L('乐谱规划', 'Plan Score'),
    description: L(
      '只运行符号规划，输出可编辑 ABC 乐谱。需要提供乐谱规划能力（score）的音乐 Endpoint，ACE-Step 不支持。',
      'Plan only → editable ABC. Needs a music endpoint with score planning (score); ACE-Step has none.',
    ),
    inputs: [
      { id: 'style', type: 'style', label: L('风格', 'Style') },
      { id: 'lyrics', type: 'lyrics', label: L('歌词', 'Lyrics') },
      { id: 'seed', type: 'int', label: L('种子', 'Seed'), optional: true },
    ],
    outputs: [{ id: 'abc', type: 'abc', label: L('乐谱', 'Score') }],
    params: musicParams
      .filter((p) => p.id !== 'semantic_sampling' && p.id !== 'cfg_scale')
      .map((p) => (p.id === 'cot' ? { ...p, advanced: false, options: COT_OPTIONS.filter((o) => o.value !== 'off') } : p)),
  },
  {
    type: 'music.generate',
    category: 'music',
    module: 'music',
    title: L('生成歌曲', 'Generate Song'),
    description: L(
      '风格标签 + 歌词 → 带人声与伴奏的完整歌曲，48kHz 立体声；可设时长。乐谱输入只有部分模型支持。',
      'Style tags + lyrics → full song, 48 kHz stereo, optional duration. Score input: some models only.',
    ),
    inputs: [
      { id: 'style', type: 'style', label: L('风格', 'Style') },
      { id: 'lyrics', type: 'lyrics', label: L('歌词', 'Lyrics') },
      { id: 'abc', type: 'abc', label: partial(L('乐谱', 'Score')), optional: true },
      { id: 'seed', type: 'int', label: L('种子', 'Seed'), optional: true },
    ],
    outputs: [
      { id: 'audio', type: 'audio', label: L('音频', 'Audio') },
      { id: 'abc', type: 'abc', label: partial(L('乐谱', 'Score')) },
    ],
    params: [
      genSource('music'),
      MUSIC_DURATION,
      ...musicParams,
      { id: 'output_format', kind: 'select', label: L('输出格式', 'Format'), default: 'flac', options: FORMAT_OPTIONS },
    ],
  },

  // ----- Upscaling -----
  {
    type: 'image.upscale',
    category: 'image',
    module: 'image',
    title: L('图像超分', 'Upscale Image'),
    description: L(
      '超分放大图片：×2 / ×4 或直接到 2K / 4K / 8K（长边最大 8192），可选照片、写实、插画模型，或 SeedVR2 扩散修复（长边 ≤ 4096）。在图像 Endpoint 上运行。',
      'Upscales an image ×2 / ×4 or straight to 2K / 4K / 8K (long edge up to 8192) with photo, realistic or illustration models, or SeedVR2 diffusion restoration (long edge ≤ 4096). Runs on the image endpoint.',
    ),
    inputs: [{ id: 'image', type: 'image', label: L('图片', 'Image') }],
    outputs: [{ id: 'image', type: 'image', label: L('高清图', 'Upscaled') }],
    params: [
      {
        id: 'size',
        kind: 'select',
        label: L('输出尺寸', 'Output size'),
        default: 'x2',
        options: UPSCALE_SIZES.image,
      },
      {
        id: 'model',
        kind: 'select',
        label: L('超分模型', 'Model'),
        default: 'realesrgan-x4plus',
        options: UPSCALE_MODELS.filter((m) => m.kinds.includes('image')).map((m) => ({ value: m.id, label: m.title })),
      },
    ],
  },
  {
    type: 'video.upscale',
    category: 'video',
    module: 'image',
    title: L('视频超分', 'Upscale Video'),
    description: L(
      '超分视频：×2 或直接到 1080p / 2K / 4K（长边最大 3840），保留原音轨；可选通用、降噪、动画模型逐帧超分，或 SeedVR2 时序扩散修复（长边 ≤ 2560）。在图像 Endpoint 上运行。',
      'Upscales a video ×2 or straight to 1080p / 2K / 4K (long edge up to 3840), keeping the audio; general, denoise or animation models frame by frame, or SeedVR2 temporal diffusion restoration (long edge ≤ 2560). Runs on the image endpoint.',
    ),
    inputs: [{ id: 'video', type: 'video', label: L('视频', 'Video') }],
    outputs: [{ id: 'video', type: 'video', label: L('高清视频', 'Upscaled') }],
    params: [
      {
        id: 'size',
        kind: 'select',
        label: L('输出尺寸', 'Output size'),
        default: 'x2',
        options: UPSCALE_SIZES.video,
      },
      {
        id: 'model',
        kind: 'select',
        label: L('超分模型', 'Model'),
        default: 'realesr-general-x4v3',
        options: UPSCALE_MODELS.filter((m) => m.kinds.includes('video')).map((m) => ({ value: m.id, label: m.title })),
      },
    ],
  },
  {
    type: 'video.lipsync',
    category: 'video',
    module: 'video',
    title: L('对口型', 'Lip-sync'),
    description: L(
      '让视频里人物的口型对上一段语音或歌声（LatentSync 1.6 + MediaPipe）。输出 25fps、原分辨率，单次最长 60 秒；画面里要有清晰的人脸。' +
        '在「视频 · 生成 + 超分 + 对口型」Endpoint 上运行，可接在视频生成之后、超分之前。',
      'Re-animates the mouth in a clip to match speech or vocals (LatentSync 1.6 + MediaPipe). 25 fps, source resolution, up to 60 s; needs a clearly visible face. ' +
        'Runs on the video generate + upscale + lip-sync endpoint — put it after generation and before upscaling.',
    ),
    inputs: [
      { id: 'video', type: 'video', label: L('视频', 'Video') },
      { id: 'audio', type: 'audio', label: L('语音 / 歌声', 'Voice / vocals') },
    ],
    outputs: [{ id: 'video', type: 'video', label: L('对口型视频', 'Lip-synced') }],
    params: [
      {
        id: 'fit',
        kind: 'select',
        label: L('时长', 'Length'),
        default: 'video',
        options: [
          { value: 'video', label: L('跟视频一样长（音频裁剪 / 补静音）', 'Match the video (trim / pad audio)') },
          { value: 'audio', label: L('跟音频一样长（视频往返循环）', 'Match the audio (loop the video)') },
        ],
      },
      {
        id: 'audio_offset',
        kind: 'number',
        label: L('音频起点（秒）', 'Audio start (s)'),
        help: L('从音频的第几秒开始对口型，例如 MV 里取副歌那一段', 'Where in the audio to start, e.g. the chorus of a song'),
        default: 0,
        min: 0,
        max: 600,
        step: 0.5,
      },
      { id: 'steps', kind: 'slider', label: L('推理步数', 'Steps'), default: 20, min: 10, max: 50, step: 1, advanced: true },
      {
        id: 'guidance',
        kind: 'slider',
        label: L('口型强度', 'Guidance'),
        help: L(
          '越高口型越贴合音频，过高会不自然（推荐 1.5）',
          'Higher follows the audio more closely; too high looks unnatural (1.5 recommended)',
        ),
        default: 1.5,
        min: 1,
        max: 3,
        step: 0.1,
        advanced: true,
      },
      { id: 'seed', kind: 'seed', label: L('种子', 'Seed'), default: 1247, advanced: true },
    ],
  },
  {
    type: 'video.extend',
    category: 'video',
    module: 'video',
    title: L('视频续写', 'Extend Video'),
    description: L(
      '接着上一段往下拍：取上一段的尾帧作为首帧，按提示词生成下一段（首帧生视频），再自动拼接成一条更长的视频。可以串联多个续写节点做长视频；画幅沿用上一段。',
      'Continues a clip: the last frame becomes the next shot’s first frame (first-frame → video), then both are joined into one longer video. Chain several to build long videos; keeps the aspect ratio.',
    ),
    inputs: [
      { id: 'video', type: 'video', label: L('上一段', 'Previous clip') },
      { id: 'prompt', type: 'text', label: L('接下来发生什么', 'What happens next'), optional: true },
      { id: 'last_frame', type: 'image', label: L('结束画面', 'End frame'), optional: true },
      { id: 'seed', type: 'int', label: L('种子', 'Seed'), optional: true },
    ],
    outputs: [
      { id: 'video', type: 'video', label: L('拼接后', 'Joined') },
      { id: 'segment', type: 'video', label: L('新的一段', 'New segment') },
    ],
    params: [
      {
        id: 'prompt',
        kind: 'prompt',
        label: L('接下来发生什么', 'What happens next'),
        default: '',
        overriddenBy: 'prompt',
        promptFor: 'video',
        help: L(
          '只写这一段的新内容；人物外貌、场景描述最好和上一段保持一致',
          'Describe only the new action; keep characters and setting consistent',
        ),
      },
      { id: 'duration_seconds', kind: 'slider', label: L('新一段时长（秒）', 'New segment (s)'), default: 6, min: 4, max: 15, step: 1 },
      {
        id: 'join',
        kind: 'switch',
        label: L('自动拼接', 'Join automatically'),
        help: L('关闭时只输出新的一段（之后可以用成片节点统一拼接）', 'Off: only output the new segment'),
        default: true,
      },
      { id: 'seed', kind: 'seed', label: L('种子', 'Seed'), default: 0, overriddenBy: 'seed' },
    ],
  },
  {
    type: 'image.grid_split',
    category: 'image',
    title: L('宫格切分', 'Split Grid'),
    description: L(
      '把宫格拼图（如「多机位九宫格」「四宫格分镜」预设生成的图）切成单张，全部存入作品；输出第几格可选，接到视频生成做首帧。本地运行。',
      'Cuts a grid image (e.g. the 9-angle or 4-panel presets) into single frames, all saved to Works; outputs the chosen cell, e.g. as a first frame. Runs locally.',
    ),
    inputs: [{ id: 'image', type: 'image', label: L('宫格图', 'Grid image') }],
    outputs: [{ id: 'image', type: 'image', label: L('选中的格', 'Chosen cell') }],
    params: [
      {
        id: 'grid',
        kind: 'select',
        label: L('宫格', 'Grid'),
        default: '3x3',
        options: ['2x2', '3x3', '4x4', '5x5', '2x3', '3x2', '1x2', '2x1'].map((g) => ({
          value: g,
          label: L(`${g.replace('x', ' × ')}（行 × 列）`, `${g.replace('x', ' × ')} (rows × cols)`),
        })),
      },
      {
        id: 'pick',
        kind: 'number',
        label: L('输出第几格', 'Output cell #'),
        default: 1,
        min: 1,
        max: 25,
        help: L('从左上角开始按行编号', 'Numbered row by row from the top left'),
      },
      {
        id: 'inset',
        kind: 'slider',
        label: L('去分隔线（%）', 'Trim gutters (%)'),
        default: 0.6,
        min: 0,
        max: 5,
        step: 0.1,
        advanced: true,
      },
    ],
  },
  {
    type: 'edit.compose',
    category: 'video',
    title: L('成片', 'Compose'),
    description: L(
      '把多段视频按顺序拼成一条成片：硬切或叠化转场、配乐（循环到片长；对白 / 演唱出现时自动压低）、片尾淡出、字幕（SRT 或每行一句自动铺时间轴，作为可开关的字幕轨，并另存 .srt）。本地运行。',
      'Joins clips in order into one film: cuts or dissolves, background music (looped; ducks under dialogue / vocals), fade-out, subtitles (SRT, or one line per caption spread over the timeline) as a soft subtitle track plus an .srt file. Runs locally.',
    ),
    inputs: [
      ...Array.from({ length: 8 }, (_, i) => ({
        id: `clip_${i + 1}`,
        type: 'video' as PortType,
        label: L(`片段 ${i + 1}`, `Clip ${i + 1}`),
        optional: i > 0,
      })),
      { id: 'bgm', type: 'audio', label: L('配乐', 'Music'), optional: true },
      { id: 'subtitles', type: 'text', label: L('字幕', 'Subtitles'), optional: true },
    ],
    outputs: [{ id: 'video', type: 'video', label: L('成片', 'Film') }],
    params: [
      {
        id: 'transition',
        kind: 'select',
        label: L('转场', 'Transition'),
        default: 'cut',
        options: [
          { value: 'cut', label: L('硬切', 'Cut') },
          { value: 'fade', label: L('叠化', 'Dissolve') },
        ],
      },
      {
        id: 'transition_seconds',
        kind: 'slider',
        label: L('叠化时长（秒）', 'Dissolve (s)'),
        default: 0.5,
        min: 0.2,
        max: 2,
        step: 0.1,
        advanced: true,
      },
      {
        id: 'audio',
        kind: 'select',
        label: L('原声', 'Clip audio'),
        default: 'duck',
        options: [
          { value: 'duck', label: L('保留，配乐自动避让', 'Keep, duck the music') },
          { value: 'mix', label: L('保留，与配乐混合', 'Keep, mix with music') },
          { value: 'mute', label: L('静音，只用配乐', 'Mute, music only') },
        ],
      },
      { id: 'bgm_volume', kind: 'slider', label: L('配乐音量', 'Music volume'), default: 0.6, min: 0, max: 1.5, step: 0.05 },
      {
        id: 'bgm_offset',
        kind: 'number',
        label: L('配乐起点（秒）', 'Music start (s)'),
        default: 0,
        min: 0,
        max: 600,
        step: 0.5,
        advanced: true,
      },
      { id: 'fade_out', kind: 'slider', label: L('片尾淡出（秒）', 'Fade out (s)'), default: 1, min: 0, max: 5, step: 0.5 },
      {
        id: 'loudness',
        kind: 'select',
        label: L('响度', 'Loudness'),
        default: '-16',
        advanced: true,
        help: L('按 EBU R128 把整片响度统一到目标值', 'Normalise the film to a target integrated loudness (EBU R128)'),
        options: [
          { value: 'off', label: L('不调整', 'Leave as is') },
          { value: '-14', label: L('−14 LUFS（流媒体平台）', '−14 LUFS (streaming)') },
          { value: '-16', label: L('−16 LUFS（网络视频）', '−16 LUFS (online video)') },
          { value: '-23', label: L('−23 LUFS（广播）', '−23 LUFS (broadcast)') },
        ],
      },
      {
        id: 'subtitles',
        kind: 'textarea',
        label: L('字幕', 'Subtitles'),
        default: '',
        overriddenBy: 'subtitles',
        help: L(
          '粘贴 SRT，或每行一句（按字数自动分配时间）；也可以连接歌词',
          'Paste SRT, or one caption per line (timed by length); or connect lyrics',
        ),
      },
    ],
  },
  // ----- Character library -----
  {
    type: 'input.character',
    category: 'input',
    title: L('角色', 'Character'),
    description: L(
      '从角色库选一个角色：输出固定的外貌描述（接到提示词 / 分镜，保证每镜一致）和主参考图（接到首帧或参考图）。',
      'Pick a character from the library: outputs its fixed appearance text (for prompts / storyboards) and main reference image.',
    ),
    inputs: [],
    outputs: [
      { id: 'text', type: 'text', label: L('角色描述', 'Description') },
      { id: 'image', type: 'image', label: L('参考图', 'Reference') },
    ],
    params: [{ id: 'characterId', kind: 'character', label: L('角色', 'Character'), default: null }],
  },
  {
    type: 'character.attach',
    category: 'output',
    title: L('存入角色', 'Save to Character'),
    description: L(
      '把生成的图片存进角色库里的某个角色（主图 / 三视图 / 表情九宫格 / 其他）。',
      'Saves an image to a character in the library.',
    ),
    inputs: [{ id: 'image', type: 'image', label: L('图片', 'Image') }],
    outputs: [{ id: 'image', type: 'image', label: L('图片', 'Image') }],
    params: [
      { id: 'characterId', kind: 'character', label: L('角色', 'Character'), default: null },
      {
        id: 'role',
        kind: 'select',
        label: L('用途', 'Role'),
        default: 'other',
        options: [
          { value: 'main', label: L('主参考图', 'Main reference') },
          { value: 'turnaround', label: L('三视图', 'Turnaround') },
          { value: 'expressions', label: L('表情九宫格', 'Expressions') },
          { value: 'other', label: L('其他', 'Other') },
        ],
      },
    ],
  },
  // ----- Speech: Amazon Polly (no endpoint; billed per character by AWS) -----
  {
    type: 'audio.polly',
    category: 'music',
    title: L('配音 · Amazon Polly', 'Text to Speech · Amazon Polly'),
    description: L(
      '用 Amazon Polly 把文字念成语音：不用部署 Endpoint，直接用 AWS 凭证调用，按字符计费（Neural 约每百万字符 16 美元）。中文用 Zhiyu，粤语 Hiujin，英文、日文、韩文都有；长文自动分段再拼接。凭证需要 polly:SynthesizeSpeech 权限。',
      'Speaks text with Amazon Polly: no endpoint to deploy, called with the AWS credentials, billed per character (Neural about $16 per million). Zhiyu for Mandarin, Hiujin for Cantonese, plus English, Japanese and Korean voices; long scripts are split and joined. The credentials need polly:SynthesizeSpeech.',
    ),
    inputs: [{ id: 'text', type: 'text', label: L('台词', 'Script'), optional: true }],
    outputs: [{ id: 'audio', type: 'audio', label: L('语音', 'Speech') }],
    params: [
      { id: 'text', kind: 'textarea', label: L('台词', 'Script'), default: '', overriddenBy: 'text' },
      {
        id: 'voice',
        kind: 'select',
        label: L('音色', 'Voice'),
        default: 'Zhiyu',
        options: [
          { value: 'Zhiyu', label: L('Zhiyu · 普通话女声', 'Zhiyu · Mandarin, female') },
          { value: 'Hiujin', label: L('Hiujin · 粤语女声', 'Hiujin · Cantonese, female') },
          { value: 'Ruth', label: L('Ruth · 美式英语女声', 'Ruth · US English, female') },
          { value: 'Matthew', label: L('Matthew · 美式英语男声', 'Matthew · US English, male') },
          { value: 'Danielle', label: L('Danielle · 美式英语女声', 'Danielle · US English, female') },
          { value: 'Stephen', label: L('Stephen · 美式英语男声', 'Stephen · US English, male') },
          { value: 'Joanna', label: L('Joanna · 美式英语女声', 'Joanna · US English, female') },
          { value: 'Gregory', label: L('Gregory · 美式英语男声', 'Gregory · US English, male') },
          { value: 'Amy', label: L('Amy · 英式英语女声', 'Amy · British English, female') },
          { value: 'Arthur', label: L('Arthur · 英式英语男声', 'Arthur · British English, male') },
          { value: 'Kazuha', label: L('Kazuha · 日语女声', 'Kazuha · Japanese, female') },
          { value: 'Takumi', label: L('Takumi · 日语男声', 'Takumi · Japanese, male') },
          { value: 'Seoyeon', label: L('Seoyeon · 韩语女声', 'Seoyeon · Korean, female') },
        ],
      },
      {
        id: 'engine',
        kind: 'select',
        label: L('引擎', 'Engine'),
        default: 'neural',
        options: [
          { value: 'neural', label: L('Neural · 自然', 'Neural · natural') },
          { value: 'generative', label: L('Generative · 更有情感（部分英文音色）', 'Generative · more expressive (some English voices)') },
        ],
        help: L('音色不支持 Generative 时自动用 Neural', 'Falls back to Neural when the voice has no Generative engine'),
      },
      { id: 'speed', kind: 'slider', label: L('语速', 'Speed'), default: 1, min: 0.5, max: 2, step: 0.05, advanced: true },
    ],
  },
  // ----- Speech (runs on the video endpoint) -----
  {
    type: 'audio.tts',
    category: 'music',
    module: 'video',
    title: L('配音', 'Text to Speech'),
    description: L(
      '把文字念成语音（中文为主，也支持英文），可直接接到「对口型」。在视频 Endpoint 上运行，和对口型同一台实例。',
      'Turns text into speech (Chinese first, English too); connect it to Lip-sync. Runs on the video endpoint, same instance as lip-sync.',
    ),
    inputs: [
      { id: 'text', type: 'text', label: L('台词', 'Script'), optional: true },
      { id: 'ref', type: 'audio', label: L('参考音色（克隆）', 'Voice sample (clone)'), optional: true },
    ],
    outputs: [{ id: 'audio', type: 'audio', label: L('语音', 'Speech') }],
    // Voice priority: connected reference audio > the character's voice sample (clone) > the character's preset voice > the preset voice chosen here
    params: [
      { id: 'text', kind: 'textarea', label: L('台词', 'Script'), default: '', overriddenBy: 'text' },
      { id: 'voice', kind: 'select', label: L('音色', 'Voice'), default: TTS_VOICES[0].value, options: TTS_VOICES },
      {
        id: 'characterId',
        kind: 'character',
        label: L('角色（可选）', 'Character (optional)'),
        default: null,
        help: L('有声音样本就克隆角色的声音，否则用它绑定的预置音色', 'Clones the character’s voice sample if any, else its preset voice'),
      },
      {
        id: 'clone_engine',
        kind: 'select',
        label: L('克隆引擎', 'Clone engine'),
        default: 'cosyvoice',
        options: [
          { value: 'cosyvoice', label: L('CosyVoice3 · 音色最像（推荐）', 'CosyVoice3 · closest timbre (recommended)') },
          { value: 'qwen-clone', label: L('Qwen3-TTS Base · 发音最准', 'Qwen3-TTS Base · most accurate') },
        ],
        advanced: true,
      },
      {
        id: 'ref_text',
        kind: 'text',
        label: L('参考音频原文（可选）', 'Sample transcript (optional)'),
        default: '',
        advanced: true,
        help: L('不填会自动识别；填准了克隆效果更好', 'Auto-transcribed when empty; an exact transcript improves cloning'),
      },
      {
        id: 'instruct',
        kind: 'text',
        label: L('语气（可选）', 'Delivery (optional)'),
        default: '',
        help: L('如：用温柔的语气、激动地喊出来、像新闻播报一样', 'e.g. gently, shouting with excitement, like a news anchor'),
      },
      { id: 'speed', kind: 'slider', label: L('语速', 'Speed'), default: 1, min: 0.5, max: 2, step: 0.05, advanced: true },
    ],
  },
  {
    type: 'audio.transcribe',
    category: 'text',
    module: 'video',
    title: L('语音识别 → 字幕', 'Transcribe → Subtitles'),
    description: L(
      '识别视频或音频里的语音 / 歌声，输出带时间轴的 SRT 字幕（可直接接「成片」的字幕输入）和纯文本。',
      'Transcribes speech / vocals in a video or audio into timed SRT subtitles (connect to Compose) and plain text.',
    ),
    inputs: [
      { id: 'video', type: 'video', label: L('视频', 'Video'), optional: true },
      { id: 'audio', type: 'audio', label: L('音频', 'Audio'), optional: true },
    ],
    outputs: [
      { id: 'srt', type: 'text', label: L('SRT 字幕', 'SRT') },
      { id: 'text', type: 'text', label: L('文本', 'Text') },
    ],
    params: [
      {
        id: 'language',
        kind: 'select',
        label: L('语言', 'Language'),
        default: 'auto',
        options: [
          { value: 'auto', label: L('自动识别', 'Auto') },
          { value: 'zh', label: L('中文', 'Chinese') },
          { value: 'en', label: L('英文', 'English') },
        ],
      },
    ],
  },
  // ----- Image editing -----
  {
    type: 'image.cutout',
    category: 'image',
    module: 'image',
    title: L('抠图', 'Remove Background'),
    description: L(
      '去掉背景，输出透明背景的 PNG（人像、产品、物体）。在图像 Endpoint 上运行。',
      'Removes the background, outputs a transparent PNG. Runs on the image endpoint.',
    ),
    inputs: [{ id: 'image', type: 'image', label: L('图片', 'Image') }],
    outputs: [{ id: 'image', type: 'image', label: L('透明 PNG', 'Cutout') }],
    params: [
      {
        id: 'mode',
        kind: 'select',
        label: L('类型', 'Subject'),
        default: 'general',
        options: [
          { value: 'general', label: L('通用 · 物体 / 产品（BiRefNet_dynamic）', 'General · objects / products') },
          { value: 'portrait', label: L('人像 · 头发细节（BiRefNet_HR-matting）', 'Portrait · hair detail') },
        ],
      },
    ],
  },
  {
    type: 'image.outpaint',
    category: 'image',
    module: 'image',
    title: L('扩图', 'Outpaint'),
    description: L(
      '把图片扩展到新的画幅（如 1:1 → 9:16），自动补全画面外的内容；原图保持在中间不变。',
      'Extends an image to a new aspect ratio (e.g. 1:1 → 9:16), filling in the surroundings; the original stays in the middle.',
    ),
    inputs: [{ id: 'image', type: 'image', label: L('图片', 'Image') }],
    outputs: [{ id: 'image', type: 'image', label: L('扩展后', 'Extended') }],
    params: [
      {
        id: 'aspect',
        kind: 'select',
        label: L('目标画幅', 'Target aspect'),
        default: '9:16',
        options: ASPECT_OPTS(Object.keys(IMAGE_ASPECTS)),
      },
      { id: 'prompt', kind: 'textarea', label: L('补全内容（可选）', 'What to fill (optional)'), default: '' },
      { id: 'seed', kind: 'seed', label: L('种子', 'Seed'), default: 0, advanced: true },
    ],
  },
  {
    type: 'video.wan',
    category: 'video',
    module: 'video',
    title: L('生成视频（Wan2.2）', 'Generate Video (Wan2.2)'),
    description: L(
      'Wan2.2 A14B：中文提示词理解最好的开源视频模型（Apache-2.0）。文生视频，或连接首帧做图生视频；480p / 720p，16fps，单段 1–5 秒，没有原生声音（可接配音 / 音乐 + 对口型）。',
      'Wan2.2 A14B — the open video model with the best Chinese prompt understanding (Apache-2.0). Text → video, or image → video with a first frame; 480p / 720p, 16 fps, 1–5 s, no native audio.',
    ),
    inputs: [
      { id: 'prompt', type: 'text', label: L('提示词', 'Prompt'), optional: true },
      { id: 'first_frame', type: 'image', label: L('首帧', 'First frame'), optional: true },
      { id: 'seed', type: 'int', label: L('种子', 'Seed'), optional: true },
    ],
    outputs: [{ id: 'video', type: 'video', label: L('视频', 'Video') }],
    params: [
      { id: 'prompt', kind: 'prompt', label: L('提示词', 'Prompt'), default: '', overriddenBy: 'prompt', promptFor: 'video' },
      { id: 'duration_seconds', kind: 'slider', label: L('时长（秒）', 'Duration (s)'), default: 5, min: 1, max: 5, step: 0.5 },
      {
        id: 'aspect_ratio',
        kind: 'select',
        label: L('画幅', 'Aspect'),
        default: '16:9',
        options: ASPECT_OPTS(VIDEO_ASPECTS.filter((a) => a !== 'auto')),
      },
      {
        id: 'short_edge',
        kind: 'select',
        label: L('分辨率', 'Resolution'),
        default: '480',
        options: [
          { value: '480', label: L('480p（快）', '480p (fast)') },
          { value: '720', label: L('720p（慢约 2.5 倍）', '720p (~2.5× slower)') },
        ],
      },
      {
        id: 'negative_prompt',
        kind: 'textarea',
        label: L('反向提示词', 'Negative prompt'),
        default: '',
        advanced: true,
        help: L('留空用 Wan 官方推荐的中文反向提示词', 'Empty = Wan’s recommended negative prompt'),
      },
      { id: 'steps', kind: 'slider', label: L('步数', 'Steps'), default: 20, min: 8, max: 40, step: 1, advanced: true },
      { id: 'seed', kind: 'seed', label: L('种子', 'Seed'), default: 0, overriddenBy: 'seed' },
    ],
  },
  {
    type: 'audio.separate',
    category: 'music',
    module: 'video',
    title: L('人声分离', 'Separate Stems'),
    description: L(
      '把歌曲拆成人声 + 伴奏（Mel-Band RoFormer），或人声 / 鼓 / 贝斯 / 其他四轨（Demucs）。人声可以直接接「对口型」「语音识别」，伴奏可以重新混音。',
      'Splits a song into vocals + instrumental (Mel-Band RoFormer) or vocals / drums / bass / other (Demucs). Feed vocals to Lip-sync or Transcribe.',
    ),
    inputs: [{ id: 'audio', type: 'audio', label: L('歌曲', 'Song') }],
    outputs: [
      { id: 'vocals', type: 'audio', label: L('人声', 'Vocals') },
      { id: 'instrumental', type: 'audio', label: L('伴奏', 'Instrumental') },
      { id: 'drums', type: 'audio', label: L('鼓（四轨）', 'Drums (4 stems)') },
      { id: 'bass', type: 'audio', label: L('贝斯（四轨）', 'Bass (4 stems)') },
    ],
    params: [
      {
        id: 'mode',
        kind: 'select',
        label: L('分离方式', 'Mode'),
        default: 'vocals',
        options: [
          { value: 'vocals', label: L('人声 + 伴奏（更干净）', 'Vocals + instrumental (cleaner)') },
          { value: '4stems', label: L('四轨：人声 / 鼓 / 贝斯 / 其他', '4 stems: vocals / drums / bass / other') },
        ],
      },
    ],
  },
  {
    type: 'video.avatar',
    category: 'video',
    module: 'video',
    title: L('数字人', 'Digital Human'),
    description: L(
      '一张人像（或一段视频）+ 一段语音 / 歌声 → 人物开口说话或唱歌的视频，带自然的头部和上身动作，支持长音频（InfiniteTalk）。可以接「配音」或「人声分离」的人声。',
      'Portrait (or a clip) + speech / vocals → a talking or singing video with natural head and body motion, long audio supported (InfiniteTalk). Connect Text to Speech or separated vocals.',
    ),
    inputs: [
      { id: 'image', type: 'image', label: L('人像', 'Portrait') },
      { id: 'audio', type: 'audio', label: L('语音 / 歌声', 'Voice / vocals') },
      { id: 'prompt', type: 'text', label: L('描述', 'Description'), optional: true },
    ],
    outputs: [{ id: 'video', type: 'video', label: L('视频', 'Video') }],
    params: [
      {
        id: 'prompt',
        kind: 'textarea',
        label: L('人物与场景描述（可选）', 'Person & scene (optional)'),
        default: '',
        overriddenBy: 'prompt',
      },
      {
        id: 'resolution',
        kind: 'select',
        label: L('分辨率', 'Resolution'),
        default: '480',
        options: [
          { value: '480', label: L('480p', '480p') },
          { value: '720', label: L('720p（更慢）', '720p (slower)') },
        ],
      },
      { id: 'steps', kind: 'slider', label: L('步数', 'Steps'), default: 20, min: 8, max: 40, step: 1, advanced: true },
      { id: 'seed', kind: 'seed', label: L('种子', 'Seed'), default: 42, advanced: true },
    ],
  },
  // ----- Local video tools (ffmpeg, no cloud resources) -----
  {
    type: 'video.frame',
    category: 'video',
    title: L('截取画面', 'Grab Frame'),
    description: L(
      '从视频里截一帧做成图片：首帧、尾帧或指定时间点。常用于「尾帧 → 下一段的首帧」接续镜头，或做封面、参考图。本地运行。',
      'Grabs a still from a video — first, last or at a given time. Use the last frame as the next shot’s first frame, or as a cover / reference. Runs locally.',
    ),
    inputs: [{ id: 'video', type: 'video', label: L('视频', 'Video') }],
    outputs: [{ id: 'image', type: 'image', label: L('画面', 'Frame') }],
    params: [
      {
        id: 'at',
        kind: 'select',
        label: L('位置', 'Position'),
        default: 'last',
        options: [
          { value: 'first', label: L('首帧', 'First frame') },
          { value: 'last', label: L('尾帧', 'Last frame') },
          { value: 'time', label: L('指定时间', 'At a time') },
        ],
      },
      { id: 'time', kind: 'number', label: L('时间（秒）', 'Time (s)'), default: 0, min: 0, max: 3600, step: 0.1 },
    ],
  },
  {
    type: 'video.trim',
    category: 'video',
    title: L('片段截取', 'Trim Clip'),
    description: L(
      '截取视频中的一段（保留音轨）。时长填 0 表示截到结尾。本地运行。',
      'Cuts a section of a video (audio kept). Duration 0 = to the end. Runs locally.',
    ),
    inputs: [{ id: 'video', type: 'video', label: L('视频', 'Video') }],
    outputs: [{ id: 'video', type: 'video', label: L('片段', 'Clip') }],
    params: [
      { id: 'start', kind: 'number', label: L('开始（秒）', 'Start (s)'), default: 0, min: 0, max: 3600, step: 0.1 },
      { id: 'duration', kind: 'number', label: L('时长（秒）', 'Duration (s)'), default: 0, min: 0, max: 3600, step: 0.1 },
    ],
  },

  {
    type: 'music.procedural',
    category: 'music',
    title: L('程序配乐', 'Procedural Music'),
    description: L(
      '在本机用编曲引擎 muser 编排并渲染一段纯音乐（不用模型、不收费，几秒钟一首，第一次用时自动下载引擎）：七种情绪各有配器、和声进行、鼓手；时长精确，结尾停在主和弦上；可填镜头起点让段落和强拍落在剪辑点上。同一组参数同一个种子出同一首，换种子换一首。也可以由 Agent 直接写编曲（muser 工程 JSON）。',
      'Arranges and renders instrumental music on this machine with the muser engine (no model, free, seconds per track; the engine downloads on first use): seven moods with their own instruments, chords and drummer; exact length, ends on the tonic; give scene starts and sections / downbeats land on the cuts. Same settings and seed give the same track, a new seed a new one. The agent can also write the arrangement itself (a muser project JSON).',
    ),
    inputs: [],
    outputs: [{ id: 'audio', type: 'audio', label: L('音频', 'Audio') }],
    params: [
      {
        id: 'mood',
        kind: 'select',
        label: L('情绪', 'Mood'),
        default: 'calm',
        options: [
          { value: 'calm', label: L('平静（合成钢琴 + 铺底 + 大提琴）', 'Calm (synth piano + pad + cello)') },
          { value: 'hopeful', label: L('希望（电钢琶音 + 弦乐 + 长笛）', 'Hopeful (e-piano + strings + flute)') },
          { value: 'bright', label: L('明快（马林巴 + 尼龙吉他）', 'Bright (marimba + nylon guitar)') },
          { value: 'tech', label: L('科技（合成器 + 909 鼓）', 'Tech (synths + 909 drums)') },
          { value: 'warm', label: L('温暖（尼龙吉他 + Wurly + 颤音琴）', 'Warm (nylon guitar + Wurly + vibes)') },
          { value: 'tense', label: L('紧张（脉冲低音 + 拨弦 + 暗铺底）', 'Tense (pulse bass + pizzicato + drone)') },
          { value: 'cinematic', label: L('电影感（弦乐 + 合唱 + 低鼓）', 'Cinematic (strings + choir + low drums)') },
          { value: 'sad', label: L('忧伤（钢琴 + 大提琴 + 弦乐）', 'Sad (piano + cello + strings)') },
          { value: 'epic', label: L('史诗（弦乐 + 合唱 + 铜管 + 战鼓）', 'Epic (strings + choir + brass + drums)') },
          { value: 'playful', label: L('俏皮（拨弦 + 钟琴 + 单簧管）', 'Playful (pizzicato + glockenspiel + clarinet)') },
          { value: 'mystery', label: L('神秘（暗铺底 + 钢片琴 + 低音拨弦）', 'Mystery (drone + celesta + pizzicato bass)') },
          { value: 'romantic', label: L('浪漫（钢琴 + 弦乐 + 长笛）', 'Romantic (piano + strings + flute)') },
          { value: 'lofi', label: L('Lo-fi（电钢 + 颤音琴 + Lo-fi 鼓）', 'Lo-fi (e-piano + vibes + lo-fi drums)') },
          { value: 'chinese', label: L('国风（五声拨弦 + 笛子 + 拇指琴）', 'Chinese (pentatonic plucks + flute + kalimba)') },
          { value: 'chiptune', label: L('8-bit 游戏（芯片音色）', '8-bit game (chiptune)') },
          { value: 'edm', label: L('动感电子（浩室鼓 + 超级锯齿）', 'EDM (house drums + supersaw)') },
          { value: 'jazz', label: L('爵士（萨克斯 + 行走贝斯 + 摇摆鼓）', 'Jazz (sax + walking bass + swing drums)') },
          { value: 'rock', label: L('摇滚（钢弦吉他 + 摇滚鼓）', 'Rock (steel guitar + rock drums)') },
          { value: 'hiphop', label: L('嘻哈（钢琴 + 808 + Boom bap 鼓）', 'Hip-hop (piano + 808 + boom bap drums)') },
        ],
      },
      { id: 'seconds', kind: 'number', label: L('时长（秒）', 'Length (s)'), default: 30, min: 6, max: 900, step: 1 },
      { id: 'seed', kind: 'seed', label: L('种子', 'Seed'), default: 0 },
      {
        id: 'bpm',
        kind: 'number',
        label: L('速度（BPM，0 = 自动）', 'Tempo (BPM, 0 = auto)'),
        default: 0,
        min: 0,
        max: 200,
        step: 1,
        advanced: true,
      },
      { id: 'key', kind: 'text', label: L('调（如 Am、C，空 = 自动）', 'Key (e.g. Am, C; empty = auto)'), default: '', advanced: true },
      {
        id: 'lift_at',
        kind: 'number',
        label: L('高潮起点（秒，0 = 不要）', 'Lift at (s, 0 = none)'),
        help: L(
          'B 段（换和声、加鼓或旋律）从这里开始；留空取中间',
          'Where the B section (new chords, drums or melody) starts; empty = the middle',
        ),
        default: null,
        min: 0,
        max: 900,
        step: 1,
        advanced: true,
      },
      {
        id: 'cues',
        kind: 'text',
        label: L('镜头起点（秒，逗号分隔）', 'Scene starts (s, comma-separated)'),
        help: L(
          '段落边界和强拍对齐到这些时间（每段整小节，必要时加一个 2/4 小节，速度微调 ≤8%）；离得太近的点会并入前一段',
          'Section starts and downbeats land on these times (whole bars per segment, a 2/4 bar when needed, tempo nudged ≤8%); points too close together merge',
        ),
        default: '',
        advanced: true,
      },
      {
        id: 'arrangement',
        kind: 'textarea',
        label: L('编曲（muser 工程 JSON，可选）', 'Arrangement (muser project JSON, optional)'),
        help: L(
          '填了就按这份编曲渲染（情绪、速度、调等参数不再使用），按时长截断并淡出；一般由 Agent 写',
          'When set, this arrangement is rendered instead (mood, tempo, key are ignored), cut to the length with a fade; usually written by the agent',
        ),
        default: '',
        advanced: true,
      },
    ],
  },
  // ----- Code-generated animation (rendered locally) -----
  {
    type: 'motion.scene',
    category: 'motion',
    title: L('代码动画', 'Code Animation'),
    description: L(
      '用代码画一段动画（Remotion 组件或 HTML + GSAP）：画面只由时间决定，在本机的隔离浏览器里逐帧渲染成视频。可选画风组件库；可接入文字（props.text）、图片（props.image）、配音（作为这一段的声音，时长跟随配音）和字幕（SRT，画风的字幕组件显示）。代码和参数不变时直接复用上次的结果。',
      'Draws an animation in code (a Remotion component or HTML + GSAP): every frame is a function of time, rendered locally in an isolated browser. Optional style kits; connect text (props.text), an image (props.image), a voice-over (the clip audio; duration follows it) and captions (SRT, shown by the style kit). Unchanged code and settings reuse the previous render.',
    ),
    inputs: [
      { id: 'text', type: 'text', label: L('文字', 'Text'), optional: true },
      { id: 'image', type: 'image', label: L('图片', 'Image'), optional: true },
      { id: 'voice', type: 'audio', label: L('配音', 'Voice-over'), optional: true },
      { id: 'captions', type: 'text', label: L('字幕', 'Captions'), optional: true },
    ],
    outputs: [{ id: 'video', type: 'video', label: L('视频', 'Video') }],
    params: [
      {
        id: 'engine',
        kind: 'select',
        label: L('引擎', 'Engine'),
        default: 'remotion',
        options: [
          { value: 'remotion', label: L('Remotion（React）', 'Remotion (React)') },
          { value: 'html', label: L('HTML + GSAP', 'HTML + GSAP') },
        ],
      },
      {
        id: 'style',
        kind: 'select',
        label: L('画风', 'Style'),
        default: '',
        help: L(
          '把画风的组件库装进工程（import ... from "../../kit/<名字>"），仅 Remotion',
          'Installs the style kit (import ... from "../../kit/<name>"); Remotion only',
        ),
        options: [{ value: '', label: L('不用画风', 'None') }, ...MOTION_STYLES.map((s) => ({ value: s.id, label: s.label }))],
        optionsFrom: 'motion-styles',
      },
      {
        id: 'code',
        kind: 'code',
        label: L('场景代码', 'Scene code'),
        default: MOTION_DEFAULT_CODE.en,
        defaultZh: MOTION_DEFAULT_CODE.zh,
        help: L(
          'Remotion：default export 一个 React 组件；HTML：完整的 index.html（根元素带 data-composition-id，GSAP 时间线注册到 window.__timelines）。多个文件用 // @file 名字 分隔。不能联网、不能用随机数和当前时间',
          'Remotion: default-export a React component. HTML: a full index.html (root element with data-composition-id, GSAP timeline registered in window.__timelines). Separate files with // @file name. No network, randomness or wall-clock time',
        ),
      },
      { id: 'seconds', kind: 'number', label: L('时长（秒）', 'Duration (s)'), default: 5, min: 0.5, max: 120, step: 0.5 },
      {
        id: 'sfx',
        kind: 'textarea',
        label: L('音效', 'Sound effects'),
        default: '',
        advanced: true,
        help: L(
          '每行一个：「秒数 名字 [音量]」，例如 0.4 whoosh、2.1 ding 0.6。可用：whoosh、swish、pop、click、tick、ding、chime、rise、impact、thud（本机合成）',
          'One per line: "<seconds> <name> [volume]", e.g. 0.4 whoosh, 2.1 ding 0.6. Available: whoosh, swish, pop, click, tick, ding, chime, rise, impact, thud (synthesised locally)',
        ),
      },
      {
        id: 'models',
        kind: 'textarea',
        label: L('3D 素材', '3D assets'),
        default: '',
        advanced: true,
        help: L(
          '每行一个：「m01 素材id」，镜头里用 <Model3D id="m01" …> 摆进画面（import 自 "../../slate/model3d"），仅 Remotion，最多 3 个',
          'One per line: "m01 <asset id>"; the scene places it with <Model3D id="m01" …> (import from "../../slate/model3d"). Remotion only, at most 3',
        ),
      },
      {
        id: 'fit_voice',
        kind: 'switch',
        label: L('时长跟随配音', 'Fit duration to voice-over'),
        default: true,
        help: L('接了配音时，时长 = 配音长度 + 0.4 秒', 'With a voice-over connected: duration = voice length + 0.4 s'),
      },
      {
        id: 'aspect',
        kind: 'select',
        label: L('画面比例', 'Aspect ratio'),
        default: '16:9',
        options: [
          { value: '16:9', label: L('16:9 横屏', '16:9 landscape') },
          { value: '9:16', label: L('9:16 竖屏', '9:16 portrait') },
          { value: '1:1', label: L('1:1 方形', '1:1 square') },
          { value: '4:3', label: L('4:3 经典', '4:3 classic') },
          { value: '3:4', label: L('3:4 竖版', '3:4 portrait') },
          { value: '4:5', label: L('4:5 竖图', '4:5 portrait') },
        ],
      },
      {
        id: 'resolution',
        kind: 'select',
        label: L('清晰度', 'Resolution'),
        default: '1080',
        options: [
          { value: '1080', label: L('1080p', '1080p') },
          { value: '720', label: L('720p（更快）', '720p (faster)') },
        ],
      },
      {
        id: 'fps',
        kind: 'select',
        label: L('帧率', 'Frame rate'),
        default: '30',
        advanced: true,
        options: ['24', '25', '30', '60'].map((v) => ({ value: v, label: L(`${v} fps`, `${v} fps`) })),
      },
      {
        id: 'safe_zone',
        kind: 'select',
        label: L('短视频安全区', 'Short-video safe zone'),
        default: 'none',
        help: L(
          '竖屏发到短视频平台时，平台的按钮、标题和导航栏会盖住画面的边缘：选一个平台，字幕自动避开，画面代码可以读到安全区（SAFE）',
          'On short-video apps the buttons, title and nav bar cover the edges of a vertical video: pick the platform and captions keep clear; scene code can read the zone (SAFE)',
        ),
        options: [{ value: 'none', label: L('不需要', 'None') }, ...SAFE_ZONES.map((z) => ({ value: z.id, label: z.label }))],
      },
      {
        id: 'caption_mode',
        kind: 'select',
        label: L('字幕方式', 'Captions'),
        default: 'burn',
        help: L(
          '烧进画面：画风套件把字幕画在画面里；外挂：画面里不画字幕，成片节点把各镜头的字幕合成一条可开关的字幕轨并另存 .srt，导出剪映草稿时是可编辑的文字',
          "Burned in: the style kit draws captions into the picture. Soft: no captions in the picture; the Compose node joins every scene's captions into a switchable subtitle track plus an .srt, and a JianYing draft gets them as editable text",
        ),
        options: [
          { value: 'burn', label: L('烧进画面', 'Burned in') },
          { value: 'soft', label: L('外挂字幕', 'Soft subtitles') },
        ],
      },
    ],
  },

  // ----- Human in the loop -----
  {
    type: 'human.review',
    category: 'human',
    title: L('人工审核', 'Human Review'),
    description: L(
      '流程在此暂停，等待你查看上游结果：通过则继续（文本可先修改），驳回则终止任务。会发送通知提醒你审核。',
      'Pauses the run until you review the upstream result: approve to continue (text can be edited first) or reject to stop. You get a notification.',
    ),
    inputs: [{ id: 'value', type: 'any', label: L('待审内容', 'To review') }],
    outputs: [{ id: 'value', type: 'any', label: L('通过的内容', 'Approved') }],
    params: [
      {
        id: 'instructions',
        kind: 'textarea',
        label: L('审核说明', 'Instructions'),
        help: L('告诉审核人要看什么，例如「检查歌词是否押韵、有无敏感词」', 'What the reviewer should check'),
        default: '',
      },
      { id: 'allowEdit', kind: 'switch', label: L('允许修改文本', 'Allow editing text'), default: true },
      {
        id: 'timeoutHours',
        kind: 'number',
        label: L('超时（小时，0 = 不限）', 'Timeout (hours, 0 = none)'),
        default: 24,
        min: 0,
        max: 720,
        advanced: true,
      },
    ],
  },

  {
    type: 'quality.check',
    category: 'human',
    title: L('质量检查', 'Quality Check'),
    description: L(
      '自动检查上游结果：技术指标（文件、时长、分辨率、音轨、字数）+ 可选的本机 Agent 按标准评分（文本与图片）。不合格时可终止、转人工审核或仅记录。',
      'Automatically checks the upstream result: technical rules (file, duration, resolution, audio track, length) plus optional local-agent scoring against your criteria (text and images). On failure: stop, hand over to a human, or just record.',
    ),
    inputs: [{ id: 'value', type: 'any', label: L('待检内容', 'To check') }],
    outputs: [
      { id: 'value', type: 'any', label: L('通过的内容', 'Passed') },
      { id: 'report', type: 'text', label: L('检查报告', 'Report') },
    ],
    params: [
      {
        id: 'mode',
        kind: 'select',
        label: L('检查方式', 'Mode'),
        default: 'auto',
        options: [
          { value: 'auto', label: L('技术检查 + AI 评审', 'Technical + AI') },
          { value: 'technical', label: L('仅技术检查', 'Technical only') },
          { value: 'ai', label: L('仅 AI 评审', 'AI only') },
        ],
      },
      {
        id: 'criteria',
        kind: 'textarea',
        label: L('检查标准', 'Criteria'),
        help: L('写给 AI 质检员，例如「歌词押韵、主歌副歌结构完整、无敏感词」「画面中文字清晰、人物手指正常」', 'For the AI reviewer'),
        default: '',
      },
      { id: 'minScore', kind: 'number', label: L('AI 及格分（0–10）', 'Pass score (0–10)'), default: 7, min: 0, max: 10 },
      {
        id: 'onFail',
        kind: 'select',
        label: L('不合格时', 'On failure'),
        default: 'review',
        options: [
          { value: 'review', label: L('转人工审核', 'Ask a human') },
          { value: 'retry', label: L('自动重抽（换种子重新生成），仍不过再转人工', 'Redraw with a new seed, then ask a human') },
          { value: 'fail', label: L('终止任务', 'Stop the run') },
          { value: 'continue', label: L('仅记录，继续', 'Record and continue') },
        ],
      },
      {
        id: 'maxRetries',
        kind: 'number',
        label: L('最多重抽次数', 'Max redraws'),
        help: L('仅「自动重抽」时生效；每次都会重新调用云端生成，产生费用', 'Only for “redraw”; each redraw re-runs cloud generation'),
        default: 2,
        min: 1,
        max: 10,
      },
      {
        id: 'minSeconds',
        kind: 'number',
        label: L('最短时长（秒，音视频）', 'Min duration (s)'),
        default: 0,
        min: 0,
        max: 600,
        advanced: true,
      },
      {
        id: 'minEdge',
        kind: 'number',
        label: L('最小短边（像素，图视频）', 'Min short edge (px)'),
        default: 0,
        min: 0,
        max: 4096,
        advanced: true,
      },
      { id: 'minChars', kind: 'number', label: L('最少字数（文本）', 'Min characters'), default: 0, min: 0, max: 20000, advanced: true },
      { id: 'requireAudio', kind: 'switch', label: L('视频必须有音轨', 'Video needs audio'), default: true, advanced: true },
      {
        id: 'timeoutHours',
        kind: 'number',
        label: L('转人工后超时（小时）', 'Human timeout (h)'),
        default: 24,
        min: 0,
        max: 720,
        advanced: true,
      },
    ],
  },

  // ----- Outputs -----
  {
    type: 'output.save',
    category: 'output',
    title: L('保存作品', 'Save to Library'),
    description: L('把图片/视频/音频以指定名称收藏到作品库。', 'Name and favorite media in the library.'),
    inputs: [{ id: 'media', type: 'media', label: L('作品', 'Media') }],
    outputs: [],
    params: [{ id: 'name', kind: 'text', label: L('作品名', 'Name'), default: 'My work', defaultZh: '我的作品' }],
  },
  {
    type: 'output.text',
    category: 'output',
    title: L('查看文本', 'Show Text'),
    description: L('显示上游文本/歌词/乐谱/提示词，可保存。', 'Show and optionally save text.'),
    inputs: [{ id: 'value', type: 'text', label: L('内容', 'Value') }],
    outputs: [],
    params: [{ id: 'save', kind: 'switch', label: L('保存到作品库', 'Save'), default: false }],
  },
];

export const NODE_TYPE_MAP: Record<string, NodeTypeSpec> = Object.fromEntries(NODE_TYPES.map((n) => [n.type, n]));

/** Text-like ports are interchangeable; media accepts any media. */
export function portsCompatible(from: PortType, to: PortType): boolean {
  if (from === to) return true;
  // Human-review ports are "any": they pass the upstream value through unchanged
  if (from === 'any' || to === 'any') return true;
  const textual: PortType[] = ['text', 'style', 'lyrics', 'abc'];
  if (textual.includes(from) && textual.includes(to)) return true;
  return to === 'media' && ['audio', 'image', 'video'].includes(from);
}

export const randomSeed31 = () => Math.floor(Math.random() * 2 ** 31);

/**
 * Redraw: return a copy of the graph with fresh random seeds on every node that has a seed param.
 * Used for batch runs (runs 2..N) and for automatic redraws after a failed quality check.
 */
export function reseedGraph(graph: WorkflowGraph, only?: Set<string>): WorkflowGraph {
  const g: WorkflowGraph = structuredClone(graph);
  for (const n of g.nodes) {
    if (only && !only.has(n.id)) continue;
    const spec = NODE_TYPE_MAP[n.type];
    if (!spec?.params.some((p) => p.kind === 'seed')) continue;
    n.data.params = { ...n.data.params, seed: randomSeed31() };
    if (n.type === 'input.seed') n.data.params.randomize = false; // already replaced by a new fixed seed
  }
  return g;
}

/** Default params of a node type; lang = 'zh' uses the Chinese example text where a param has one (default English) */
export function defaultParams(type: string, lang: 'zh' | 'en' = 'en'): Record<string, unknown> {
  const spec = NODE_TYPE_MAP[type];
  const pick = (p: ParamSpec) => (lang === 'zh' && p.defaultZh !== undefined ? p.defaultZh : p.default);
  return spec ? Object.fromEntries(spec.params.map((p) => [p.id, structuredClone(pick(p) ?? null)])) : {};
}

export interface GraphIssue {
  nodeId?: string;
  edgeId?: string;
  message: string;
}

/**
 * Layered layout for "Tidy up" (graphs written by an agent are laid out on the server first, then again on the canvas with real heights):
 * one column per topological depth from left to right, nodes stacked by height within a column. heightOf defaults to an estimate from port rows.
 */
export function layoutGraph(
  graph: WorkflowGraph,
  heightOf: (node: WorkflowNode) => number = estimateNodeHeight,
  opts: { colWidth?: number; gap?: number } = {},
): WorkflowGraph {
  const colWidth = opts.colWidth ?? 360;
  const gap = opts.gap ?? 40;
  const depth = new Map<string, number>(graph.nodes.map((n) => [n.id, 0]));
  for (let k = 0; k < graph.nodes.length; k++)
    for (const e of graph.edges) depth.set(e.target, Math.max(depth.get(e.target) ?? 0, (depth.get(e.source) ?? 0) + 1));
  const cols = new Map<number, WorkflowNode[]>();
  for (const n of graph.nodes) {
    const d = depth.get(n.id) ?? 0;
    cols.set(d, [...(cols.get(d) ?? []), n]);
  }
  const pos = new Map<string, { x: number; y: number }>();
  for (const [d, list] of cols) {
    let y = 0;
    for (const n of list) {
      pos.set(n.id, { x: d * colWidth, y });
      y += heightOf(n) + gap;
    }
  }
  return { ...graph, nodes: graph.nodes.map((n) => ({ ...n, position: pos.get(n.id) ?? n.position })) };
}

/** Node height estimate when the real size is unknown: header + mode / params area + one row per port (same row height as canvas nodes) */
export function estimateNodeHeight(node: { type: string }): number {
  const spec = NODE_TYPES.find((t) => t.type === node.type);
  const rows = Math.max(spec?.inputs.length ?? 1, spec?.outputs.length ?? 1, 1);
  return 120 + rows * 26;
}

/** Check a graph for structural problems; `lang` selects the language of the messages (default English) */
export function validateGraph(graph: WorkflowGraph, lang: 'zh' | 'en' = 'en'): GraphIssue[] {
  const zh = lang === 'zh';
  const issues: GraphIssue[] = [];
  const ids = new Set<string>();
  for (const n of graph.nodes) {
    if (ids.has(n.id)) issues.push({ nodeId: n.id, message: zh ? `节点 ID 重复：${n.id}` : `Duplicate node ID: ${n.id}` });
    ids.add(n.id);
    if (!NODE_TYPE_MAP[n.type]) issues.push({ nodeId: n.id, message: zh ? `未知节点类型：${n.type}` : `Unknown node type: ${n.type}` });
  }
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const used = new Set<string>();
  for (const e of graph.edges) {
    const s = byId.get(e.source),
      t = byId.get(e.target);
    if (!s || !t) {
      issues.push({ edgeId: e.id, message: zh ? `连线 ${e.id} 指向不存在的节点` : `Edge ${e.id} points to a missing node` });
      continue;
    }
    const sp = NODE_TYPE_MAP[s.type]?.outputs.find((p) => p.id === e.sourceHandle);
    const tp = NODE_TYPE_MAP[t.type]?.inputs.find((p) => p.id === e.targetHandle);
    if (!sp || !tp) {
      issues.push({ edgeId: e.id, message: zh ? `连线 ${e.id} 指向不存在的端口` : `Edge ${e.id} points to a missing port` });
      continue;
    }
    if (!portsCompatible(sp.type, tp.type))
      issues.push({ edgeId: e.id, message: zh ? `类型不匹配 ${sp.type} → ${tp.type}` : `Type mismatch ${sp.type} → ${tp.type}` });
    const key = `${e.target}:${e.targetHandle}`;
    if (used.has(key)) issues.push({ edgeId: e.id, message: zh ? `输入 ${key} 存在多条连线` : `Input ${key} has more than one edge` });
    used.add(key);
  }
  for (const n of graph.nodes) {
    const spec = NODE_TYPE_MAP[n.type];
    if (!spec) continue;
    for (const p of spec.inputs) {
      if (p.optional) continue;
      const connected = graph.edges.some((e) => e.target === n.id && e.targetHandle === p.id);
      if (!connected && !spec.params.some((q) => q.overriddenBy === p.id))
        issues.push({
          nodeId: n.id,
          message: zh
            ? `节点 ${n.id} 的必填输入「${p.label.zh}」未连接`
            : `Required input "${p.label.en}" of node ${n.id} is not connected`,
        });
    }
  }
  for (const n of graph.nodes)
    for (const r of paramRefs(n.data?.params)) {
      if (r === n.id)
        issues.push({
          nodeId: n.id,
          message: zh ? `节点 ${n.id} 的提示词引用了自己（@{${r}}）` : `Node ${n.id} references itself (@{${r}})`,
        });
      else if (!byId.has(r))
        issues.push({
          nodeId: n.id,
          message: zh ? `节点 ${n.id} 引用的节点 @{${r}} 不存在` : `Node ${n.id} references a missing node @{${r}}`,
        });
    }
  if (topoSort(graph) === null) issues.push({ message: zh ? '工作流存在循环依赖' : 'The workflow has a dependency cycle' });
  return issues;
}

// ---------------- @ references in prompts ----------------
/** @{nodeId} in a prompt / text param references another node's output: text is substituted in place, images / videos / audio become reference inputs (video generation nodes) */
export const REF_RE = /@\{([A-Za-z0-9_.-]+)\}/g;
export const refToken = (nodeId: string) => `@{${nodeId}}`;
/** Node ids referenced in node params (deduplicated, in order of appearance) */
export function paramRefs(params: Record<string, unknown> | undefined): string[] {
  const ids: string[] = [];
  for (const v of Object.values(params ?? {}))
    if (typeof v === 'string') for (const m of v.matchAll(REF_RE)) if (!ids.includes(m[1])) ids.push(m[1]);
  return ids;
}
/** Dependencies: edges + @ references (referenced nodes must also finish first) */
export function dependencyEdges(graph: WorkflowGraph): { source: string; target: string }[] {
  const ids = new Set(graph.nodes.map((n) => n.id));
  const out = graph.edges.map((e) => ({ source: e.source, target: e.target }));
  for (const n of graph.nodes)
    for (const r of paramRefs(n.data?.params)) if (ids.has(r) && r !== n.id) out.push({ source: r, target: n.id });
  return out;
}

export function topoSort(graph: WorkflowGraph): string[] | null {
  const indeg = new Map(graph.nodes.map((n) => [n.id, 0]));
  const deps = dependencyEdges(graph);
  for (const e of deps) if (indeg.has(e.target)) indeg.set(e.target, (indeg.get(e.target) ?? 0) + 1);
  const queue = [...indeg].filter(([, d]) => d === 0).map(([id]) => id);
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const e of deps)
      if (e.source === id) {
        const d = (indeg.get(e.target) ?? 0) - 1;
        indeg.set(e.target, d);
        if (d === 0) queue.push(e.target);
      }
  }
  return order.length === graph.nodes.length ? order : null;
}

// ---------------- Quick generation per module → minimal workflow ----------------
const nodeOf = (id: string, type: string, x: number, y: number, params: Record<string, unknown>, lang: 'zh' | 'en'): WorkflowNode => ({
  id,
  type,
  position: { x, y },
  data: { params: { ...defaultParams(type, lang), ...params } },
});
const edge = (source: string, sourceHandle: string, target: string, targetHandle: string): WorkflowEdge => ({
  id: `${source}.${sourceHandle}-${target}.${targetHandle}`,
  source,
  sourceHandle,
  target,
  targetHandle,
});

/** `lang` selects the default work name and example params (default English) */
export function simpleSongGraph(req: MusicRequest & { title?: string }, lang: 'zh' | 'en' = 'en'): WorkflowGraph {
  const node = (id: string, type: string, x: number, y: number, params: Record<string, unknown>) => nodeOf(id, type, x, y, params, lang);
  const plan = req.mode === 'plan';
  const nodes = [
    node('style', 'input.style', 0, 0, { style: req.style }),
    node('lyrics', 'input.lyrics', 0, 200, { lyrics: req.lyrics }),
    ...(req.abc ? [node('abc', 'input.abc', 0, 460, { abc: req.abc })] : []),
    node('gen', plan ? 'music.plan' : 'music.generate', 380, 120, {
      ...(plan ? {} : { duration_seconds: req.duration_seconds ?? 0 }),
      cot: req.cot,
      seed: req.seed,
      cfg_scale: req.cfg_scale ?? null,
      abc_sampling: req.abc_sampling ?? {},
      semantic_sampling: req.semantic_sampling ?? {},
      output_format: req.output_format ?? 'flac',
    }),
    plan
      ? node('out', 'output.text', 760, 120, { save: true })
      : node('out', 'output.save', 760, 120, { name: req.title || (lang === 'zh' ? '未命名歌曲' : 'Untitled song') }),
  ];
  const edges = [
    edge('style', 'style', 'gen', 'style'),
    edge('lyrics', 'lyrics', 'gen', 'lyrics'),
    ...(req.abc ? [edge('abc', 'abc', 'gen', 'abc')] : []),
    plan ? edge('gen', 'abc', 'out', 'value') : edge('gen', 'audio', 'out', 'media'),
  ];
  return { nodes, edges };
}

export interface ImageFormInput {
  title?: string;
  prompt: string;
  model_id: string;
  aspect: string;
  long_edge: number;
  num_images: number;
  seed: number;
  negative_prompt?: string;
  steps?: number;
  guidance_scale?: number | null;
  editAssetId?: string | null;
}
/** `lang` selects the example params (default English) */
export function simpleImageGraph(r: ImageFormInput, lang: 'zh' | 'en' = 'en'): WorkflowGraph {
  const node = (id: string, type: string, x: number, y: number, params: Record<string, unknown>) => nodeOf(id, type, x, y, params, lang);
  const nodes = [
    node('gen', 'image.generate', 380, 80, {
      prompt: r.prompt,
      model_id: r.model_id,
      aspect: r.aspect,
      long_edge: String(r.long_edge),
      num_images: r.num_images,
      seed: r.seed,
      negative_prompt: r.negative_prompt ?? '',
      steps: r.steps ?? 0,
      guidance_scale: r.guidance_scale ?? null,
    }),
    node('out', 'output.save', 760, 100, { name: r.title || r.prompt.slice(0, 24) }),
    ...(r.editAssetId ? [node('src', 'input.image', 0, 120, { assetId: r.editAssetId })] : []),
  ];
  const edges = [edge('gen', 'image', 'out', 'media'), ...(r.editAssetId ? [edge('src', 'image', 'gen', 'image')] : [])];
  return { nodes, edges };
}

export interface VideoFormInput {
  title?: string;
  prompt: string;
  task: VideoTask;
  duration_seconds: number;
  aspect_ratio: string;
  seed: number;
  firstFrameAssetId?: string | null;
  lastFrameAssetId?: string | null;
  refImageAssetId?: string | null;
  refVideoAssetId?: string | null;
  refAudioAssetId?: string | null;
  short_edge?: number | string;
}
/** `lang` selects the default work name and example params (default English) */
export function simpleVideoGraph(r: VideoFormInput, lang: 'zh' | 'en' = 'en'): WorkflowGraph {
  const node = (id: string, type: string, x: number, y: number, params: Record<string, unknown>) => nodeOf(id, type, x, y, params, lang);
  const refs: [string, string, string][] = [
    ['firstFrameAssetId', 'input.image', 'first_frame'],
    ['lastFrameAssetId', 'input.image', 'last_frame'],
    ['refImageAssetId', 'input.image', 'ref_image'],
    ['refVideoAssetId', 'input.video', 'ref_video'],
    ['refAudioAssetId', 'input.audio', 'ref_audio'],
  ];
  const nodes: WorkflowNode[] = [
    node('gen', 'video.generate', 400, 80, {
      prompt: r.prompt,
      task: r.task,
      duration_seconds: r.duration_seconds,
      aspect_ratio: r.aspect_ratio,
      short_edge: String(r.short_edge ?? 'auto'),
      seed: r.seed,
    }),
    node('out', 'output.save', 780, 100, { name: r.title || (lang === 'zh' ? '未命名视频' : 'Untitled video') }),
  ];
  const edges: WorkflowEdge[] = [edge('gen', 'video', 'out', 'media')];
  refs.forEach(([key, type, port], i) => {
    const id = (r as any)[key];
    if (!id) return;
    const outPort = type.split('.')[1];
    nodes.push(node(port, type, 0, i * 170, { assetId: id }));
    edges.push(edge(port, outPort, 'gen', port));
  });
  return { nodes, edges };
}

export const STYLE_PRESETS = [
  'Mandopop',
  'City Pop',
  'Funk',
  'Nu-disco',
  'Jazz',
  'Jazz-funk',
  'R&B',
  'Soul',
  'Hip hop',
  'Rock',
  'Heavy metal',
  'Folk',
  'Ballad',
  'EDM',
  'Lo-fi',
  'Chinese traditional',
  'Guofeng',
  'Bossa nova',
  'Indie pop',
  'Synthwave',
  'female vocal',
  'male vocal',
  'warm lead vocal',
  'airy vocal',
  'choir',
  'piano',
  'Rhodes piano',
  'electric guitar',
  'acoustic guitar',
  'electric bass',
  'synth',
  'strings',
  'saxophone',
  'erhu',
  'guzheng',
  'tight drums',
  'brushed drums',
  'upbeat',
  'melancholic',
  'dreamy',
  'energetic',
  'romantic',
  'cinematic',
  'danceable',
];
export const LYRIC_SECTIONS = ['Intro', 'Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Interlude', 'Outro'];

// ---------------- Deployment: instance specs + model variants (incl. quantised) + automatic fitting ----------------
export type GpuArch = 'ampere' | 'ada' | 'hopper' | 'blackwell';
export interface InstanceSpec {
  type: string;
  gpu: string;
  gpus: number;
  vramGB: number;
  ramGB: number;
  arch: GpuArch;
  /** Relative cost tier 1 (cheapest) to 5 (very expensive), for sorting and hints only; see AWS pricing for actual prices */
  costTier: 1 | 2 | 3 | 4 | 5;
  /** us-west-2 SageMaker Hosting on-demand price (USD/hour, AWS Pricing API, queried 2026-11-02); static — other regions may differ, see the AWS pricing page */
  pricePerHour: number;
  isNew?: boolean;
}
/** Ordered by us-west-2 on-demand price, low to high (fitInstances sorts by price again) */
export const INSTANCES: InstanceSpec[] = [
  { type: 'ml.g6.xlarge', gpu: 'L4', gpus: 1, vramGB: 24, ramGB: 16, arch: 'ada', costTier: 1, pricePerHour: 1.1267 },
  { type: 'ml.g5.xlarge', gpu: 'A10G', gpus: 1, vramGB: 24, ramGB: 16, arch: 'ampere', costTier: 1, pricePerHour: 1.408 },
  { type: 'ml.g6.2xlarge', gpu: 'L4', gpus: 1, vramGB: 24, ramGB: 32, arch: 'ada', costTier: 1, pricePerHour: 1.222 },
  { type: 'ml.g5.2xlarge', gpu: 'A10G', gpus: 1, vramGB: 24, ramGB: 32, arch: 'ampere', costTier: 1, pricePerHour: 1.515 },
  { type: 'ml.g5.4xlarge', gpu: 'A10G', gpus: 1, vramGB: 24, ramGB: 64, arch: 'ampere', costTier: 2, pricePerHour: 2.03 },
  { type: 'ml.g5.8xlarge', gpu: 'A10G', gpus: 1, vramGB: 24, ramGB: 128, arch: 'ampere', costTier: 3, pricePerHour: 3.06 },
  {
    type: 'ml.g7.2xlarge',
    gpu: 'RTX PRO 4500',
    gpus: 1,
    vramGB: 32,
    ramGB: 32,
    arch: 'blackwell',
    costTier: 3,
    isNew: true,
    pricePerHour: 3.15,
  },
  {
    type: 'ml.g7.4xlarge',
    gpu: 'RTX PRO 4500',
    gpus: 1,
    vramGB: 32,
    ramGB: 64,
    arch: 'blackwell',
    costTier: 3,
    isNew: true,
    pricePerHour: 3.8026,
  },
  { type: 'ml.g6e.xlarge', gpu: 'L40S', gpus: 1, vramGB: 48, ramGB: 32, arch: 'ada', costTier: 2, pricePerHour: 2.6054 },
  { type: 'ml.g6e.2xlarge', gpu: 'L40S', gpus: 1, vramGB: 48, ramGB: 64, arch: 'ada', costTier: 2, pricePerHour: 2.8026 },
  { type: 'ml.g6e.4xlarge', gpu: 'L40S', gpus: 1, vramGB: 48, ramGB: 128, arch: 'ada', costTier: 3, pricePerHour: 3.7553 },
  {
    type: 'ml.g7.8xlarge',
    gpu: 'RTX PRO 4500',
    gpus: 1,
    vramGB: 32,
    ramGB: 128,
    arch: 'blackwell',
    costTier: 3,
    isNew: true,
    pricePerHour: 5.1078,
  },
  {
    type: 'ml.g7e.2xlarge',
    gpu: 'RTX PRO 6000',
    gpus: 1,
    vramGB: 96,
    ramGB: 64,
    arch: 'blackwell',
    costTier: 3,
    isNew: true,
    pricePerHour: 4.2039,
  },
  {
    type: 'ml.g7e.4xlarge',
    gpu: 'RTX PRO 6000',
    gpus: 1,
    vramGB: 96,
    ramGB: 128,
    arch: 'blackwell',
    costTier: 3,
    isNew: true,
    pricePerHour: 4.9977,
  },
  {
    type: 'ml.g7e.8xlarge',
    gpu: 'RTX PRO 6000',
    gpus: 1,
    vramGB: 96,
    ramGB: 256,
    arch: 'blackwell',
    costTier: 4,
    isNew: true,
    pricePerHour: 6.5853,
  },
  {
    type: 'ml.g7e.12xlarge',
    gpu: 'RTX PRO 6000',
    gpus: 2,
    vramGB: 96,
    ramGB: 512,
    arch: 'blackwell',
    costTier: 4,
    isNew: true,
    pricePerHour: 10.3576,
  },
  {
    type: 'ml.g7e.24xlarge',
    gpu: 'RTX PRO 6000',
    gpus: 4,
    vramGB: 96,
    ramGB: 1024,
    arch: 'blackwell',
    costTier: 4,
    isNew: true,
    pricePerHour: 20.7152,
  },
  { type: 'ml.p4de.24xlarge', gpu: 'A100 80GB', gpus: 8, vramGB: 80, ramGB: 1152, arch: 'ampere', costTier: 5, pricePerHour: 31.5641 },
  { type: 'ml.p5.48xlarge', gpu: 'H100 80GB', gpus: 8, vramGB: 80, ramGB: 2048, arch: 'hopper', costTier: 5, pricePerHour: 63.296 },
  {
    type: 'ml.g7e.48xlarge',
    gpu: 'RTX PRO 6000',
    gpus: 8,
    vramGB: 96,
    ramGB: 2048,
    arch: 'blackwell',
    costTier: 5,
    isNew: true,
    pricePerHour: 41.4304,
  },
];
export const INSTANCE_MAP: Record<string, InstanceSpec> = Object.fromEntries(INSTANCES.map((i) => [i.type, i]));

export type Quant = 'bf16' | 'fp8' | 'int8' | 'nf4' | 'gguf-q2' | 'gguf-q4' | 'gguf-q8';
/** Weight sources: one or more Hugging Face repos (pinned revision), selected by file name or glob */
export interface WeightsSpec {
  /** S3 prefix; defaults to the module prefix */
  prefix?: string;
  /** Hint shown when the download is refused (gated repo), e.g. "accept the license on the model page first" */
  gatedHint?: string;
  sources: {
    repo: string;
    /** Commit SHA or branch; prefer a full 40-character SHA so every deployment gets the same weights */
    revision?: string;
    /** Subdirectory in the weights directory (omitted = root) */
    subdir?: string;
    /** Exact file list (may include repo subpaths; files are flattened on download) */
    files?: string[];
    /** Or select / exclude with globs */
    allow?: string[];
    ignore?: string[];
  }[];
}
/** Model weight license (required for models in the local YAML; built-in models are all permissively licensed) */
export interface ModelLicense {
  id: string;
  name?: string;
  url?: string;
  /** true = commercial use allowed; false = non-commercial; 'restricted' = regional / revenue / use restrictions */
  commercial?: boolean | 'restricted';
}
export interface ModelVariant {
  id: string;
  /** builtin = permissively licensed model shipped with the code; local = from the local YAML config (config/models.local.yaml, not committed) */
  source?: 'builtin' | 'local';
  license?: ModelLicense;
  /** Deployment (image flavor + weights cache key); inferred from family / runtime when omitted */
  deploy?: { flavor: ImageFlavor; weightsKey: string };
  /** Where the weights come from (for caching in S3); built-in weight manifests live in sagemaker/infra/stage_weights.py, local YAML models declare them here */
  weights?: WeightsSpec;
  module: ModuleKind;
  title: { zh: string; en: string };
  note: { zh: string; en: string };
  model: string;
  /** Variants of one model (original / quantised) share a family; recommendations only compare within a family */
  family: string;
  /** When a variant is worth using despite lower quality, e.g. more VRAM headroom */
  useCase?: { zh: string; en: string };
  quant: Quant;
  /** Built-in runtimes; runtimes from sagemaker/extensions/ use their own names */
  runtime: 'diffusers' | 'sdcpp' | 'avatar' | 'ace-step' | (string & {});
  /** Extra capabilities the runtime provides beyond the profile (e.g. score = score planning); inferred from runtime when omitted (variantCaps) */
  capabilities?: Capability[];
  /** VRAM per GPU, minimum GPU count, host memory, and supported GPU architectures (FP8 needs Ada / Hopper / Blackwell) */
  vramGB: number;
  gpus: number;
  ramGB: number;
  archs?: GpuArch[];
  /**
   * Smallest VRAM per GPU the runtime can still run on (e.g. by offloading part of the model to host memory), slower than
   * vramGB. Only widens the instance-pool fallbacks (fallbackCandidates); recommendations still need vramGB.
   */
  fallbackVramGB?: number;
  /** Only deploy on these instance families (e.g. ['g7e', 'g7']): for models validated on some families only, or that rely on offloading on smaller GPUs */
  instanceFamilies?: string[];
  /** Quality 1–5 (relative to the original) */
  quality: 1 | 2 | 3 | 4 | 5;
  /** @deprecated Use recommendVariant() */
  recommended?: boolean;
  experimental?: boolean;
  /** Capability limits, e.g. text-to-video only */
  limits?: { zh: string; en: string };
  /** Video: maximum native short edge in pixels; higher resolutions need upscaling */
  maxShortEdge?: number;
  /** Arguments passed to the deploy script */
  deployArgs: string[];
}
const V = (v: ModelVariant) => v;

/** Native resolution limit of a variant (shown when picking a variant to deploy): short edge for video, long edge for images */
export function nativeResolution(v: ModelVariant): { zh: string; en: string } | null {
  if (v.module === 'video' && v.maxShortEdge) {
    const [w, h] = videoSize('16:9', v.maxShortEdge);
    return { zh: `${v.maxShortEdge}p（16:9 为 ${w}×${h}）`, en: `${v.maxShortEdge}p (${w}×${h} at 16:9)` };
  }
  if (v.module === 'image') {
    const m = IMAGE_MODELS.find((x) => x.id === v.model);
    if (m) return { zh: `长边 ${m.maxEdge}px`, en: `${m.maxEdge}px long edge` };
  }
  return null;
}
const FP8_ARCH: GpuArch[] = ['ada', 'hopper', 'blackwell'];
export const MODEL_VARIANTS: ModelVariant[] = [
  V({
    id: 'zimage-fp8',
    family: 'zimage',
    module: 'image',
    model: 'Tongyi-MAI/Z-Image-Turbo',
    quant: 'fp8',
    runtime: 'diffusers',
    vramGB: 13,
    gpus: 1,
    ramGB: 16,
    archs: FP8_ARCH,
    quality: 4,
    title: { zh: 'Z-Image Turbo · FP8', en: 'Z-Image Turbo · FP8' },
    note: { zh: '8 步出图，最快最省', en: '8 steps, fastest and cheapest' },
    deployArgs: ['--default-model', 'Tongyi-MAI/Z-Image-Turbo', '--quant', 'fp8'],
  }),
  V({
    id: 'zimage-bf16',
    family: 'zimage',
    module: 'image',
    model: 'Tongyi-MAI/Z-Image-Turbo',
    quant: 'bf16',
    runtime: 'diffusers',
    vramGB: 21,
    gpus: 1,
    ramGB: 32,
    quality: 5,
    title: { zh: 'Z-Image Turbo · 原版 BF16', en: 'Z-Image Turbo · BF16' },
    note: { zh: '24GB 单卡即可', en: 'Fits a 24 GB GPU' },
    deployArgs: ['--default-model', 'Tongyi-MAI/Z-Image-Turbo', '--quant', 'bf16'],
  }),
  V({
    id: 'flux2-klein-bf16',
    family: 'flux2-klein',
    module: 'image',
    model: 'black-forest-labs/FLUX.2-klein-4B',
    quant: 'bf16',
    runtime: 'diffusers',
    vramGB: 17,
    gpus: 1,
    ramGB: 16,
    quality: 4,
    title: { zh: 'FLUX.2 klein 4B · 原版 BF16', en: 'FLUX.2 klein 4B · BF16' },
    note: { zh: '轻量，少步数', en: 'Compact, few steps' },
    deployArgs: ['--default-model', 'black-forest-labs/FLUX.2-klein-4B', '--quant', 'bf16'],
  }),
  V({
    id: 'wan22-a14b-q8',
    family: 'wan',
    module: 'video',
    model: 'QuantStack/Wan2.2-T2V-A14B-GGUF + Wan2.2-I2V-A14B-GGUF',
    quant: 'gguf-q8',
    runtime: 'sdcpp',
    vramGB: 30,
    gpus: 1,
    ramGB: 64,
    quality: 4,
    title: { zh: 'Wan2.2 A14B · GGUF Q8（文生 + 图生）', en: 'Wan2.2 A14B · GGUF Q8 (T2V + I2V)' },
    note: { zh: 'Apache-2.0；中文提示词最好；权重约 68 GB', en: 'Apache-2.0; best Chinese prompts; ~68 GB of weights' },
    limits: {
      zh: '16fps，单段最长约 5 秒（81 帧），没有原生声音；长视频用「续写」',
      en: '16 fps, ≤5 s (81 frames) per clip, no native audio; use Extend for longer videos',
    },
    maxShortEdge: 720,
    deployArgs: ['--runtime', 'sdcpp', '--video-model', 'wan22', '--gguf-quant', 'Q8_0'],
  }),
  V({
    id: 'infinitetalk-14b',
    family: 'infinitetalk',
    module: 'video',
    model: 'MeiGen-AI/InfiniteTalk + Wan-AI/Wan2.1-I2V-14B-480P',
    quant: 'bf16',
    runtime: 'avatar',
    // 96 GB (ml.g7e) keeps everything in VRAM and is fastest; on 32 GB (ml.g7) InfiniteTalk's own offloading / block residency kicks in: it works but is several times slower. 128 GB RAM holds the offloaded weights
    vramGB: 32,
    gpus: 1,
    ramGB: 128,
    instanceFamilies: ['g7e', 'g7'],
    quality: 5,
    title: { zh: 'InfiniteTalk 14B · 数字人', en: 'InfiniteTalk 14B · digital human' },
    note: {
      zh: 'Apache-2.0；HDTF Sync-C 9.18；ml.g7e（96GB）最快，ml.g7（32GB）可用但慢几倍',
      en: 'Apache-2.0; HDTF Sync-C 9.18; fastest on ml.g7e (96 GB), ml.g7 (32 GB) works but several times slower',
    },
    limits: { zh: '480p / 720p，25fps；单次最长 60 秒音频', en: '480p / 720p, 25 fps; up to 60 s of audio per run' },
    maxShortEdge: 720,
    deployArgs: ['--runtime', 'avatar'],
  }),
  // Music: ACE-Step 1.5 (code + weights MIT, the model card allows commercial use): 2B turbo DiT (8 steps) + 5Hz LM 1.7B for structure; the README tier fits in 16 GB
  V({
    id: 'ace-step-15-turbo',
    family: 'ace-step',
    module: 'music',
    model: 'ACE-Step/Ace-Step1.5 (acestep-v15-turbo + 5Hz LM 1.7B)',
    quant: 'bf16',
    runtime: 'ace-step',
    vramGB: 16,
    gpus: 1,
    ramGB: 24,
    instanceFamilies: ['g7', 'g7e'],
    quality: 4,
    license: { id: 'mit', name: 'MIT License', url: 'https://huggingface.co/ACE-Step/Ace-Step1.5', commercial: true },
    title: { zh: 'ACE-Step 1.5 · Turbo + LM 1.7B', en: 'ACE-Step 1.5 · Turbo + LM 1.7B' },
    note: {
      zh: 'MIT 可商用；支持中文 / 粤语等 50 种语言歌词；8 步出歌，单曲十几秒到几十秒；权重约 10 GB',
      en: 'MIT, commercial use; lyrics in 50 languages incl. Chinese / Cantonese; 8 steps, seconds to tens of seconds per song; ~10 GB weights',
    },
    limits: { zh: '单曲 10–600 秒；48kHz 立体声；不支持 ABC 乐谱规划', en: '10–600 s per song; 48 kHz stereo; no ABC score planning' },
    deployArgs: ['--runtime', 'ace-step', '--dit-model', 'acestep-v15-turbo', '--lm-model', 'acestep-5Hz-lm-1.7B'],
  }),
  // Large VRAM: 4B XL-sft DiT (50 steps + CFG, the official "highest quality") + 5Hz LM 4B; the README says ≥24 GB keeps everything resident, the extra is headroom for long songs / several candidates
  V({
    id: 'ace-step-15-xl-sft',
    family: 'ace-step',
    module: 'music',
    model: 'ACE-Step/acestep-v15-xl-sft + 5Hz LM 4B',
    quant: 'bf16',
    runtime: 'ace-step',
    vramGB: 40,
    gpus: 1,
    ramGB: 48,
    // g6e (L40S 48 GB) and g5 (A10G 24 GB, the README's XL + LM 4B tier; the runtime offloads part of the model to host
    // memory when the GPU reports less, slower) only as instance-pool fallbacks: the recommendation stays on g7e
    fallbackVramGB: 24,
    instanceFamilies: ['g7e', 'g7', 'g6e', 'g5'],
    quality: 5,
    license: { id: 'mit', name: 'MIT License', url: 'https://huggingface.co/ACE-Step/acestep-v15-xl-sft', commercial: true },
    title: { zh: 'ACE-Step 1.5 · XL-sft + LM 4B', en: 'ACE-Step 1.5 · XL-sft + LM 4B' },
    useCase: {
      zh: '需要更好的音质和歌词贴合度、能用 96GB 实例时',
      en: 'Better sound and lyric adherence when a 96 GB instance is available',
    },
    note: {
      zh: 'MIT 可商用；官方最高质量配置（50 步）；比 Turbo 慢数倍；权重约 38 GB',
      en: 'MIT, commercial use; the official highest-quality setup (50 steps); several times slower than Turbo; ~38 GB weights',
    },
    limits: { zh: '单曲 10–600 秒；48kHz 立体声；不支持 ABC 乐谱规划', en: '10–600 s per song; 48 kHz stereo; no ABC score planning' },
    deployArgs: ['--runtime', 'ace-step', '--dit-model', 'acestep-v15-xl-sft', '--lm-model', 'acestep-5Hz-lm-4B'],
  }),
];
/** ACE-Step variant → built-in weights cache key (KEYS in sagemaker/infra/stage_weights.py) */
const ACE_STEP_WEIGHTS: Record<string, string> = { 'ace-step-15-turbo': 'ace-step-15', 'ace-step-15-xl-sft': 'ace-step-15-xl' };

export interface InstanceFit {
  instance: InstanceSpec;
  fits: boolean;
  reasons: { zh: string; en: string }[];
}
/** All instance types and whether each meets the variant's VRAM / GPU count / architecture / memory needs (cheapest first) */
/**
 * Instance families the studio deploys to. Older g5 / g6 / g6e capacity is often unavailable for async endpoints, so only
 * the current g7 / g7e families are recommended and used for fallbacks (a variant's own instanceFamilies can narrow this further).
 */
export const DEPLOY_INSTANCE_FAMILIES = ['g7', 'g7e'];

export function fitInstances(v: ModelVariant, prices?: Record<string, number>): InstanceFit[] {
  const price = (i: InstanceSpec) => prices?.[i.type] ?? i.pricePerHour;
  return [...INSTANCES]
    .sort((a, b) => price(a) - price(b))
    .map((i) => {
      const reasons: { zh: string; en: string }[] = [];
      if (i.gpus < v.gpus) reasons.push({ zh: `需要至少 ${v.gpus} 张 GPU`, en: `needs ≥${v.gpus} GPUs` });
      if (i.vramGB < v.vramGB) reasons.push({ zh: `显存不足（需 ${v.vramGB}GB / 卡）`, en: `not enough VRAM (${v.vramGB} GB/GPU)` });
      if (v.archs && !v.archs.includes(i.arch))
        reasons.push({
          zh: `${i.gpu} 不支持 ${v.quant.toUpperCase()}（需 L4/L40S/H100）`,
          en: `${i.gpu} lacks ${v.quant.toUpperCase()} support`,
        });
      if (i.ramGB < v.ramGB) reasons.push({ zh: `内存不足（需 ${v.ramGB}GB）`, en: `not enough RAM (${v.ramGB} GB)` });
      const fam = i.type.split('.')[1];
      if (!DEPLOY_INSTANCE_FAMILIES.includes(fam))
        reasons.push({
          zh: '只用 ml.g7 / ml.g7e 系列（旧系列容量紧张）',
          en: 'only ml.g7 / ml.g7e (older families are capacity-constrained)',
        });
      else if (v.instanceFamilies && !v.instanceFamilies.includes(fam))
        reasons.push({
          zh: `只支持 ${v.instanceFamilies.map((f) => `ml.${f}`).join(' / ')} 系列`,
          en: `only ${v.instanceFamilies.map((f) => `ml.${f}`).join(' / ')} instances`,
        });
      return { instance: i, fits: reasons.length === 0, reasons };
    });
}
/** Automatic fit: the cheapest instance that meets the requirements */
export const recommendInstance = (v: ModelVariant, prices?: Record<string, number>) =>
  fitInstances(v, prices).find((f) => f.fits)?.instance;

/** SageMaker instance pools: at most 5 instance types per endpoint (the primary + up to 4 fallbacks) */
export const MAX_FALLBACK_INSTANCES = 4;
/**
 * Fallback candidates for an endpoint whose primary instance type may have no capacity (SageMaker instance pools).
 * Unlike fitInstances, other families are allowed (e.g. g6e / g6 / g5 when the model fits there); only the hardware
 * (VRAM, RAM, GPU arch) and the variant's own family restriction count. The GPU count must equal the primary's, so a
 * single-GPU model never falls back to a multi-GPU instance whose extra GPUs would sit idle. Cheapest first; instances
 * below vramGB that only qualify through fallbackVramGB (slower) come last.
 */
export function fallbackCandidates(v: ModelVariant, primaryType: string, prices?: Record<string, number>): InstanceSpec[] {
  const primary = INSTANCE_MAP[primaryType];
  if (!primary) return [];
  const price = (i: InstanceSpec) => prices?.[i.type] ?? i.pricePerHour;
  return INSTANCES.filter(
    (i) =>
      i.type !== primary.type &&
      i.gpus === primary.gpus &&
      i.gpus >= v.gpus &&
      i.vramGB >= (v.fallbackVramGB ?? v.vramGB) &&
      i.ramGB >= v.ramGB &&
      (!v.archs || v.archs.includes(i.arch)) &&
      (!v.instanceFamilies || v.instanceFamilies.includes(i.type.split('.')[1])),
  ).sort((a, b) => Number(a.vramGB < v.vramGB) - Number(b.vramGB < v.vramGB) || price(a) - price(b));
}
/** Default fallbacks pre-selected in the deploy wizard: up to 3 candidates costing at most 1.6× the primary, cheapest first */
export function defaultFallbacks(v: ModelVariant, primaryType: string, prices?: Record<string, number>): string[] {
  const primary = INSTANCE_MAP[primaryType];
  if (!primary) return [];
  const cap = (prices?.[primary.type] ?? primary.pricePerHour) * 1.6;
  return fallbackCandidates(v, primaryType, prices)
    .filter((i) => (prices?.[i.type] ?? i.pricePerHour) <= cap)
    .slice(0, 3)
    .map((i) => i.type);
}
/** Same family as the primary (e.g. g7e → g7e) or another family (a "downgrade" such as g7e → g6e) */
export const sameInstanceFamily = (a: string, b: string) => a.split('.')[1] === b.split('.')[1];
/** Price tier (for the $ hint): <$1.6 / <$3 / <$6 / <$25 / higher */
export const priceTier = (p: number): 1 | 2 | 3 | 4 | 5 => (p < 1.6 ? 1 : p < 3 ? 2 : p < 6 ? 3 : p < 25 ? 4 : 5);
export const variantsOf = (m: ModuleKind) => MODEL_VARIANTS.filter((v) => v.module === m);

/**
 * Recommended variant: within a family, find the cheapest instance tier that can run a variant of quality ≥ 3,
 * then pick the highest-quality variant in that tier; ties go to the earlier catalog entry (e.g. FP8 before INT8).
 */
export function recommendVariant(m: ModuleKind, family?: string): ModelVariant | undefined {
  const list = variantsOf(m);
  const fam = family ?? list[0]?.family;
  const cands = list
    .filter((v) => v.family === fam && v.quality >= 3)
    .map((v) => ({ v, inst: recommendInstance(v) }))
    .filter((x) => x.inst);
  if (!cands.length) return list.find((v) => v.family === fam);
  const minTier = Math.min(...cands.map((x) => x.inst!.costTier));
  return cands.filter((x) => x.inst!.costTier === minTier).sort((a, b) => b.v.quality - a.v.quality)[0].v;
}
/** A higher-quality variant of the same family that fits the same instance (if any, there is a "better option at the same price") */
export function betterAtSamePrice(v: ModelVariant): ModelVariant | undefined {
  const inst = recommendInstance(v)?.type;
  if (!inst) return undefined;
  return MODEL_VARIANTS.filter(
    (o) => o.family === v.family && o.id !== v.id && o.quality > v.quality && recommendInstance(o)?.type === inst,
  ).sort((a, b) => b.quality - a.quality)[0];
}

// ---------------- Cold-start optimisation: prebuilt image and S3 weights cache per variant ----------------
/** Runtime images. video / video-plus / image / avatar / music are built in; the others come from sagemaker/extensions/ (not shipped with the sample) */
export type ImageFlavor = 'image' | 'video' | 'video-plus' | 'avatar' | 'music' | (string & {});
/** Old image names → current names (old names in the local model config keep working) */
export const FLAVOR_ALIASES: Record<string, ImageFlavor> = { 'h3-sdcpp': 'video', 'h3-sdcpp-plus': 'video-plus' };
export type KeepWarm = 'none' | 'workhours' | 'always';
/** Image (sagemaker/infra/build_image.py --flavor) and weights cache key (sagemaker/infra/stage_weights.py --key) needed to deploy a variant */
export function deployPlan(v: ModelVariant): { flavor: ImageFlavor; weightsKey: string } {
  if (v.deploy) return { ...v.deploy, flavor: FLAVOR_ALIASES[v.deploy.flavor] ?? v.deploy.flavor };
  if (v.module === 'image') return { flavor: 'image', weightsKey: v.family };
  if (v.family === 'infinitetalk') return { flavor: 'avatar', weightsKey: 'infinitetalk' };
  // Music ACE-Step 1.5 (MIT): music image; built-in weight keys in sagemaker/infra/stage_weights.py (ace-step-15 / ace-step-15-xl)
  if (v.family === 'ace-step') return { flavor: 'music', weightsKey: ACE_STEP_WEIGHTS[v.id] ?? 'ace-step-15' };
  // Other video / music models: the module's built-in image, weights cache key = variant id (models in the local config always set deploy)
  return { flavor: v.module === 'music' ? 'music' : 'video', weightsKey: v.id };
}
/** Rough cold-start estimate in minutes (not measured): range with a prebuilt image and S3-cached weights */
export const COLD_START_MINUTES: Record<ModuleKind, [number, number]> = { image: [5, 10], music: [5, 10], video: [8, 15] };

// ---------------- Generic nodes (canvas: one node per media kind) ----------------
/**
 * Generic nodes: the palette / add-node menu only shows five kinds: text, image, video, audio, script.
 * Switching a node's mode swaps its type for the matching concrete node type (the engine is unchanged; old workflows are unaffected).
 * A concrete type can belong to one or more modes of a generic node; modeOf derives the current mode from (type, params).
 */
export type GenericKind = 'text' | 'image' | 'video' | 'audio' | 'script';
export interface GenericMode {
  /** Mode id (unique within a generic node) */
  id: string;
  /** The concrete node type */
  type: string;
  label: { zh: string; en: string };
  /** Params written when switching to this mode; also used to derive the mode when a type has several */
  params?: Record<string, unknown>;
}
/** "Try:" shortcuts on an empty node: switch to a mode, optionally adding a downstream node (then = a QUICK_ACTIONS id) */
export interface GenericTry {
  id: string;
  mode: string;
  label: { zh: string; en: string };
  params?: Record<string, unknown>;
  then?: string;
}
export interface GenericNodeSpec {
  kind: GenericKind;
  category: NodeCategory;
  label: { zh: string; en: string };
  description: { zh: string; en: string };
  modes: GenericMode[];
  tries: GenericTry[];
}
export const GENERIC_NODES: GenericNodeSpec[] = [
  {
    kind: 'text',
    category: 'text',
    label: L('文本', 'Text'),
    description: L(
      '写文字、让 Agent 写画面描述 / 歌词 / 曲风，或把语音识别成字幕',
      'Write text, or let agents write prompts, lyrics, styles',
    ),
    modes: [
      { id: 'write', type: 'input.text', label: L('自己编写', 'Write') },
      { id: 'image_prompt', type: 'agent.image_prompt', label: L('Agent 画面描述', 'Agent image prompt') },
      { id: 'lyrics', type: 'agent.lyrics', label: L('Agent 写词', 'Agent lyricist') },
      { id: 'lyrics_in', type: 'input.lyrics', label: L('歌词', 'Lyrics') },
      { id: 'style', type: 'agent.style', label: L('Agent 曲风', 'Agent music style') },
      { id: 'style_in', type: 'input.style', label: L('音乐风格', 'Music style') },
      { id: 'template', type: 'text.template', label: L('文本模板', 'Template') },
      { id: 'transcribe', type: 'audio.transcribe', label: L('语音识别 → 字幕', 'Transcribe') },
    ],
    tries: [
      { id: 'write', mode: 'write', label: L('自己编写内容', 'Write it yourself') },
      { id: 't2v', mode: 'write', label: L('文生视频', 'Text to video'), then: 't-video' },
      { id: 't2i', mode: 'write', label: L('文生图', 'Text to image'), then: 't-image' },
      { id: 'lyrics', mode: 'lyrics', label: L('文字写歌词', 'Write lyrics') },
    ],
  },
  {
    kind: 'image',
    category: 'image',
    label: L('图片', 'Image'),
    description: L('文生图 / 图片编辑、上传图片、超分、抠图、扩图、宫格切分', 'Generate / edit, upload, upscale, cut out, outpaint, split'),
    modes: [
      { id: 'generate', type: 'image.generate', label: L('文生图 / 编辑', 'Generate / edit') },
      { id: 'upload', type: 'input.image', label: L('上传图片', 'Upload') },
      { id: 'character', type: 'input.character', label: L('角色参考', 'Character') },
      { id: 'upscale', type: 'image.upscale', label: L('高清（超分）', 'Upscale') },
      { id: 'cutout', type: 'image.cutout', label: L('抠图', 'Cut out') },
      { id: 'outpaint', type: 'image.outpaint', label: L('扩图', 'Outpaint') },
      { id: 'grid', type: 'image.grid_split', label: L('宫格切分', 'Split grid') },
    ],
    tries: [
      { id: 't2i', mode: 'generate', label: L('文生图', 'Text to image') },
      { id: 'upload', mode: 'upload', label: L('上传图片', 'Upload an image') },
      { id: 'i2v', mode: 'generate', label: L('图生视频', 'Image to video'), then: 'i-first' },
      { id: 'character', mode: 'character', label: L('角色参考图', 'Character reference') },
    ],
  },
  {
    kind: 'video',
    category: 'video',
    label: L('视频', 'Video'),
    description: L(
      '文生 / 图生 / 首尾帧 / 参考生视频，超分、对口型、续写、数字人、截帧',
      'Text / image / frames / refs to video and video tools',
    ),
    modes: [
      { id: 't2v', type: 'video.generate', label: L('文生视频', 'Text → video'), params: { task: 't2va' } },
      { id: 'frames', type: 'video.generate', label: L('图生 / 首尾帧', 'Image / frames'), params: { task: 'fl2va' } },
      { id: 'refs', type: 'video.generate', label: L('全能参考', 'References'), params: { task: 'ref2va' } },
      { id: 'auto', type: 'video.generate', label: L('自动判断', 'Auto'), params: { task: 'auto' } },
      { id: 'wan', type: 'video.wan', label: L('文生 / 图生 · Wan2.2', 'Text / image · Wan2.2') },
      { id: 'upscale', type: 'video.upscale', label: L('高清（超分）', 'Upscale') },
      { id: 'lipsync', type: 'video.lipsync', label: L('对口型', 'Lip-sync') },
      { id: 'extend', type: 'video.extend', label: L('续写', 'Extend') },
      { id: 'avatar', type: 'video.avatar', label: L('数字人', 'Digital human') },
      { id: 'frame', type: 'video.frame', label: L('截帧', 'Grab frame') },
      { id: 'trim', type: 'video.trim', label: L('片段截取', 'Trim') },
      { id: 'compose', type: 'edit.compose', label: L('成片拼接', 'Compose') },
      { id: 'motion', type: 'motion.scene', label: L('代码动画', 'Code animation') },
      { id: 'upload', type: 'input.video', label: L('上传视频', 'Upload') },
    ],
    tries: [
      { id: 't2v', mode: 't2v', label: L('文生视频', 'Text to video') },
      { id: 'i2v', mode: 'frames', label: L('首帧生视频', 'First frame to video') },
      { id: 'lipsync', mode: 'lipsync', label: L('对口型', 'Lip-sync') },
      { id: 'avatar', mode: 'avatar', label: L('数字人', 'Digital human') },
    ],
  },
  {
    kind: 'audio',
    category: 'music',
    label: L('音频', 'Audio'),
    description: L('配音、生成歌曲、人声分离、上传音频', 'Speech, songs, stem separation, upload'),
    modes: [
      { id: 'tts', type: 'audio.tts', label: L('文字配音', 'Text to speech') },
      { id: 'song', type: 'music.generate', label: L('生成歌曲', 'Song') },
      { id: 'procedural', type: 'music.procedural', label: L('程序配乐（本机 muser）', 'Procedural music (local, muser)') },
      { id: 'separate', type: 'audio.separate', label: L('人声分离', 'Separate stems') },
      { id: 'upload', type: 'input.audio', label: L('上传音频', 'Upload') },
    ],
    tries: [
      { id: 'tts', mode: 'tts', label: L('文字配音', 'Text to speech') },
      { id: 'song', mode: 'song', label: L('生成歌曲', 'Make a song') },
      { id: 'separate', mode: 'separate', label: L('人声分离', 'Separate vocals') },
      { id: 'upload', mode: 'upload', label: L('上传音频', 'Upload audio') },
    ],
  },
  {
    kind: 'script',
    category: 'agent',
    label: L('脚本', 'Script'),
    description: L('分镜脚本、视频导演提示词、ABC 乐谱', 'Storyboards, video director prompts, ABC scores'),
    modes: [
      { id: 'storyboard', type: 'agent.storyboard', label: L('Agent 分镜脚本', 'Agent storyboard') },
      { id: 'director', type: 'agent.video_director', label: L('Agent 视频导演', 'Agent video director') },
      { id: 'abc', type: 'input.abc', label: L('ABC 乐谱', 'ABC score') },
      { id: 'abc_edit', type: 'agent.abc_edit', label: L('Agent 改谱', 'Agent score editor') },
      { id: 'plan', type: 'music.plan', label: L('乐谱规划', 'Plan score') },
    ],
    tries: [
      { id: 'storyboard', mode: 'storyboard', label: L('剧本生成分镜脚本', 'Story → storyboard') },
      { id: 'director', mode: 'director', label: L('创意生成视频提示词', 'Brief → video prompt') },
      { id: 'abc', mode: 'abc', label: L('自己编写乐谱', 'Write a score') },
    ],
  },
];
export const GENERIC_MAP: Record<GenericKind, GenericNodeSpec> = Object.fromEntries(GENERIC_NODES.map((g) => [g.kind, g])) as Record<
  GenericKind,
  GenericNodeSpec
>;
/** The generic node a node type belongs to (undefined for types outside any generic node, e.g. human review or save) */
export function genericOf(type: string): GenericNodeSpec | undefined {
  return GENERIC_NODES.find((g) => g.modes.some((m) => m.type === type));
}
/** Derive the current mode from type + params: with several modes for a type, match mode.params; otherwise the type's first mode */
export function modeOf(type: string, params: Record<string, unknown> = {}): GenericMode | undefined {
  const g = genericOf(type);
  if (!g) return undefined;
  const same = g.modes.filter((m) => m.type === type);
  return same.find((m) => m.params && Object.entries(m.params).every(([k, v]) => params[k] === v)) ?? same[0];
}

export { WORKFLOW_COVERS, defaultWorkflowCover } from './workflow-covers.ts';

// ---------------- Pluggable model catalog ----------------
/**
 * The built-in catalog (IMAGE_MODELS / MODEL_VARIANTS above) only contains permissively licensed models that can ship with the sample.
 * Models with restrictive licenses (research-only / non-commercial / regional or revenue limits) go into the user's local YAML (config/models.local.yaml, not committed);
 * the server reads it at startup and merges it here; the web app fetches the same data from /api/model-catalog and merges it again.
 */
/** Prompt-writing guide for a model family, used by agents (get_guide / video director node / get_video_prompt_guide) */
export interface ModelGuide {
  family: string;
  module: ModuleKind;
  title: string;
  /** Short summary: capabilities, duration, resolution, prompt tips (merged into get_guide) */
  text: string;
  /** How the video director writes prompts: inline text, or file (relative to the repo root, preferred when present); ref* is for multi-reference mode */
  director?: { text?: string; file?: string; refText?: string; refFile?: string };
  source?: 'builtin' | 'local';
}
export const MODEL_GUIDES: ModelGuide[] = [
  {
    family: 'wan',
    module: 'video',
    title: 'Wan2.2 A14B',
    text: 'Text / image → video, ≤5 s per clip, 16 fps, 480p / 720p, no audio. Prompts can be Chinese or English; Chinese is understood very well.',
    director: {
      text: `Write ONE paragraph of 60–120 words (Chinese or English; keep on-screen text in its original language), in this order:
subject (who / what, appearance) → scene (place, time, weather) → motion (what moves and how, one clear action) →
camera (shot size, angle, lens, ONE explicit camera move such as "slow dolly in", "pan left", "tracking shot", "orbit") →
light and colour (light source, time of day, palette) → style (film stock, animation style, mood).
The clip is at most 5 seconds: describe a single shot, or at most two with an explicit cut. The model generates no audio:
do not describe dialogue, music or sound. When a first frame is supplied, describe how that picture comes to life instead of re-describing it.`,
    },
  },
  {
    family: 'infinitetalk',
    module: 'video',
    title: 'InfiniteTalk',
    text: 'Digital human: one portrait + speech / vocals → a lip-synced talking / singing video, long audio supported; the prompt only needs a short description of motion and emotion.',
  },
  {
    family: 'ace-step',
    module: 'music',
    title: 'ACE-Step 1.5',
    text:
      'style (tags / caption): comma-separated English tags covering genre, mood, vocals (male / female vocal, timbre), main instruments, tempo / BPM, era or production style, ' +
      'e.g. "city pop, upbeat, female vocal, groovy bass, electric piano, 110 bpm, 80s"; a one-sentence natural-language description also works; avoid contradictory tags; under 512 characters. ' +
      'lyrics: one section tag per line [Intro] [Verse] [Pre-Chorus] [Chorus] [Bridge] [Outro] (also [Build] [Drop] [Breakdown] [Instrumental] [Guitar Solo] [Fade Out]), ' +
      'blank line between sections; one modifier is allowed, e.g. [Chorus - anthemic]; Chinese, Cantonese, English and mixed lyrics all work; use [Instrumental] for instrumentals; under 4096 characters. ' +
      'duration_seconds: 10–600 s (up to 10 minutes), estimated from the lyrics when omitted; match the lyrics to the duration (about 2 verses + 2–3 choruses for 2–3 minutes). ' +
      'No ABC score support (cot / abc / plan_only / sampling are ignored). A different seed gives a different arrangement; variations returns several candidates at once.',
  },
];
export interface ModelCatalogExtension {
  profiles?: EndpointProfile[];
  variants?: ModelVariant[];
  imageModels?: ImageModelPreset[];
  guides?: ModelGuide[];
}
export function registerModels(ext: ModelCatalogExtension) {
  for (const p of ext.profiles ?? []) {
    const entry = { ...p, source: p.source ?? 'local' } as EndpointProfile;
    const i = ENDPOINT_PROFILES.findIndex((x) => x.id === p.id);
    if (i >= 0) ENDPOINT_PROFILES[i] = entry;
    else ENDPOINT_PROFILES.push(entry);
  }
  for (const v of ext.variants ?? []) {
    const entry = { ...v, source: v.source ?? 'local' } as ModelVariant;
    const i = MODEL_VARIANTS.findIndex((x) => x.id === v.id);
    if (i >= 0) MODEL_VARIANTS[i] = entry;
    else MODEL_VARIANTS.push(entry);
  }
  for (const g of ext.guides ?? []) {
    const entry = { ...g, source: g.source ?? 'local' } as ModelGuide;
    const i = MODEL_GUIDES.findIndex((x) => x.family === g.family);
    if (i >= 0) MODEL_GUIDES[i] = entry;
    else MODEL_GUIDES.push(entry);
  }
  for (const m of ext.imageModels ?? []) {
    const entry = { ...m, source: m.source ?? 'local' } as ImageModelPreset;
    const i = IMAGE_MODELS.findIndex((x) => x.id === m.id);
    if (i >= 0) IMAGE_MODELS.splice(i, 1);
    if (entry.default) IMAGE_MODELS.unshift(entry);
    else IMAGE_MODELS.push(entry);
  }
  // Config derived from the catalog: the image node's model dropdown
  const spec = NODE_TYPES.find((t) => t.type === 'image.generate')?.params.find((p) => p.id === 'model_id');
  if (spec) {
    spec.default = IMAGE_MODELS[0]?.id ?? '';
    (spec as { options?: { value: string; label: { zh: string; en: string } }[] }).options = IMAGE_MODELS.map((m) => ({
      value: m.id,
      label: L(m.name, m.name),
    }));
  }
}
/** Only the local-config part (for the web app) */
export const localCatalog = (): ModelCatalogExtension => ({
  profiles: ENDPOINT_PROFILES.filter((p) => p.source === 'local'),
  variants: MODEL_VARIANTS.filter((v) => v.source === 'local'),
  imageModels: IMAGE_MODELS.filter((m) => m.source === 'local'),
});
