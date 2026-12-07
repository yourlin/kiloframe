import { reusable } from './reuse.ts';
import fs from 'node:fs';
import os from 'node:os';
import { projectPerf, taskPerf } from './perf.ts';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { DescribeEndpointCommand } from '@aws-sdk/client-sagemaker';
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import { GetQueueAttributesCommand, SQSClient } from '@aws-sdk/client-sqs';
import {
  NODE_TYPES,
  MODULES,
  IMAGE_MODELS,
  simpleSongGraph,
  simpleImageGraph,
  simpleVideoGraph,
  validateGraph,
  layoutGraph,
  localCatalog,
  reseedGraph,
  randomSeed31,
  upscaleSizeOf,
  UPSCALE_MODELS,
  type WorkflowGraph,
  type MusicRequest,
  type NodeRunState,
  type ModuleKind,
  PROMPT_PRESETS,
  defaultParams,
} from '@kiloframe/shared';
import { all, get, run, now, uid, json } from './db.ts';
import {
  requireUser,
  requireAdmin,
  verifyPassword,
  hashPassword,
  createSession,
  destroySession,
  destroyUserSessions,
  publicUser,
  userPrefs,
  SESSION_COOKIE,
  LEGACY_SESSION_COOKIE,
  sessionToken,
  validatePasswordStrength,
  loginThrottled,
  recordLoginFailure,
  clearLoginFailures,
  listUsers,
  type User,
} from './auth.ts';
import { ul, userLang, userIdLang, ll } from './lang.ts';
import { sseHandler, pollHandler, emit, subscribe } from './events.ts';
import { longLivedKeysIn, publicSettings, updateSettings, getSettings, moduleEndpoints } from './settings.ts';
import { createAsset, createTask, cancelTask, retryTask, taskView, mimeOf, type TaskRow } from './tasks.ts';
import { extractFrame, probeMedia, type FrameAt } from './videotools.ts';
import { deleteDirector, directorOf, listDirectors, saveDirector } from './directors.ts';
import {
  addCharacterImage,
  characterRow,
  deleteCharacter,
  listCharacters,
  mainImage,
  removeCharacterImage,
  saveCharacter,
  setVoiceSample,
  setVoiceText,
  type CharImageRole,
} from './characters.ts';
import { createAgentToken, listAgentTokens, revokeAgentToken, scopeFromAgentToken } from './agentTokens.ts';
import { projectBudget, recentCosts, setProjectBudget } from './cost.ts';
import { notificationStatus } from './providers/notifications.ts';
import { videoGuide } from './acp/prompts.ts';
import { templatesFor } from './templates.ts';
import {
  NODE_CAPS as CAP_NEEDS,
  NODE_TYPE_MAP as NODE_DEFS,
  entryCaps as capsOfEntry,
  type WorkflowGraph as Graph,
} from '@kiloframe/shared';

/** Nodes of a workflow that can't run on the current deployment (cloud mode with no endpoint offering the needed capability); none in demo mode. */
function missingCapabilities(graph: Graph): { type: string; title: { zh: string; en: string } }[] {
  const s = getSettings();
  const out = new Map<string, { type: string; title: { zh: string; en: string } }>();
  for (const n of graph.nodes) {
    const needs = CAP_NEEDS[n.type];
    if (!needs || out.has(n.type)) continue;
    if (needs.some((o) => s.modules[o.module].provider !== 'sagemaker')) continue;
    const ok = needs.some((o) => moduleEndpoints(o.module, s).some((e) => capsOfEntry(e).includes(o.cap)));
    if (!ok) out.set(n.type, { type: n.type, title: NODE_DEFS[n.type]?.title ?? { zh: n.type, en: n.type } });
  }
  return [...out.values()];
}
import { MODEL_CONFIG_REPORTS } from './models-config.ts';
import {
  allTemplates,
  templateLang,
  autoSaveFromWorkflow,
  deleteTemplate,
  findTemplate,
  saveTemplate,
  syncTemplateFromWorkflow,
  TemplateError,
  userTemplates,
} from './usertemplates.ts';
import { smClient, awsClientConfig } from './providers/aws.ts';
import {
  sendMessage,
  addMessage,
  messageView,
  closeLive,
  resolvePermission,
  chatStatus,
  cancelTurn,
  requireCostApproval,
  requestBudget,
  approvedLyrics,
  COSTLY_TOOLS,
  type CostlyTool,
  type ChatRow,
  type MessageRow,
} from './acp/chat.ts';
import { scopeFromToolToken, AgentProcess, workspaceDir, pickOption, BRIDGE as BRIDGE_PATH } from './acp/manager.ts';
import { studioGuide, nodeCatalog } from './acp/prompts.ts';
import { IMAGE_CRAFT, PLANNING_CRAFT, VIDEO_CRAFT } from './acp/craft.ts';
import { ASSETS_DIR, PORT } from './config.ts';
import { EVENT_TRANSPORT } from './mode.ts';
import { blobs, parseKey, sendLocalFile } from './blob.ts';
import { submitReview } from './human.ts';
import {
  draftSpec,
  exportDraft,
  jianyingAvailable,
  jianyingDraftsDir,
  jyAssets,
  JY_KINDS,
  packageDraft,
  type DraftWriter,
  type JyKind,
} from './jianying.ts';
import { fetchPageText } from './webpage.ts';
import { assetMediaUrls, thumbUrlOf, ensureThumb, setVideoPoster, purgeAsset, curate, ffmpeg, type AssetFileRow } from './media.ts';

const httpError = (code: number, message: string) => Object.assign(new Error(message), { statusCode: code });

interface ProjectRow {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  cover_color: string | null;
  cover_asset_id?: string | null;
  created_at: number;
  updated_at: number;
}
const projectView = (p: ProjectRow) => ({
  id: p.id,
  ownerId: p.owner_id,
  name: p.name,
  description: p.description,
  coverColor: p.cover_color,
  // Cover image: only returned if it still exists and is an image asset of this project
  coverAssetId:
    p.cover_asset_id && get('SELECT id FROM assets WHERE id = ? AND project_id = ? AND kind = ?', p.cover_asset_id, p.id, 'image')
      ? p.cover_asset_id
      : null,
  createdAt: p.created_at,
  updatedAt: p.updated_at,
  stats: get<{ tasks: number; assets: number; workflows: number }>(
    `SELECT (SELECT COUNT(*) FROM tasks WHERE project_id = ?) AS tasks, (SELECT COUNT(*) FROM assets WHERE project_id = ? AND kind IN ('audio','image','video')) AS assets,
            (SELECT COUNT(*) FROM workflows WHERE project_id = ?) AS workflows`,
    p.id,
    p.id,
    p.id,
  ),
});

// ---- Film changes sent while the agent is still on the previous one: queued per chat, sent together when it is free ----
/** The agent's turn on this chat, and the runs of the workflow it started from that chat */
function stopRevision(chatId: string, workflowId: string | null) {
  void cancelTurn(chatId);
  if (!workflowId) return;
  for (const r of all<{ id: string }>(
    "SELECT id FROM tasks WHERE workflow_id = ? AND chat_id = ? AND status IN ('running', 'queued')",
    workflowId,
    chatId,
  ))
    cancelTask(r.id);
}
const reviseQueue = new Map<string, { msg: string; text: string; at: number; lang: string }[]>();
let reviseFlush = false;
function startReviseFlush() {
  if (reviseFlush) return;
  reviseFlush = true;
  subscribe((e) => {
    if (e.type !== 'chat.status') return;
    const d = e.data as { chatId?: string; phase?: string };
    if (d.phase !== 'idle' || !d.chatId) return;
    const q = reviseQueue.get(d.chatId);
    if (!q?.length) return;
    reviseQueue.delete(d.chatId);
    const chat = get<ChatRow>('SELECT * FROM chats WHERE id = ?', d.chatId);
    if (!chat) return;
    const zh = q[0].lang === 'zh';
    const head =
      q.length > 1
        ? zh
          ? `（你上一轮修改期间，用户又提了 ${q.length} 条修改：一起处理，有冲突时以后面的为准）\n\n`
          : `(While you were on the last change the user sent ${q.length} more: handle them together; later ones win on conflicts)\n\n`
        : '';
    setTimeout(() => void sendMessage(chat, head + q.map((x) => x.msg).join('\n\n---\n\n'), q[0].lang).catch(() => {}), 300);
  });
}

function project(user: User, id: string): ProjectRow {
  const p = get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id);
  if (!p || (p.owner_id !== user.id && user.role !== 'admin')) throw httpError(404, 'project not found');
  return p;
}
const projectOf = (user: User, table: 'tasks' | 'workflows' | 'assets' | 'chats', id: string) => {
  const row = get<{ project_id: string }>(`SELECT project_id FROM ${table} WHERE id = ?`, id);
  if (!row) throw httpError(404, 'not found');
  return project(user, row.project_id);
};

interface WorkflowRow {
  id: string;
  project_id: string;
  name: string;
  description: string;
  graph_json: string;
  cover_url?: string | null;
  created_by: string;
  created_at: number;
  updated_at: number;
}
const workflowView = (w: WorkflowRow) => ({
  id: w.id,
  projectId: w.project_id,
  coverUrl: w.cover_url ?? null,
  name: w.name,
  description: w.description,
  graph: json<WorkflowGraph>(w.graph_json, { nodes: [], edges: [] }),
  createdAt: w.created_at,
  updatedAt: w.updated_at,
});

interface AssetRow {
  id: string;
  project_id: string;
  task_id: string | null;
  node_id: string | null;
  kind: string;
  name: string;
  file_path: string | null;
  mime: string | null;
  size: number;
  text_content: string | null;
  meta_json: string;
  favorite: number;
  created_at: number;
}
const assetView = (a: AssetRow) => ({
  id: a.id,
  projectId: a.project_id,
  taskId: a.task_id,
  nodeId: a.node_id,
  kind: a.kind,
  name: a.name,
  mime: a.mime,
  size: a.size,
  text: a.text_content,
  meta: json(a.meta_json, {}),
  favorite: !!a.favorite,
  createdAt: a.created_at,
  ...assetMediaUrls(a),
});

function saveWorkflow(projectId: string, userId: string, body: { id?: string; name?: string; description?: string; graph: WorkflowGraph }) {
  const graph = normalizeGraph(body.graph);
  if (body.id) {
    const w = get<WorkflowRow>('SELECT * FROM workflows WHERE id = ? AND project_id = ?', body.id, projectId);
    if (!w) throw httpError(404, 'workflow not found');
    run(
      'UPDATE workflows SET name = ?, description = ?, graph_json = ?, updated_at = ? WHERE id = ?',
      body.name ?? w.name,
      body.description ?? w.description,
      JSON.stringify(graph),
      now(),
      w.id,
    );
    return body.id;
  }
  const id = uid();
  run(
    'INSERT INTO workflows (id, project_id, name, description, graph_json, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    projectId,
    body.name || 'Untitled workflow',
    body.description ?? '',
    JSON.stringify(graph),
    userId,
    now(),
    now(),
  );
  return id;
}

function normalizeGraph(g: WorkflowGraph): WorkflowGraph {
  if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.edges)) throw httpError(400, 'graph must have nodes[] and edges[]');
  return {
    nodes: g.nodes.map((n, i) => ({
      id: String(n.id),
      type: String(n.type),
      position: { x: Number(n.position?.x ?? i * 320), y: Number(n.position?.y ?? 0) },
      data: { params: (n.data?.params ?? {}) as Record<string, unknown>, ...(n.data?.label ? { label: String(n.data.label) } : {}) },
    })),
    edges: g.edges.map((e) => ({
      id: String(e.id ?? `${e.source}.${e.sourceHandle}-${e.target}.${e.targetHandle}`),
      source: String(e.source),
      sourceHandle: String(e.sourceHandle),
      target: String(e.target),
      targetHandle: String(e.targetHandle),
    })),
  };
}

function quickRequest(body: any): MusicRequest & { title?: string } {
  if (!body?.style || !body?.lyrics) throw httpError(400, 'style and lyrics are required');
  return {
    title: String(body.title ?? '').slice(0, 120) || undefined,
    style: String(body.style),
    lyrics: String(body.lyrics),
    cot: ['full', 'melody', 'off'].includes(body.cot) ? body.cot : 'full',
    seed: Number.isInteger(body.seed) ? Math.abs(body.seed) : Math.floor(Math.random() * 2 ** 31),
    duration_seconds: Number(body.duration_seconds) > 0 ? Math.min(600, Math.max(10, Number(body.duration_seconds))) : null,
    abc: body.abc ? String(body.abc) : null,
    cfg_scale: typeof body.cfg_scale === 'number' ? body.cfg_scale : null,
    abc_sampling: body.abc_sampling ?? null,
    semantic_sampling: body.semantic_sampling ?? null,
    output_format: ['flac', 'wav', 'mp3'].includes(body.output_format) ? body.output_format : 'flac',
    mode: body.plan_only || body.mode === 'plan' ? 'plan' : 'generate',
  };
}

