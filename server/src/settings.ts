import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultProfile, type Capability, type EndpointEntry, type ModuleKind, type ProviderKind } from '@kiloframe/shared';
import { repo, now } from './repo/index.ts';
import { MODE, optionalCloudSetting } from './mode.ts';

export interface AgentConfig {
  id: string;
  name: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  enabled: boolean;
}

export interface ModuleSettings {
  /** sagemaker = cloud async inference (production); mock = offline demo */
  provider: ProviderKind;
  endpointName: string;
  /** S3 prefix, matching the sagemaker/ deploy scripts */
  prefix: string;
  /** Expected duration (seconds), only used for estimates when progress is missing */
  expectedSeconds: number;
  /** Model version (shared MODEL_VARIANTS id) and instance type chosen in one-click deploy */
  variantId: string;
  instanceType: string;
  /**
   * All Endpoints of this module (multiple Endpoints, distinguished by profile). When empty, endpointName etc. above
   * describe the only one. endpointName / variantId / instanceType always mirror the first entry, for legacy
   * single-Endpoint logic.
   */
  endpoints?: EndpointEntry[];
  /** Max instances this module may run at once (cap on concurrent cold starts across Endpoints), default 1 */
  maxParallel?: number;
  /** Minutes an Endpoint stays idle after tasks finish before scaling to 0 (default 1; 0 = off, leave it to AWS autoscaling, about 15–25 minutes) */
  scaleDownAfterMin?: number;
}

export interface AppSettings {
  maxConcurrentTasks: number;
  modules: Record<ModuleKind, ModuleSettings>;
  aws: {
    region: string;
    profile: string;
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken: string;
    bucket: string;
    maxConcurrentInvocations: number;
    /** Concurrent instances allowed per instance type (overrides the value read from Service Quotas), e.g. { "ml.g7.4xlarge": 3 } */
    instanceQuotas?: Record<string, number>;
    /** SageMaker execution role created by one-click prepare */
    roleArn: string;
    /** Execution role policy version (output of prepare.py); older versions are updated automatically before deploy */
    rolePolicyVersion: number;
  };
  /** Intermediate results of one-click deploy */
  deploy: { h3ImageUri: string; images?: Record<string, string>; weights?: Record<string, string> };
  /** SageMaker Async -> SNS -> SQS, local long polling (outbound only, no open ports) */
  notifications: { enabled: boolean; queueUrl: string; successTopicArn: string; errorTopicArn: string; browser: boolean };
  mock: { musicSeconds: number; videoSeconds: number; stepMs: number };
  hfToken: string;
  agents: AgentConfig[];
  agentPresetVersion: number;
  defaultAgentId: string;
  autoApproveStudioTools: boolean;
  agentTimeoutSeconds: number;
  language: 'zh' | 'en';
}

/**
 * ACP adapters launched through npx, pinned to exact versions so a new (or compromised) npm release is never run
 * automatically. Review the release notes before raising a pin; the agents run with your local user's permissions.
 */
export const AGENT_PACKAGES = {
  claude: '@agentclientprotocol/claude-agent-acp@0.100.0',
  codex: '@agentclientprotocol/codex-acp@2.5.0',
  gemini: '@google/gemini-cli@0.67.0',
} as const;

export const DEFAULT_AGENTS: AgentConfig[] = [
  { id: 'claude', name: 'Claude Code (ACP)', command: 'npx', args: ['-y', AGENT_PACKAGES.claude], env: {}, enabled: true },
  { id: 'codex', name: 'Codex (ACP)', command: 'npx', args: ['-y', AGENT_PACKAGES.codex], env: {}, enabled: true },
  {
    id: 'gemini',
    name: 'Gemini CLI (ACP)',
    command: 'npx',
    args: ['-y', AGENT_PACKAGES.gemini, '--experimental-acp'],
    env: {},
    enabled: true,
  },
  // Kiro CLI has a built-in ACP mode; run `kiro-cli login` first (or set KIRO_API_KEY). Studio approves each tool call; --trust-all-tools is not used.
  { id: 'kiro', name: 'Kiro CLI (ACP)', command: 'kiro-cli', args: ['acp'], env: {}, enabled: true },
];
/** Preset version: bump when adding presets; users with saved settings get missing presets added automatically */
const AGENT_PRESET_VERSION = 3; // 3: npx adapters pinned to exact versions

