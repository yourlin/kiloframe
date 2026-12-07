import type * as acp from '@agentclientprotocol/sdk';
import { randomUUID } from 'node:crypto';
import { all, get, run, now, uid, json } from '../db.ts';
import { emit } from '../events.ts';
import { getSettings } from '../settings.ts';
import { resolveAgent, runTurn, workspaceDir, isStudioTool, pickOption, revokeToolToken } from './manager.ts';
import { createAgentRunner, type AgentRunner, type TurnSession } from './runner.ts';
import { estimateCost, estimateGraph, projectBudget } from '../cost.ts';
import { reusable } from '../reuse.ts';
import type { WorkflowGraph } from '@kiloframe/shared';
import { directorOf } from '../directors.ts';
import { chatPreamble } from './prompts.ts';

export interface ChatRow {
  id: string;
  project_id: string;
  user_id: string;
  workflow_id: string | null;
  title: string;
  agent_id: string | null;
  created_at: number;
  updated_at: number;
  collab_mode?: 'auto' | 'manual';
  director?: string | null;
}
export interface MessageRow {
  id: string;
  chat_id: string;
  role: string;
  content: string;
  meta_json: string;
  created_at: number;
}

export const messageView = (m: MessageRow) => ({
  id: m.id,
  chatId: m.chat_id,
  role: m.role,
  content: m.content,
  meta: json(m.meta_json, {}),
  createdAt: m.created_at,
});

interface Live {
  proc: AgentRunner;
  session: TurnSession;
  token?: string;
  busy: boolean;
  idleTimer?: NodeJS.Timeout;
  turnAbort?: AbortController;
  pendingPermissions: Map<string, { resolve: (r: acp.RequestPermissionResponse) => void; req: acp.RequestPermissionRequest }>;
}
const live = new Map<string, Live>();
const starting = new Map<string, Promise<Live>>();

function emitChat(chat: ChatRow, type: string, data: unknown) {
  emit({ type, userId: chat.user_id, projectId: chat.project_id, data });
}

export function addMessage(chatId: string, role: string, content: string, meta: unknown = {}) {
  const id = uid();
  run(
    'INSERT INTO chat_messages (id, chat_id, role, content, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    id,
    chatId,
    role,
    content,
    JSON.stringify(meta),
    now(),
  );
  run('UPDATE chats SET updated_at = ? WHERE id = ?', now(), chatId);
  const chat = get<ChatRow>('SELECT * FROM chats WHERE id = ?', chatId);
  const m = get<MessageRow>('SELECT * FROM chat_messages WHERE id = ?', id)!;
  if (chat) emitChat(chat, 'chat.message', messageView(m));
  return id;
}

