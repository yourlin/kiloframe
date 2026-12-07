import type * as acp from '@agentclientprotocol/sdk';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { repo, now, uid, json, inProject, turnActive } from '../repo/index.ts';
import { bus, emit } from '../events.ts';
import { getSettings } from '../settings.ts';
import {
  resolveAgent,
  runTurn,
  workspaceDir,
  isStudioTool,
  pickOption,
  revokeToolToken,
  type TurnSink,
  type PermissionDecider,
} from './manager.ts';
import { createAgentRunner, type AgentRunner, type TurnSession } from './runner.ts';
import { estimateCost, estimateGraph, projectBudget } from '../cost.ts';
import { reusable } from '../reuse.ts';
import type { WorkflowGraph } from '@kiloframe/shared';
import { directorOf } from '../directors.ts';
import { chatPreamble } from './prompts.ts';
import { chatFunction, cloudChats, gate, newRequestId, type Gate, type Payload, type RawAnswer, type AskOptions } from './chat-gate.ts';

import type { ChatRow, MessageRow } from '../repo/index.ts';
export type { ChatRow, MessageRow };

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
}
const live = new Map<string, Live>();
const starting = new Map<string, Promise<Live>>();

export function emitChat(chat: ChatRow, type: string, data: unknown) {
  emit({ type, userId: chat.user_id, projectId: chat.project_id, data });
}

export async function addMessage(chatId: string, role: string, content: string, meta: unknown = {}) {
  const m: MessageRow = { id: uid(), chat_id: chatId, role, content, meta_json: JSON.stringify(meta), created_at: now() };
  await repo.messages.add(m);
  await repo.chats.update(chatId, { updated_at: now() });
  const chat = await repo.chats.get(chatId);
  if (chat) emitChat(chat, 'chat.message', messageView(m));
  return m.id;
}

/**
 * The studio's approval logic for the agent's permission requests, the same on this machine and in the chat worker:
 * costly tools always ask the user (with a cost estimate) unless the approved budget covers them; in manual mode free
 * Studio tools ask too; otherwise Studio tools are allowed when the setting says so and anything else asks.
 */
export function studioDecider(chat: ChatRow, g: Gate = gate()): PermissionDecider {
  return async (req) => {
    const fresh = (await repo.chats.get(chat.id)) ?? chat;
    // The budget request is itself the approval dialog (shown by the Studio): never ask about calling it
    if (isStudioTool(req) && /request_budget/.test(String(req.toolCall?.title ?? '')))
      return pickOption(req, ['allow_once', 'allow_always']);
    const costly = isStudioTool(req) ? costlyTool(req) : null;
    // Costly tools (generating images / videos / songs, running a workflow) must be approved by the user in a dialog every time, in both auto and manual mode;
    // in manual mode even free Studio tools (building the canvas, applying templates...) are approved one by one
    const manual = !!costly || (fresh.collab_mode === 'manual' && isStudioTool(req));
    if (isStudioTool(req) && getSettings().autoApproveStudioTools && !manual) return pickOption(req, ['allow_once', 'allow_always']);
    // forward to the browser and wait for the user's decision
    const requestId = newRequestId();
    const estimate = costly ? await estimateTool(costly, (req.toolCall as any)?.rawInput ?? {}, fresh.project_id) : null;
    // Covered by the budget the user approved for this plan: no dialog
    if (costly && (await g.spend(chat.id, estimate?.usd ?? 0))) {
      await g.markApproved(chat.id, costly);
      return pickOption(req, ['allow_once', 'allow_always']);
    }
    const budget = costly ? await projectBudget(fresh.project_id) : null;
    const r = await g.ask(chat, {
      chatId: chat.id,
      requestId,
      toolCall: req.toolCall,
      // Manual mode only offers "allow once / reject": no permanent allow
      options: manual ? req.options.filter((o) => !/always/.test(o.kind)) : req.options,
      estimate,
      budget,
      manual,
    });
    const optionId = 'answer' in r ? r.answer?.optionId : null;
    if (!optionId) return { outcome: { outcome: 'cancelled' } };
    // The user approved a costly tool in the agent's permission dialog: remember it so the server gate (requireCostApproval) doesn't ask again
    const opt = req.options.find((o) => o.optionId === optionId);
    if (costly && opt && /allow/.test(opt.kind)) await g.markApproved(chat.id, costly);
    return { outcome: { outcome: 'selected', optionId } };
  };
}

