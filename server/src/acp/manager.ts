import { spawn, type ChildProcess } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import * as acp from '@agentclientprotocol/sdk';
import type { ActiveSession, ClientConnection } from '@agentclientprotocol/sdk';
import { getSettings, type AgentConfig } from '../settings.ts';
import { PORT, WORKSPACES_DIR } from '../config.ts';

export const BRIDGE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'mcp', 'bridge.mjs');

// ---------------- capability tokens for the MCP bridge ----------------
export interface ToolScope {
  userId: string;
  projectId: string;
  chatId?: string;
  workflowId?: string;
}
const toolTokens = new Map<string, ToolScope & { expires: number }>();
export function issueToolToken(scope: ToolScope): string {
  const t = randomBytes(32).toString('base64url');
  toolTokens.set(t, { ...scope, expires: Date.now() + 24 * 3600_000 });
  return t;
}
export function scopeFromToolToken(t: string | undefined): ToolScope | undefined {
  if (!t) return undefined;
  const s = toolTokens.get(t);
  if (!s || s.expires < Date.now()) {
    if (s) toolTokens.delete(t);
    return undefined;
  }
  return s;
}
export const revokeToolToken = (t: string) => toolTokens.delete(t);

/** Also search common install dirs beyond PATH (e.g. kiro-cli installs to ~/.local/bin by default); if not found, return as-is and let spawn report the error. */
export function resolveCommand(cmd: string): string {
  if (cmd.includes('/')) return cmd;
  const dirs = [
    ...(process.env.PATH ?? '').split(path.delimiter),
    path.join(os.homedir(), '.local', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
  for (const d of dirs) {
    const p = path.join(d, cmd);
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return p;
    } catch {
      /* next */
    }
  }
  return cmd;
}

export function workspaceDir(projectId: string) {
  const d = path.join(WORKSPACES_DIR, projectId);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export function resolveAgent(agentId?: string): AgentConfig {
  const s = getSettings();
  const agents = s.agents.filter((a) => a.enabled);
  const a = agents.find((x) => x.id === (agentId || s.defaultAgentId)) ?? agents[0];
  if (!a) throw new Error('No ACP agent configured. Add one in Settings → Agents.');
  return a;
}

export type PermissionDecider = (req: acp.RequestPermissionRequest) => Promise<acp.RequestPermissionResponse>;

export const isStudioTool = (req: acp.RequestPermissionRequest) => /kiloframe|muse[-_]studio/i.test(JSON.stringify(req.toolCall ?? {}));

export function pickOption(req: acp.RequestPermissionRequest, kinds: string[]): acp.RequestPermissionResponse {
  for (const k of kinds) {
    const o = req.options.find((x) => x.kind === k);
    if (o) return { outcome: { outcome: 'selected', optionId: o.optionId } };
  }
  return { outcome: { outcome: 'cancelled' } };
}

/** One spawned ACP agent process + its client connection. */
/**
 * Environment for agent processes: the studio's, minus the variables that mark a running Claude Code session. When the
 * studio itself was started from a Claude Code terminal they are inherited, and Claude Code then treats the agent as a
 * nested session and fails ("Internal error"). Configuration such as CLAUDE_CODE_USE_BEDROCK / model ids is kept.
 */
const SESSION_VARS =
  /^(CLAUDECODE|CLAUDE_PID|CLAUDE_CODE_(SESSION_ID|SESSION_ATTENDED|CHILD_SESSION|CHILD_NOTES_DIR|ENTRYPOINT|EXECPATH|MESSAGING_SOCKET|MESSAGING_TOKEN|SSE_PORT))$/;
export function agentBaseEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !SESSION_VARS.test(k)));
}

export class AgentProcess {
  proc!: ChildProcess;
  conn!: ClientConnection;
  init!: acp.InitializeResponse;
  stderr: string[] = [];
  closed = false;

  constructor(
    readonly agent: AgentConfig,
    readonly cwd: string,
    private decide: PermissionDecider,
  ) {}

