import type { WorkflowGraph, NodeRunState, NodeTypeSpec, ModuleKind } from '@kiloframe/shared';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public issues?: { message: string }[],
  ) {
    super(code);
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    headers: opts.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    credentials: 'same-origin',
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) window.dispatchEvent(new Event('studio:unauthorized'));
    if (data.error === 'must_change_password') window.dispatchEvent(new Event('studio:must-change-password'));
    throw new ApiError(res.status, data.error ?? res.statusText, data.issues);
  }
  rememberMediaUrls(data);
  return data as T;
}

/**
 * A list route that answers in pages (`{ [key]: [...], next }`, about 768 KB each: responses behind the ALB are at most
 * 1 MB): every page in order, joined. Rows with an id that moved to a later page while reading (newest-first lists)
 * appear once. The first page's other fields (e.g. a chat's status) come back too.
 */
export async function apiPages<T, R extends object = object>(path: string, key: string): Promise<R & Record<string, T[]>> {
  let first: Record<string, unknown> | undefined;
  const items: T[] = [];
  const seen = new Set<unknown>();
  for (let offset = 0, n = 0; n < 100; n++) {
    const r = await api<Record<string, unknown>>(offset ? `${path}${path.includes('?') ? '&' : '?'}offset=${offset}` : path);
    first ??= r;
    for (const x of (r[key] as T[] | undefined) ?? []) {
      const id = (x as { id?: unknown })?.id;
      if (id !== undefined && seen.has(id)) continue;
      if (id !== undefined) seen.add(id);
      items.push(x);
    }
    if (typeof r.next !== 'number' || r.next <= offset) break;
    offset = r.next;
  }
  return { ...(first ?? {}), [key]: items } as R & Record<string, T[]>;
}

/** Who signs users in (GET /api/auth/config, no session needed): the studio's own accounts, or Cognito (cloud) */
export type AuthConfig = { kind: 'local' } | { kind: 'cognito'; loginUrl: string };

export interface User {
  id: string;
  username: string;
  displayName: string | null;
  role: 'admin' | 'user';
  mustChangePassword: boolean;
  disabled: boolean;
  createdAt: number;
  /** Account prefs: UI language / theme */
  prefs?: { language?: 'zh' | 'en'; appearance?: 'paper' | 'cinematic' };
}
export interface Project {
  id: string;
  name: string;
  description: string;
  coverColor: string | null;
  coverAssetId: string | null;
  createdAt: number;
  updatedAt: number;
  stats: { tasks: number; assets: number; workflows: number };
}
export interface Task {
  id: string;
  projectId: string;
  workflowId: string | null;
  chatId: string | null;
  title: string;
  source: string;
  module: ModuleKind | 'workflow' | null;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  progress: number;
  currentNode: string | null;
  graph: WorkflowGraph;
  nodeStates: Record<string, NodeRunState>;
  error: string | null;
  providers: Record<string, string>;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  /** Actual run time (excludes waiting to retry after failures); running tasks must add the current segment */
  runMs?: number;
  /** Batch (multiple takes): shared by tasks from the same batch run */
  batchId: string | null;
  /** Name the user gave this version */
  label?: string | null;
}
export interface Asset {
  id: string;
  projectId: string;
  taskId: string | null;
  nodeId: string | null;
  kind: 'audio' | 'image' | 'video' | 'abc' | 'lyrics' | 'text';
  name: string;
  mime: string | null;
  size: number;
  /** The text, or for a long one its first 200 characters (the whole text is at textUrl) */
  text: string | null;
  /** Long texts: media URL of the whole text */
  textUrl?: string | null;
  meta: any;
  favorite: boolean;
  createdAt: number;
  /** Where to load / play the file: /media/... (blob store) or /api/assets/:id/file */
  url: string | null;
  /** Same file, saved as "<name><extension>" */
  downloadUrl?: string | null;
  /** Thumbnail / video poster: /media/... once made, else /api/assets/:id/thumb (makes it); null for kinds without one */
  thumbUrl?: string | null;
  /** 3D assets: media URLs of the model's files (views by angle, GLB, actions video) */
  model3dUrls?: { views: Record<string, string>; glb: string | null; glbDownload: string | null; actions: string | null };
}
export interface Workflow {
  coverUrl?: string | null;
  /** Latest message in a chat on this workflow (the gallery lists a started work that has no run yet) */
  chatAt?: number | null;
  id: string;
  projectId: string;
  name: string;
  description: string;
  graph: WorkflowGraph;
  createdAt: number;
  updatedAt: number;
}
export type TemplateCategory = 'mv' | 'drama' | 'ad' | 'talk' | 'image' | 'video' | 'audio' | 'mine';
export interface Template {
  coverUrl?: string | null;
  id: string;
  category?: TemplateCategory;
  /** User-saved template (deletable) */
  custom?: boolean;
  modules: ModuleKind[];
  icon: string;
  name: { zh: string; en: string };
  description: { zh: string; en: string };
  wizard: { nodeId: string; paramId: string; label: { zh: string; en: string }; kind?: string }[];
  graph: WorkflowGraph;
  /** Nodes that cannot run with the current deployment (deploy an Endpoint for that capability first) */
  missing?: { type: string; title: { zh: string; en: string } }[];
}
export interface ChatMessage {
  id: string;
  chatId: string;
  role: 'user' | 'assistant' | 'task' | 'system';
  content: string;
  meta: any;
  createdAt: number;
}
export interface Chat {
  id: string;
  title: string;
  workflowId: string | null;
  agentId: string | null;
  mode?: 'auto' | 'manual';
  director?: string | null;
  updatedAt: number;
  connected?: boolean;
  busy?: boolean;
}
export interface Notice {
  id: string;
  projectId: string | null;
  taskId: string | null;
  level: 'success' | 'error' | 'info';
  title: string;
  body: string;
  read: boolean;
  createdAt: number;
}
export interface SystemInfo {
  node: string;
  region: string;
  language: 'zh' | 'en';
  modules: Record<
    ModuleKind,
    {
      provider: 'sagemaker' | 'mock';
      endpointName: string;
      variantId?: string;
      instanceType?: string;
      endpoints?: { endpointName: string; profile: string; variantId: string; instanceType: string }[];
    }
  >;
  notifications: { enabled: boolean; running: boolean; lastError: string | null; lastPollAt: number; received: number };
  browserNotifications: boolean;
  agents: { id: string; name: string }[];
  defaultAgentId: string;
  /** How this server delivers events: SSE (this machine) or short polling (cloud) */
  eventTransport?: 'sse' | 'poll';
  /** How uploads go: multipart to the API (this machine) or registered PUTs to S3 (cloud) */
  uploadMode?: 'multipart' | 'direct';
}
export type { NodeTypeSpec };