/** Saved presets still carrying the unpinned npx args of earlier versions are moved to the pinned ones (user-edited args stay). */
const UNPINNED_ARGS: Record<string, readonly string[]> = {
  claude: ['-y', '@agentclientprotocol/claude-agent-acp'],
  codex: ['-y', '@agentclientprotocol/codex-acp'],
  gemini: ['-y', '@google/gemini-cli', '--experimental-acp'],
};
const isUnpinned = (id: string, args: unknown) => {
  const old = Object.hasOwn(UNPINNED_ARGS, id) ? UNPINNED_ARGS[id] : undefined;
  return !!old && Array.isArray(args) && args.length === old.length && args.every((s, i) => s === old[i]);
};
function pinPresetAgents(agents: AgentConfig[]): AgentConfig[] {
  return agents.map((a) => {
    const preset = DEFAULT_AGENTS.find((d) => d.id === a.id);
    return preset && a.command === 'npx' && isUnpinned(a.id, a.args) ? { ...a, args: [...preset.args] } : a;
  });
}

const DEFAULTS: AppSettings = {
  maxConcurrentTasks: 4,
  modules: {
    image: { provider: 'mock', endpointName: '', prefix: 'image', expectedSeconds: 60, variantId: '', instanceType: '' },
    video: { provider: 'mock', endpointName: '', prefix: 'video', expectedSeconds: 900, variantId: '', instanceType: '' },
    music: { provider: 'mock', endpointName: '', prefix: 'music', expectedSeconds: 180, variantId: '', instanceType: '' },
  },
  aws: {
    region: process.env.AWS_REGION ?? 'us-west-2',
    profile: '',
    accessKeyId: '',
    secretAccessKey: '',
    sessionToken: '',
    bucket: '',
    maxConcurrentInvocations: 4,
    roleArn: '',
    rolePolicyVersion: 0,
  },
  deploy: { h3ImageUri: '' },
  notifications: { enabled: false, queueUrl: '', successTopicArn: '', errorTopicArn: '', browser: true },
  mock: { musicSeconds: 24, videoSeconds: 6, stepMs: 110 },
  hfToken: '',
  agents: DEFAULT_AGENTS,
  agentPresetVersion: AGENT_PRESET_VERSION,
  defaultAgentId: 'claude',
  autoApproveStudioTools: true,
  agentTimeoutSeconds: 600,
  language: 'zh',
};

const SECRET_PATHS = ['aws.secretAccessKey', 'aws.sessionToken', 'aws.accessKeyId', 'hfToken'] as const;
const MASK = '••••••';

function deepMerge<T>(base: T, patch: unknown): T {
  if (patch === undefined) return base;
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return patch as T;
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) out[k] = k in out ? deepMerge(out[k], v) : v;
  return out as T;
}

/** True if a settings patch would leave access keys without a session token (long-lived keys are not accepted). */
export function longLivedKeysIn(patch: { aws?: Partial<AppSettings['aws']> }): boolean {
  const cur = getSettings().aws;
  const inAws = (patch.aws ?? {}) as Record<string, unknown>;
  const pick = (k: 'accessKeyId' | 'secretAccessKey' | 'sessionToken') =>
    inAws[k] === undefined || inAws[k] === MASK ? cur[k] : String(inAws[k] ?? '');
  return !!(pick('accessKeyId') && pick('secretAccessKey') && !pick('sessionToken'));
}