async function ensureLive(chat: ChatRow): Promise<Live> {
  const existing = live.get(chat.id);
  if (existing && !existing.proc.closed) return existing;
  if (starting.has(chat.id)) return starting.get(chat.id)!;
  const p = (async () => {
    const agent = resolveAgent(chat.agent_id ?? undefined);
    const pendingPermissions: Live['pendingPermissions'] = new Map();
    const decide = async (req: acp.RequestPermissionRequest): Promise<acp.RequestPermissionResponse> => {
      // Manual mode: costly tools (generation / running a workflow) need the user's approval every time, with a cost estimate attached
      const fresh = get<ChatRow>('SELECT * FROM chats WHERE id = ?', chat.id) ?? chat;
      // The budget request is itself the approval dialog (shown by the Studio): never ask about calling it
      if (isStudioTool(req) && /request_budget/.test(String(req.toolCall?.title ?? '')))
        return pickOption(req, ['allow_once', 'allow_always']);
      const costly = isStudioTool(req) ? costlyTool(req) : null;
      // Costly tools (generating images / videos / songs, running a workflow) must be approved by the user in a dialog every time, in both auto and manual mode;
      // in manual mode even free Studio tools (building the canvas, applying templates...) are approved one by one
      const manual = !!costly || (fresh.collab_mode === 'manual' && isStudioTool(req));
      if (isStudioTool(req) && getSettings().autoApproveStudioTools && !manual) return pickOption(req, ['allow_once', 'allow_always']);
      // forward to the browser and wait for the user's decision
      const requestId = randomUUID();
      const estimate = costly ? estimateTool(costly, (req.toolCall as any)?.rawInput ?? {}, fresh.project_id) : null;
      // Covered by the budget the user approved for this plan: no dialog
      if (costly && spendGrant(chat.id, estimate?.usd ?? 0)) {
        approvedCostly.set(chat.id, { tool: costly, at: Date.now() });
        return pickOption(req, ['allow_once', 'allow_always']);
      }
      const budget = costly ? projectBudget(fresh.project_id) : null;
      const payload = {
        chatId: chat.id,
        requestId,
        toolCall: req.toolCall,
        // Manual mode only offers "allow once / reject": no permanent allow
        options: manual ? req.options.filter((o) => !/always/.test(o.kind)) : req.options,
        estimate,
        budget,
        manual,
      };
      showPermission(chat, payload);
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          pendingPermissions.delete(requestId);
          shownPermissions.delete(requestId);
          resolve({ outcome: { outcome: 'cancelled' } });
        }, PERMISSION_TIMEOUT);
        pendingPermissions.set(requestId, {
          req,
          resolve: (r) => {
            clearTimeout(timer);
            pendingPermissions.delete(requestId);
            shownPermissions.delete(requestId);
            // The user approved a costly tool in the agent's permission dialog: remember it so the server gate (requireCostApproval) doesn't ask again
            if (costly && r.outcome.outcome === 'selected') {
              const opt = req.options.find((o) => o.optionId === (r.outcome as { optionId: string }).optionId);
              if (opt && /allow/.test(opt.kind)) approvedCostly.set(chat.id, { tool: costly, at: Date.now() });
            }
            resolve(r);
          },
        });
      });
    };
    const proc = createAgentRunner({ agent, cwd: workspaceDir(chat.project_id), decide, chatId: chat.id });
    await proc.start();
    const { session, token } = await proc.newSession({
      userId: chat.user_id,
      projectId: chat.project_id,
      chatId: chat.id,
      workflowId: chat.workflow_id ?? undefined,
    });
    const l: Live = { proc, session, token, busy: false, pendingPermissions };
    live.set(chat.id, l);
    return l;
  })();
  starting.set(chat.id, p);
  try {
    return await p;
  } finally {
    starting.delete(chat.id);
  }
}

function scheduleIdle(chatId: string) {
  const l = live.get(chatId);
  if (!l) return;
  clearTimeout(l.idleTimer);
  l.idleTimer = setTimeout(() => closeLive(chatId), 20 * 60_000);
  l.idleTimer.unref();
}

export function closeLive(chatId: string) {
  const l = live.get(chatId);
  if (!l) return;
  live.delete(chatId);
  clearTimeout(l.idleTimer);
  if (l.token) revokeToolToken(l.token).catch(() => {});
  l.proc.kill();
}

export function resolvePermission(chatId: string, requestId: string, optionId: string | null, extra: Omit<Answer, 'ok'> = {}) {
  const own = serverPending.get(requestId);
  if (own && own.chatId === chatId) {
    own.resolve({ ok: optionId === 'allow', ...extra });
    return true;
  }
  const l = live.get(chatId);
  const p = l?.pendingPermissions.get(requestId);
  if (!p) return false;
  p.resolve(optionId ? { outcome: { outcome: 'selected', optionId } } : { outcome: { outcome: 'cancelled' } });
  return true;
}

export function chatStatus(chatId: string) {
  const l = live.get(chatId);
  return {
    connected: !!l && !l.proc.closed,
    busy: !!l?.busy,
    agent: l?.proc.agent.name,
    agentInfo: l?.proc.init?.agentInfo,
    // Dialogs still waiting for the user (re-shown after a page reload)
    pending: [...shownPermissions.values()].filter((p) => p.chatId === chatId).map((p) => p.payload),
    grant: grantOf(chatId),
  };
}

export async function cancelTurn(chatId: string) {
  const l = live.get(chatId);
  if (!l?.busy) return false;
  await l.proc.cancel(l.session.sessionId);
  setTimeout(() => l.turnAbort?.abort(), 5000).unref();
  return true;
}

