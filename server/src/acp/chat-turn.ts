// The chat worker (cloud): one agent turn per invocation of its Lambda, invoked asynchronously by the API that took
// the user's message (acp/chat.ts startTurn). The API Lambda cannot hold a turn: its timeout is 2 minutes, it is
// frozen once its response is out, and the next request of the same browser may land on another instance. Here the
// turn runs up to the worker's own limit (15 minutes) and every piece of state another instance needs is in the
// repository:
//   the turn          repo.chatTurns   queued -> running <-> waiting_approval -> done | failed | cancelled | timeout
//   its reply         events (chat.message drafts, read by short polling) and the turn's draft_json (page reloads),
//                     then the assistant message
//   dialogs           repo.chatApprovals (RepoGate): the worker (agent permission requests) and the API (the server-side
//                     cost gate of the MCP bridge's tool calls) wait on them; the user answers on any instance
//   cancel            the turn's cancel_requested, polled here and passed to the container through the relay channel
//   the agent         the container keeps it between turns; the turn row keeps its ACP session id
import type * as acp from '@agentclientprotocol/sdk';
import { repo, now, ACTIVE_TURN_STATUSES, type ChatRow, type ChatTurnRow } from '../repo/index.ts';
import { bus } from '../events.ts';
import { getSettings } from '../settings.ts';
import { resolveAgent, runTurn, type PermissionDecider } from './manager.ts';
import { AgentCoreRunner } from './agentcore.ts';
import { agentCoreControl, agentCoreRuntimeArn, type AgentRunner, type TurnSession } from './runner.ts';
import { optionalCloudSetting } from '../mode.ts';
import { gate, type Gate } from './chat-gate.ts';
import {
  draftSink,
  emitChat,
  nameChat,
  newDraft,
  saveDraft,
  sendQueuedRevisions,
  studioDecider,
  turnPrompt,
  withAgentReason,
} from './chat.ts';

/** What the worker needs of an agent runner: AgentCoreRunner, or a fake in tests */
export type CloudRunner = AgentRunner & {
  attach(sessionId: string): TurnSession;
  close(): Promise<void>;
  /** Drop request streams still open (a turn given up after the stop) without stopping the agent */
  detach(): void;
};
export type RunnerFactory = (chat: ChatRow, decide: PermissionDecider) => CloudRunner;

const agentCoreRunner: RunnerFactory = (chat, decide) => {
  const runtimeArn = agentCoreRuntimeArn();
  if (!runtimeArn) throw new Error('cloud chats need KILOFRAME_AGENTCORE_RUNTIME_ARN');
  return new AgentCoreRunner(resolveAgent(chat.agent_id ?? undefined), {
    runtimeArn,
    qualifier: optionalCloudSetting('AGENTCORE_QUALIFIER'),
    chatId: chat.id,
    decide,
    projectId: chat.project_id,
    // The worker holds the prompt stream: answers and cancels go through the table
    control: agentCoreControl(),
  });
};

let cloudRunner: RunnerFactory = agentCoreRunner;
/** For tests: the runner cloud turns use */
export function setCloudRunner(f: RunnerFactory | undefined) {
  cloudRunner = f ?? agentCoreRunner;
}

export interface TurnContext {
  /** When the Lambda cuts this invocation (epoch ms; the Runtime API's Lambda-Runtime-Deadline-Ms) */
  deadlineMs: number;
}

export interface WorkerOptions {
  runner?: RunnerFactory;
  /** Where dialogs wait (default: the repository) */
  gate?: Gate;
  /** How often the turn row is read for a cancel (default 1 s) */
  pollMs?: number;
  /** Stop this long before the deadline, to end the turn cleanly (default 60 s) */
  marginMs?: number;
  /** How long a stopped agent may take to end its turn before the stream is dropped (default 8 s) */
  graceMs?: number;
  /** At most one draft_json write per this window (default 3 s) */
  draftSaveMs?: number;
}

