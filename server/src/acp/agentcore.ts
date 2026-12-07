// AgentRunner on Amazon Bedrock AgentCore Runtime. The agent CLI runs in the container of agentcore/ (an ACP client
// that spawns it); every call here is one InvokeAgentRuntime request on the chat's runtime session, and the container
// answers with NDJSON (one JSON object per line). Protocol, as the container implements it (agentcore/src/server.ts):
//
//   {type:'start', mcp?:{api, token, motion?},  → {type:'started', sessionId, init}
//    workspace?:{projectId}}                       (the container restores the project's workspace from S3 first)
//   {type:'prompt', prompt, relay?:{turnId}}    → {type:'update', notification}* {type:'permission', requestId, request}*
//                                                 then {type:'stop', stopReason}
//   {type:'permission', requestId, response}    → {type:'ok'}   (answer to a permission line of the open prompt)
//   {type:'cancel'}                             → {type:'ok'}   (the open prompt then stops with "cancelled")
//   {type:'close'}                              → {type:'ok'}
//   any request may instead answer {type:'error', message, exited?, stderr?}
//
// Permission requests are decided here, by the studio's approval logic (costly tools still need the user's approval in
// the studio). How the answer (and a cancel) reaches the container while the prompt stream is still open:
//   'invoke'  a separate invocation on the same runtime session
//   'relay'   an item in the table (repo.agentControl) that the container polls during the turn, because AgentCore does
//             not document whether one runtime session takes a second request while one is streaming
import { createHash, randomUUID } from 'node:crypto';
import type * as acp from '@agentclientprotocol/sdk';
import { BedrockAgentCoreClient, InvokeAgentRuntimeCommand, StopRuntimeSessionCommand } from '@aws-sdk/client-bedrock-agentcore';
import type { AgentConfig } from '../settings.ts';
import { agentApiUrl } from '../config.ts';
import { repo, type Repo } from '../repo/index.ts';
import { hasMotion, type PermissionDecider } from './manager.ts';
import type { AgentRunner, TurnSession } from './runner.ts';
import { issueToolToken, type ToolScope } from './tokens.ts';

/** The SDK calls this runner makes (InvokeAgentRuntime, StopRuntimeSession); the real client or a fake in tests */
export type AgentCoreSend = Pick<BedrockAgentCoreClient, 'send'>;

export interface AgentCoreOptions {
  runtimeArn: string;
  /** Endpoint qualifier; AgentCore uses DEFAULT when unset */
  qualifier?: string;
  chatId: string;
  decide: PermissionDecider;
  client?: AgentCoreSend;
  /** Bridge callback URL handed to the container (default: agentApiUrl()) */
  apiUrl?: string;
  /** The project whose workspace the container restores and saves (none: an empty workspace that is not kept) */
  projectId?: string;
  /** How permission answers and cancels reach the container during a turn (see the header); default 'invoke' */
  control?: AgentCoreControl;
  /** The relay channel (default: repo.agentControl) */
  relay?: Pick<Repo['agentControl'], 'put'>;
}

export type AgentCoreControl = 'invoke' | 'relay';

/** Container line types (see the header) */
type Line =
  | { type: 'started'; sessionId: string; init?: acp.InitializeResponse }
  | { type: 'update'; notification: acp.SessionNotification }
  | { type: 'permission'; requestId: string; request: acp.RequestPermissionRequest }
  | { type: 'stop'; stopReason: acp.StopReason }
  | { type: 'ok' }
  | { type: 'error'; message: string; exited?: boolean; stderr?: string };

/**
 * Runtime session id of a chat: the same chat always lands on the same session (AgentCore wants 33+ characters).
 * shortcut: one session per chat for the runtime's lifetime; add a generation suffix if a closed chat must get a fresh microVM.
 */
export function runtimeSessionIdOf(chatId: string) {
  return `kiloframe-chat-${createHash('sha256').update(chatId).digest('hex').slice(0, 40)}`;
}

const regionOfArn = (arn: string) => /^arn:[^:]+:bedrock-agentcore:([^:]+):/.exec(arn)?.[1];