// Settings are read on hot synchronous paths (providers, routing, prompts), so the rows live in memory: loaded at
// startup (loadSettings), changed in memory first by updateSettings (a read-modify-write in one tick stays atomic in
// this process) and then written through to the repository. Cloud instances reload them (refreshSettings) so a change
// made on another instance arrives within a few seconds.
let rows = new Map<string, string>();
let loadedAt = 0;
/** Read every settings row from the repository into memory */
export async function loadSettings() {
  const next = new Map<string, string>();
  for (const r of await repo.settings.list()) next.set(r.key, r.value);
  rows = next;
  loadedAt = Date.now();
}
/** Reload when the rows in memory are older than `maxAgeMs` (cloud: other instances may have changed them) */
export async function refreshSettings(maxAgeMs: number) {
  if (Date.now() - loadedAt < maxAgeMs || pendingWrites) return;
  loadedAt = Date.now(); // one reload at a time; a failed one is tried again after maxAgeMs
  try {
    await loadSettings();
  } catch (e) {
    console.error(`[settings] reload failed, keeping the settings in memory: ${(e as Error).message}`);
  }
}
let pendingWrites = 0;
let writes: Promise<void> = Promise.resolve();
/** Run a write after the earlier ones of this process (a later change never lands under an earlier one) */
function queued(fn: () => Promise<void>): Promise<void> {
  pendingWrites++;
  const write = writes.then(fn);
  writes = write.catch(() => {}).finally(() => pendingWrites--);
  return write;
}
/** Into memory now, then to the repository in call order (a later change never lands under an earlier one) */
function persist(entries: (readonly [string, string])[]) {
  for (const [k, v] of entries) rows.set(k, v);
  const at = now();
  return queued(async () => {
    for (const [k, v] of entries) await repo.settings.put(k, v, at);
  });
}
/** A stored row outside AppSettings (a key a feature owns, e.g. motionAudioPlugins), as raw JSON text */
export const settingRow = (key: string): string | undefined => rows.get(key);
export const putSettingRow = (key: string, value: string): Promise<void> => persist([[key, value]]);

export function getSettings(): AppSettings {
  let s = structuredClone(DEFAULTS);
  for (const row of [...rows].map(([key, value]) => ({ key, value }))) {
    if (!(row.key in DEFAULTS)) continue;
    try {
      s = deepMerge(s, { [row.key]: JSON.parse(row.value) });
    } catch {
      /* ignore corrupt row */
    }
  }
  s.agents = pinPresetAgents(s.agents);
  // Cloud: SageMaker reads and writes the main bucket (its results are copied into media/ there, server-side), never
  // the stored setting; empty when KILOFRAME_BUCKET is missing, so a job fails with "configure the bucket"
  if (MODE === 'cloud') s.aws.bucket = optionalCloudSetting('BUCKET') ?? '';
  return s;
}
const LEGACY_CAPS: Record<string, Capability[]> = { 'video-plus': ['generate', 'upscale'], image: ['generate', 'upscale'] };
/** A module's Endpoint list (compatible with the old single-Endpoint config) */
export function moduleEndpoints(m: ModuleKind, s: AppSettings = getSettings()): EndpointEntry[] {
  const mod = s.modules[m];
  // Profiles were extended later: old Endpoints without recorded capabilities get what their image actually had then (video-plus before lip-sync, image before cutout).
  if (mod.endpoints?.length)
    return mod.endpoints
      .filter((e) => e?.endpointName)
      .map((e) => (!e.capabilities && LEGACY_CAPS[e.profile] ? { ...e, capabilities: LEGACY_CAPS[e.profile] } : e));
  const profile = defaultProfile(m);
  return mod.endpointName
    ? [
        {
          endpointName: mod.endpointName,
          profile,
          variantId: mod.variantId,
          instanceType: mod.instanceType,
          capabilities: LEGACY_CAPS[profile],
        },
      ]
    : [];
}
/** Write back the Endpoint list and sync the primary-Endpoint fields and provider */
export function endpointsPatch(m: ModuleKind, list: EndpointEntry[], s: AppSettings = getSettings()) {
  const first = list[0];
  return {
    ...s.modules[m],
    endpoints: list,
    endpointName: first?.endpointName ?? '',
    variantId: first?.variantId ?? '',
    instanceType: first?.instanceType ?? '',
    provider: (first ? 'sagemaker' : 'mock') as ProviderKind,
  };
}