export const timeoutText = (lang: string) =>
  lang.startsWith('zh')
    ? '这一轮已接近云上单轮 15 分钟的上限，Agent 已停下。上面是到目前为止的结果；发送「继续」可以让它接着做。'
    : 'This turn reached the 15-minute limit of a cloud turn, so the agent was stopped. What it did so far is above; send "continue" to let it go on.';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The user message a turn answers */
async function turnText(t: ChatTurnRow) {
  const rows = await repo.messages.list(t.chat_id, { roles: ['user'], from: t.message_at, to: t.message_at });
  return rows.find((m) => m.id === t.message_id)?.content;
}

/** Run one turn (the chat worker Lambda's handler). Duplicate or late invocations of a turn do nothing */
export async function runChatTurn(e: { chatId: string; turnId: string }, ctx: TurnContext, o: WorkerOptions = {}) {
  const { chatId, turnId } = e;
  const pollMs = o.pollMs ?? 1000;
  const marginMs = o.marginMs ?? 60_000;
  const graceMs = o.graceMs ?? 8000;
  const draftSaveMs = o.draftSaveMs ?? 3000;
  const makeRunner = o.runner ?? cloudRunner;
  const turn = await repo.chatTurns.get(chatId);
  if (!turn || turn.id !== turnId) return { skipped: 'superseded' };
  // Only one invocation takes the turn (Lambda may deliver an asynchronous event twice)
  if (
    !(await repo.chatTurns.update(chatId, turnId, { status: 'running', updated_at: now(), deadline_at: ctx.deadlineMs + 30_000 }, [
      'queued',
    ]))
  )
    return { skipped: 'not queued' };
  const chat = await repo.chats.get(chatId);
  const text = chat ? await turnText(turn) : undefined;
  const draft = newDraft(chatId);
  const end = async (status: ChatTurnRow['status'], error: string | null) => {
    await repo.chatTurns.update(chatId, turnId, { status, error, draft_json: null, updated_at: now() });
    // Dialogs of this turn nobody answered: closed with it (a waiting tool call then gets a rejection)
    for (const a of await repo.chatApprovals.list(chatId)) if (a.turn_id === turnId) await repo.chatApprovals.delete(chatId, a.id);
  };
  if (!chat || text === undefined) {
    await end('failed', chat ? 'message not found' : 'chat not found');
    return { status: 'failed' };
  }
  emitChat(chat, 'chat.status', { chatId, phase: 'connecting' });

  let lastEmit = 0;
  let lastSave = 0;
  let saving: Promise<unknown> = Promise.resolve();
  let gotUpdate = false;
  const push = (force = false) => {
    gotUpdate = true;
    const t = Date.now();
    if (force || t - lastEmit >= 250) {
      lastEmit = t;
      emitChat(chat, 'chat.message', draft);
    }
    if (t - lastSave >= draftSaveMs) {
      lastSave = t;
      const snapshot = JSON.stringify(draft);
      saving = saving
        .then(() => repo.chatTurns.update(chatId, turnId, { draft_json: snapshot, updated_at: now() }, ACTIVE_TURN_STATUSES))
        .catch(() => {});
    }
  };
  emitChat(chat, 'chat.message', draft);

  const decide = studioDecider(chat, o.gate ?? gate());
  let runner = makeRunner(chat, decide);
  const abort = new AbortController();
  let stopped: 'cancelled' | 'timeout' | undefined;
  let session: TurnSession | undefined;
  const stop = (why: 'cancelled' | 'timeout') => {
    if (stopped) return;
    stopped = why;
    if (session) void runner.cancel(session.sessionId);
    setTimeout(() => abort.abort(), graceMs).unref();
  };
  let open = true;
  const watcher = (async () => {
    while (open) {
      await sleep(pollMs);
      if (!open) break;
      if (Date.now() >= ctx.deadlineMs - marginMs) stop('timeout');
      const t = await repo.chatTurns.get(chatId).catch(() => undefined);
      if (t && (t.id !== turnId || t.cancel_requested)) stop('cancelled');
    }
  })();

  const startAgent = async () => {
    await runner.start();
    const s = await runner.newSession({
      userId: chat.user_id,
      projectId: chat.project_id,
      chatId,
      workflowId: chat.workflow_id ?? undefined,
    });
    // shortcut: the tool token is not kept (only its hash is stored); it expires with TOOL_TOKEN_TTL_MS instead of being
    // revoked when the agent closes. Keep it (encrypted) on the turn row if a closed chat must cut its agent off at once.
    await repo.chatTurns.update(chatId, turnId, {
      session_id: s.session.sessionId,
      agent_name: runner.agent.name,
      agent_info_json: runner.init?.agentInfo ? JSON.stringify(runner.init.agentInfo) : null,
    });
    return s.session;
  };

  let error: string | null = null;
  try {
    let newAgent = !turn.session_id;
    session = turn.session_id ? runner.attach(turn.session_id) : await startAgent();
    emitChat(chat, 'chat.status', { chatId, phase: 'thinking', agent: runner.agent.name });
    const timeoutMs = getSettings().agentTimeoutSeconds * 1000;
    const sink = draftSink(draft, push);
    try {
      await runTurn(session, await turnPrompt(chat, text, turn.lang, newAgent), sink, timeoutMs, abort.signal);
    } catch (err) {
      if (newAgent || gotUpdate || stopped || !runner.closed) throw err;
      // The container no longer has this agent (its microVM idled out): start one and send the turn again
      runner = makeRunner(chat, decide);
      newAgent = true;
      session = await startAgent();
      await runTurn(session, await turnPrompt(chat, text, turn.lang, true), sink, timeoutMs, abort.signal);
    }
  } catch (err) {
    const msg = (err as Error).message;
    error = stopped === 'timeout' ? timeoutText(turn.lang) : withAgentReason(msg, runner.stderr);
    if (msg === 'agent turn timed out' && session && !runner.closed) await runner.cancel(session.sessionId);
    if (runner.closed) await repo.chatTurns.clearSession(chatId);
  } finally {
    open = false;
    // A stream still open (the agent did not stop within the grace time) must not outlive this invocation
    runner.detach();
    await watcher;
    await saving;
  }
  // A turn that the agent ended in time after the stop still says why it stopped
  if (stopped === 'timeout') error ??= timeoutText(turn.lang);
  draft.meta.error = error ?? undefined;
  try {
    await saveDraft(draft);
  } catch (err) {
    console.error(`[chat] reply of ${chatId} not saved: ${(err as Error).message}`);
  }
  const status = stopped ?? (error ? 'failed' : 'done');
  await end(status, error);
  emitChat(chat, 'chat.message', draft);
  emitChat(chat, 'chat.status', { chatId, phase: 'idle' });
  await nameChat(chat, text);
  await sendQueuedRevisions(chatId);
  await bus.flush();
  return { status };
}

/** Close the chat's agent in the container (reset, agent change, deletion): a running turn is cancelled */
export async function closeCloudAgent(chatId: string, makeRunner: RunnerFactory = cloudRunner) {
  const t = await repo.chatTurns.get(chatId);
  if (!t) return;
  await repo.chatTurns.update(chatId, t.id, { cancel_requested: 1, updated_at: now() }, ACTIVE_TURN_STATUSES);
  if (!t.session_id) return;
  const chat = await repo.chats.get(chatId);
  await repo.chatTurns.clearSession(chatId);
  if (!chat) return;
  try {
    await makeRunner(chat, async () => ({ outcome: { outcome: 'cancelled' } }) as acp.RequestPermissionResponse).close();
  } catch (e) {
    console.error(`[chat] agent of ${chatId} not closed: ${(e as Error).message}`);
  }
}