/** Unbounded queue of a turn's messages, read one at a time by nextUpdate() */
class MessageQueue {
  private items: acp.ActiveSessionMessage[] = [];
  private waiters: { resolve: (m: acp.ActiveSessionMessage) => void; reject: (e: Error) => void }[] = [];
  private error?: Error;
  push(m: acp.ActiveSessionMessage) {
    const w = this.waiters.shift();
    if (w) w.resolve(m);
    else this.items.push(m);
  }
  fail(e: Error) {
    this.error = e;
    for (const w of this.waiters.splice(0)) w.reject(e);
  }
  reset() {
    this.error = undefined;
  }
  next(): Promise<acp.ActiveSessionMessage> {
    const m = this.items.shift();
    if (m) return Promise.resolve(m);
    if (this.error) return Promise.reject(this.error);
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }));
  }
}

class AgentCoreSession implements TurnSession {
  private readonly queue = new MessageQueue();
  constructor(
    readonly sessionId: string,
    private readonly runner: AgentCoreRunner,
  ) {}

  nextUpdate() {
    return this.queue.next();
  }

  async prompt(text: string): Promise<acp.PromptResponse> {
    this.queue.reset();
    const turnId = this.runner.beginTurn();
    try {
      for await (const line of this.runner.invoke({ type: 'prompt', prompt: text, ...(turnId ? { relay: { turnId } } : {}) })) {
        if (line.type === 'update')
          this.queue.push({ kind: 'session_update', notification: line.notification, update: line.notification.update });
        else if (line.type === 'permission') this.runner.answerPermission(line.requestId, line.request);
        else if (line.type === 'stop') {
          const response = { stopReason: line.stopReason };
          this.queue.push({ kind: 'stop', response, stopReason: line.stopReason });
          return response;
        }
      }
      throw new Error('AgentCore stream ended before the turn stopped');
    } catch (e) {
      this.queue.fail(e as Error);
      throw e;
    } finally {
      this.runner.endTurn(turnId);
    }
  }
}

export class AgentCoreRunner implements AgentRunner {
  init?: acp.InitializeResponse;
  stderr: string[] = [];
  closed = false;
  readonly runtimeSessionId: string;
  private readonly client: AgentCoreSend;
  private readonly aborts = new Set<AbortController>();
  /** The open turn's id on the relay channel */
  private turnId?: string;

  constructor(
    readonly agent: AgentConfig,
    private readonly opts: AgentCoreOptions,
  ) {
    this.runtimeSessionId = runtimeSessionIdOf(opts.chatId);
    this.client = opts.client ?? new BedrockAgentCoreClient({ region: regionOfArn(opts.runtimeArn) });
  }

  /** Nothing to start here: the container starts the agent on the session's first request (newSession) */
  async start() {
    return this;
  }

  async newSession(scope?: ToolScope): Promise<{ session: TurnSession; token?: string }> {
    const token = scope ? await issueToolToken(scope) : undefined;
    const mcp = token ? { api: this.opts.apiUrl ?? agentApiUrl(), token, ...(hasMotion() ? { motion: true } : {}) } : undefined;
    const workspace = this.opts.projectId ? { projectId: this.opts.projectId } : undefined;
    for await (const line of this.invoke({ type: 'start', ...(mcp ? { mcp } : {}), ...(workspace ? { workspace } : {}) })) {
      if (line.type === 'started') {
        this.init = line.init;
        return { session: new AgentCoreSession(line.sessionId, this), token };
      }
    }
    throw new Error('AgentCore runtime did not start the agent');
  }

  async cancel(_sessionId: string) {
    if (!this.relayed) return void (await this.request({ type: 'cancel' }).catch(() => {}));
    const turnId = this.turnId;
    if (turnId) await this.relay('cancel', randomUUID(), { turnId }).catch((e) => this.note(`cancel failed: ${(e as Error).message}`));
  }

  private get relayed() {
    return this.opts.control === 'relay';
  }

  /** A new turn: its id on the relay channel (undefined with 'invoke') */
  beginTurn() {
    this.turnId = this.relayed ? randomUUID() : undefined;
    return this.turnId;
  }

  endTurn(turnId: string | undefined) {
    if (this.turnId === turnId) this.turnId = undefined;
  }

  private relay(kind: 'permission' | 'cancel', id: string, body: unknown) {
    return (this.opts.relay ?? repo.agentControl).put({
      session_id: this.runtimeSessionId,
      id,
      kind,
      body_json: JSON.stringify(body),
      created_at: Date.now(),
    });
  }