function quickImage(b: any) {
  if (!b?.prompt) throw httpError(400, 'prompt is required');
  const preset = IMAGE_MODELS.find((m) => m.id === b.model_id) ?? IMAGE_MODELS[0];
  return {
    title: String(b.title ?? '').slice(0, 120) || undefined,
    prompt: String(b.prompt).slice(0, 4000),
    model_id: preset.id,
    aspect: String(b.aspect ?? '1:1'),
    long_edge: Number(b.long_edge) || 1328,
    num_images: Math.max(1, Math.min(4, Number(b.num_images) || 1)),
    seed: Number.isInteger(b.seed) ? Math.abs(b.seed) : Math.floor(Math.random() * 2 ** 31),
    negative_prompt: b.negative_prompt ? String(b.negative_prompt) : '',
    steps: Number(b.steps) || 0,
    guidance_scale: typeof b.guidance_scale === 'number' ? b.guidance_scale : null,
    editAssetId: b.editAssetId ?? b.edit_asset_id ?? null,
  };
}
function quickVideo(b: any) {
  if (!b?.prompt) throw httpError(400, 'prompt is required');
  return {
    title: String(b.title ?? '').slice(0, 120) || undefined,
    prompt: String(b.prompt).slice(0, 20000),
    task: ['auto', 't2va', 'fl2va', 'ref2va'].includes(b.task) ? b.task : 'auto',
    // Duration / resolution limits depend on the deployed video model (e.g. Wan ≤5 s per clip, 480p default); this only guards the range
    duration_seconds: Math.max(1, Math.min(15, Number(b.duration_seconds) || 5)),
    aspect_ratio: String(b.aspect_ratio ?? '16:9'),
    short_edge: [480, 544, 720, 768].includes(Number(b.short_edge)) ? String(Number(b.short_edge)) : 'auto',
    seed: Number.isInteger(b.seed) ? Math.abs(b.seed) : Math.floor(Math.random() * 2 ** 31),
    firstFrameAssetId: b.firstFrameAssetId ?? b.first_frame_asset_id ?? null,
    lastFrameAssetId: b.lastFrameAssetId ?? b.last_frame_asset_id ?? null,
    refImageAssetId: b.refImageAssetId ?? b.ref_image_asset_id ?? null,
    refVideoAssetId: b.refVideoAssetId ?? b.ref_video_asset_id ?? null,
    refAudioAssetId: b.refAudioAssetId ?? b.ref_audio_asset_id ?? null,
  };
}
function moduleTask(
  module: ModuleKind,
  body: any,
  ctx: { projectId: string; userId: string; source: string; chatId?: string; batchId?: string },
) {
  const lang = userIdLang(ctx.userId);
  if (module === 'image') {
    const r = quickImage(body);
    return { taskId: createTask({ ...ctx, graph: simpleImageGraph(r, lang), title: r.title || r.prompt.slice(0, 24) }), request: r };
  }
  if (module === 'video') {
    const r = quickVideo(body);
    return {
      taskId: createTask({ ...ctx, graph: simpleVideoGraph(r, lang), title: r.title || ll(lang, '视频', 'Video') }),
      request: r,
    };
  }
  const r = quickRequest(body);
  return {
    taskId: createTask({ ...ctx, graph: simpleSongGraph(r, lang), title: r.title || r.style.split(',')[0].slice(0, 40) }),
    request: r,
  };
}

/** First use: once the user has picked a UI language, create a default project with a sample workflow in that language (nothing until a language is chosen). */
function ensureDefaultProject(user: User) {
  const lang = userPrefs(get<{ prefs_json: string }>('SELECT prefs_json FROM users WHERE id = ?', user.id) ?? {}).language;
  if (!lang) return;
  const has = get<{ c: number }>('SELECT COUNT(*) AS c FROM projects WHERE owner_id = ?', user.id)!.c;
  if (has) return;
  const sample = templatesFor(lang)[0];
  const id = uid();
  run(
    'INSERT INTO projects (id, owner_id, name, description, cover_color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id,
    user.id,
    ll(lang, '我的第一个项目', 'My first project'),
    '',
    '#D9432B',
    now(),
    now(),
  );
  saveWorkflow(id, user.id, { name: sample.name[lang], description: sample.description[lang], graph: sample.graph });
}

/**
 * An agent turn as shown on the work page: the turn's text blocks are stored back to back, so English working notes
 * ("Scene 4 is still rendering. Let me wait…") run straight into the answer. A block boundary is a sentence end with no
 * space after it; in a Chinese answer, blocks that are English prose are working notes and are dropped.
 */