/** Send a user message; streams the assistant reply via SSE and persists it when the turn ends. */
export async function sendMessage(chat: ChatRow, text: string, lang: string) {
  const isFirstTurnForProcess = !live.has(chat.id);
  addMessage(chat.id, 'user', text);
  const assistantId = uid();
  const draft = {
    id: assistantId,
    chatId: chat.id,
    role: 'assistant',
    content: '',
    meta: { thoughts: '', tools: [] as any[], plan: [] as any[], streaming: true, error: undefined as string | undefined },
    createdAt: now(),
  };
  let lastEmit = 0;
  const push = (force = false) => {
    if (!force && Date.now() - lastEmit < 80) return;
    lastEmit = Date.now();
    emitChat(chat, 'chat.message', draft);
  };
  push(true);
  const finalize = () => {
    draft.meta.streaming = false;
    run(
      'INSERT INTO chat_messages (id, chat_id, role, content, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      assistantId,
      chat.id,
      'assistant',
      draft.content,
      JSON.stringify(draft.meta),
      draft.createdAt,
    );
    run('UPDATE chats SET updated_at = ? WHERE id = ?', now(), chat.id);
    push(true);
  };
  let l: Live;
  try {
    emitChat(chat, 'chat.status', { chatId: chat.id, phase: 'connecting' });
    l = await ensureLive(chat);
  } catch (e) {
    draft.meta.error = (e as Error).message;
    draft.content = '';
    finalize();
    emitChat(chat, 'chat.status', { chatId: chat.id, phase: 'idle' });
    return;
  }
  if (l.busy) {
    draft.meta.error = lang.startsWith('zh') ? 'Agent 正在处理上一条消息' : 'agent is busy with the previous message';
    finalize();
    return;
  }
  l.busy = true;
  l.turnAbort = new AbortController();
  clearTimeout(l.idleTimer);
  emitChat(chat, 'chat.status', { chatId: chat.id, phase: 'thinking', agent: l.proc.agent.name });

  let prompt = text;
  // Every turn carries the collaboration mode and director persona (the user may switch mid-conversation)
  const fresh = get<ChatRow>('SELECT * FROM chats WHERE id = ?', chat.id) ?? chat;
  // Restate the reply language every turn: instructions and tool results may be in another language, and saying it only on the first turn lets the model drift
  const langNote = lang.startsWith('zh')
    ? '<studio-language>整轮都用简体中文回复用户（包括调用工具之后）。</studio-language>'
    : '<studio-language>Reply to the user in English for the whole turn, including after tool calls.</studio-language>';
  const notes = `${langNote}\n${turnNotes(fresh)}`;
  if (notes) prompt = `${notes}\n${prompt}`;
  if (isFirstTurnForProcess) {
    const project = get<{ name: string }>('SELECT name FROM projects WHERE id = ?', chat.project_id);
    const history = all<MessageRow>(
      "SELECT * FROM chat_messages WHERE chat_id = ? AND role IN ('user','assistant') ORDER BY created_at DESC LIMIT 13",
      chat.id,
    )
      .reverse()
      .slice(0, -1);
    prompt =
      `<studio-instructions>\n${chatPreamble({ lang, workflowId: chat.workflow_id, projectName: project?.name ?? '' })}\n</studio-instructions>\n` +
      (history.length
        ? `<previous-conversation>\n${history.map((m) => `${m.role}: ${m.content.slice(0, 2000)}`).join('\n')}\n</previous-conversation>\n`
        : '') +
      `${notes ? `${notes}\n` : ''}\nUser message:\n${text}`;
  }
  try {
    await runTurn(
      l.session,
      prompt,
      {
        text: (c) => {
          draft.content += c;
          push();
        },
        thought: (c) => {
          draft.meta.thoughts += c;
          push();
        },
        tool: (u) => {
          const i = draft.meta.tools.findIndex((t) => t.id === u.id);
          const prev = i >= 0 ? draft.meta.tools[i] : {};
          const merged = { ...prev, ...Object.fromEntries(Object.entries(u).filter(([, v]) => v !== undefined)) };
          // When the call started and ended, for the performance view (how long each tool took)
          merged.startedAt ??= Date.now();
          if (!merged.endedAt && (merged.status === 'completed' || merged.status === 'failed')) merged.endedAt = Date.now();
          if (merged.content) merged.content = JSON.stringify(merged.content).slice(0, 4000);
          // nosemgrep: no-stringify-keys -- i is an array index; JSON.stringify only shapes the value
          if (i >= 0) draft.meta.tools[i] = merged;
          else draft.meta.tools.push(merged);
          push(true);
        },
        plan: (entries) => {
          draft.meta.plan = entries;
          push(true);
        },
      },
      getSettings().agentTimeoutSeconds * 1000,
      l.turnAbort.signal,
    );
  } catch (e) {
    draft.meta.error = withAgentReason((e as Error).message, l.proc.stderr);
    // Timed out: stop the agent too, or it keeps working (and calling tools) where no one sees it
    if ((e as Error).message === 'agent turn timed out' && !l.proc.closed) await l.proc.cancel(l.session.sessionId);
    if (l.proc.closed) closeLive(chat.id);
  } finally {
    l.busy = false;
    finalize();
    emitChat(chat, 'chat.status', { chatId: chat.id, phase: 'idle' });
    scheduleIdle(chat.id);
  }
  if (chat.title === 'New chat' || chat.title === '新对话') run('UPDATE chats SET title = ? WHERE id = ?', text.slice(0, 40), chat.id);
}

