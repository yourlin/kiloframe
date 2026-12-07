// Where a chat's dialogs (agent permission requests, cost approvals, budget plans) wait for the user, and where the
// approved budget is kept. Two implementations of one interface:
//   MemoryGate  this machine: the turn, the dialog and the answer are all in this process (the original behaviour)
//   RepoGate    cloud chats (acp/chat-turn.ts): the turn runs in the chat worker Lambda, the dialog is answered on
//               whichever API instance the browser reaches, and the MCP bridge's tool calls land on yet another one,
//               so dialogs, answers and grants live in the repository and waiters poll it
import { randomUUID } from 'node:crypto';
import { repo, now, json, turnActive, type ChatRow } from '../repo/index.ts';
import { bus, emit } from '../events.ts';
import { optionalCloudSetting } from '../mode.ts';

/** The chat worker Lambda (KILOFRAME_CHAT_FUNCTION): when set (cloud), agent turns run there instead of in the API */
export const chatFunction = (env: NodeJS.ProcessEnv = process.env) => optionalCloudSetting('CHAT_FUNCTION', env);
export const cloudChats = (env: NodeJS.ProcessEnv = process.env) => !!chatFunction(env);

/** What a dialog shows (the `chat.permission` event) */
export type Payload = Record<string, unknown> & { requestId: string; chatId: string };

/** What the browser answers a dialog with: optionId null is "dismissed" */
export interface RawAnswer {
  optionId: string | null;
  /** Plan dialog: the items as the user left them (removed / recounted) */
  edits?: { index: number; count: number }[];
  /** "Change the plan" via chat: what the user wants changed */
  feedback?: string;
  /** The user went to change the plan on the canvas */
  canvas?: boolean;
  /** Plan dialog: song lyrics the user rewrote (item index -> lyrics) */
  lyrics?: { index: number; lyrics: string }[];
}

export interface Grant {
  limitUsd: number;
  spentUsd: number;
  items: { label: string; usd: number }[];
  /** Lyrics of the approved songs, as the user saw / edited them: compose_song sings these */
  songs: string[];
  expiresAt: number;
}

export type AskResult = { answer: RawAnswer | null; payload: Payload } | { later: string };

export interface AskOptions {
  /** Wait again on this dialog (shown by an earlier call) instead of showing a new one */
  resume?: string;
  /**
   * Stop waiting after this long and return { later } (the dialog stays open): a caller bound by a request timeout
   * (the MCP bridge's tool call through the ALB) answers "still waiting" and is called again with `resume`
   */
  sliceMs?: number;
}

export interface Gate {
  /** Show the dialog and wait for the answer; answer null when there was none in time (or the turn ended) */
  ask(chat: ChatRow, payload: Payload, o?: AskOptions): Promise<AskResult>;
  /** Dialogs still waiting for the user (shown again after a page reload) */
  pending(chatId: string): Promise<Payload[]>;
  /** The user's answer; false when no such dialog waits */
  answer(chatId: string, requestId: string, a: RawAnswer): Promise<boolean>;
  grant(chatId: string): Promise<Grant | undefined>;
  setGrant(chatId: string, g: Grant): Promise<void>;
  /** Charge a call against the chat's grant; false when there is none or it would go over */
  spend(chatId: string, usd: number): Promise<boolean>;
  /** The user approved this costly tool in the agent's dialog: the server-side gate lets the next call through */
  markApproved(chatId: string, tool: string): Promise<void>;
  takeApproved(chatId: string, tool: string): Promise<boolean>;
  /** Close a dialog nobody waits on any more */
  dismiss(chatId: string, requestId: string): Promise<void>;
}

/** Long enough to come back after a reload; the dialog is re-shown from chatStatus().pending */
export const PERMISSION_TIMEOUT = 30 * 60_000;
/** The server-side gate lets a costly tool through when the user approved it in the agent's own dialog this recently */
export const APPROVED_WINDOW = 60_000;

const emitPermission = (chat: ChatRow, payload: Payload) =>
  emit({ type: 'chat.permission', userId: chat.user_id, projectId: chat.project_id, data: payload });

export class MemoryGate implements Gate {
  private readonly waiting = new Map<string, { chatId: string; payload: Payload; resolve: (a: RawAnswer | null) => void }>();
  private readonly grants = new Map<string, Grant>();
  private readonly approved = new Map<string, { tool: string; at: number }>();

  ask(chat: ChatRow, payload: Payload): Promise<AskResult> {
    return new Promise((resolve) => {
      const done = (a: RawAnswer | null) => {
        clearTimeout(timer);
        this.waiting.delete(payload.requestId);
        resolve({ answer: a, payload });
      };
      const timer = setTimeout(() => done(null), PERMISSION_TIMEOUT);
      this.waiting.set(payload.requestId, { chatId: chat.id, payload, resolve: done });
      emitPermission(chat, payload);
    });
  }
  async pending(chatId: string) {
    return [...this.waiting.values()].filter((w) => w.chatId === chatId).map((w) => w.payload);
  }
  async answer(chatId: string, requestId: string, a: RawAnswer) {
    const w = this.waiting.get(requestId);
    if (!w || w.chatId !== chatId) return false;
    w.resolve(a);
    return true;
  }
  async dismiss(chatId: string, requestId: string) {
    await this.answer(chatId, requestId, { optionId: null });
  }
  async grant(chatId: string) {
    const g = this.grants.get(chatId);
    return g && g.expiresAt >= Date.now() ? g : undefined;
  }
  async setGrant(chatId: string, g: Grant) {
    this.grants.set(chatId, g);
  }
  async spend(chatId: string, usd: number) {
    const g = this.grants.get(chatId);
    if (!g || g.expiresAt < Date.now() || g.spentUsd + usd > g.limitUsd + 1e-9) return false;
    g.spentUsd += usd;
    return true;
  }
  async markApproved(chatId: string, tool: string) {
    this.approved.set(chatId, { tool, at: Date.now() });
  }
  async takeApproved(chatId: string, tool: string) {
    const p = this.approved.get(chatId);
    if (!p || p.tool !== tool || Date.now() - p.at >= APPROVED_WINDOW) return false;
    this.approved.delete(chatId);
    return true;
  }
}