/**
 * URL of an asset's file. Uses the media URL the server sent with the asset (blob store: /media/..., served by the
 * studio locally and by CloudFront in the cloud); callers that only know the id fall back to the per-asset route.
 */
export const fileUrl = (a: { id: string; url?: string | null; downloadUrl?: string | null }, download = false) => {
  const sent = download ? a.downloadUrl : a.url;
  const known = mediaUrls.get(a.id);
  return sent || (download ? known?.downloadUrl : known?.url) || `/api/assets/${a.id}/file${download ? '?download=1' : ''}`;
};
/**
 * Thumbnail / video poster (image = thumbnail, video = first frame or custom poster). Uses the URL the server sent with
 * the asset, or with the JSON that named it by id (mediaUrls); the thumbnail route is the last resort (this machine only:
 * the cloud API has no file routes). posterV busts the cache after a new poster.
 */
export const thumbUrl = (a: { id: string; meta?: any; thumbUrl?: string | null }) =>
  a.thumbUrl || mediaUrls.get(a.id)?.thumbUrl || `/api/assets/${a.id}/thumb${a.meta?.posterV ? `?v=${a.meta.posterV}` : ''}`;

type MediaUrlSet = { url?: string | null; downloadUrl?: string | null; thumbUrl?: string | null };
/** Media URLs of assets seen in server JSON, by asset id: for callers that only know an id (MediaRef, cover, film) */
const mediaUrls = new Map<string, MediaUrlSet>();
/** Remember the `mediaUrls` maps anywhere in a server answer or event (the server sends them next to asset ids) */
export function rememberMediaUrls(value: unknown, depth = 0) {
  // They sit at the top, in a task / project object, or in a list of those: no need to look deeper
  if (!value || typeof value !== 'object' || depth > 2) return;
  if (Array.isArray(value)) {
    for (const v of value) rememberMediaUrls(v, depth + 1);
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    if (k === 'mediaUrls' && v && typeof v === 'object') for (const [id, u] of Object.entries(v)) mediaUrls.set(id, u as MediaUrlSet);
    else if (v && typeof v === 'object') rememberMediaUrls(v, depth + 1);
  }
}

/** Actual task run time: sum of all run segments (time waiting to retry after failure / cancel is excluded) */
export const taskRunMs = (t: { runMs?: number; startedAt: number | null; finishedAt: number | null }, now = Date.now()) =>
  t.startedAt == null && !t.runMs
    ? null
    : (t.runMs ?? (t.startedAt && t.finishedAt ? t.finishedAt - t.startedAt : 0)) + (t.startedAt && !t.finishedAt ? now - t.startedAt : 0);