// ---------------- Collaboration mode / cost estimate / director persona ----------------
export const COSTLY_TOOLS = ['create_image', 'create_video', 'compose_song', 'run_workflow'] as const;
export type CostlyTool = (typeof COSTLY_TOOLS)[number];

/**
 * Server-side cost gate: when the agent calls a costly tool, the Studio itself confirms the user approved it, without relying on
 * the agent sending a permission request (when the user's local Claude Code runs in auto / bypass mode, the agent calls tools without asking).
 * If the same tool was just approved in the agent's permission dialog (within 1 minute) it passes; otherwise a dialog asks the user, and no answer within 5 minutes counts as rejection.
 */
const approvedCostly = new Map<string, { tool: CostlyTool; at: number }>();
export interface Answer {
  ok: boolean;
  /** Plan dialog: the items as the user left them (removed / recounted) */
  edits?: { index: number; count: number }[];
  /** "Change the plan" via chat: what the user wants changed */
  feedback?: string;
  /** The user went to change the plan on the canvas */
  canvas?: boolean;
  /** Plan dialog: song lyrics the user rewrote (item index -> lyrics) */
  lyrics?: { index: number; lyrics: string }[];
}
const serverPending = new Map<string, { chatId: string; resolve: (a: Answer) => void }>();
/** Long enough to come back after a reload; the dialog is re-shown from chatStatus().pending */
const PERMISSION_TIMEOUT = 30 * 60_000;
/** Dialogs currently waiting for the user, kept so a reloaded page can show them again */
const shownPermissions = new Map<string, { chatId: string; payload: Record<string, unknown> }>();
function showPermission(chat: ChatRow, payload: Record<string, unknown> & { requestId: string }) {
  shownPermissions.set(payload.requestId, { chatId: chat.id, payload });
  emitChat(chat, 'chat.permission', payload);
}

// ---- Budget grants: the user approves the whole plan's cost once; costly calls within it run without asking again ----
interface Grant {
  limitUsd: number;
  spentUsd: number;
  items: { label: string; usd: number }[];
  /** Lyrics of the approved songs, as the user saw / edited them: compose_song sings these */
  songs: string[];
  expiresAt: number;
}
const grants = new Map<string, Grant>();
/** Estimates are rough: the grant allows 20% (at least $0.20) over the approved total */
const GRANT_MARGIN = (usd: number) => Math.max(usd * 1.2, usd + 0.2);
const GRANT_TTL = 3 * 3600_000;
function grantOf(chatId: string) {
  const g = grants.get(chatId);
  if (!g || g.expiresAt < Date.now()) return null;
  return { limitUsd: round2(g.limitUsd), spentUsd: round2(g.spentUsd), remainingUsd: round2(g.limitUsd - g.spentUsd), items: g.items };
}
const round2 = (x: number) => Math.round(x * 100) / 100;
const normLyrics = (s: string) => s.replace(/\s+/g, '').toLowerCase();
/**
 * The lyrics compose_song should sing: when the chat's approved plan has songs, a call must use one of the approved
 * lyrics; with a single approved song any other lyrics are replaced by it (the user approved what they read).
 * Returns { lyrics } to use, or { error } when it cannot tell which approved song is meant.
 */