export function getSetting<K extends keyof AppSettings>(k: K): AppSettings[K] {
  return getSettings()[k];
}

const getPath = (o: any, p: string) => p.split('.').reduce((a, k) => a?.[k], o);
const setPath = (o: any, p: string, v: unknown) => {
  const keys = p.split('.');
  let cur = o;
  for (const k of keys.slice(0, -1)) cur = cur[k] ??= {};
  cur[keys.at(-1)!] = v;
};

/** Settings returned to the browser: secrets show only the last 4 characters. */
export function publicSettings() {
  const s = getSettings() as any;
  for (const p of SECRET_PATHS) {
    const v = getPath(s, p) as string;
    setPath(s, p, v ? `${MASK}${v.slice(-4)}` : '');
  }
  s.hfTokenFileDetected = fs.existsSync(path.join(os.homedir(), '.cache', 'huggingface', 'token'));
  // Cloud: aws.bucket is the deployment's main bucket; the settings page shows it read-only
  s.bucketManaged = MODE === 'cloud';
  // Cloud: the execution role and the completion notifications come from the stack; models are deployed from a local
  // studio and adopted here (deploy.ts localOnly, adoptInCloud)
  s.infraManaged = MODE === 'cloud';
  return s;
}

/**
 * Apply a patch (deep-merged into the current settings) and store the rows it changes. Each row is written only if
 * it still holds what this instance had read (repo.settings.putIf): in the cloud another instance may have changed it
 * within the last 5 s (refreshSettings), and an unconditional write would put back its old value, e.g. drop the
 * endpoint a deploy just added to `modules` while an admin saved another module. On such a conflict the settings are
 * read again and the patch merged into them again, so both changes stay. Rows equal to what is stored are not
 * written. Into memory first, as before, so the caller reads its own change at once.
 */
export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const p = structuredClone(patch) as any;
  // Cloud: the bucket is not a setting (getSettings), so a sent one (the whole settings form, prepare's result) is dropped
  if (MODE === 'cloud' && p.aws && typeof p.aws === 'object') delete p.aws.bucket;
  const merged = () => {
    const current = getSettings();
    const q = structuredClone(p);
    for (const sp of SECRET_PATHS) {
      const v = getPath(q, sp);
      if (typeof v === 'string' && v.startsWith(MASK)) setPath(q, sp, getPath(current, sp));
    }
    return deepMerge(current, q);
  };
  const changesOf = (s: AppSettings) =>
    Object.entries(s)
      .map(([k, v]) => ({ k, v: JSON.stringify(v), prev: rows.get(k) }))
      .filter((c) => c.v !== c.prev);
  let next = merged();
  let changes = changesOf(next);
  for (const c of changes) rows.set(c.k, c.v);
  await queued(async () => {
    for (let round = 0; changes.length; round++) {
      const at = now();
      const lost: string[] = [];
      for (const c of changes) if (!(await repo.settings.putIf(c.k, c.v, at, c.prev))) lost.push(c.k);
      if (!lost.length) return;
      if (round >= 4) throw new Error(`settings ${lost.join(', ')} kept changing elsewhere; this change was not saved`);
      await loadSettings(); // what the other writer stored
      next = merged();
      changes = changesOf(next);
      for (const c of changes) rows.set(c.k, c.v);
    }
  });
  return next;
}

/** HF token: SQLite settings -> env var -> local huggingface-hub token file */
export function resolveHfToken(): string | undefined {
  const s = getSettings();
  if (s.hfToken) return s.hfToken;
  if (process.env.HF_TOKEN) return process.env.HF_TOKEN;
  try {
    return fs.readFileSync(path.join(os.homedir(), '.cache', 'huggingface', 'token'), 'utf8').trim() || undefined;
  } catch {
    return undefined;
  }
}