export function cleanReply(text: string) {
  const parts = text.trim().split(/(?<=[.!?])(?=[^\s\d.!?)\]'"`*])/);
  const cjk = /[\u4e00-\u9fff]/;
  if (!parts.some((p) => cjk.test(p))) return text.trim();
  return parts
    .filter((p) => cjk.test(p) || !/[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(p))
    .join('')
    .trim();
}

/**
 * The chats a work's changes go through: those on its workflow, and those that made any of its versions (a run the agent
 * started from a chat on another workflow), newest first
 */
function workChats(t: { workflow_id: string | null; chat_id: string | null }, userId: string): ChatRow[] {
  if (!t.workflow_id) return t.chat_id ? all<ChatRow>('SELECT * FROM chats WHERE id = ? AND user_id = ?', t.chat_id, userId) : [];
  return all<ChatRow>(
    `SELECT * FROM chats WHERE user_id = ? AND (workflow_id = ? OR id IN (SELECT chat_id FROM tasks WHERE workflow_id = ? AND chat_id IS NOT NULL) OR id = ?)
     ORDER BY updated_at DESC`,
    userId,
    t.workflow_id,
    t.workflow_id,
    t.chat_id ?? '',
  );
}

export interface RouteDeps {
  /** JianYing draft export (tests stub these: jianying-pro is not installed there) */
  jianying?: { available?: () => boolean; draftsDir?: () => string | null; writeDraft?: DraftWriter };
}

export async function registerRoutes(app: FastifyInstance, deps: RouteDeps = {}) {
  // ---------------- auth ----------------
  app.post('/api/auth/login', async (req, reply) => {
    const { username, password } = (req.body ?? {}) as { username?: string; password?: string };
    const key = `${String(username).toLowerCase()}|${req.ip}`;
    if (loginThrottled(key)) return reply.code(429).send({ error: 'too_many_attempts' });
    const user = get<User & { password_hash: string }>('SELECT * FROM users WHERE username = ? COLLATE NOCASE', String(username ?? ''));
    if (!user || user.disabled || !(await verifyPassword(String(password ?? ''), user.password_hash))) {
      recordLoginFailure(key);
      return reply.code(401).send({ error: 'invalid_credentials' });
    }
    clearLoginFailures(key);
    const token = createSession(user.id, req.headers['user-agent']);
    reply.setCookie(SESSION_COOKIE, token, { path: '/', httpOnly: true, sameSite: 'strict', maxAge: 7 * 24 * 3600 });
    return { user: publicUser(user) };
  });
  app.post('/api/auth/logout', async (req, reply) => {
    const t = sessionToken(req);
    if (t) destroySession(t);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    reply.clearCookie(LEGACY_SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
  app.get('/api/auth/me', { preHandler: requireUser }, async (req) => ({ user: publicUser(req.user!) }));
  // User preferences: UI language / theme (only known fields and values are accepted; merged on save)
  app.patch('/api/auth/prefs', { preHandler: requireUser }, async (req) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const cur = userPrefs(get<{ prefs_json: string }>('SELECT prefs_json FROM users WHERE id = ?', req.user!.id) ?? {});
    const next = userPrefs({ prefs_json: JSON.stringify({ ...cur, ...b }) });
    run('UPDATE users SET prefs_json = ? WHERE id = ?', JSON.stringify(next), req.user!.id);
    // First language choice: create the default project and sample workflow in that language
    if (next.language) ensureDefaultProject(req.user!);
    return { prefs: next };
  });
  app.post('/api/auth/change-password', { preHandler: requireUser }, async (req, reply) => {
    const { currentPassword, newPassword } = (req.body ?? {}) as Record<string, string>;
    const row = get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', req.user!.id)!;
    if (!(await verifyPassword(String(currentPassword ?? ''), row.password_hash)))
      return reply.code(400).send({ error: 'wrong_current_password' });
    const weak = validatePasswordStrength(newPassword);
    if (weak) return reply.code(400).send({ error: weak });
    run(
      'UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?',
      await hashPassword(newPassword),
      now(),
      req.user!.id,
    );
    destroyUserSessions(req.user!.id, req.sessionToken);
    return { ok: true };
  });
  app.patch('/api/auth/profile', { preHandler: requireUser }, async (req) => {
    const { displayName } = (req.body ?? {}) as { displayName?: string };
    run('UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?', String(displayName ?? '').slice(0, 60), now(), req.user!.id);
    return { ok: true };
  });

  // ---------------- users (admin) ----------------
  app.get('/api/users', { preHandler: requireAdmin }, async () => ({ users: listUsers() }));
  app.post('/api/users', { preHandler: requireAdmin }, async (req, reply) => {
    const { username, password, role, displayName } = (req.body ?? {}) as Record<string, string>;
    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username ?? '')) return reply.code(400).send({ error: 'invalid_username' });
    const weak = validatePasswordStrength(password);
    if (weak) return reply.code(400).send({ error: weak });
    if (get('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE', username)) return reply.code(409).send({ error: 'username_taken' });
    run(
      'INSERT INTO users (id, username, display_name, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
      uid(),
      username,
      displayName ?? null,
      await hashPassword(password),
      role === 'admin' ? 'admin' : 'user',
      now(),
      now(),
    );
    return { ok: true };
  });
  app.patch('/api/users/:id', { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { role, disabled, password } = (req.body ?? {}) as { role?: string; disabled?: boolean; password?: string };
    const u = get<User>('SELECT * FROM users WHERE id = ?', id);
    if (!u) return reply.code(404).send({ error: 'not_found' });
    const admins = get<{ c: number }>("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND disabled = 0")!.c;
    if (u.role === 'admin' && admins <= 1 && (role === 'user' || disabled)) return reply.code(400).send({ error: 'last_admin' });
    if (role) run('UPDATE users SET role = ? WHERE id = ?', role === 'admin' ? 'admin' : 'user', id);
    if (disabled !== undefined) {
      run('UPDATE users SET disabled = ? WHERE id = ?', disabled ? 1 : 0, id);
      if (disabled) destroyUserSessions(id);
    }
    if (password) {
      const weak = validatePasswordStrength(password);
      if (weak) return reply.code(400).send({ error: weak });
      run('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', await hashPassword(password), id);
      destroyUserSessions(id);
    }
    run('UPDATE users SET updated_at = ? WHERE id = ?', now(), id);
    return { ok: true };
  });
  app.delete('/api/users/:id', { preHandler: requireAdmin }, async (req, reply) => {
    const { id } = req.params as { id: string };
    if (id === req.user!.id) return reply.code(400).send({ error: 'cannot_delete_self' });
    run('DELETE FROM users WHERE id = ?', id);
    return { ok: true };
  });

  // ---------------- meta ----------------
  app.get('/api/node-types', { preHandler: requireUser }, async () => ({ nodeTypes: NODE_TYPES }));
  // Models from the local YAML (the built-in catalog is already in the web bundle): the web app fetches and merges them on startup so deploy versions and image-model dropdowns are complete
  app.get('/api/model-catalog', { preHandler: requireUser }, async () => ({ ...localCatalog(), files: MODEL_CONFIG_REPORTS }));
  app.get('/api/workflow-templates', { preHandler: requireUser }, async (req) => ({
    templates: allTemplates(req.user!.id).map((t) => ({ ...t, missing: missingCapabilities(t.graph) })),
  }));
  // Save as template: body = { name, description?, icon?, workflowId | graph, id? (overwrite one of your own templates) }
  const TEMPLATES_BUILTIN_ONLY = true;
  app.post('/api/workflow-templates', { preHandler: requireUser }, async (req, reply) => {
    // Templates are the built-in set only: a workflow is reused from its work ("start from a workflow"), not saved as a template
    if (TEMPLATES_BUILTIN_ONLY) return reply.code(403).send({ error: 'templates_builtin_only' });
    const b = (req.body ?? {}) as any;
    let graph = b.graph as WorkflowGraph | undefined;
    if (b.workflowId) {
      projectOf(req.user!, 'workflows', String(b.workflowId));
      graph = json(get<WorkflowRow>('SELECT * FROM workflows WHERE id = ?', String(b.workflowId))!.graph_json, { nodes: [], edges: [] });
    }
    if (!graph) return reply.code(400).send({ error: 'workflowId or graph is required' });
    // "Save as template" on the canvas: sends the current (possibly unsaved) graph + source canvas id; saving the same canvas again updates that one template
    const source = b.workflowId ?? b.sourceWorkflowId;
    if (source && !b.workflowId) projectOf(req.user!, 'workflows', String(source));
    graph = normalizeGraph(graph);
    const issues = validateGraph(graph, userLang(req.user));
    if (issues.length) return reply.code(400).send({ error: 'invalid graph', issues });
    try {
      const id = saveTemplate(req.user!.id, {
        id: b.id,
        name: b.name,
        description: b.description,
        icon: b.icon,
        graph,
        sourceWorkflowId: source ? String(source) : undefined,
      });
      if (source)
        run(
          'UPDATE user_templates SET cover_url = COALESCE(cover_url, (SELECT cover_url FROM workflows WHERE id = ?)) WHERE id = ?',
          String(source),
          id,
        );
      return { template: userTemplates(req.user!.id).find((t) => t.id === id) };
    } catch (e) {
      if (e instanceof TemplateError) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  });
  app.delete('/api/workflow-templates/:id', { preHandler: requireUser }, async (req, reply) => {
    if (!deleteTemplate(req.user!.id, String((req.params as any).id))) return reply.code(404).send({ error: 'not found' });
    return { ok: true };
  });
  app.get('/api/system', { preHandler: requireUser }, async () => {
    const s = getSettings();
    return {
      node: process.version,
      region: s.aws.region,
      language: s.language,
      modules: Object.fromEntries(
        MODULES.map((m) => [
          m.id,
          {
            provider: s.modules[m.id].provider,
            endpointName: s.modules[m.id].endpointName,
            variantId: s.modules[m.id].variantId,
            instanceType: s.modules[m.id].instanceType,
            endpoints: moduleEndpoints(m.id, s),
          },
        ]),
      ),
      notifications: notificationStatus(),
      browserNotifications: s.notifications.browser,
      agents: s.agents.filter((a) => a.enabled).map((a) => ({ id: a.id, name: a.name })),
      defaultAgentId: s.defaultAgentId,
      eventTransport: EVENT_TRANSPORT,
    };
  });
  app.get('/api/events', { preHandler: requireUser }, sseHandler);
  app.get('/api/events/poll', { preHandler: requireUser }, pollHandler);

  // ---------------- settings (admin) ----------------
  app.get('/api/settings', { preHandler: requireAdmin }, async () => ({ settings: publicSettings() }));
  app.put('/api/settings', { preHandler: requireAdmin }, async (req, reply) => {
    // Manually entered AWS keys must be temporary credentials (with a session token); long-lived keys are refused.
    if (longLivedKeysIn((req.body ?? {}) as any))
      return reply.code(400).send({
        error: ul(
          req.user,
          '手动填写的访问密钥必须是临时凭证（同时填写会话令牌）；长期访问密钥不被接受，请改用本机凭证链 / Profile / IAM Role',
          'Manually entered access keys must be temporary credentials (with a session token); long-lived keys are not accepted — use the local credential chain, a profile or an IAM role instead',
        ),
      });
    updateSettings((req.body ?? {}) as any);
    emit({ type: 'settings', data: {} });
    return { settings: publicSettings() };
  });
  app.post('/api/settings/test-endpoint', { preHandler: requireAdmin }, async () => {
    const s = getSettings();
    try {
      const sts = new STSClient(awsClientConfig());
      const who = await sts.send(new GetCallerIdentityCommand({}));
      const endpoints: Record<string, unknown> = {};
      for (const m of MODULES) {
        const name = s.modules[m.id].endpointName;
        if (!name) {
          endpoints[m.id] = null;
          continue;
        }
        try {
          const d = await smClient().send(new DescribeEndpointCommand({ EndpointName: name }));
          endpoints[m.id] = {
            name,
            status: d.EndpointStatus,
            failureReason: d.FailureReason,
            instances: d.ProductionVariants?.[0]?.CurrentInstanceCount,
            async: !!d.AsyncInferenceConfig,
            notifications: d.AsyncInferenceConfig?.OutputConfig?.NotificationConfig ?? null,
          };
        } catch (e) {
          endpoints[m.id] = { name, error: (e as Error).message };
        }
      }
      let queue: unknown = null;
      if (s.notifications.queueUrl) {
        try {
          const q = await new SQSClient(awsClientConfig()).send(
            new GetQueueAttributesCommand({
              QueueUrl: s.notifications.queueUrl,
              AttributeNames: ['ApproximateNumberOfMessages', 'QueueArn'],
            }),
          );
          queue = { ok: true, ...q.Attributes };
        } catch (e) {
          queue = { ok: false, error: (e as Error).message };
        }
      }
      return { ok: true, identity: { account: who.Account, arn: who.Arn }, endpoints, queue, notifications: notificationStatus() };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  });
  app.post('/api/settings/test-agent', { preHandler: requireAdmin }, async (req) => {
    const { agentId } = (req.body ?? {}) as { agentId?: string };
    const agent = getSettings().agents.find((a) => a.id === agentId);
    if (!agent) return { ok: false, error: 'agent not found' };
    const p = new AgentProcess(agent, workspaceDir('_agent-test'), async (r) => pickOption(r, ['reject_once']));
    try {
      await p.start();
      return {
        ok: true,
        agentInfo: p.init.agentInfo ?? null,
        protocolVersion: p.init.protocolVersion,
        authMethods: p.init.authMethods ?? [],
        capabilities: p.init.agentCapabilities ?? {},
      };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    } finally {
      p.kill();
    }
  });

  // ---------------- projects ----------------
  app.get('/api/projects', { preHandler: requireUser }, async (req) => {
    ensureDefaultProject(req.user!);
    const rows =
      req.user!.role === 'admin' && (req.query as any).all === '1'
        ? all<ProjectRow>('SELECT * FROM projects ORDER BY updated_at DESC')
        : all<ProjectRow>('SELECT * FROM projects WHERE owner_id = ? ORDER BY updated_at DESC', req.user!.id);
    return { projects: rows.map(projectView) };
  });
  app.post('/api/projects', { preHandler: requireUser }, async (req) => {
    const { name, description, coverColor } = (req.body ?? {}) as Record<string, string>;
    const id = uid();
    run(
      'INSERT INTO projects (id, owner_id, name, description, cover_color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      req.user!.id,
      String(name || 'Untitled').slice(0, 120),
      String(description ?? '').slice(0, 2000),
      coverColor ?? '#D9432B',
      now(),
      now(),
    );
    return { project: projectView(get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)!) };
  });
  app.patch('/api/projects/:id', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).id);
    const b = (req.body ?? {}) as Record<string, string | null>;
    let cover = p.cover_asset_id ?? null;
    if (b.coverAssetId !== undefined) {
      if (b.coverAssetId === null || b.coverAssetId === '') cover = null;
      else {
        const a = get<{ id: string }>(
          "SELECT id FROM assets WHERE id = ? AND project_id = ? AND kind = 'image'",
          String(b.coverAssetId),
          p.id,
        );
        if (!a) throw httpError(400, ul(req.user, '封面必须是本项目中的图片', 'The cover must be an image in this project'));
        cover = a.id;
      }
    }
    run(
      'UPDATE projects SET name = ?, description = ?, cover_color = ?, cover_asset_id = ?, updated_at = ? WHERE id = ?',
      b.name ? String(b.name).slice(0, 120) : p.name,
      b.description ?? p.description,
      b.coverColor ?? p.cover_color,
      cover,
      now(),
      p.id,
    );
    return { ok: true };
  });
  app.delete('/api/projects/:id', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).id);
    for (const t of all<{ id: string }>("SELECT id FROM tasks WHERE project_id = ? AND status IN ('queued','running')", p.id))
      cancelTask(t.id);
    for (const c of all<{ id: string }>('SELECT id FROM chats WHERE project_id = ?', p.id)) closeLive(c.id);
    run('DELETE FROM projects WHERE id = ?', p.id);
    fs.rmSync(path.join(ASSETS_DIR, p.id), { recursive: true, force: true });
    return { ok: true };
  });

  // ---------------- workflows ----------------
  app.get('/api/projects/:pid/workflows', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    // chatAt: the latest message in a chat on it (a work started with the agent that has no run yet still shows in the gallery)
    const rows = all<WorkflowRow & { chat_at: number | null; chat_ran: number }>(
      `SELECT w.*,
         (SELECT MAX(m.created_at) FROM chats c JOIN chat_messages m ON m.chat_id = c.id WHERE c.workflow_id = w.id) AS chat_at,
         -- A chat on it already made runs (they may sit on another workflow): not a work waiting to start
         EXISTS (SELECT 1 FROM tasks t WHERE t.chat_id IN (SELECT id FROM chats WHERE workflow_id = w.id)) AS chat_ran
       FROM workflows w WHERE w.project_id = ? ORDER BY w.updated_at DESC`,
      p.id,
    );
    return { workflows: rows.map((w) => ({ ...workflowView(w), chatAt: w.chat_ran ? null : (w.chat_at ?? null) })) };
  });
  app.post('/api/projects/:pid/workflows', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    const b = (req.body ?? {}) as any;
    const tpl = b.templateId ? findTemplate(req.user!.id, String(b.templateId)) : undefined;
    const id = saveWorkflow(p.id, req.user!.id, {
      name: b.name || (tpl ? tpl.name[templateLang(req.user!.id)] : undefined),
      description: b.description,
      graph: b.graph ?? tpl?.graph ?? { nodes: [], edges: [] },
    });
    if (tpl?.coverUrl) run('UPDATE workflows SET cover_url = ? WHERE id = ?', tpl.coverUrl, id);
    return { workflow: workflowView(get<WorkflowRow>('SELECT * FROM workflows WHERE id = ?', id)!) };
  });
  app.get('/api/workflows/:id', { preHandler: requireUser }, async (req) => {
    projectOf(req.user!, 'workflows', (req.params as any).id);
    return { workflow: workflowView(get<WorkflowRow>('SELECT * FROM workflows WHERE id = ?', (req.params as any).id)!) };
  });
  // ---- Film versions: snapshot the graph (+ the film it made) and restore it later ----
  type VersionRow = { id: string; name: string; graph_json: string; film_asset_id: string | null; created_at: number };
  app.get('/api/workflows/:id/versions', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'workflows', id);
    const rows = all<VersionRow>('SELECT * FROM workflow_versions WHERE workflow_id = ? ORDER BY created_at DESC LIMIT 50', id);
    return { versions: rows.map((r) => ({ id: r.id, name: r.name, filmAssetId: r.film_asset_id, createdAt: r.created_at })) };
  });
  app.post('/api/workflows/:id/versions', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    const p = projectOf(req.user!, 'workflows', id);
    const b = (req.body ?? {}) as { name?: string; filmAssetId?: string };
    const w = get<WorkflowRow>('SELECT * FROM workflows WHERE id = ?', id)!;
    const film = b.filmAssetId ? String(b.filmAssetId) : null;
    if (film && !get('SELECT id FROM assets WHERE id = ? AND project_id = ?', film, p.id))
      return reply.code(400).send({ error: 'film asset not found' });
    const n = (get<{ n: number }>('SELECT COUNT(*) AS n FROM workflow_versions WHERE workflow_id = ?', id)?.n ?? 0) + 1;
    const vid = uid();
    const name =
      String(b.name ?? '')
        .trim()
        .slice(0, 80) || ul(req.user, `版本 ${n}`, `Version ${n}`);
    run(
      'INSERT INTO workflow_versions (id, workflow_id, name, graph_json, film_asset_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      vid,
      id,
      name,
      w.graph_json,
      film,
      req.user!.id,
      now(),
    );
    if (film) run('UPDATE assets SET favorite = 1 WHERE id = ?', film); // a saved version keeps its film in Works
    return { id: vid, name };
  });
  app.post('/api/workflows/:id/versions/:vid/restore', { preHandler: requireUser }, async (req, reply) => {
    const { id, vid } = req.params as { id: string; vid: string };
    const p = projectOf(req.user!, 'workflows', id);
    const v = get<VersionRow>('SELECT * FROM workflow_versions WHERE id = ? AND workflow_id = ?', vid, id);
    if (!v) return reply.code(404).send({ error: 'version not found' });
    saveWorkflow(p.id, req.user!.id, { id, graph: json(v.graph_json, { nodes: [], edges: [] }) });
    emit({ type: 'workflow', userId: p.owner_id, projectId: p.id, data: { id, source: 'user' } });
    return { workflow: workflowView(get<WorkflowRow>('SELECT * FROM workflows WHERE id = ?', id)!) };
  });
  app.delete('/api/workflows/:id/versions/:vid', { preHandler: requireUser }, async (req) => {
    const { id, vid } = req.params as { id: string; vid: string };
    projectOf(req.user!, 'workflows', id);
    run('DELETE FROM workflow_versions WHERE id = ? AND workflow_id = ?', vid, id);
    return { ok: true };
  });

  app.put('/api/workflows/:id', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    const p = projectOf(req.user!, 'workflows', id);
    const b = (req.body ?? {}) as any;
    saveWorkflow(p.id, req.user!.id, { id, name: b.name, description: b.description, graph: b.graph });
    const w = workflowView(get<WorkflowRow>('SELECT * FROM workflows WHERE id = ?', id)!);
    emit({ type: 'workflow', userId: p.owner_id, projectId: p.id, data: { id, source: 'user', clientId: b.clientId } });
    const issues = validateGraph(w.graph, userLang(req.user));
    // Every (auto)save of a canvas syncs the template saved from it; intermediate states with errors are not synced so the template isn't broken
    if (!issues.length && syncTemplateFromWorkflow(req.user!.id, id, w.name, w.graph))
      emit({ type: 'templates', userId: req.user!.id, data: { id } });
    return { workflow: w, issues };
  });
  app.delete('/api/workflows/:id', { preHandler: requireUser }, async (req) => {
    projectOf(req.user!, 'workflows', (req.params as any).id);
    run('DELETE FROM workflows WHERE id = ?', (req.params as any).id);
    return { ok: true };
  });
  app.post('/api/workflows/:id/run', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    const p = projectOf(req.user!, 'workflows', id);
    const w = get<WorkflowRow>('SELECT * FROM workflows WHERE id = ?', id)!;
    const graph = (req.body as any)?.graph
      ? normalizeGraph((req.body as any).graph)
      : json<WorkflowGraph>(w.graph_json, { nodes: [], edges: [] });
    // Batch run: with count > 1 create N tasks; the first keeps the original seed, the rest get random seeds
    const count = Math.max(1, Math.min(20, Math.trunc(Number((req.body as any)?.count ?? 1)) || 1));
    const batchId = count > 1 ? uid() : null;
    const taskIds = Array.from({ length: count }, (_, i) =>
      createTask({
        batchId,
        projectId: p.id,
        graph: i === 0 ? graph : reseedGraph(graph),
        title: count > 1 ? ul(req.user, `${w.name} · 第 ${i + 1}/${count} 抽`, `${w.name} · take ${i + 1}/${count}`) : w.name,
        source: 'workflow',
        userId: req.user!.id,
        workflowId: id,
      }),
    );
    return { taskId: taskIds[0], taskIds };
  });

  // ---------------- tasks ----------------
  // Performance of a project: where the time went, which platforms and models were called, the slowest runs
  app.get('/api/projects/:pid/perf', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    const days = Math.min(90, Math.max(1, Math.round(Number((req.query as Record<string, string>).days) || 30)));
    return projectPerf(p.id, days);
  });
  // One run's performance: its nodes on a timeline, the stage split, platforms / models, the agent's tools
  app.get('/api/tasks/:id/perf', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'tasks', id);
    return taskPerf(get<any>('SELECT * FROM tasks WHERE id = ?', id)!);
  });
  app.get('/api/projects/:pid/tasks', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    const { status, limit, workflowId, module, withChats } = req.query as Record<string, string>;
    const conds = ['project_id = ?'];
    const args: string[] = [p.id];
    if (status) {
      conds.push('status = ?');
      args.push(status);
    }
    if (module) {
      conds.push('module = ?');
      args.push(module);
    }
    if (workflowId && withChats) {
      // The guided view: runs of this workflow plus what its chats generated directly (songs, images, films the agent built)
      conds.push('(workflow_id = ? OR chat_id IN (SELECT id FROM chats WHERE workflow_id = ?))');
      args.push(workflowId, workflowId);
    } else if (workflowId) {
      conds.push('workflow_id = ?');
      args.push(workflowId);
    }
    const rows = all<TaskRow>(
      `SELECT * FROM tasks WHERE ${conds.join(' AND ')} ORDER BY created_at DESC LIMIT ${Math.min(500, Number(limit) || 200)}`,
      ...args,
    );
    return { tasks: rows.map(taskView) };
  });
  app.post('/api/projects/:pid/generate', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    const b = (req.body ?? {}) as any;
    const module: ModuleKind = ['image', 'video', 'music'].includes(b.module) ? b.module : 'music';
    const count = Math.max(1, Math.min(20, Math.trunc(Number(b.count ?? 1)) || 1));
    const base = Number.isFinite(Number(b.seed)) && b.seed !== null && b.seed !== '' ? Math.trunc(Number(b.seed)) : randomSeed31();
    const batchId = count > 1 ? uid() : undefined;
    const taskIds = Array.from({ length: count }, (_, i) => {
      const title =
        b.title && count > 1 ? ul(req.user, `${b.title} · 第 ${i + 1}/${count} 抽`, `${b.title} · take ${i + 1}/${count}`) : b.title;
      return moduleTask(
        module,
        { ...b, title, seed: i === 0 ? base : randomSeed31() },
        { projectId: p.id, userId: req.user!.id, source: module, batchId },
      ).taskId;
    });
    return { taskId: taskIds[0], taskIds };
  });
  app.get('/api/tasks/:id', { preHandler: requireUser }, async (req) => {
    projectOf(req.user!, 'tasks', (req.params as any).id);
    return { task: taskView(get<TaskRow>('SELECT * FROM tasks WHERE id = ?', (req.params as any).id)!) };
  });
  app.get('/api/tasks/:id/logs', { preHandler: requireUser }, async (req) => {
    projectOf(req.user!, 'tasks', (req.params as any).id);
    return {
      logs: all(
        'SELECT ts, level, node_id AS nodeId, message FROM task_logs WHERE task_id = ? ORDER BY id LIMIT 2000',
        (req.params as any).id,
      ),
    };
  });
  app.get('/api/tasks/:id/assets', { preHandler: requireUser }, async (req) => {
    projectOf(req.user!, 'tasks', (req.params as any).id);
    return { assets: all<AssetRow>('SELECT * FROM assets WHERE task_id = ? ORDER BY created_at', (req.params as any).id).map(assetView) };
  });
  app.post('/api/tasks/:id/cancel', { preHandler: requireUser }, async (req) => {
    projectOf(req.user!, 'tasks', (req.params as any).id);
    return { ok: cancelTask((req.params as any).id) };
  });
  // Human in the loop: decide on a waiting "human review / QC escalated to human" node
  app.post('/api/tasks/:id/review/:nodeId', { preHandler: requireUser }, async (req, reply) => {
    const { id, nodeId } = req.params as { id: string; nodeId: string };
    projectOf(req.user!, 'tasks', id);
    const b = (req.body ?? {}) as { decision?: string; value?: unknown; comment?: string };
    if (b.decision !== 'approve' && b.decision !== 'reject')
      return reply.code(400).send({ error: ul(req.user, 'decision 必须是 approve 或 reject', 'decision must be approve or reject') });
    const ok = submitReview(id, nodeId, {
      decision: b.decision,
      value: typeof b.value === 'string' ? b.value.slice(0, 50000) : undefined,
      comment: typeof b.comment === 'string' ? b.comment.slice(0, 2000) : undefined,
      reviewer: req.user!.username,
    });
    if (!ok)
      return reply.code(409).send({
        error: ul(
          req.user,
          '该节点当前不在等待审核（可能已处理、已超时或服务刚重启，请稍后刷新）',
          'This node is not waiting for review (it may have been handled, timed out, or the server just restarted; refresh shortly)',
        ),
      });
    return { ok: true };
  });
  // Open a task on the canvas: its workflow, or (a task the agent started straight from chat, e.g. a song) a new workflow
  // made from the task's own graph, linked to the task so the canvas shows its progress and results
  app.post('/api/tasks/:id/workflow', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    const p = projectOf(req.user!, 'tasks', id);
    const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)!;
    if (t.workflow_id && get('SELECT 1 FROM workflows WHERE id = ?', t.workflow_id)) return { workflowId: t.workflow_id };
    const wid = saveWorkflow(p.id, req.user!.id, {
      name: t.title,
      description: '',
      graph: json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] }),
    });
    run('UPDATE tasks SET workflow_id = ? WHERE id = ?', wid, id);
    emit({ type: 'workflow', userId: p.owner_id, projectId: p.id, data: { id: wid, source: 'user' } });
    return { workflowId: wid };
  });
  // Change a finished film (Slate-style): the whole film or one scene. The request goes to the agent in the workflow's chat
  // (made if there is none); it changes only the affected scenes and re-runs the workflow, unchanged scenes reuse their render.
  // The chat a film's changes go to (newest on its workflow), and whether the agent is on it: the task page shows progress
  app.get('/api/tasks/:id/revise', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'tasks', id);
    const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)!;
    const chats = workChats(t, req.user!.id);
    const c = chats[0];
    // Revision history: every change request sent from the film page (any chat on this workflow), with the agent's answer
    const history: { chatId: string; at: number; scope: string; text: string; polish: boolean; reply: string }[] = [];
    if (t.workflow_id) {
      const ids = chats.map((x) => x.id);
      const rows = ids.length
        ? all<MessageRow>(
            "SELECT * FROM chat_messages WHERE chat_id IN (SELECT value FROM json_each(?)) AND role IN ('user', 'assistant') ORDER BY created_at",
            JSON.stringify(ids),
          )
        : [];
      rows.forEach((m, i) => {
        if (m.role !== 'user') return;
        const body = m.content ?? '';
        const polish = /^【再优化(成片|音乐)】|^\[Polish the (film|music)\]/.test(body);
        if (!polish && !/^【修改(成片|音乐)】|^\[Change the (film|music)\]/.test(body)) return;
        const scope = /(?:范围|Scope)：?:?\s*(.+)/.exec(body)?.[1]?.trim() ?? '';
        const text = polish
          ? (/(?:用户补充|The user adds)：?:?\s*(.+)/.exec(body)?.[1]?.trim() ?? '')
          : (/(?:用户意见|The user's request)：?:?\s*([\s\S]*?)\n(?:做法|How)/.exec(body)?.[1]?.trim() ?? '');
        const next = rows.slice(i + 1).find((x) => x.chat_id === m.chat_id);
        const reply = next && next.role === 'assistant' ? cleanReply(next.content ?? '').slice(0, 1200) : '';
        history.push({ chatId: m.chat_id, at: m.created_at, scope, text, polish, reply });
      });
    }
    // The ask that started the work: the first request in the chat of the work's first run (before the specs Studio appends),
    // and the agent's last word before that run started
    let ask: { at: number; text: string; reply: string } | null = null;
    const first = t.workflow_id
      ? get<TaskRow>('SELECT * FROM tasks WHERE workflow_id = ? ORDER BY created_at LIMIT 1', t.workflow_id)
      : undefined;
    if (first?.chat_id) {
      const msgs = all<MessageRow>(
        `SELECT m.* FROM chat_messages m JOIN chats c ON c.id = m.chat_id
         WHERE m.chat_id = ? AND c.user_id = ? AND m.role IN ('user', 'assistant') AND m.created_at <= ? ORDER BY m.created_at`,
        first.chat_id,
        req.user!.id,
        first.created_at,
      );
      const u = msgs.find(
        (m) => m.role === 'user' && !/^【(修改|再优化)(成片|音乐)】|^\[(Change|Polish) the (film|music)\]/.test(m.content ?? ''),
      );
      if (u) {
        const said = msgs.filter((m) => m.role === 'assistant' && m.created_at > u.created_at).at(-1);
        ask = {
          at: u.created_at,
          text: (u.content ?? '').split(/\n\s*\n?【|\n\s*\n?\[(?:Requirements|Materials)/)[0].trim(),
          reply: cleanReply(said?.content ?? '').slice(0, 1200),
        };
      }
    }
    return {
      ask,
      chatId: c?.id ?? null,
      ...(c ? { busy: chatStatus(c.id).busy } : { busy: false }),
      history: history.reverse(),
      queued: c ? (reviseQueue.get(c.id) ?? []).map((x) => ({ text: x.text, at: x.at })) : [],
    };
  });
  app.post('/api/tasks/:id/revise', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    const p = projectOf(req.user!, 'tasks', id);
    const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)!;
    const b = (req.body ?? {}) as { text?: string; scope?: string; polish?: boolean; materials?: string; engine?: string };
    // Reference material added in the box (images / videos as asset ids, text files inline), same format as the create page
    const materials = typeof b.materials === 'string' ? b.materials.trim().slice(0, 400_000) : '';
    const text = String(b.text ?? '')
      .trim()
      .slice(0, 4000);
    if (!text && !b.polish) return reply.code(400).send({ error: 'empty' });
    if (!t.workflow_id) return reply.code(400).send({ error: 'no_workflow' });
    const graph = json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] });
    const film = graph.nodes.find((n) => n.type === 'edit.compose');
    const order = graph.edges
      .filter((e) => e.target === film?.id && /^clip_\d+$/.test(e.targetHandle))
      .sort((x, y) => Number(x.targetHandle.slice(5)) - Number(y.targetHandle.slice(5)))
      .map((e) => e.source);
    const scope = b.scope && order.includes(b.scope) ? b.scope : null;
    const sceneLabel = (nid: string) => {
      const n = graph.nodes.find((x) => x.id === nid);
      return `${ul(req.user, `第 ${order.indexOf(nid) + 1} 镜`, `scene ${order.indexOf(nid) + 1}`)}（${nid}${n?.data?.label ? `「${n.data.label}」` : ''}）`;
    };
    // The chat to talk in: the newest one on this workflow, else the one that made the task, else a new one
    let chat: ChatRow | undefined = workChats(t, req.user!.id)[0];
    if (!chat) {
      const cid = uid();
      run(
        'INSERT INTO chats (id, project_id, user_id, workflow_id, title, agent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        cid,
        p.id,
        req.user!.id,
        t.workflow_id,
        ul(req.user, `修改：${t.title}`, `Changes: ${t.title}`).slice(0, 80),
        getSettings().defaultAgentId,
        now(),
        now(),
      );
      chat = get<ChatRow>('SELECT * FROM chats WHERE id = ?', cid)!;
    }
    const busy = chatStatus(chat.id).busy;
    const zh = userLang(req.user) === 'zh';
    const range = scope ? sceneLabel(scope) : zh ? '全片' : 'the whole film';
    const how = zh
      ? `做法：工作流 ${t.workflow_id}（成片任务 ${t.id}）。先用 2–4 行说改动计划（改哪几镜、怎么改）；用 update_motion_scene 只改受影响的镜头，没改的镜头渲染时自动复用；改完运行工作流合成新成片，用 motion_review_film 抽查改过的地方。${scope ? '只改这一镜，除非计划里说明为什么要动别的镜头。' : ''}本机渲染免费，不用再确认。没改的付费步骤（配音、AI 镜头、配乐）运行时自动沿用上一版的结果，不会重新收费；确实要重做某一步时，在 run_workflow 的 regenerate 里写它的节点 id，并先用 request_budget 申请。`
      : `How: workflow ${t.workflow_id} (film task ${t.id}). First state the change plan in 2–4 lines (which scenes, what changes); change only the affected scenes with update_motion_scene (unchanged scenes reuse their render); then run the workflow to compose the new film and spot-check the changed parts with motion_review_film. ${scope ? 'Change only this scene unless the plan says why another one must change. ' : ''}Local rendering is free, no confirmation needed. Paid steps you did not change (voice-over, AI shots, music) keep their earlier result when the workflow runs, at no cost; to make one of them again, list its node id in run_workflow's regenerate and ask with request_budget first.`;
    // A muser track (no film): changes go back into the arrangement, with the engine the user allows
    const muser = !film && graph.nodes.find((n) => n.type === 'music.procedural');
    let musicMsg = '';
    if (muser) {
      const secs = Math.round(Number(muser.data?.params?.seconds) || 0);
      const model = b.engine === 'model';
      const howM = zh
        ? `做法：这是程序作曲（muser）作品，工作流 ${t.workflow_id}（任务 ${t.id}）。先用 2–3 行说改动计划；改好 arrangement 先用 check_music 检查，再用 make_music（带 workflow_id=${t.workflow_id}）重新渲染${secs ? `，时长保持约 ${secs} 秒（除非我要改时长）` : ''}。${model ? '这次允许改用生成模型 compose_song（付费，先用 request_budget 申请）；muser 能做好的部分仍优先用 muser。' : '只用程序作曲，不要改用生成模型 compose_song；人声、合唱这类 muser 做不到的效果，用它的音色尽量接近，并告诉我差在哪。'}`
        : `How: a programmatic (muser) track, workflow ${t.workflow_id} (task ${t.id}). State the change plan in 2–3 lines; check the changed arrangement with check_music, then render it again with make_music (workflow_id=${t.workflow_id})${secs ? `, keeping it about ${secs} s unless I change the length` : ''}. ${model ? 'The song model compose_song is allowed this time (paid; request_budget first); still use muser for what it does well.' : 'Programmatic only: do not switch to the song model compose_song; for what muser cannot do (vocals, choirs) get as close as its sounds allow and tell me what is missing.'}`;
      const msgM = b.polish
        ? zh
          ? `【再优化音乐】内容不变，只做打磨：检查配器、动态、段落衔接和混音，挑最多 3 处最值得改的地方修好。${text ? `\n用户补充：${text}` : ''}\n${howM}`
          : `[Polish the music] Keep the piece; check the instruments, dynamics, section joins and mix, and fix at most the 3 most worthwhile things.${text ? `\nThe user adds: ${text}` : ''}\n${howM}`
        : zh
          ? `【修改音乐】范围：整首\n用户意见：${text}\n${howM}`
          : `[Change the music] Scope: the whole track\nThe user's request: ${text}\n${howM}`;
      musicMsg = msgM;
    }
    const msg =
      musicMsg ||
      (b.polish
        ? zh
          ? `【再优化成片】内容不变，只做打磨：逐镜检查画面、节奏、字幕和配乐的衔接，挑最多 3 处最值得改的地方修好。${text ? `\n用户补充：${text}` : ''}\n${how}`
          : `[Polish the film] Keep the content; check each scene's picture, pacing, captions and music fit and fix at most the 3 most worthwhile things.${text ? `\nThe user adds: ${text}` : ''}\n${how}`
        : zh
          ? `【修改成片】范围：${range}\n用户意见：${text}\n${how}`
          : `[Change the film] Scope: ${range}\nThe user's request: ${text}\n${how}`);
    const full = materials ? `${msg}\n\n${materials}` : msg;
    // The agent is still on the previous change: queue this one (sent when it is free), or stop it and go with this one
    if (busy) {
      startReviseFlush();
      const q = reviseQueue.get(chat.id) ?? [];
      q.push({ msg: full, text: text || (b.polish ? (zh ? '再优化' : 'Polish') : ''), at: now(), lang: userLang(req.user) });
      reviseQueue.set(chat.id, q.slice(-5));
      if ((req.body as { interrupt?: boolean })?.interrupt) stopRevision(chat.id, t.workflow_id);
      return { ok: true, queued: q.length, chatId: chat.id, workflowId: t.workflow_id };
    }
    sendMessage(chat, full, userLang(req.user)).catch((e) => req.log.error(e));
    return { ok: true, chatId: chat.id, workflowId: t.workflow_id };
  });
  // Stop the change in progress: the agent's turn and the render it started; queued requests are dropped too
  app.post('/api/tasks/:id/revise/stop', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'tasks', id);
    const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)!;
    const c = workChats(t, req.user!.id)[0];
    if (!c) return { ok: false };
    reviseQueue.delete(c.id);
    stopRevision(c.id, t.workflow_id);
    return { ok: true };
  });
  app.delete('/api/tasks/:id/revise/queue', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'tasks', id);
    const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)!;
    const c = workChats(t, req.user!.id)[0];
    if (c) reviseQueue.delete(c.id);
    return { ok: true };
  });
  // A version's name (each run of a workflow is a version of the work)
  app.patch('/api/tasks/:id', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'tasks', id);
    const label = String((req.body as any)?.label ?? '')
      .trim()
      .slice(0, 40);
    run('UPDATE tasks SET label = ? WHERE id = ?', label || null, id);
    return { ok: true, label: label || null };
  });
  // The work's title: the workflow's name and the title of every run of it (a batch keeps its "take n/m" suffix)
  const titleOf = (b: unknown) =>
    String((b as any)?.title ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  const renameWork = (title: string, workflowId: string | null, taskId?: string) => {
    const rows = workflowId
      ? all<{ id: string; title: string }>('SELECT id, title FROM tasks WHERE workflow_id = ?', workflowId)
      : all<{ id: string; title: string }>('SELECT id, title FROM tasks WHERE id = ?', taskId ?? '');
    for (const r of rows) {
      const suffix = / · (第 \d+\/\d+ 抽|take \d+\/\d+)$/.exec(r.title)?.[0] ?? '';
      run('UPDATE tasks SET title = ? WHERE id = ?', title + suffix, r.id);
    }
    if (workflowId) run('UPDATE workflows SET name = ? WHERE id = ?', title, workflowId);
  };
  app.post('/api/tasks/:id/title', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'tasks', id);
    const title = titleOf(req.body);
    if (!title) return reply.code(400).send({ error: 'empty title' });
    const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)!;
    renameWork(title, t.workflow_id, id);
    return { ok: true, title };
  });
  app.post('/api/workflows/:id/title', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    const p = projectOf(req.user!, 'workflows', id);
    const title = titleOf(req.body);
    if (!title) return reply.code(400).send({ error: 'empty title' });
    renameWork(title, id);
    emit({ type: 'workflow', userId: p.owner_id, projectId: p.id, data: { id, source: 'user' } });
    return { ok: true, title };
  });
  // "Continue from this version": the workflow's canvas goes back to the graph this run made (later changes build on it)
  app.post('/api/tasks/:id/restore', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    const p = projectOf(req.user!, 'tasks', id);
    const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)!;
    if (!t.workflow_id || !get('SELECT 1 FROM workflows WHERE id = ?', t.workflow_id))
      return reply.code(400).send({ error: 'no_workflow' });
    saveWorkflow(p.id, req.user!.id, { id: t.workflow_id, graph: json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] }) });
    emit({ type: 'workflow', userId: p.owner_id, projectId: p.id, data: { id: t.workflow_id, source: 'user' } });
    return { ok: true, workflowId: t.workflow_id };
  });
  // Where a run's time went beyond its own nodes: the agent's planning / writing before it started (from the request
  // in its chat), and media reused from earlier runs (each with the time that run took)
  app.get('/api/tasks/:id/timeline', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'tasks', id);
    const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)!;
    const ask = t.chat_id
      ? get<{ created_at: number }>(
          "SELECT created_at FROM chat_messages WHERE chat_id = ? AND role = 'user' AND created_at <= ? ORDER BY created_at DESC LIMIT 1",
          t.chat_id,
          t.created_at,
        )
      : undefined;
    // Only a request that led to this run (not a chat from hours earlier)
    const requestedAt = ask && t.created_at - ask.created_at < 6 * 3600_000 ? ask.created_at : null;
    const graph = json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] });
    const states = json<Record<string, NodeRunState>>(t.node_states_json, {});
    const origins: Record<string, { taskId: string; title: string; runMs: number }> = {};
    for (const n of graph.nodes) {
      if (!n.type.startsWith('input.') || n.type === 'input.text') continue;
      const out = Object.values(states[n.id]?.outputs ?? {})[0] as { assetId?: string } | undefined;
      const assetId = out?.assetId ?? (n.data.params.assetId as string | undefined);
      if (!assetId) continue;
      const src = get<{ task_id: string | null }>('SELECT task_id FROM assets WHERE id = ?', assetId);
      if (!src?.task_id || src.task_id === t.id) continue;
      const o = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', src.task_id);
      if (o) origins[n.id] = { taskId: o.id, title: o.label || o.title, runMs: taskView(o).runMs };
    }
    return {
      requestedAt,
      agentMs: requestedAt ? t.created_at - requestedAt : null,
      origins,
      // Wall clock from the request (or the run's creation) to the end
      totalMs: t.finished_at ? t.finished_at - (requestedAt ?? t.created_at) : null,
    };
  });
  // A link added as material: its main text, fetched now (before the work starts)
  app.post('/api/fetch-page', { preHandler: requireUser }, async (req, reply) => {
    const url = String((req.body as { url?: unknown })?.url ?? '');
    try {
      return await fetchPageText(url);
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).name === 'AbortError' ? 'the page took too long' : (e as Error).message });
    }
  });
  // Export a finished work as a JianYing (剪映) draft (when jianying-pro is installed on this machine): straight into
  // JianYing's drafts folder when this machine has one (`local`), or as a zip package to download (always offered)
  const jy = {
    available: deps.jianying?.available ?? jianyingAvailable,
    draftsDir: deps.jianying?.draftsDir ?? jianyingDraftsDir,
    writeDraft: deps.jianying?.writeDraft ?? exportDraft,
  };
  app.get('/api/jianying', { preHandler: requireUser }, async () => {
    const available = jy.available();
    return { available, local: available && !!jy.draftsDir(), package: available };
  });
  // JianYing library items for the export dialog (search, free only, paged)
  app.get('/api/jianying/assets', { preHandler: requireUser }, async (req, reply) => {
    const q = req.query as { kind?: string; q?: string; offset?: string; free?: string; cat?: string };
    if (!q.kind || !(q.kind in JY_KINDS)) return reply.code(400).send({ error: 'bad kind' });
    let list = jyAssets(q.kind as JyKind);
    const cats = [...new Set(list.flatMap((a) => a.cats))].slice(0, 40);
    if (q.free === '1') list = list.filter((a) => !a.vip);
    if (q.cat) list = list.filter((a) => a.cats.includes(q.cat!));
    const term = (q.q ?? '').trim().toLowerCase();
    if (term) list = list.filter((a) => a.name.toLowerCase().includes(term) || a.cats.some((c) => c.toLowerCase().includes(term)));
    const offset = Math.max(0, Number(q.offset) || 0);
    return { total: list.length, cats, items: list.slice(offset, offset + 48) };
  });
  const exporting = new Set<string>();
  app.post('/api/tasks/:id/jianying', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'tasks', id);
    if (!jy.available()) return reply.code(400).send({ error: 'jianying_unavailable' });
    const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)!;
    if (t.status !== 'succeeded') return reply.code(400).send({ error: 'task_not_finished' });
    const b = (req.body ?? {}) as { look?: Record<string, unknown>; narration?: boolean; muteVoice?: boolean; package?: boolean };
    // A package when asked, or when there is no JianYing drafts folder here (a server, the cloud)
    const pack = b.package === true || !jy.draftsDir();
    // Only resource ids from the dialog (digits); anything else is ignored
    const look = Object.fromEntries(
      Object.entries(b.look ?? {}).filter(([k, v]) => k in JY_KINDS && typeof v === 'string' && /^\d{6,24}$/.test(v)),
    );
    const spec = draftSpec(t, { look, narration: !!b.narration, muteVoice: !!b.muteVoice });
    if (!spec) return reply.code(400).send({ error: 'no_video' });
    if (exporting.has(id)) return reply.code(409).send({ error: 'busy' });
    exporting.add(id);
    try {
      const made = pack
        ? { mode: 'package' as const, ...(await packageDraft(spec, { projectId: t.project_id, taskId: t.id }, jy.writeDraft)) }
        : { mode: 'local' as const, ...(await jy.writeDraft(spec)) };
      return {
        ok: true,
        ...made,
        clips: spec.clips.length,
        subtitles: spec.subtitles.length,
        music: !!spec.bgm,
        narration: spec.narration?.length ?? 0,
      };
    } catch (e) {
      req.log.warn({ err: e }, 'jianying export failed');
      return reply.code(500).send({ error: (e as Error).message });
    } finally {
      exporting.delete(id);
    }
  });
  app.post('/api/tasks/:id/retry', { preHandler: requireUser }, async (req) => {
    projectOf(req.user!, 'tasks', (req.params as any).id);
    return { ok: retryTask((req.params as any).id) };
  });
  // Delete a whole work: every run (version) of its workflow, or just this run when it has no workflow
  app.delete('/api/works/:id', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'tasks', id);
    const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ?', id)!;
    const runs = t.workflow_id
      ? all<{ id: string; status: string }>(
          'SELECT id, status FROM tasks WHERE workflow_id = ? AND project_id = ?',
          t.workflow_id,
          t.project_id,
        )
      : [{ id: t.id, status: t.status }];
    if (runs.some((r) => r.status === 'running' || r.status === 'queued')) return reply.code(400).send({ error: 'task_active' });
    for (const r of runs) run('DELETE FROM tasks WHERE id = ?', r.id);
    return { ok: true, deleted: runs.length };
  });
  app.delete('/api/tasks/:id', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'tasks', id);
    const t = get<TaskRow>('SELECT status FROM tasks WHERE id = ?', id)!;
    if (t.status === 'running' || t.status === 'queued') return reply.code(400).send({ error: 'task_active' });
    run('DELETE FROM tasks WHERE id = ?', id);
    return { ok: true };
  });

  // ---------------- assets ----------------
  app.get('/api/projects/:pid/assets', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    const { kind, favorite, q } = req.query as Record<string, string>;
    const conds = ['project_id = ?'];
    const args: string[] = [p.id];
    if (kind) {
      conds.push('kind = ?');
      args.push(kind);
    }
    if (favorite === '1') conds.push('favorite = 1');
    if (q) {
      conds.push('name LIKE ?');
      args.push(`%${q}%`);
    }
    return {
      assets: all<AssetRow>(`SELECT * FROM assets WHERE ${conds.join(' AND ')} ORDER BY created_at DESC LIMIT 500`, ...args).map(assetView),
    };
  });
  app.patch('/api/assets/:id', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'assets', id);
    const { name, favorite } = (req.body ?? {}) as { name?: string; favorite?: boolean };
    if (name !== undefined) run('UPDATE assets SET name = ? WHERE id = ?', String(name).slice(0, 200), id);
    if (favorite !== undefined) run('UPDATE assets SET favorite = ? WHERE id = ?', favorite ? 1 : 0, id);
    return { ok: true };
  });
  app.delete('/api/assets/:id', { preHandler: requireUser }, async (req) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'assets', id);
    const a = get<AssetFileRow>('SELECT * FROM assets WHERE id = ?', id)!;
    return { ok: true, ...(await purgeAsset(a)) };
  });
  // Thumbnail / video poster (generated on demand; image = thumbnail, video = first frame or custom poster)
  // Codecs and bit rates of a media file (probed once, kept in the asset's meta)
  app.get('/api/assets/:id/media-info', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'assets', id);
    const a = get<{ file_path: string | null; kind: string; meta_json: string }>(
      'SELECT file_path, kind, meta_json FROM assets WHERE id = ?',
      id,
    )!;
    const meta = json<Record<string, unknown>>(a.meta_json, {});
    if (meta.mediaInfo) return meta.mediaInfo;
    if (!a.file_path || !fs.existsSync(a.file_path) || !['video', 'audio'].includes(a.kind))
      return reply.code(404).send({ error: 'no media' });
    const info = probeMedia(a.file_path);
    run('UPDATE assets SET meta_json = ? WHERE id = ?', JSON.stringify({ ...meta, mediaInfo: info }), id);
    return info;
  });
  // Kept as a fallback: asset JSON carries thumbUrl (/media/...) once the thumbnail exists; this route makes it for older
  // assets (and before the save-time one is ready) and serves callers that only know an asset id
  app.get('/api/assets/:id/thumb', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'assets', id);
    const a = get<AssetFileRow>('SELECT * FROM assets WHERE id = ?', id)!;
    try {
      const f = await ensureThumb(a);
      if (!f) return reply.code(404).send({ error: 'no thumbnail for this kind' });
      return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'private, max-age=86400').send(fs.createReadStream(f));
    } catch (e) {
      return reply
        .code(500)
        .send({ error: ul(req.user, `封面生成失败：${(e as Error).message}`, `Thumbnail generation failed: ${(e as Error).message}`) });
    }
  });
  // Custom video poster: JSON {time} grabs the frame at that time; multipart uploads an image
  app.post('/api/assets/:id/poster', { preHandler: requireUser }, async (req, reply) => {
    const id = (req.params as any).id;
    projectOf(req.user!, 'assets', id);
    const a = get<AssetFileRow>('SELECT * FROM assets WHERE id = ?', id)!;
    if (req.isMultipart()) {
      const file = await (req as any).file({ limits: { fileSize: 20 * 1024 * 1024 } });
      if (!file || !/^image\/(png|jpeg|webp)$/.test(file.mimetype)) {
        file?.file.resume();
        return reply.code(400).send({ error: ul(req.user, '请上传 PNG / JPG / WebP 图片', 'Please upload a PNG / JPG / WebP image') });
      }
      const tmp = path.join(path.dirname(a.file_path!), `poster-upload-${Date.now()}`);
      await pipeline(file.file, fs.createWriteStream(tmp));
      const posterV = await setVideoPoster(a, { uploadPath: tmp });
      return { posterV, thumbUrl: thumbUrlOf(get<AssetFileRow>('SELECT * FROM assets WHERE id = ?', id)!) };
    }
    const posterV = await setVideoPoster(a, { time: Number((req.body as any)?.time ?? 0) });
    return { posterV, thumbUrl: thumbUrlOf(get<AssetFileRow>('SELECT * FROM assets WHERE id = ?', id)!) };
  });
  // One-click upscale: asset -> upscale node -> new asset (runs on the image endpoint)
  app.post('/api/projects/:pid/upscale', { preHandler: requireUser }, async (req, reply) => {
    const p = project(req.user!, (req.params as any).pid);
    const b = (req.body ?? {}) as { assetId?: string; scale?: number; size?: string; model?: string };
    const a = get<AssetRow>('SELECT * FROM assets WHERE id = ? AND project_id = ?', String(b.assetId ?? ''), p.id);
    if (!a || (a.kind !== 'image' && a.kind !== 'video'))
      return reply
        .code(400)
        .send({ error: ul(req.user, '只能对本项目的图片或视频超分', 'Only images or videos in this project can be upscaled') });
    const k = a.kind as 'image' | 'video';
    const sizeVal = String(b.size ?? (b.scale ? `x${b.scale}` : 'x2'));
    const sz = upscaleSizeOf(sizeVal);
    const label = sz.target
      ? k === 'video'
        ? `${sz.target === 3840 ? '4K' : sz.target === 2560 ? '2K' : `${sz.target}p`}`
        : `${sz.target >= 7680 ? '8K' : sz.target >= 3840 ? '4K' : '2K'}`
      : `×${sz.scale}`;
    const upName = ul(req.user, `${a.name} · 超分${label}`, `${a.name} · upscaled ${label}`);
    const model = UPSCALE_MODELS.find((m) => m.id === b.model && m.kinds.includes(k))?.id;
    const n = (id: string, type: string, x: number, params: Record<string, unknown>) => ({
      id,
      type,
      position: { x, y: 80 },
      data: { params },
    });
    const graph: WorkflowGraph = {
      nodes: [
        n('src', k === 'image' ? 'input.image' : 'input.video', 0, { assetId: a.id }),
        n('up', k === 'image' ? 'image.upscale' : 'video.upscale', 340, { size: sizeVal, ...(model ? { model } : {}) }),
        n('out', 'output.save', 680, { name: upName }),
      ],
      edges: [
        { id: 'e1', source: 'src', sourceHandle: k, target: 'up', targetHandle: k },
        { id: 'e2', source: 'up', sourceHandle: k, target: 'out', targetHandle: 'media' },
      ],
    };
    const taskId = createTask({ projectId: p.id, graph, title: upName, source: 'upscale', userId: req.user!.id });
    return { taskId };
  });
  // Frame grab: video asset -> first / last frame / a given time saved as an image asset (local ffmpeg, completes immediately)
  app.post('/api/projects/:pid/frame', { preHandler: requireUser }, async (req, reply) => {
    const p = project(req.user!, (req.params as any).pid);
    const b = (req.body ?? {}) as { assetId?: string; at?: string | number };
    const v = get<AssetRow>('SELECT * FROM assets WHERE id = ? AND project_id = ?', String(b.assetId ?? ''), p.id);
    if (!v || v.kind !== 'video' || !v.file_path)
      return reply
        .code(400)
        .send({ error: ul(req.user, '只能对本项目的视频截帧', 'Frames can only be grabbed from videos in this project') });
    const at: FrameAt = b.at === 'first' ? 'first' : b.at === 'last' || b.at === undefined ? 'last' : Math.max(0, Number(b.at) || 0);
    const out = path.join(path.dirname(v.file_path), `frame-${Date.now()}.png`);
    const f = await extractFrame(v.file_path, at, out);
    const label =
      at === 'first'
        ? ul(req.user, '首帧', 'first frame')
        : at === 'last'
          ? ul(req.user, '尾帧', 'last frame')
          : `${Number(at).toFixed(1)}s`;
    const assetId = createAsset({
      projectId: p.id,
      taskId: v.task_id ?? undefined,
      kind: 'image',
      name: `${v.name} · ${label}`,
      filePath: out,
      mime: 'image/png',
      meta: { module: 'image', frame: { from: v.id, at: f.at }, width: f.width, height: f.height, format: 'png' },
    });
    return { assetId };
  });
  // One-click lip sync: video asset + an audio clip (music asset / uploaded voice) -> lip-sync node -> new asset
  app.post('/api/projects/:pid/lipsync', { preHandler: requireUser }, async (req, reply) => {
    const p = project(req.user!, (req.params as any).pid);
    const b = (req.body ?? {}) as { assetId?: string; audioId?: string; fit?: string; audioOffset?: number };
    const v = get<AssetRow>('SELECT * FROM assets WHERE id = ? AND project_id = ?', String(b.assetId ?? ''), p.id);
    if (!v || v.kind !== 'video')
      return reply.code(400).send({ error: ul(req.user, '只能对本项目的视频对口型', 'Lip sync works only on videos in this project') });
    const au = get<AssetRow>('SELECT * FROM assets WHERE id = ? AND project_id = ?', String(b.audioId ?? ''), p.id);
    if (!au || au.kind !== 'audio')
      return reply.code(400).send({
        error: ul(req.user, '请选择本项目里的一段音频（语音或歌曲）', 'Please pick an audio clip (voice or song) in this project'),
      });
    const offset = Math.max(0, Number(b.audioOffset) || 0);
    const lsName = ul(req.user, `${v.name} · 对口型`, `${v.name} · lip sync`);
    const n = (id: string, type: string, x: number, y: number, params: Record<string, unknown>) => ({
      id,
      type,
      position: { x, y },
      data: { params },
    });
    const graph: WorkflowGraph = {
      nodes: [
        n('src', 'input.video', 0, 0, { assetId: v.id }),
        n('voice', 'input.audio', 0, 200, { assetId: au.id }),
        n('ls', 'video.lipsync', 340, 80, { fit: b.fit === 'audio' ? 'audio' : 'video', audio_offset: offset }),
        n('out', 'output.save', 680, 80, { name: lsName }),
      ],
      edges: [
        { id: 'e1', source: 'src', sourceHandle: 'video', target: 'ls', targetHandle: 'video' },
        { id: 'e2', source: 'voice', sourceHandle: 'audio', target: 'ls', targetHandle: 'audio' },
        { id: 'e3', source: 'ls', sourceHandle: 'video', target: 'out', targetHandle: 'media' },
      ],
    };
    const taskId = createTask({ projectId: p.id, graph, title: lsName, source: 'lipsync', userId: req.user!.id });
    return { taskId };
  });
  // Batch curation: keep the selected assets and delete the rest (local file + poster + raw S3 output)
  app.post('/api/projects/:pid/curate', { preHandler: requireUser }, async (req, reply) => {
    const p = project(req.user!, (req.params as any).pid);
    const b = (req.body ?? {}) as { keep?: string[]; discard?: string[] };
    const keep = (b.keep ?? []).map(String).slice(0, 500);
    const discard = (b.discard ?? []).map(String).slice(0, 500);
    if (!discard.length) return reply.code(400).send({ error: ul(req.user, '没有要删除的作品', 'Nothing to delete') });
    return curate(p.id, keep, discard);
  });
  app.get('/api/assets/:id/file', { preHandler: requireUser }, async (req, reply) => serveFile(req, reply));
  app.get('/media/*', { preHandler: requireUser }, async (req, reply) => serveMedia(req, reply));

  // ---------------- chats ----------------
  app.get('/api/projects/:pid/chats', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    const { workflowId } = req.query as Record<string, string>;
    const rows = workflowId
      ? all<ChatRow>(
          'SELECT * FROM chats WHERE project_id = ? AND user_id = ? AND workflow_id = ? ORDER BY updated_at DESC',
          p.id,
          req.user!.id,
          workflowId,
        )
      : all<ChatRow>(
          'SELECT * FROM chats WHERE project_id = ? AND user_id = ? AND workflow_id IS NULL ORDER BY updated_at DESC',
          p.id,
          req.user!.id,
        );
    return {
      chats: rows.map((c) => ({
        id: c.id,
        title: c.title,
        workflowId: c.workflow_id,
        agentId: c.agent_id,
        mode: c.collab_mode ?? 'auto',
        director: c.director ?? null,
        updatedAt: c.updated_at,
        ...chatStatus(c.id),
      })),
    };
  });
  app.post('/api/projects/:pid/chats', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    const { workflowId, agentId, title } = (req.body ?? {}) as Record<string, string>;
    const id = uid();
    const chatTitle = title || ul(req.user, '新对话', 'New chat');
    run(
      'INSERT INTO chats (id, project_id, user_id, workflow_id, title, agent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      p.id,
      req.user!.id,
      workflowId ?? null,
      chatTitle,
      agentId || getSettings().defaultAgentId,
      now(),
      now(),
    );
    return { chat: { id, title: chatTitle, workflowId: workflowId ?? null, agentId } };
  });
  const chatOf = (req: FastifyRequest) => {
    const c = get<ChatRow>('SELECT * FROM chats WHERE id = ?', (req.params as any).id);
    if (!c || c.user_id !== req.user!.id) throw httpError(404, 'chat not found');
    return c;
  };
  app.patch('/api/chats/:id', { preHandler: requireUser }, async (req) => {
    const c = chatOf(req);
    const { title, agentId, mode, director } = (req.body ?? {}) as Record<string, string | null>;
    run('UPDATE chats SET title = ?, agent_id = ? WHERE id = ?', title ?? c.title, agentId ?? c.agent_id, c.id);
    if (mode === 'auto' || mode === 'manual') run('UPDATE chats SET collab_mode = ? WHERE id = ?', mode, c.id);
    if (director !== undefined)
      run('UPDATE chats SET director = ? WHERE id = ?', director && directorOf(c.project_id, director) ? director : null, c.id);
    if (agentId && agentId !== c.agent_id) closeLive(c.id);
    return { ok: true };
  });
  app.delete('/api/chats/:id', { preHandler: requireUser }, async (req) => {
    const c = chatOf(req);
    closeLive(c.id);
    run('DELETE FROM chats WHERE id = ?', c.id);
    return { ok: true };
  });
  app.get('/api/chats/:id/messages', { preHandler: requireUser }, async (req) => {
    const c = chatOf(req);
    return {
      messages: all<MessageRow>('SELECT * FROM chat_messages WHERE chat_id = ? ORDER BY created_at', c.id).map(messageView),
      status: chatStatus(c.id),
    };
  });
  app.post('/api/chats/:id/messages', { preHandler: requireUser }, async (req, reply) => {
    const c = chatOf(req);
    const { text, lang } = (req.body ?? {}) as { text?: string; lang?: string };
    if (!text?.trim()) return reply.code(400).send({ error: 'empty' });
    if (chatStatus(c.id).busy) return reply.code(409).send({ error: 'busy' });
    // A brief with many text materials (up to 300k characters on the create page) goes through whole
    sendMessage(c, text.trim().slice(0, 400_000), lang ?? userLang(req.user)).catch((e) => req.log.error(e));
    return { ok: true };
  });
  app.post('/api/chats/:id/cancel', { preHandler: requireUser }, async (req) => ({ ok: await cancelTurn(chatOf(req).id) }));
  app.post('/api/chats/:id/reset', { preHandler: requireUser }, async (req) => {
    closeLive(chatOf(req).id);
    return { ok: true };
  });
  app.post('/api/chats/:id/permission', { preHandler: requireUser }, async (req) => {
    const c = chatOf(req);
    const b = (req.body ?? {}) as {
      requestId: string;
      optionId: string | null;
      edits?: { index: number; count: number }[];
      feedback?: string;
      canvas?: boolean;
      lyrics?: { index: number; lyrics: string }[];
    };
    const lyrics = Array.isArray(b.lyrics)
      ? b.lyrics
          .filter((e) => Number.isInteger(e?.index) && typeof e?.lyrics === 'string')
          .map((e) => ({ index: e.index, lyrics: e.lyrics.slice(0, 8000) }))
          .slice(0, 40)
      : undefined;
    const edits = Array.isArray(b.edits)
      ? b.edits
          .filter((e) => Number.isInteger(e?.index) && Number.isFinite(Number(e?.count)))
          .map((e) => ({ index: e.index, count: Number(e.count) }))
          .slice(0, 40)
      : undefined;
    return {
      ok: resolvePermission(c.id, b.requestId, b.optionId, {
        edits,
        feedback: typeof b.feedback === 'string' && b.feedback.trim() ? b.feedback.trim().slice(0, 2000) : undefined,
        canvas: b.canvas === true,
        lyrics,
      }),
    };
  });

  // ---------------- Character library (cross-project) ----------------
  app.get('/api/characters', { preHandler: requireUser }, async (req) => ({ characters: listCharacters(req.user!.id) }));
  app.post('/api/characters', { preHandler: requireUser }, async (req) => ({
    character: saveCharacter(req.user!.id, (req.body ?? {}) as any),
  }));
  app.patch('/api/characters/:id', { preHandler: requireUser }, async (req) => ({
    character: saveCharacter(req.user!.id, { ...((req.body ?? {}) as any), id: (req.params as any).id }),
  }));
  app.delete('/api/characters/:id', { preHandler: requireUser }, async (req) => {
    deleteCharacter(req.user!.id, (req.params as any).id);
    return { ok: true };
  });
  /** Add an image from the asset library to a character. */
  app.post('/api/characters/:id/images', { preHandler: requireUser }, async (req, reply) => {
    const b = (req.body ?? {}) as { assetId?: string; role?: string };
    projectOf(req.user!, 'assets', String(b.assetId ?? ''));
    const a = get<AssetRow>('SELECT * FROM assets WHERE id = ?', String(b.assetId))!;
    if (a.kind !== 'image' || !a.file_path || !fs.existsSync(a.file_path))
      return reply.code(400).send({ error: ul(req.user, '只能添加图片', 'Only images can be added') });
    const m = json<Record<string, any>>(a.meta_json, {});
    const role = (['main', 'turnaround', 'expressions', 'other'].includes(String(b.role)) ? b.role : 'other') as CharImageRole;
    return { character: addCharacterImage(req.user!.id, (req.params as any).id, a.file_path, role, { width: m.width, height: m.height }) };
  });
  /** Voice sample (voice cloning): pick an audio asset from the library; an empty assetId removes it. */
  app.put('/api/characters/:id/voice-sample', { preHandler: requireUser }, async (req, reply) => {
    const b = (req.body ?? {}) as { assetId?: string | null; text?: string };
    if (!b.assetId) return { character: setVoiceSample(req.user!.id, (req.params as any).id, null) };
    projectOf(req.user!, 'assets', String(b.assetId));
    const a = get<AssetRow>('SELECT * FROM assets WHERE id = ?', String(b.assetId))!;
    if (a.kind !== 'audio' || !a.file_path || !fs.existsSync(a.file_path))
      return reply.code(400).send({ error: ul(req.user, '请选择一段音频', 'Please pick an audio clip') });
    return { character: setVoiceSample(req.user!.id, (req.params as any).id, a.file_path, String(b.text ?? '')) };
  });
  app.patch('/api/characters/:id/voice-sample', { preHandler: requireUser }, async (req) => {
    setVoiceText(req.user!.id, (req.params as any).id, String((req.body as any)?.text ?? ''));
    return { ok: true };
  });
  app.delete('/api/characters/:id/images/:imageId', { preHandler: requireUser }, async (req) => ({
    character: removeCharacterImage(req.user!.id, (req.params as any).id, (req.params as any).imageId),
  }));
  /** Generate a turnaround / 3x3 expression sheet: main image as the edit source + preset prompt -> saved back to the character. */
  app.post('/api/characters/:id/sheet', { preHandler: requireUser }, async (req, reply) => {
    const r = characterRow(req.user!.id, (req.params as any).id);
    const b = (req.body ?? {}) as { projectId?: string; kind?: string };
    const p = project(req.user!, String(b.projectId ?? ''));
    const kind = b.kind === 'expressions' ? 'expressions' : 'turnaround';
    const preset = PROMPT_PRESETS.find((x) => x.id === (kind === 'expressions' ? 'face-sheet' : 'turnaround'))!;
    const hasMain = !!mainImage(r);
    if (!hasMain && !r.appearance.trim())
      return reply.code(400).send({
        error: ul(
          req.user,
          '先给角色添加主参考图或外貌描述',
          'Add a main reference image or an appearance description to the character first',
        ),
      });
    const n = (id: string, type: string, x: number, params: Record<string, unknown>) => ({
      id,
      type,
      position: { x, y: 80 },
      data: { params },
    });
    const graph: WorkflowGraph = {
      nodes: [
        n('char', 'input.character', 0, { characterId: r.id }),
        n('tpl', 'text.template', 300, {
          template: ul(req.user, `${preset.textZh ?? preset.text}。角色：{a}`, `${preset.text}. Character: {a}`),
        }),
        n('img', 'image.generate', 600, {
          ...defaultParams('image.generate', userLang(req.user)),
          aspect: kind === 'expressions' ? '1:1' : '16:9',
          num_images: 1,
        }),
        n('save', 'character.attach', 900, { characterId: r.id, role: kind }),
      ],
      edges: [
        { id: 'e1', source: 'char', sourceHandle: 'text', target: 'tpl', targetHandle: 'a' },
        { id: 'e2', source: 'tpl', sourceHandle: 'text', target: 'img', targetHandle: 'prompt' },
        ...(hasMain ? [{ id: 'e3', source: 'char', sourceHandle: 'image', target: 'img', targetHandle: 'image' }] : []),
        { id: 'e4', source: 'img', sourceHandle: 'image', target: 'save', targetHandle: 'image' },
      ],
    };
    const label = kind === 'expressions' ? ul(req.user, '表情九宫格', 'expression sheet') : ul(req.user, '三视图', 'turnaround');
    return { taskId: createTask({ projectId: p.id, graph, title: `${r.name} · ${label}`, source: 'character', userId: req.user!.id }) };
  });

  // ---------------- External agent access tokens ----------------
  app.get('/api/agent-tokens', { preHandler: requireUser }, async (req) => ({
    tokens: listAgentTokens(req.user!.id),
    bridge: BRIDGE_PATH,
    api: `http://127.0.0.1:${PORT}`,
    node: process.execPath,
  }));
  app.post('/api/agent-tokens', { preHandler: requireUser }, async (req) => {
    const b = (req.body ?? {}) as { name?: string; projectId?: string; allowCostly?: boolean };
    const p = project(req.user!, String(b.projectId ?? ''));
    const { id, token } = createAgentToken(req.user!.id, p.id, String(b.name ?? ''), b.allowCostly === true);
    return { id, token, bridge: BRIDGE_PATH, api: `http://127.0.0.1:${PORT}`, node: process.execPath };
  });
  app.delete('/api/agent-tokens/:id', { preHandler: requireUser }, async (req, reply) => {
    if (!revokeAgentToken(req.user!.id, String((req.params as any).id))) return reply.code(404).send({ error: 'not found' });
    return { ok: true };
  });

  // ---------------- Director personas (imported .md methodologies) ----------------
  app.get('/api/projects/:pid/directors', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    return { directors: listDirectors(p.id) };
  });
  app.post('/api/projects/:pid/directors', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    const b = (req.body ?? {}) as { name?: string; content?: string };
    return { director: saveDirector(p.id, { name: b.name, content: String(b.content ?? '') }) };
  });
  app.delete('/api/projects/:pid/directors/:slug', { preHandler: requireUser }, async (req, reply) => {
    const p = project(req.user!, (req.params as any).pid);
    const slug = String((req.params as any).slug);
    if (!deleteDirector(p.id, slug)) return reply.code(404).send({ error: 'not found' });
    run('UPDATE chats SET director = NULL WHERE project_id = ? AND director = ?', p.id, slug);
    return { ok: true };
  });
  // ---------------- Cost and budget ----------------
  app.get('/api/projects/:pid/cost', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    return { ...projectBudget(p.id), recent: recentCosts(p.id) };
  });
  app.put('/api/projects/:pid/budget', { preHandler: requireUser }, async (req) => {
    const p = project(req.user!, (req.params as any).pid);
    const v = (req.body as any)?.budgetUsd;
    setProjectBudget(p.id, v === null || v === '' ? null : Number(v));
    return projectBudget(p.id);
  });

  // ---------------- tools for ACP agents (via MCP bridge) ----------------
  app.post('/api/agent-tools/:tool', async (req, reply) => {
    const auth = req.headers.authorization;
    const bearer = auth?.startsWith('Bearer ') ? auth.slice(7) : undefined;
    // Built-in agent: a per-session temporary token; external agent (local Claude Code / Codex): an access token created in settings
    const scope: { userId: string; projectId: string; chatId?: string; allowCostly?: boolean } | undefined =
      (await scopeFromToolToken(bearer)) ?? scopeFromAgentToken(bearer);
    if (!scope) return reply.code(401).send({ error: 'invalid agent token' });
    const user = get<User>('SELECT * FROM users WHERE id = ?', scope.userId);
    if (!user || user.disabled) return reply.code(401).send({ error: 'user disabled' });
    const p = project(user, scope.projectId);
    const a = (req.body ?? {}) as any;
    const tool = String((req.params as any).tool);
    // Costly tools: in built-in agent chats Studio shows its own confirmation dialog (regardless of whether the agent asks for permission)
    // A workflow with no cloud node (code animation, local music, editing) renders on this machine for free: no dialog
    const freeRun =
      tool === 'run_workflow' &&
      (() => {
        const w = get<WorkflowRow>('SELECT * FROM workflows WHERE id = ? AND project_id = ?', String(a.workflow_id ?? ''), p.id);
        if (!w) return false;
        const g = json<WorkflowGraph>(w.graph_json, { nodes: [], edges: [] });
        // Paid steps that are unchanged since an earlier run keep that result: a run where all of them are kept is free too
        const kept = a.fresh ? {} : reusable(p.id, w.id, g, Array.isArray(a.regenerate) ? a.regenerate.map(String) : []).states;
        return !g.nodes.some((n) => (!!NODE_DEFS[n.type]?.module || !!n.data?.params?.source) && !kept[n.id]);
      })();
    const costly = (COSTLY_TOOLS as readonly string[]).includes(tool) && !freeRun;
    // External agent tokens have no studio chat to show an approval dialog in: paid tools are refused unless the user
    // explicitly allowed them for this token (Settings → External agents).
    if (costly && !scope.chatId && !scope.allowCostly)
      return reply.code(403).send({
        error: 'not_allowed',
        message:
          'This token may not start paid generations. Ask the user to run it from Kiloframe, or to allow paid generations for this token in Settings → External agents.',
      });
    if (costly && scope.chatId) {
      const ok = await requireCostApproval(scope.chatId, tool as CostlyTool, a);
      if (!ok)
        return reply.code(403).send({
          error: 'declined',
          message: 'The user did not approve this generation. Ask what to change; do not retry with another tool.',
        });
    }
    switch (tool) {
      case 'request_budget': {
        if (!scope.chatId)
          return { approved: false, message: 'Budget approval needs a Kiloframe chat; paid steps from this token follow its own setting.' };
        const items = Array.isArray(a.items) ? a.items : [];
        if (!items.length) return reply.code(400).send({ error: 'items is empty' });
        return requestBudget(scope.chatId, items, typeof a.note === 'string' ? a.note : undefined);
      }
      case 'get_guide':
        // Model guide + visual craft rules (photographic composition / directing and storyboards / multi-shot and MV planning)
        return { guide: [studioGuide(), IMAGE_CRAFT, VIDEO_CRAFT, PLANNING_CRAFT].join('\n\n') };
      case 'get_video_prompt_guide': {
        const g = videoGuide(a.mode === 'ref2va' ? 'ref' : 'base');
        return {
          model: g.title || null,
          guide:
            g.text ||
            ul(
              user,
              '当前视频模型没有专门的提示词规范：按「主体 + 动作 + 运镜 + 光线 + 风格」写一段英文或中文描述即可。',
              'The current video model has no dedicated prompt guide: write one description in English or Chinese following "subject + action + camera movement + lighting + style".',
            ),
        };
      }
      case 'create_image':
      case 'create_video': {
        const module: ModuleKind = (req.params as any).tool === 'create_image' ? 'image' : 'video';
        const { taskId, request } = moduleTask(module, a, { projectId: p.id, userId: user.id, source: 'chat', chatId: scope.chatId });
        if (scope.chatId)
          addMessage(scope.chatId, 'task', request.title || (module === 'image' ? ul(user, '图像', 'Image') : ul(user, '视频', 'Video')), {
            taskId,
            module,
          });
        return {
          task_id: taskId,
          note: ul(
            user,
            '已提交到云端异步执行，界面会实时展示进度并在完成时通知用户，无需轮询。',
            'Submitted to the cloud to run asynchronously. The UI shows live progress and notifies the user when done; no need to poll.',
          ),
        };
      }
      case 'list_node_types':
        return { nodeTypes: nodeCatalog() };
      case 'compose_song': {
        // Sing the lyrics the user approved in the plan dialog (they may have rewritten them there)
        if (scope.chatId && typeof a.lyrics === 'string') {
          const ok = approvedLyrics(scope.chatId, a.lyrics);
          if ('error' in ok) return reply.code(400).send({ error: ok.error });
          a.lyrics = ok.lyrics;
        }
        const n = Math.min(4, Math.max(1, Number(a.variations) || 1));
        const base = quickRequest({ ...a, seed: Number.isInteger(a.seed) ? a.seed : undefined });
        const ids: string[] = [];
        for (let i = 0; i < n; i++) {
          const r = { ...base, seed: i === 0 ? base.seed : Math.floor(Math.random() * 2 ** 31) };
          const taskId = createTask({
            projectId: p.id,
            graph: simpleSongGraph(r, userLang(user)),
            title: r.title || 'Song',
            source: 'chat',
            userId: user.id,
            chatId: scope.chatId,
          });
          ids.push(taskId);
          if (scope.chatId) addMessage(scope.chatId, 'task', r.title || 'Song', { taskId, module: 'music' });
        }
        return { task_ids: ids, note: 'Queued. The user sees live progress cards in the chat; no need to poll.' };
      }
      case 'get_task_status': {
        const t = get<TaskRow>('SELECT * FROM tasks WHERE id = ? AND project_id = ?', String(a.task_id), p.id);
        if (!t) return reply.code(404).send({ error: 'task not found' });
        const v = taskView(t);
        const outputs = Object.fromEntries(
          Object.entries(v.nodeStates).map(([k, s]: [string, NodeRunState]) => [
            k,
            { status: s.status, stage: s.stage, error: s.error, outputs: s.outputs },
          ]),
        );
        return { id: v.id, title: v.title, status: v.status, progress: v.progress, error: v.error, nodes: outputs };
      }
      // Let the agent look at a material: an image scaled down, a few frames of a video (audio: just what it is)
      case 'view_asset': {
        const x = get<AssetRow>('SELECT * FROM assets WHERE id = ? AND project_id = ?', String(a.asset_id ?? ''), p.id);
        if (!x) return reply.code(404).send({ error: 'no such asset in this project' });
        const meta = json<Record<string, any>>(x.meta_json, {});
        const info = {
          asset_id: x.id,
          kind: x.kind,
          name: x.name,
          width: meta.width,
          height: meta.height,
          seconds: meta.seconds,
          description: meta.description ?? meta.desc,
        };
        if (!x.file_path || !fs.existsSync(x.file_path) || !['image', 'video'].includes(x.kind))
          return {
            ...info,
            images: [],
            note: x.kind === 'audio' ? "Audio cannot be shown; go by its name, length and the user's note" : 'Nothing to show',
          };
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-view-'));
        try {
          const shots: string[] = [];
          const scale = 'scale=w=1024:h=1024:force_original_aspect_ratio=decrease';
          if (x.kind === 'image') {
            const out = path.join(dir, 'v.jpg');
            await ffmpeg(['-i', x.file_path, '-vf', scale, '-frames:v', '1', '-q:v', '4', out], 30_000);
            shots.push(out);
          } else {
            const secs = Number(meta.seconds) || 4;
            const n = Math.min(4, Math.max(1, Math.round(Number(a.frames) || 4)));
            for (let i = 0; i < n; i++) {
              const at = ((i + 0.5) / n) * secs;
              const out = path.join(dir, `f${i}.jpg`);
              await ffmpeg(['-ss', at.toFixed(2), '-i', x.file_path, '-vf', scale, '-frames:v', '1', '-q:v', '5', out], 30_000);
              if (fs.existsSync(out)) shots.push(out);
            }
          }
          return {
            ...info,
            images: shots.map((f) => ({ mime: 'image/jpeg', base64: fs.readFileSync(f).toString('base64') })),
            note: x.kind === 'video' ? `${shots.length} frames, evenly spaced through the clip` : undefined,
          };
        } finally {
          fs.rmSync(dir, { recursive: true, force: true });
        }
      }
      case 'list_recent_assets':
        return {
          assets: all<AssetRow>(
            'SELECT * FROM assets WHERE project_id = ? ORDER BY created_at DESC LIMIT ?',
            p.id,
            Math.min(50, Number(a.limit) || 10),
          ).map((x) => ({
            asset_id: x.id,
            kind: x.kind,
            name: x.name,
            createdAt: new Date(x.created_at).toISOString(),
            request: json<any>(x.meta_json, {}).request,
          })),
        };
      case 'list_workflows':
        return {
          workflows: all<WorkflowRow>('SELECT * FROM workflows WHERE project_id = ? ORDER BY updated_at DESC', p.id).map((w) => ({
            id: w.id,
            name: w.name,
            description: w.description,
            nodes: json<WorkflowGraph>(w.graph_json, { nodes: [], edges: [] }).nodes.length,
          })),
        };
      case 'get_workflow': {
        const w = get<WorkflowRow>('SELECT * FROM workflows WHERE id = ? AND project_id = ?', String(a.workflow_id), p.id);
        return w ? workflowView(w) : reply.code(404).send({ error: 'workflow not found' });
      }
      case 'save_workflow': {
        // Canvases built by the agent don't rely on its own coordinates: always auto-arrange (the canvas re-arranges by real node heights when opened)
        const graph = layoutGraph(normalizeGraph(a.graph));
        const issues = validateGraph(graph, userLang(user));
        if (issues.length) return reply.code(400).send({ error: 'invalid graph', issues });
        const id = saveWorkflow(p.id, user.id, { id: a.workflow_id, name: a.name, description: a.description, graph });
        emit({ type: 'workflow', userId: p.owner_id, projectId: p.id, data: { id, source: 'agent' } });
        // Custom workflows built in chat are auto-saved to the template library (saving the same canvas again updates that one)
        const w = get<WorkflowRow>('SELECT * FROM workflows WHERE id = ?', id)!;
        const templateId = autoSaveFromWorkflow(user.id, id, w.name, w.description, graph);
        if (templateId) emit({ type: 'templates', userId: user.id, data: { id: templateId } });
        return { workflow_id: id, template_id: templateId, ok: true };
      }
      case 'list_templates':
        return {
          templates: allTemplates(user.id).map((t) => ({
            id: t.id,
            category: t.category,
            name: t.name[templateLang(user.id)],
            description: t.description[templateLang(user.id)],
            nodes: t.graph.nodes.map((n) => n.type),
            // Nodes that can't run on the current deployment: tell the user which capability to deploy before applying
            missing: missingCapabilities(t.graph).map((m) => m.title[templateLang(user.id)]),
            fill: t.wizard.map((w) => ({ node: w.nodeId, param: w.paramId, label: w.label[templateLang(user.id)] })),
          })),
        };
      case 'use_template': {
        const tpl = findTemplate(user.id, String(a.template_id));
        if (!tpl) return reply.code(404).send({ error: 'template not found' });
        const fills = (a.params ?? {}) as Record<string, Record<string, unknown>>;
        const graph = structuredClone(tpl.graph);
        for (const n of graph.nodes) if (fills[n.id]) n.data.params = { ...n.data.params, ...fills[n.id] };
        const id = saveWorkflow(p.id, user.id, {
          id: a.workflow_id,
          name: a.name || tpl.name[templateLang(user.id)],
          description: tpl.description[templateLang(user.id)],
          graph,
        });
        emit({ type: 'workflow', userId: p.owner_id, projectId: p.id, data: { id, source: 'agent' } });
        return { workflow_id: id, ok: true };
      }
      case 'save_template': {
        let graph = a.graph as WorkflowGraph | undefined;
        if (a.workflow_id) {
          const w = get<WorkflowRow>('SELECT * FROM workflows WHERE id = ? AND project_id = ?', String(a.workflow_id), p.id);
          if (!w) return reply.code(404).send({ error: 'workflow not found' });
          graph = json(w.graph_json, { nodes: [], edges: [] });
        }
        if (!graph) return reply.code(400).send({ error: 'workflow_id or graph is required' });
        graph = normalizeGraph(graph);
        const issues = validateGraph(graph, userLang(user));
        if (issues.length) return reply.code(400).send({ error: 'invalid graph', issues });
        try {
          const id = saveTemplate(user.id, {
            name: a.name,
            description: a.description,
            icon: a.icon,
            graph,
            sourceWorkflowId: a.workflow_id ? String(a.workflow_id) : undefined,
          });
          emit({ type: 'templates', userId: user.id, data: { id } });
          return { template_id: id, ok: true };
        } catch (e) {
          if (e instanceof TemplateError) return reply.code(e.status).send({ error: e.message });
          throw e;
        }
      }
      case 'run_workflow': {
        const w = get<WorkflowRow>('SELECT * FROM workflows WHERE id = ? AND project_id = ?', String(a.workflow_id), p.id);
        if (!w) return reply.code(404).send({ error: 'workflow not found' });
        const taskId = createTask({
          projectId: p.id,
          graph: json(w.graph_json, { nodes: [], edges: [] }),
          title: w.name,
          source: 'agent',
          userId: user.id,
          workflowId: w.id,
          chatId: scope.chatId,
          // Unchanged paid steps keep their earlier result unless named in `regenerate` (or `fresh` asks for everything new)
          reuse: a.fresh ? undefined : { regenerate: Array.isArray(a.regenerate) ? a.regenerate.map(String) : [] },
        });
        if (scope.chatId) addMessage(scope.chatId, 'task', w.name, { taskId });
        const kept = Object.values(
          json<Record<string, NodeRunState>>(
            get<{ node_states_json: string }>('SELECT node_states_json FROM tasks WHERE id = ?', taskId)!.node_states_json,
            {},
          ),
        ).filter((x) => x.reusedFrom).length;
        return { task_id: taskId, reused_steps: kept };
      }
      case 'list_gen_sources': {
        // External generation services: which catalog models have a key here, with prices (none when the module is absent)
        const sm = await saasModule();
        const kinds = ['image', 'video', 'music'].filter((k) => !a.kind || a.kind === k);
        const sources = sm ? Object.fromEntries(await Promise.all(kinds.map(async (k) => [k, await sm.sourcesFor(k)]))) : {};
        return {
          sources,
          how: sm
            ? 'To generate a node on an external service, set its param "source" to one of these ids (image.generate / video.generate / music.generate); leave it empty for the studio\'s own endpoint. The service is paid per call at the listed catalog price, the prompt and reference images are sent to that vendor, and running the workflow asks the user for approval as usual. Prefer the own endpoint unless the user asks for a specific service or a quality the endpoint cannot give.'
            : 'No external services are available in this studio.',
        };
      }
      default: {
        // Code animation tools come from ./motion when it is present (not part of the public sample)
        const m = await motionModule();
        if (!m?.MOTION_TOOLS.includes(tool)) return reply.code(404).send({ error: 'unknown tool' });
        let r;
        try {
          r = await m.motionTool(tool, a, {
            lang: userLang(user),
            getGraph: (wid: string) => {
              const w = get<WorkflowRow>('SELECT * FROM workflows WHERE id = ? AND project_id = ?', wid, p.id);
              return w ? json<WorkflowGraph>(w.graph_json, { nodes: [], edges: [] }) : null;
            },
            latestOutputs: (wid: string) => {
              const out: Record<string, Record<string, unknown>> = {};
              for (const t of all<{ node_states_json: string }>(
                'SELECT node_states_json FROM tasks WHERE workflow_id = ? AND project_id = ? ORDER BY created_at',
                wid,
                p.id,
              ))
                for (const [nid, st] of Object.entries(json<Record<string, NodeRunState>>(t.node_states_json, {})))
                  if (st.status === 'succeeded' && st.outputs) out[nid] = st.outputs as Record<string, unknown>;
              return out;
            },
            assetPath: (aid: string) =>
              get<{ file_path: string | null }>('SELECT file_path FROM assets WHERE id = ? AND project_id = ?', aid, p.id)?.file_path ??
              null,
            // 3D assets (save_model3d): files go under this project's asset folder
            assetDir: () => path.join(ASSETS_DIR, p.id, 'model3d', uid()),
            saveAsset: (x: { kind: string; name: string; filePath: string; mime: string; meta: unknown }) =>
              createAsset({ projectId: p.id, ...x }),
            updateAsset: (aid: string, x: { name: string; filePath: string; meta: unknown }) => {
              const row = get<{ meta_json: string }>('SELECT meta_json FROM assets WHERE id = ? AND project_id = ?', aid, p.id);
              if (!row) return;
              run(
                'UPDATE assets SET name = ?, file_path = ?, size = ?, meta_json = ? WHERE id = ? AND project_id = ?',
                x.name,
                x.filePath,
                fs.statSync(x.filePath).size,
                JSON.stringify({ ...json<Record<string, unknown>>(row.meta_json, {}), ...(x.meta as Record<string, unknown>) }),
                aid,
                p.id,
              );
              emit({ type: 'asset', projectId: p.id, userId: p.owner_id, data: { id: aid } });
            },
            scopeKey: scope.chatId ?? `project:${p.id}`,
          });
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code) return reply.code(code).send({ error: (e as Error).message });
          throw e;
        }
        if (!r.save) return r.reply;
        const graph = layoutGraph(normalizeGraph(r.save.graph));
        const issues = validateGraph(graph, userLang(user));
        if (issues.length) return reply.code(400).send({ error: 'invalid graph', issues });
        // No workflow named: the chat's own workflow, so every version made in one conversation stays one work
        const chatWf =
          !r.save.workflowId && scope.chatId
            ? get<{ workflow_id: string | null }>('SELECT workflow_id FROM chats WHERE id = ?', scope.chatId)?.workflow_id
            : null;
        const into =
          r.save.workflowId ||
          (chatWf && get<{ id: string }>('SELECT id FROM workflows WHERE id = ? AND project_id = ?', chatWf, p.id)?.id) ||
          undefined;
        const id = saveWorkflow(p.id, user.id, { id: into, name: r.save.name, description: r.save.description, graph });
        emit({ type: 'workflow', userId: p.owner_id, projectId: p.id, data: { id, source: 'agent' } });
        const out: Record<string, unknown> = { workflow_id: id, ...r.reply };
        // Same cost gate as run_workflow when the graph has any cloud node (code animation alone renders locally, free)
        const paid = r.run && graph.nodes.some((n: { type: string }) => !!NODE_DEFS[n.type]?.module);
        if (paid && !scope.chatId && !scope.allowCostly)
          return {
            ...out,
            run: 'not_allowed',
            message: 'Saved, not run: the workflow has paid cloud nodes and this token may not start paid generations.',
          };
        if (paid && scope.chatId && !(await requireCostApproval(scope.chatId, 'run_workflow', { workflow_id: id })))
          return { ...out, run: 'declined', message: 'Saved, not run: the user did not approve running it.' };
        if (r.run) {
          const w = get<WorkflowRow>('SELECT * FROM workflows WHERE id = ?', id)!;
          out.task_id = createTask({
            projectId: p.id,
            graph,
            title: w.name,
            source: 'agent',
            userId: user.id,
            workflowId: id,
            chatId: scope.chatId,
          });
          if (scope.chatId) addMessage(scope.chatId, 'task', w.name, { taskId: out.task_id });
        }
        return out;
      }
    }
  });
}