export interface RepoGateOptions {
  /** How often a waiter reads the answer (default 1 s) */
  pollMs?: number;
  clock?: () => number;
}

export class RepoGate implements Gate {
  private readonly pollMs: number;
  private readonly clock: () => number;
  constructor(o: RepoGateOptions = {}) {
    this.pollMs = o.pollMs ?? 1000;
    this.clock = o.clock ?? now;
  }

  async ask(chat: ChatRow, payload: Payload, o: AskOptions = {}): Promise<AskResult> {
    const at = this.clock();
    let id = payload.requestId;
    let shown = payload;
    if (o.resume) {
      const row = await repo.chatApprovals.get(chat.id, o.resume);
      if (!row) return { answer: null, payload };
      id = row.id;
      shown = json<Payload>(row.payload_json, payload);
    } else {
      const turn = await repo.chatTurns.get(chat.id);
      const active = turnActive(turn, at) ? turn : undefined;
      await repo.chatApprovals.put({
        chat_id: chat.id,
        id,
        turn_id: active?.id ?? null,
        payload_json: JSON.stringify(payload),
        answer_json: null,
        created_at: at,
        // Nobody can answer after the turn's worker is gone
        expires_at: Math.min(at + PERMISSION_TIMEOUT, active?.deadline_at ?? Infinity),
      });
      if (active) await repo.chatTurns.update(chat.id, active.id, { status: 'waiting_approval', updated_at: at }, ['running']);
      emitPermission(chat, payload);
      await bus.flush();
    }
    const until = o.sliceMs ? this.clock() + o.sliceMs : Infinity;
    for (;;) {
      const row = await repo.chatApprovals.get(chat.id, id);
      const t = this.clock();
      let answer: RawAnswer | null | undefined;
      if (!row || row.expires_at <= t) answer = null;
      else if (row.answer_json) answer = json<RawAnswer>(row.answer_json, { optionId: null });
      else if (row.turn_id) {
        const turn = await repo.chatTurns.get(chat.id);
        if (!turn || turn.id !== row.turn_id || !turnActive(turn, t) || turn.cancel_requested) answer = null;
      }
      if (answer !== undefined) {
        await this.close(chat.id, id, row?.turn_id ?? null);
        return { answer, payload: shown };
      }
      if (t >= until) return { later: id };
      await new Promise((r) => setTimeout(r, this.pollMs));
    }
  }

  /** The dialog is over: remove it, and the turn is running again when nothing else waits */
  private async close(chatId: string, id: string, turnId: string | null) {
    await repo.chatApprovals.delete(chatId, id);
    if (!turnId) return;
    const left = (await repo.chatApprovals.list(chatId)).filter((r) => r.turn_id === turnId && !r.answer_json);
    if (!left.length) await repo.chatTurns.update(chatId, turnId, { status: 'running', updated_at: this.clock() }, ['waiting_approval']);
  }

  async dismiss(chatId: string, requestId: string) {
    const row = await repo.chatApprovals.get(chatId, requestId);
    if (row) await this.close(chatId, requestId, row.turn_id);
  }

  async pending(chatId: string) {
    const t = this.clock();
    const turn = await repo.chatTurns.get(chatId);
    return (await repo.chatApprovals.list(chatId))
      .filter((r) => !r.answer_json && r.expires_at > t && (!r.turn_id || (turn?.id === r.turn_id && turnActive(turn, t))))
      .map((r) => json<Payload>(r.payload_json, { requestId: r.id, chatId }));
  }
  answer(chatId: string, requestId: string, a: RawAnswer) {
    return repo.chatApprovals.answer(chatId, requestId, JSON.stringify(a));
  }
  async grant(chatId: string) {
    const g = await repo.chatGrants.get(chatId);
    if (!g || g.expires_at < this.clock()) return undefined;
    return {
      limitUsd: g.limit_usd,
      spentUsd: g.spent_usd,
      items: json(g.items_json, []),
      songs: json(g.songs_json, []),
      expiresAt: g.expires_at,
    };
  }
  setGrant(chatId: string, g: Grant) {
    return repo.chatGrants.put({
      chat_id: chatId,
      limit_usd: g.limitUsd,
      spent_usd: g.spentUsd,
      items_json: JSON.stringify(g.items),
      songs_json: JSON.stringify(g.songs),
      expires_at: g.expiresAt,
    });
  }
  spend(chatId: string, usd: number) {
    return repo.chatGrants.spend(chatId, usd, this.clock());
  }
  markApproved(chatId: string, tool: string) {
    return repo.chatGrants.markApproved(chatId, tool, this.clock());
  }
  takeApproved(chatId: string, tool: string) {
    return repo.chatGrants.takeApproved(chatId, tool, this.clock() - APPROVED_WINDOW);
  }
}

const memoryGate = new MemoryGate();
let repoGate = new RepoGate();
/** The gate of this mode */
export const gate = (): Gate => (cloudChats() ? repoGate : memoryGate);
/** For tests: a faster poll */
export function setRepoGate(g: RepoGate) {
  repoGate = g;
}

export const newRequestId = () => randomUUID();

export const dismissApproval = (chatId: string, requestId: string) => gate().dismiss(chatId, requestId);