  async start() {
    this.proc = spawn(resolveCommand(this.agent.command), this.agent.args, {
      cwd: this.cwd,
      env: { ...agentBaseEnv(), ...this.agent.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc.stderr!.on('data', (d) => {
      this.stderr.push(String(d));
      if (this.stderr.length > 50) this.stderr.shift();
    });
    const exited = new Promise<never>((_, reject) => {
      this.proc.on('error', (e) => reject(new Error(`failed to start agent "${this.agent.command}": ${e.message}`)));
      this.proc.on('exit', (code) => {
        this.closed = true;
        reject(new Error(`agent exited (code ${code}). ${this.stderr.join('').slice(-1500)}`));
      });
    });
    exited.catch(() => {});
    const root = path.resolve(this.cwd);
    const inside = (p: string) => {
      const r = path.resolve(p);
      return r === root || r.startsWith(root + path.sep);
    };
    const app = acp
      .client({ name: 'kiloframe' })
      .onRequest('session/request_permission', ({ params }) => this.decide(params))
      .onRequest('fs/read_text_file', ({ params }) => {
        if (!inside(params.path)) throw acp.RequestError.invalidParams({ reason: 'path outside project workspace' });
        let content = fs.readFileSync(params.path, 'utf8');
        if (params.line || params.limit) {
          const lines = content.split('\n');
          const start = Math.max(0, (params.line ?? 1) - 1);
          content = lines.slice(start, params.limit ? start + params.limit : undefined).join('\n');
        }
        return { content };
      })
      .onRequest('fs/write_text_file', ({ params }) => {
        if (!inside(params.path)) throw acp.RequestError.invalidParams({ reason: 'path outside project workspace' });
        fs.mkdirSync(path.dirname(params.path), { recursive: true });
        fs.writeFileSync(params.path, params.content);
        return {};
      });
    const stream = acp.ndJsonStream(
      Writable.toWeb(this.proc.stdin!) as WritableStream<Uint8Array>,
      Readable.toWeb(this.proc.stdout!) as unknown as ReadableStream<Uint8Array>,
    );
    this.conn = app.connect(stream);
    try {
      this.init = await this.handshake(exited);
    } catch (e) {
      // Pass the agent's own reason (e.g. "Not logged in") on to the user, not just "connection closed"
      await new Promise((r) => setTimeout(r, 300));
      const tail = this.stderr.join('').trim().slice(-600);
      throw new Error(tail && !(e as Error).message.includes(tail) ? `${(e as Error).message}: ${tail}` : (e as Error).message, {
        cause: e,
      });
    }
    return this;
  }

  private handshake(exited: Promise<never>) {
    return Promise.race([
      this.conn.agent.request('initialize', {
        protocolVersion: acp.PROTOCOL_VERSION,
        clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false },
        clientInfo: { name: 'kiloframe', title: 'Kiloframe', version: '0.3.0' },
      }),
      exited,
      new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error('agent initialize timed out (120s). Is the command installed / logged in?')), 120_000),
      ),
    ]);
  }

  async newSession(scope?: ToolScope): Promise<{ session: ActiveSession; token?: string }> {
    const mcpServers: acp.McpServer[] = [];
    let token: string | undefined;
    if (scope) {
      token = issueToolToken(scope);
      mcpServers.push({
        name: 'kiloframe',
        command: process.execPath,
        args: [BRIDGE],
        env: [
          { name: 'KILOFRAME_API', value: `http://127.0.0.1:${PORT}` },
          { name: 'KILOFRAME_AGENT_TOKEN', value: token },
          // Code animation tools (./motion, not in the public sample)
          ...(fs.existsSync(path.join(import.meta.dirname, '..', 'motion', 'agent.ts')) ? [{ name: 'KILOFRAME_MOTION', value: '1' }] : []),
        ],
      });
    }
    const session = await this.conn.agent.buildSession({ cwd: path.resolve(this.cwd), mcpServers }).start();
    return { session, token };
  }

  cancel(sessionId: string) {
    return this.conn.agent.notify('session/cancel', { sessionId }).catch(() => {});
  }

  kill() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.conn?.close();
    } catch {
      /* ignore */
    }
    this.proc?.kill('SIGTERM');
    setTimeout(() => this.proc?.kill('SIGKILL'), 3000).unref();
  }
}