const MOTION_MODULE = './motion/agent.ts';
let motionMod: Promise<any> | null = null;
const motionModule = () =>
  (motionMod ??= fs.existsSync(path.join(import.meta.dirname, 'motion', 'agent.ts')) ? import(MOTION_MODULE) : Promise.resolve(null));
// External generation services (./saas, not part of the public sample)
const SAAS_MODULE = './saas/index.ts';
let saasMod: Promise<any> | null = null;
const saasModule = () =>
  (saasMod ??= fs.existsSync(path.join(import.meta.dirname, 'saas', 'index.ts')) ? import(SAAS_MODULE) : Promise.resolve(null));

async function serveFile(req: FastifyRequest, reply: FastifyReply) {
  const id = (req.params as any).id;
  projectOf(req.user!, 'assets', id);
  const a = get<AssetRow>('SELECT * FROM assets WHERE id = ?', id)!;
  if (!a.file_path || !fs.existsSync(a.file_path)) return reply.code(404).send({ error: 'file missing' });
  const ext = path.extname(a.file_path);
  // Type from the file extension (also for rows saved before), never sniffed
  return sendLocalFile(req, reply, a.file_path, {
    contentType: mimeOf(ext.slice(1)),
    download: (req.query as any).download === '1' ? a.name + ext : undefined,
  });
}