async function ensureLive(chat: ChatRow): Promise<Live> {
  const existing = live.get(chat.id);
  if (existing && !existing.proc.closed) return existing;
  if (starting.has(chat.id)) return starting.get(chat.id)!;
  const p = (async () => {
    const agent = resolveAgent(chat.agent_id ?? undefined);
    const proc = createAgentRunner({
      agent,
      cwd: workspaceDir(chat.project_id),
      decide: studioDecider(chat),
      chatId: chat.id,
      projectId: chat.project_id,
    });
    await proc.start();
    const { session, token } = await proc.newSession({
      userId: chat.user_id,
      projectId: chat.project_id,
      chatId: chat.id,
      workflowId: chat.workflow_id ?? undefined,
    });
    const l: Live = { proc, session, token, busy: false };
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
  l.idleTimer = setTimeout(() => void closeLive(chatId), 20 * 60_000);
  l.idleTimer.unref();
}

/** Stop the chat's agent (the next message starts a new one). Cloud: the container's agent, and its turn if one runs */
export async function closeLive(chatId: string) {
  if (cloudChats()) {
    const { closeCloudAgent } = await import('./chat-turn.ts');
    return closeCloudAgent(chatId);
  }
  const l = live.get(chatId);
  if (!l) return;
  live.delete(chatId);
  clearTimeout(l.idleTimer);
  if (l.token) revokeToolToken(l.token).catch(() => {});
  l.proc.kill();
}

/** The user's answer to a dialog; false when no such dialog waits */
export function resolvePermission(chatId: string, requestId: string, optionId: string | null, extra: Omit<RawAnswer, 'optionId'> = {}) {
  return gate().answer(chatId, requestId, { optionId, ...extra });
}

export async function chatStatus(chatId: string) {
  const g = gate();
  const pending = await g.pending(chatId);
  const grant = await grantOf(chatId);
  if (cloudChats()) {
    const t = await repo.chatTurns.get(chatId);
    const busy = turnActive(t, now());
    return {
      connected: !!t?.session_id,
      busy,
      agent: t?.agent_name ?? undefined,
      agentInfo: t?.agent_info_json ? json<acp.InitializeResponse['agentInfo']>(t.agent_info_json, undefined) : undefined,
      pending,
      grant,
      // The reply so far, for a page loaded during the turn (the events before it are not replayed)
      draft: busy && t?.draft_json ? json<unknown>(t.draft_json, undefined) : undefined,
      turn: t ? { id: t.id, status: t.status, error: t.error } : undefined,
    };
  }
  const l = live.get(chatId);
  return {
    connected: !!l && !l.proc.closed,
    busy: !!l?.busy,
    agent: l?.proc.agent.name,
    agentInfo: l?.proc.init?.agentInfo,
    // Dialogs still waiting for the user (re-shown after a page reload)
    pending,
    grant,
  };
}

export async function cancelTurn(chatId: string) {
  if (cloudChats()) {
    const t = await repo.chatTurns.get(chatId);
    if (!t || !turnActive(t, now())) return false;
    // The worker polls the flag, stops the agent through the relay channel and ends the turn
    return repo.chatTurns.update(chatId, t.id, { cancel_requested: 1, updated_at: now() }, ['queued', 'running', 'waiting_approval']);
  }
  const l = live.get(chatId);
  if (!l?.busy) return false;
  await l.proc.cancel(l.session.sessionId);
  setTimeout(() => l.turnAbort?.abort(), 5000).unref();
  return true;
}

// ---------------- One turn: the reply draft and the prompt (shared by this machine and the chat worker) ----------------

export interface Draft {
  id: string;
  chatId: string;
  role: 'assistant';
  content: string;
  meta: { thoughts: string; tools: any[]; plan: any[]; streaming: boolean; error: string | undefined };
  createdAt: number;
}

export const newDraft = (chatId: string): Draft => ({
  id: uid(),
  chatId,
  role: 'assistant',
  content: '',
  meta: { thoughts: '', tools: [], plan: [], streaming: true, error: undefined },
  createdAt: now(),
});

/** Agent updates into the draft; `push(force)` publishes it (forced for tool and plan changes) */
export function draftSink(draft: Draft, push: (force?: boolean) => void): TurnSink {
  return {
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
  };
}

/** Store the finished reply */
export async function saveDraft(draft: Draft) {
  draft.meta.streaming = false;
  await repo.messages.add({
    id: draft.id,
    chat_id: draft.chatId,
    role: 'assistant',
    content: draft.content,
    meta_json: JSON.stringify(draft.meta),
    created_at: draft.createdAt,
  });
  await repo.chats.update(draft.chatId, { updated_at: now() });
}

/**
 * The prompt of a turn. Every turn carries the reply language, the collaboration mode and the director persona (the
 * user may switch mid-conversation); a new agent also gets the studio instructions and the recent conversation.
 */
export async function turnPrompt(chat: ChatRow, text: string, lang: string, newAgent: boolean) {
  let prompt = text;
  const fresh = (await repo.chats.get(chat.id)) ?? chat;
  // Restate the reply language every turn: instructions and tool results may be in another language, and saying it only on the first turn lets the model drift
  const langNote = lang.startsWith('zh')
    ? '<studio-language>整轮都用简体中文回复用户（包括调用工具之后）。</studio-language>'
    : '<studio-language>Reply to the user in English for the whole turn, including after tool calls.</studio-language>';
  const notes = `${langNote}\n${await turnNotes(fresh)}`;
  if (notes) prompt = `${notes}\n${prompt}`;
  if (newAgent) {
    const project = await repo.projects.get(chat.project_id);
    const history = (await repo.messages.recent(chat.id, ['user', 'assistant'], 13)).reverse().slice(0, -1);
    prompt =
      `<studio-instructions>\n${chatPreamble({ lang, workflowId: chat.workflow_id, projectName: project?.name ?? '' })}\n</studio-instructions>\n` +
      (history.length
        ? `<previous-conversation>\n${history.map((m) => `${m.role}: ${m.content.slice(0, 2000)}`).join('\n')}\n</previous-conversation>\n`
        : '') +
      `${notes ? `${notes}\n` : ''}\nUser message:\n${text}`;
  }
  return prompt;
}

/** A new chat is named after its first message */
export async function nameChat(chat: ChatRow, text: string) {
  if (chat.title === 'New chat' || chat.title === '新对话') await repo.chats.update(chat.id, { title: text.slice(0, 40) });
}

export const busyText = (lang: string) => (lang.startsWith('zh') ? 'Agent 正在处理上一条消息' : 'agent is busy with the previous message');

// ---------------- Starting a turn ----------------

/** The Lambda call that hands a cloud turn to the chat worker: the SDK client, or a fake in tests */
export interface LambdaLike {
  send(cmd: InvokeCommand): Promise<{ StatusCode?: number; FunctionError?: string }>;
}
let lambda: LambdaLike | undefined;
/** For tests */
export function setChatLambda(c: LambdaLike | undefined) {
  lambda = c;
}
/** An asynchronous invocation (InvocationType Event): Lambda queues it and answers 202 at once */
async function invokeWorker(e: { chatId: string; turnId: string }) {
  const r = await (lambda ??= new LambdaClient({})).send(
    new InvokeCommand({ FunctionName: chatFunction()!, InvocationType: 'Event', Payload: Buffer.from(JSON.stringify(e)) }),
  );
  if (r.StatusCode !== 202) throw new Error(`chat worker not started (HTTP ${r.StatusCode ?? '?'})`);
}

/** A cloud turn's hard limit: the worker Lambda's own (15 minutes), plus a margin before it counts as dead */
export const CLOUD_TURN_LIMIT_MS = 15 * 60_000;
const DEAD_AFTER_MS = CLOUD_TURN_LIMIT_MS + 60_000;

/**
 * Start an agent turn with the user's message. This machine: the turn runs in this process (sendMessage, not awaited).
 * Cloud: the message and a queued turn are stored (one active turn per chat, by a conditional write) and the chat
 * worker is invoked asynchronously; this returns at once and the browser follows the turn through events.
 */
export async function startTurn(chat: ChatRow, text: string, lang: string): Promise<{ ok: true; turnId?: string } | { busy: true }> {
  if (!cloudChats()) {
    if ((await chatStatus(chat.id)).busy) return { busy: true };
    sendMessage(chat, text, lang).catch((e) => console.error(`[chat] ${chat.id}: ${(e as Error).message}`));
    return { ok: true };
  }
  const at = now();
  const turnId = uid();
  const message: MessageRow = { id: uid(), chat_id: chat.id, role: 'user', content: text, meta_json: '{}', created_at: at };
  const claimed = await repo.chatTurns.claim(
    {
      chat_id: chat.id,
      id: turnId,
      status: 'queued',
      message_id: message.id,
      message_at: message.created_at,
      lang,
      cancel_requested: 0,
      draft_json: null,
      error: null,
      created_at: at,
      updated_at: at,
      deadline_at: at + DEAD_AFTER_MS,
    },
    at,
  );
  if (!claimed) return { busy: true };
  await repo.messages.add(message);
  await repo.chats.update(chat.id, { updated_at: at });
  emitChat(chat, 'chat.message', messageView(message));
  emitChat(chat, 'chat.status', { chatId: chat.id, phase: 'connecting' });
  try {
    await invokeWorker({ chatId: chat.id, turnId });
  } catch (e) {
    const draft = newDraft(chat.id);
    draft.meta.error = (e as Error).message;
    await saveDraft(draft);
    await repo.chatTurns.update(chat.id, turnId, { status: 'failed', error: draft.meta.error, updated_at: now() });
    emitChat(chat, 'chat.message', draft);
    emitChat(chat, 'chat.status', { chatId: chat.id, phase: 'idle' });
  }
  await bus.flush();
  return { ok: true, turnId };
}

/** Send a user message; streams the assistant reply via SSE and persists it when the turn ends (this machine). */
export async function sendMessage(chat: ChatRow, text: string, lang: string) {
  if (cloudChats()) {
    await startTurn(chat, text, lang);
    return;
  }
  const isFirstTurnForProcess = !live.has(chat.id);
  await addMessage(chat.id, 'user', text);
  const draft = newDraft(chat.id);
  let lastEmit = 0;
  const push = (force = false) => {
    if (!force && Date.now() - lastEmit < 80) return;
    lastEmit = Date.now();
    emitChat(chat, 'chat.message', draft);
  };
  push(true);
  const finalize = async () => {
    await saveDraft(draft);
    push(true);
  };
  let l: Live;
  try {
    emitChat(chat, 'chat.status', { chatId: chat.id, phase: 'connecting' });
    l = await ensureLive(chat);
  } catch (e) {
    draft.meta.error = (e as Error).message;
    draft.content = '';
    await finalize();
    emitChat(chat, 'chat.status', { chatId: chat.id, phase: 'idle' });
    void sendQueuedRevisions(chat.id);
    return;
  }
  if (l.busy) {
    draft.meta.error = busyText(lang);
    await finalize();
    return;
  }
  l.busy = true;
  l.turnAbort = new AbortController();
  clearTimeout(l.idleTimer);
  emitChat(chat, 'chat.status', { chatId: chat.id, phase: 'thinking', agent: l.proc.agent.name });

  const prompt = await turnPrompt(chat, text, lang, isFirstTurnForProcess);
  try {
    await runTurn(l.session, prompt, draftSink(draft, push), getSettings().agentTimeoutSeconds * 1000, l.turnAbort.signal);
  } catch (e) {
    draft.meta.error = withAgentReason((e as Error).message, l.proc.stderr);
    // Timed out: stop the agent too, or it keeps working (and calling tools) where no one sees it
    if ((e as Error).message === 'agent turn timed out' && !l.proc.closed) await l.proc.cancel(l.session.sessionId);
    if (l.proc.closed) void closeLive(chat.id);
  } finally {
    l.busy = false;
    await finalize().catch((e) => console.error(`[chat] reply of ${chat.id} not saved: ${(e as Error).message}`));
    emitChat(chat, 'chat.status', { chatId: chat.id, phase: 'idle' });
    scheduleIdle(chat.id);
    void sendQueuedRevisions(chat.id);
  }
  await nameChat(chat, text);
}

/**
 * Film changes the user sent while the agent was busy (POST /api/tasks/:id/revise queues them in the repository):
 * sent together as one message once the turn is over. Called where the turn ends (not from an event subscription,
 * which only sees this process's events) and by the route right after it queues one, in case the turn ended
 * meanwhile; repo.revisions.take hands each change to one caller only.
 */
export async function sendQueuedRevisions(chatId: string) {
  if ((await chatStatus(chatId)).busy) return;
  const q = await repo.revisions.take(chatId).catch(() => []);
  if (!q.length) return;
  const chat = await repo.chats.get(chatId).catch(() => undefined);
  if (!chat) return;
  const zh = q[0].lang === 'zh';
  const head =
    q.length > 1
      ? zh
        ? `（你上一轮修改期间，用户又提了 ${q.length} 条修改：一起处理，有冲突时以后面的为准）\n\n`
        : `(While you were on the last change the user sent ${q.length} more: handle them together; later ones win on conflicts)\n\n`
      : '';
  const msg = head + q.map((x) => x.msg).join('\n\n---\n\n');
  // Cloud: start the turn now (a timer may never fire in a Lambda frozen after its response); a turn that started in
  // between gets the changes back in the queue
  if (cloudChats()) {
    if ('busy' in (await startTurn(chat, msg, q[0].lang)))
      for (const x of q) await repo.revisions.push(x, Number.MAX_SAFE_INTEGER).catch(() => {});
    return;
  }
  setTimeout(() => void sendMessage(chat, msg, q[0].lang).catch(() => {}), 300);
}

// ---------------- Collaboration mode / cost estimate / director persona ----------------
export const COSTLY_TOOLS = ['create_image', 'create_video', 'compose_song', 'run_workflow'] as const;
export type CostlyTool = (typeof COSTLY_TOOLS)[number];

/**
 * Server-side cost gate: when the agent calls a costly tool, the Studio itself confirms the user approved it, without relying on
 * the agent sending a permission request (when the user's local Claude Code runs in auto / bypass mode, the agent calls tools without asking).
 * If the same tool was just approved in the agent's permission dialog (within 1 minute) it passes; otherwise a dialog asks the user, and no answer within 30 minutes counts as rejection.
 */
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
/** Still waiting for the user: call again with `resume` (cloud tool calls, bound by the request timeout) */
export interface Later {
  later: string;
}

// ---- Budget grants: the user approves the whole plan's cost once; costly calls within it run without asking again ----
/** Estimates are rough: the grant allows 20% (at least $0.20) over the approved total */
const GRANT_MARGIN = (usd: number) => Math.max(usd * 1.2, usd + 0.2);
const GRANT_TTL = 3 * 3600_000;
async function grantOf(chatId: string) {
  const g = await gate().grant(chatId);
  if (!g) return null;
  return { limitUsd: round2(g.limitUsd), spentUsd: round2(g.spentUsd), remainingUsd: round2(g.limitUsd - g.spentUsd), items: g.items };
}
const round2 = (x: number) => Math.round(x * 100) / 100;
const normLyrics = (s: string) => s.replace(/\s+/g, '').toLowerCase();
/**
 * The lyrics compose_song should sing: when the chat's approved plan has songs, a call must use one of the approved
 * lyrics; with a single approved song any other lyrics are replaced by it (the user approved what they read).
 * Returns { lyrics } to use, or { error } when it cannot tell which approved song is meant.
 */
export async function approvedLyrics(chatId: string, lyrics: string): Promise<{ lyrics: string; replaced?: boolean } | { error: string }> {
  const g = await gate().grant(chatId);
  if (!g || !g.songs.length) return { lyrics };
  const n = normLyrics(lyrics);
  const hit = g.songs.find((x) => normLyrics(x) === n);
  if (hit) return { lyrics: hit };
  if (g.songs.length === 1) return { lyrics: g.songs[0], replaced: true };
  return {
    error: 'These lyrics are not among the ones the user approved. Pass one of the approved lyrics exactly as returned by request_budget.',
  };
}

/** Show a Studio dialog (not the agent's) and wait: its answer as an Answer, or Later */
async function askStudio(chat: ChatRow, payload: Payload, o: AskOptions): Promise<{ ans: Answer; payload: Payload } | Later> {
  const r = await gate().ask(chat, payload, o);
  if ('later' in r) return r;
  const a = r.answer;
  return {
    payload: r.payload,
    ans: a ? { ok: a.optionId === 'allow', edits: a.edits, feedback: a.feedback, canvas: a.canvas, lyrics: a.lyrics } : { ok: false },
  };
}

export interface PlanItem {
  tool: CostlyTool;
  label: string;
  count?: number;
  args?: Record<string, unknown>;
}
/** One item of a plan dialog */
interface PlanRow {
  label: string;
  tool: CostlyTool;
  count: number;
  usd: number;
  estimate: Awaited<ReturnType<typeof estimateTool>>;
  song?: { title: string; style: string; lyrics: string };
}
/**
 * The agent lists every paid step of its plan up front; the user sees one dialog with each item and the total and approves
 * them all at once. Later costly calls in this chat run silently while they fit in the grant. With `sliceMs` it may
 * return Later (still waiting): call again with `resume`.
 */
export async function requestBudget(
  chatId: string,
  items: PlanItem[],
  note?: string,
  o: AskOptions = {},
): Promise<Record<string, unknown> | Later> {
  const chat = await repo.chats.get(chatId);
  if (!chat) return { approved: false };
  let payload: Payload = { chatId, requestId: o.resume ?? newRequestId() };
  if (!o.resume) {
    // Songs: the user reads (and may rewrite) the lyrics before anything is generated, so they must be in the plan
    const noLyrics = items.filter((it) => it.tool === 'compose_song' && !(typeof it.args?.lyrics === 'string' && it.args.lyrics.trim()));
    if (noLyrics.length)
      return {
        approved: false,
        message:
          'Each compose_song item must carry the song in args: lyrics (the full lyrics with [Verse]/[Chorus] headers, or "[Instrumental]" for no vocals), style and title. ' +
          'The user reads the lyrics in the approval dialog before anything is generated. Write them, then call request_budget again.',
      };
    const rows: PlanRow[] = [];
    for (const it of items.slice(0, 40)) {
      const n = Math.max(1, Math.min(50, Math.trunc(Number(it.count) || 1)));
      const e = (COSTLY_TOOLS as readonly string[]).includes(it.tool) ? await estimateTool(it.tool, it.args ?? {}, chat.project_id) : null;
      const a = it.args ?? {};
      const song =
        it.tool === 'compose_song'
          ? {
              title: typeof a.title === 'string' ? a.title.slice(0, 120) : '',
              style: typeof a.style === 'string' ? a.style.slice(0, 600) : '',
              lyrics: String(a.lyrics).slice(0, 8000),
            }
          : undefined;
      rows.push({
        label: String(it.label || it.tool).slice(0, 120),
        tool: it.tool,
        count: n,
        usd: round2((e?.usd ?? 0) * n),
        estimate: e,
        song,
      });
    }
    const budget = await projectBudget(chat.project_id);
    const total = round2(rows.reduce((a, r) => a + r.usd, 0));
    payload = {
      ...payload,
      plan: { items: rows, totalUsd: total, limitUsd: round2(GRANT_MARGIN(total)), note: note?.slice(0, 600) ?? '' },
      options: [
        { optionId: 'allow', name: 'Approve all', kind: 'allow_once' },
        { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
      ],
      budget,
      manual: true,
    };
  }
  const asked = await askStudio(chat, payload, o);
  if ('later' in asked) return asked;
  const { ans } = asked;
  // The rows as the dialog showed them (when resumed, the ones stored with it)
  const rows = ((asked.payload.plan as { items?: PlanRow[] } | undefined)?.items ?? []).slice();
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
  const prev = await grantOf(chatId);
  const limit = GRANT_MARGIN(approvedTotal) + (prev?.remainingUsd ?? 0);
  await gate().setGrant(chatId, {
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

/** With `sliceMs` it may return Later (still waiting): call again with `resume` */
export async function requireCostApproval(
  chatId: string,
  tool: CostlyTool,
  args: Record<string, unknown>,
  o: AskOptions = {},
): Promise<boolean | Later> {
  const g = gate();
  const chat = await repo.chats.get(chatId);
  if (!chat) return false;
  if (!o.resume) {
    if (await g.takeApproved(chatId, tool)) return true;
    const estimate = await estimateTool(tool, args as Record<string, any>, chat.project_id);
    const budget = await projectBudget(chat.project_id);
    if (await g.spend(chatId, estimate?.usd ?? 0)) return true;
    const requestId = newRequestId();
    const asked = await askStudio(
      chat,
      {
        chatId,
        requestId,
        toolCall: { toolCallId: requestId, title: tool, kind: 'execute', rawInput: args },
        options: [
          { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
          { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
        ],
        estimate,
        budget,
        manual: true,
      },
      o,
    );
    return 'later' in asked ? asked : asked.ans.ok;
  }
  const asked = await askStudio(chat, { chatId, requestId: o.resume }, o);
  return 'later' in asked ? asked : asked.ans.ok;
}
function costlyTool(req: acp.RequestPermissionRequest): CostlyTool | null {
  // Match the tool name (title), not the arguments: a plan or prompt may mention other tools by name
  const title = String(req.toolCall?.title ?? '');
  const byTitle = COSTLY_TOOLS.find((t) => title.includes(t));
  if (byTitle || /request_budget/.test(title)) return byTitle ?? null;
  const j = JSON.stringify(req.toolCall ?? {});
  return COSTLY_TOOLS.find((t) => j.includes(t)) ?? null;
}
async function estimateTool(tool: CostlyTool, a: Record<string, any>, projectId: string) {
  try {
    if (tool === 'create_image') return estimateCost('image', { count: Number(a.num_images) || 1 });
    if (tool === 'create_video') return estimateCost('video');
    if (tool === 'compose_song') return estimateCost('music', { count: Math.min(4, Number(a.variations) || 1) });
    const w = inProject(await repo.workflows.get(String(a.workflow_id ?? a.id ?? '')), projectId);
    if (!w) return null;
    const graph = JSON.parse(w.graph_json) as WorkflowGraph;
    // Only the steps this run will really make: unchanged paid steps keep their earlier result (see reuse.ts)
    const kept =
      tool === 'run_workflow' && !a.fresh
        ? new Set(Object.keys((await reusable(projectId, w.id, graph, Array.isArray(a.regenerate) ? a.regenerate.map(String) : [])).states))
        : new Set<string>();
    return {
      ...estimateGraph({ ...graph, nodes: graph.nodes.filter((n) => !kept.has(n.id)) }, Math.max(1, Number(a.count) || 1)),
      reused: kept.size,
    };
  } catch {
    return null;
  }
}
async function turnNotes(c: ChatRow) {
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
  const d = c.director ? await directorOf(c.project_id, c.director) : null;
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