export interface TurnSink {
  text?(chunk: string): void;
  thought?(chunk: string): void;
  tool?(update: { id: string; title?: string; kind?: string; status?: string; rawInput?: unknown; content?: unknown }): void;
  plan?(entries: { content: string; status: string; priority?: string }[]): void;
}

/** While a tool call is running (a render, a long search) the turn may go this long without any update */
const TOOL_IDLE_MS = 60 * 60_000;

/**
 * Run one prompt turn, streaming updates into the sink. Resolves with the stop reason.
 * `timeoutMs` is how long the agent may go quiet, not the whole turn: a turn that keeps working (making a film is many
 * tool calls over tens of minutes) never times out; while one of its tool calls runs, the quiet limit is TOOL_IDLE_MS.
 */
export async function runTurn(session: ActiveSession, prompt: string, sink: TurnSink, timeoutMs: number, signal?: AbortSignal) {
  const done = session.prompt(prompt);
  done.catch(() => {});
  const running = new Set<string>();
  let deadline = Date.now() + timeoutMs;
  while (true) {
    if (signal?.aborted) throw new Error('cancelled');
    let timer: NodeJS.Timeout | undefined;
    const msg = await Promise.race([
      session.nextUpdate(),
      done.then(
        () => new Promise<never>(() => {}),
        (e) => {
          throw e;
        },
      ),
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new Error('agent turn timed out')), Math.max(1000, deadline - Date.now()));
      }),
    ]).finally(() => clearTimeout(timer));
    if (msg.kind === 'stop') return msg.stopReason;
    const u = msg.update as any;
    if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
      if (u.status === 'completed' || u.status === 'failed') running.delete(u.toolCallId);
      else if (u.sessionUpdate === 'tool_call' || u.status) running.add(u.toolCallId);
    }
    deadline = Date.now() + (running.size ? Math.max(timeoutMs, TOOL_IDLE_MS) : timeoutMs);
    switch (u.sessionUpdate) {
      case 'agent_message_chunk':
        if (u.content?.type === 'text') sink.text?.(u.content.text);
        break;
      case 'agent_thought_chunk':
        if (u.content?.type === 'text') sink.thought?.(u.content.text);
        break;
      case 'tool_call':
      case 'tool_call_update':
        sink.tool?.({ id: u.toolCallId, title: u.title, kind: u.kind, status: u.status, rawInput: u.rawInput, content: u.content });
        break;
      case 'plan':
        sink.plan?.(u.entries ?? []);
        break;
      default:
        break;
    }
  }
}

/**
 * One-shot text generation used by workflow agent nodes: a fresh agent process and
 * session, no studio tools, and every tool permission is rejected — pure text in/out.
 */
export async function agentComplete(
  prompt: string,
  opts: { projectId: string; agentId?: string; signal?: AbortSignal; onText?: (t: string) => void },
) {
  const agent = resolveAgent(opts.agentId);
  const cwd = path.join(workspaceDir(opts.projectId), '.agent-nodes');
  fs.mkdirSync(cwd, { recursive: true });
  const p = new AgentProcess(agent, cwd, async (req) => pickOption(req, ['reject_once', 'reject_always']));
  const onAbort = () => p.kill();
  opts.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    await p.start();
    const { session } = await p.newSession();
    let text = '';
    await runTurn(
      session,
      prompt,
      {
        text: (c) => {
          text += c;
          opts.onText?.(text);
        },
      },
      getSettings().agentTimeoutSeconds * 1000,
      opts.signal,
    );
    return text.trim();
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
    p.kill();
  }
}