  /**
   * The agent an earlier turn started on this runtime session (maybe from another process: the chat worker runs each
   * turn in a new invocation). A prompt to a session the container no longer has fails with "agent not started" and
   * marks this runner closed: start a new agent then.
   */
  attach(sessionId: string): TurnSession {
    return new AgentCoreSession(sessionId, this);
  }

  /** Drop the open request streams but leave the agent running (the chat worker's invocation is over) */
  detach() {
    for (const a of this.aborts) a.abort();
  }

  /** Stop the agent in the container and wait for the answer (kill() does not wait) */
  async close() {
    this.closed = true;
    await this.request({ type: 'close' }, true).catch((e) => this.note(`close failed: ${(e as Error).message}`));
  }

  kill() {
    if (this.closed) return;
    this.closed = true;
    for (const a of this.aborts) a.abort();
    // Best effort: stop the agent in the container; the runtime session itself ends on AgentCore's idle timeout
    void this.request({ type: 'close' }, true).catch(() => {});
  }

  /**
   * End the runtime session now instead of at AgentCore's idle timeout (its microVM is billed until then). For runs that
   * never come back to the session (workflow agent nodes, the agent test); a chat keeps its session. Best effort: a
   * session that already ended is not an error worth failing the run for
   */
  async stopRuntimeSession() {
    this.kill();
    try {
      await this.client.send(
        new StopRuntimeSessionCommand({
          agentRuntimeArn: this.opts.runtimeArn,
          qualifier: this.opts.qualifier,
          runtimeSessionId: this.runtimeSessionId,
        }),
      );
    } catch (e) {
      this.note(`stop runtime session failed: ${(e as Error).message}`);
    }
  }

  /** Decide a permission request with the studio's logic and send the answer back on the same runtime session */
  answerPermission(requestId: string, request: acp.RequestPermissionRequest) {
    void (async () => {
      let response: acp.RequestPermissionResponse;
      try {
        response = await this.opts.decide(request);
      } catch {
        response = { outcome: { outcome: 'cancelled' } };
      }
      if (this.relayed) await this.relay('permission', requestId, { requestId, response });
      else await this.request({ type: 'permission', requestId, response });
    })().catch((e) => this.note(`permission answer failed: ${(e as Error).message}`));
  }

  /** One request whose answer is a single line */
  private async request(body: Record<string, unknown>, evenIfClosed = false) {
    for await (const line of this.invoke(body, evenIfClosed)) if (line.type === 'ok') return;
  }

  /** One InvokeAgentRuntime call, yielding the container's NDJSON lines; an error line throws */
  async *invoke(body: Record<string, unknown>, evenIfClosed = false): AsyncGenerator<Line> {
    if (this.closed && !evenIfClosed) throw new Error('agent closed');
    const abort = new AbortController();
    this.aborts.add(abort);
    try {
      const out = await this.client.send(
        new InvokeAgentRuntimeCommand({
          agentRuntimeArn: this.opts.runtimeArn,
          qualifier: this.opts.qualifier,
          runtimeSessionId: this.runtimeSessionId,
          contentType: 'application/json',
          accept: 'application/x-ndjson',
          payload: new TextEncoder().encode(JSON.stringify(body)),
        }),
        { abortSignal: abort.signal },
      );
      if (!out.response) throw new Error('AgentCore returned no response stream');
      const decoder = new TextDecoder();
      let buf = '';
      const lines = function* (final = false) {
        const parts = buf.split('\n');
        buf = final ? '' : parts.pop()!;
        for (const p of parts) if (p.trim()) yield JSON.parse(p) as Line;
      };
      for await (const chunk of out.response as AsyncIterable<Uint8Array>) {
        buf += decoder.decode(chunk, { stream: true });
        for (const line of lines()) yield this.check(line);
      }
      buf += decoder.decode();
      for (const line of lines(true)) yield this.check(line);
    } finally {
      this.aborts.delete(abort);
    }
  }

  private check(line: Line): Line {
    if (line.type !== 'error') return line;
    if (line.stderr) this.note(line.stderr);
    // The agent process in the container is gone: the chat starts a new one on the next message
    if (line.exited) this.closed = true;
    throw new Error(line.message);
  }

  private note(s: string) {
    this.stderr.push(s);
    if (this.stderr.length > 50) this.stderr.shift();
  }
}