/**
 * GET /media/<key>: files of the blob store, same origin as the studio. p/<projectId>/... keys are readable by the
 * project's owner and admins, u/<userId>/... by that user and admins, admin/... by admins only; unknown, malformed or
 * foreign keys are 404 (no hint whether the project or file exists).
 * In the cloud the same paths are served by CloudFront from S3 (signed cookies), so the web app uses one URL scheme.
 */
async function serveMedia(req: FastifyRequest, reply: FastifyReply) {
  // Fastify has already percent-decoded the wildcard (malformed escapes are its 400)
  const key = String((req.params as any)['*'] ?? '');
  const k = parseKey(key);
  const user = req.user!;
  if (!k) return reply.code(404).send({ error: 'not found' });
  if (k.scope === 'p') project(user, k.owner);
  else if (user.role !== 'admin' && (k.scope === 'admin' || k.owner !== user.id)) return reply.code(404).send({ error: 'not found' });
  const file = blobs.localPath(key);
  if (!blobs.exists(key)) return reply.code(404).send({ error: 'not found' });
  const q = (req.query ?? {}) as { download?: unknown };
  const download = typeof q.download === 'string' && q.download ? path.basename(q.download).slice(0, 200) : undefined;
  return sendLocalFile(req, reply, file, { contentType: mimeOf(path.extname(file).slice(1)), download });
}