export function approvedLyrics(chatId: string, lyrics: string): { lyrics: string; replaced?: boolean } | { error: string } {
  const g = grants.get(chatId);
  if (!g || g.expiresAt < Date.now() || !g.songs.length) return { lyrics };
  const n = normLyrics(lyrics);
  const hit = g.songs.find((x) => normLyrics(x) === n);
  if (hit) return { lyrics: hit };
  if (g.songs.length === 1) return { lyrics: g.songs[0], replaced: true };
  return {
    error: 'These lyrics are not among the ones the user approved. Pass one of the approved lyrics exactly as returned by request_budget.',
  };
}
/** Charge a call against the chat's grant; false when there is none or it would go over */
function spendGrant(chatId: string, usd: number) {
  const g = grants.get(chatId);
  if (!g || g.expiresAt < Date.now() || g.spentUsd + usd > g.limitUsd + 1e-9) return false;
  g.spentUsd += usd;
  return true;
}

export interface PlanItem {
  tool: CostlyTool;
  label: string;
  count?: number;
  args?: Record<string, unknown>;
}
/**
 * The agent lists every paid step of its plan up front; the user sees one dialog with each item and the total and approves
 * them all at once. Later costly calls in this chat run silently while they fit in the grant.
 */
export async function requestBudget(chatId: string, items: PlanItem[], note?: string) {
  const chat = get<ChatRow>('SELECT * FROM chats WHERE id = ?', chatId);
  if (!chat) return { approved: false };
  // Songs: the user reads (and may rewrite) the lyrics before anything is generated, so they must be in the plan
  const noLyrics = items.filter((it) => it.tool === 'compose_song' && !(typeof it.args?.lyrics === 'string' && it.args.lyrics.trim()));
  if (noLyrics.length)
    return {
      approved: false,
      message:
        'Each compose_song item must carry the song in args: lyrics (the full lyrics with [Verse]/[Chorus] headers, or "[Instrumental]" for no vocals), style and title. ' +
        'The user reads the lyrics in the approval dialog before anything is generated. Write them, then call request_budget again.',
    };
  const rows = items.slice(0, 40).map((it) => {
    const n = Math.max(1, Math.min(50, Math.trunc(Number(it.count) || 1)));
    const e = (COSTLY_TOOLS as readonly string[]).includes(it.tool) ? estimateTool(it.tool, it.args ?? {}, chat.project_id) : null;
    const a = it.args ?? {};
    const song =
      it.tool === 'compose_song'
        ? {
            title: typeof a.title === 'string' ? a.title.slice(0, 120) : '',
            style: typeof a.style === 'string' ? a.style.slice(0, 600) : '',
            lyrics: String(a.lyrics).slice(0, 8000),
          }
        : undefined;
    return { label: String(it.label || it.tool).slice(0, 120), tool: it.tool, count: n, usd: round2((e?.usd ?? 0) * n), estimate: e, song };
  });
  const total = round2(rows.reduce((a, r) => a + r.usd, 0));
  const requestId = randomUUID();
  const ans = await new Promise<Answer>((resolve) => {
    const timer = setTimeout(() => {
      serverPending.delete(requestId);
      shownPermissions.delete(requestId);
      resolve({ ok: false });
    }, PERMISSION_TIMEOUT);
    serverPending.set(requestId, {
      chatId,
      resolve: (v) => {
        clearTimeout(timer);
        serverPending.delete(requestId);
        shownPermissions.delete(requestId);
        resolve(v);
      },
    });
    showPermission(chat, {
      chatId,
      requestId,
      plan: { items: rows, totalUsd: total, limitUsd: round2(GRANT_MARGIN(total)), note: note?.slice(0, 600) ?? '' },
      options: [
        { optionId: 'allow', name: 'Approve all', kind: 'allow_once' },
        { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
      ],
      budget: projectBudget(chat.project_id),
      manual: true,
    });
  });
  if (ans.canvas)
    return {
      approved: false,
      changing_on_canvas: true,
      message:
        'The user is changing the plan on the canvas (workflow view). Do not start any paid step; wait for the user to say they are done, then read the workflow again and request the budget for what is there.',
    };
  if (ans.feedback)
    return {
      approved: false,
      feedback: ans.feedback.slice(0, 2000),
      message:
        'The user wants the plan changed (see feedback). Revise the plan, tell the user the new plan, then call request_budget again.',
    };
  if (!ans.ok) return { approved: false, message: 'The user rejected the plan. Ask what to change; do not start paid steps.' };
  // Items the user removed (count 0) or recounted in the dialog
  let final = rows;
  // Lyrics the user rewrote in the dialog
  const rewritten: { label: string; lyrics: string }[] = [];
  for (const l of ans.lyrics ?? []) {
    const r = rows[l.index];
    if (!r?.song || !l.lyrics.trim() || normLyrics(l.lyrics) === normLyrics(r.song.lyrics)) continue;
    rows[l.index] = { ...r, song: { ...r.song, lyrics: l.lyrics.slice(0, 8000) } };
    rewritten.push({ label: r.label, lyrics: rows[l.index].song!.lyrics });
  }
  if (ans.edits?.length) {
    final = rows
      .map((r, i) => {
        const e = ans.edits!.find((x) => x.index === i);
        if (!e) return r;
        const count = Math.max(0, Math.min(50, Math.trunc(e.count)));
        return { ...r, count, usd: round2((r.estimate?.usd ?? 0) * count) };
      })
      .filter((r) => r.count > 0);
  }
  const approvedTotal = round2(final.reduce((a, r) => a + r.usd, 0));
  const prev = grantOf(chatId);
  const limit = GRANT_MARGIN(approvedTotal) + (prev?.remainingUsd ?? 0);
  grants.set(chatId, {
    limitUsd: limit,
    spentUsd: 0,
    items: final.map((r) => ({ label: r.label, usd: r.usd })),
    songs: final.flatMap((r) => (r.song ? [r.song.lyrics] : [])),
    expiresAt: Date.now() + GRANT_TTL,
  });
  return {
    approved: true,
    totalUsd: approvedTotal,
    limitUsd: round2(limit),
    ...(ans.edits?.length
      ? {
          edited: true,
          plan: final.map((r) => ({ label: r.label, tool: r.tool, count: r.count })),
          message: 'The user edited the plan in the dialog: follow the approved items and counts exactly (removed items must not run).',
        }
      : {}),
    ...(rewritten.length
      ? {
          lyrics_rewritten: rewritten,
          lyrics_message:
            'The user rewrote these lyrics in the dialog. Sing exactly these lyrics (pass them unchanged as compose_song lyrics); keep the title and style.',
        }
      : {}),
  };
}

export async function requireCostApproval(chatId: string, tool: CostlyTool, args: Record<string, unknown>): Promise<boolean> {
  const prior = approvedCostly.get(chatId);
  if (prior && prior.tool === tool && Date.now() - prior.at < 60_000) {
    approvedCostly.delete(chatId);
    return true;
  }
  const chat = get<ChatRow>('SELECT * FROM chats WHERE id = ?', chatId);
  if (!chat) return false;
  const estimate = estimateTool(tool, args as Record<string, any>, chat.project_id);
  if (spendGrant(chatId, estimate?.usd ?? 0)) return true;
  const requestId = randomUUID();
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      serverPending.delete(requestId);
      shownPermissions.delete(requestId);
      resolve(false);
    }, PERMISSION_TIMEOUT);
    serverPending.set(requestId, {
      chatId,
      resolve: (a) => {
        clearTimeout(timer);
        serverPending.delete(requestId);
        shownPermissions.delete(requestId);
        resolve(a.ok);
      },
    });
    showPermission(chat, {
      chatId,
      requestId,
      toolCall: { toolCallId: requestId, title: tool, kind: 'execute', rawInput: args },
      options: [
        { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
        { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
      ],
      estimate,
      budget: projectBudget(chat.project_id),
      manual: true,
    });
  });
}
function costlyTool(req: acp.RequestPermissionRequest): CostlyTool | null {
  // Match the tool name (title), not the arguments: a plan or prompt may mention other tools by name
  const title = String(req.toolCall?.title ?? '');
  const byTitle = COSTLY_TOOLS.find((t) => title.includes(t));
  if (byTitle || /request_budget/.test(title)) return byTitle ?? null;
  const j = JSON.stringify(req.toolCall ?? {});
  return COSTLY_TOOLS.find((t) => j.includes(t)) ?? null;
}
function estimateTool(tool: CostlyTool, a: Record<string, any>, projectId: string) {
  try {
    if (tool === 'create_image') return estimateCost('image', { count: Number(a.num_images) || 1 });
    if (tool === 'create_video') return estimateCost('video');
    if (tool === 'compose_song') return estimateCost('music', { count: Math.min(4, Number(a.variations) || 1) });
    const w = get<{ id: string; graph_json: string }>(
      'SELECT id, graph_json FROM workflows WHERE id = ? AND project_id = ?',
      String(a.workflow_id ?? a.id ?? ''),
      projectId,
    );
    if (!w) return null;
    const graph = JSON.parse(w.graph_json) as WorkflowGraph;
    // Only the steps this run will really make: unchanged paid steps keep their earlier result (see reuse.ts)
    const kept =
      tool === 'run_workflow' && !a.fresh
        ? new Set(Object.keys(reusable(projectId, w.id, graph, Array.isArray(a.regenerate) ? a.regenerate.map(String) : []).states))
        : new Set<string>();
    return {
      ...estimateGraph({ ...graph, nodes: graph.nodes.filter((n) => !kept.has(n.id)) }, Math.max(1, Number(a.count) || 1)),
      reused: kept.size,
    };
  } catch {
    return null;
  }
}
function turnNotes(c: ChatRow) {
  const out: string[] = [];
  out.push(
    "<studio-mode>Get the user's confirmation before creating, once for the whole plan: before the first paid step (create_image / create_video / compose_song / run_workflow, or anything that runs cloud nodes), " +
      'call request_budget ONCE with every paid step you plan (each with a short human-readable label, the tool, how many, and its key arguments; a song carries its full lyrics, style and title so the user reads the lyrics before it is generated). The user sees one dialog with every item and the total; ' +
      'after approval the steps run without asking again while they fit in the approved budget. Only call request_budget again for extra steps beyond the plan. Also tell the user the plan in 3–6 lines. ' +
      'Put the plan on the canvas first (save_workflow / create_motion_film builds the nodes without running them) so the user can choose "edit on the canvas" in the dialog and see real nodes, and list it as run_workflow with its workflow_id. ' +
      'If rejected, ask the user how to adjust; do not switch to another tool to get around it, and do not submit several generation tasks in a row before the user has seen the plan.' +
      (c.collab_mode === 'manual'
        ? ' Manual mode: free operations such as building the canvas or applying templates are also confirmed one by one in a dialog.'
        : '') +
      '</studio-mode>',
  );
  const d = c.director ? directorOf(c.project_id, c.director) : null;
  if (d)
    out.push(
      // nosemgrep: html-in-template-string -- agent prompt text with tag-style delimiters, never rendered as HTML
      `<studio-director>This conversation uses the director persona "${d.name}": follow its methodology when writing shot breakdowns, prompts and editing plans. The full methodology is at ${d.relPath} in the working directory (read it first; ` +
        `where it conflicts with Kiloframe's tool rules, the tool rules win).</studio-director>`,
    );
  return out.join('\n');
}

/**
 * A JSON-RPC "Internal error" says nothing; the agent usually printed the reason on stderr (e.g. a missing native
 * binary, not logged in). Append the most recent error-looking stderr lines.
 */
export function withAgentReason(message: string, stderr: string[]): string {
  if (!/^internal error$/i.test(message.trim())) return message;
  const lines = stderr
    .join('')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /error|fail|not found|denied|expired|login|credential/i.test(l) && !/^\[session\//.test(l));
  return lines.length ? `${message}: ${lines.slice(-3).join(' | ').slice(0, 600)}` : message;
}
