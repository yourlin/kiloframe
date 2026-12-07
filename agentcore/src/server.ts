// HTTP adapter for Amazon Bedrock AgentCore Runtime: GET /ping and POST /invocations on port 8080, turned into ACP
// for an agent CLI spawned in this container (Claude Code through @agentclientprotocol/claude-agent-acp).
//
// One AgentCore runtime session (header X-Amzn-Bedrock-AgentCore-Runtime-Session-Id) is one chat of the studio and one
// agent process here, with its own temporary workspace. Every request body is JSON with a `type`; every response is
// NDJSON (Content-Type application/x-ndjson, one JSON object per line, flushed as it happens):
//
//   {type:'start', mcp?:{api, token, motion?},  → {type:'started', sessionId, init}
//    workspace?:{projectId}}                       (the project's workspace is restored from S3 first)
//   {type:'prompt', prompt, relay?:{turnId}}    → {type:'update', notification}* {type:'permission', requestId, request}*
//                                                 then {type:'stop', stopReason} (after the workspace is saved to S3)
//   {type:'permission', requestId, response}    → {type:'ok'}   (answers a permission line of the open prompt)
//   {type:'cancel'}                             → {type:'ok'}   (the open prompt then stops with "cancelled")
//   {type:'close'}                              → {type:'ok', synced}
//   any request may instead answer {type:'error', message, exited?, stderr?}
//
// Permission requests are not decided here: they go to the studio on the prompt stream, which runs its approval logic
// and answers with a separate `permission` request on the same session, or, for a prompt with `relay`, through the
// DynamoDB relay channel (control.ts) that this adapter polls while the turn is open; cancels likewise.
import http from 'node:http';
import { spawn, type ChildProcess } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as acp from '@agentclientprotocol/sdk';
import type { ControlInbox } from './control.ts';
import { validProjectId, type WorkspaceSync } from './workspace-sync.ts';

export interface AdapterOptions {
  /** The ACP agent to spawn */
  command: string;
  args: string[];
  /** Extra environment for the agent (the container's own environment is passed through) */
  env?: Record<string, string>;
  /** Parent directory of the per-session workspaces */
  workRoot?: string;
  /** The MCP bridge script (server/src/mcp/bridge.mjs, copied into the image) */
  bridgePath?: string;
  /** Restore / save a project's workspace (S3 in the container) */
  sync?: WorkspaceSync;
  /** Relay channel for prompts with `relay` (DynamoDB in the container) */
  control?: ControlInbox;
  /** How often the relay channel is read while a turn is open (default 1000 ms) */
  pollMs?: number;
  /** MCP bridge callback URL; when set it replaces the `api` of a start request (KILOFRAME_AGENT_API_URL) */
  apiUrl?: string;
  /** Agent initialize timeout */
  initTimeoutMs?: number;
}

const SESSION_HEADER = 'x-amzn-bedrock-agentcore-runtime-session-id';
const MAX_BODY = 4 * 1024 * 1024;
const validSessionKey = (k: string) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/.test(k);

interface Turn {
  write(line: object): void;
  pending: Map<string, (r: acp.RequestPermissionResponse) => void>;
}

class Session {
  proc!: ChildProcess;
  conn!: acp.ClientConnection;
  init!: acp.InitializeResponse;
  acpSession!: acp.ActiveSession;
  stderr: string[] = [];
  exited = false;
  /** Resolves when the agent process is gone */
  gone!: Promise<void>;
  turn?: Turn;
  readonly dir: string;
  /** The project whose workspace this is (restored at start, saved after each turn and at close) */
  projectId?: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  note(s: string) {
    this.stderr.push(s);
    if (this.stderr.length > 50) this.stderr.shift();
  }

  /** Copy the workspace back to S3; a failure is noted, the turn still ends */
  async saveWorkspace(sync?: WorkspaceSync) {
    if (!sync || !this.projectId) return false;
    try {
      await sync.save(this.projectId, this.dir);
      return true;
    } catch (e) {
      this.note(`workspace save failed: ${(e as Error).message}\n`);
      return false;
    }
  }

  async start(o: AdapterOptions, mcp?: { api: string; token: string; motion?: boolean }) {
    fs.mkdirSync(this.dir, { recursive: true });
    this.proc = spawn(o.command, o.args, { cwd: this.dir, env: { ...process.env, ...o.env }, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc.stderr!.on('data', (d) => this.note(String(d)));
    const exited = new Promise<never>((_, reject) => {
      this.proc.on('error', (e) => reject(new Error(`failed to start agent "${o.command}": ${e.message}`)));
      this.proc.on('exit', (code) => {
        this.exited = true;
        reject(new Error(`agent exited (code ${code})`));
      });
    });
    exited.catch(() => {});
    this.gone = exited.then(
      () => {},
      () => {},
    );
    const root = path.resolve(this.dir);
    const inside = (p: string) => {
      const r = path.resolve(p);
      return r === root || r.startsWith(root + path.sep);
    };
    const app = acp
      .client({ name: 'kiloframe-agentcore' })
      .onRequest('session/request_permission', ({ params }) => this.askStudio(params))
      .onRequest('fs/read_text_file', ({ params }) => {
        if (!inside(params.path)) throw acp.RequestError.invalidParams({ reason: 'path outside session workspace' });
        let content = fs.readFileSync(params.path, 'utf8');
        if (params.line || params.limit) {
          const lines = content.split('\n');
          const start = Math.max(0, (params.line ?? 1) - 1);
          content = lines.slice(start, params.limit ? start + params.limit : undefined).join('\n');
        }
        return { content };
      })
      .onRequest('fs/write_text_file', ({ params }) => {
        if (!inside(params.path)) throw acp.RequestError.invalidParams({ reason: 'path outside session workspace' });
        fs.mkdirSync(path.dirname(params.path), { recursive: true });
        fs.writeFileSync(params.path, params.content);
        return {};
      });
    this.conn = app.connect(
      acp.ndJsonStream(
        Writable.toWeb(this.proc.stdin!) as WritableStream<Uint8Array>,
        Readable.toWeb(this.proc.stdout!) as unknown as ReadableStream<Uint8Array>,
      ),
    );
    const timeout = o.initTimeoutMs ?? 120_000;
    this.init = await Promise.race([
      this.conn.agent.request('initialize', {
        protocolVersion: acp.PROTOCOL_VERSION,
        clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false },
        clientInfo: { name: 'kiloframe', title: 'Kiloframe', version: '0.3.0' },
      }),
      exited,
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`agent initialize timed out (${timeout / 1000}s)`)), timeout).unref()),
    ]);
    const mcpServers: acp.McpServer[] = [];
    if (mcp && o.bridgePath)
      mcpServers.push({
        name: 'kiloframe',
        command: process.execPath,
        args: [o.bridgePath],
        env: [
          { name: 'KILOFRAME_API', value: mcp.api },
          { name: 'KILOFRAME_AGENT_TOKEN', value: mcp.token },
          ...(mcp.motion ? [{ name: 'KILOFRAME_MOTION', value: '1' }] : []),
        ],
      });
    this.acpSession = await Promise.race([this.conn.agent.buildSession({ cwd: root, mcpServers }).start(), exited]);
  }

  /** Forward a permission request to the studio on the open prompt stream and wait for its answer */
  private askStudio(request: acp.RequestPermissionRequest): Promise<acp.RequestPermissionResponse> {
    const turn = this.turn;
    if (!turn) return Promise.resolve({ outcome: { outcome: 'cancelled' } });
    const requestId = randomUUID();
    return new Promise((resolve) => {
      turn.pending.set(requestId, resolve);
      turn.write({ type: 'permission', requestId, request });
    });
  }

  async prompt(
    text: string,
    write: (line: object) => void,
    closed: AbortSignal,
    opts: { sync?: WorkspaceSync; relay?: { inbox: ControlInbox; key: string; turnId: string; pollMs: number } } = {},
  ) {
    const turn: Turn = { write, pending: new Map() };
    this.turn = turn;
    // The studio dropped the stream: stop the turn rather than let it run unseen
    const onClose = () => void this.cancel();
    closed.addEventListener('abort', onClose, { once: true });
    let open = true;
    const relay = opts.relay;
    if (relay)
      void (async () => {
        while (open) {
          try {
            for (const m of await relay.inbox.take(relay.key)) {
              if (m.kind === 'permission') this.answer(String(m.body?.requestId ?? m.id), m.body?.response);
              else if (m.kind === 'cancel' && m.body?.turnId === relay.turnId) void this.cancel();
            }
          } catch (e) {
            this.note(`relay channel read failed: ${(e as Error).message}\n`);
          }
          await new Promise((r) => setTimeout(r, relay.pollMs));
        }
      })();
    try {
      const done = this.acpSession.prompt(text);
      done.catch(() => {});
      while (true) {
        const msg = await this.acpSession.nextUpdate();
        if (msg.kind === 'stop') {
          await this.saveWorkspace(opts.sync);
          write({ type: 'stop', stopReason: msg.stopReason });
          return;
        }
        write({ type: 'update', notification: msg.notification });
      }
    } finally {
      open = false;
      closed.removeEventListener('abort', onClose);
      for (const r of turn.pending.values()) r({ outcome: { outcome: 'cancelled' } });
      if (this.turn === turn) this.turn = undefined;
    }
  }

  answer(requestId: string, response: acp.RequestPermissionResponse) {
    const r = this.turn?.pending.get(requestId);
    if (!r || !response?.outcome) return false;
    this.turn!.pending.delete(requestId);
    r(response);
    return true;
  }

  cancel() {
    if (!this.acpSession) return Promise.resolve();
    return this.conn.agent.notify('session/cancel', { sessionId: this.acpSession.sessionId }).catch(() => {});
  }

  kill() {
    for (const r of this.turn?.pending.values() ?? []) r({ outcome: { outcome: 'cancelled' } });
    try {
      this.conn?.close();
    } catch {
      /* ignore */
    }
    if (this.proc && !this.exited) {
      this.proc.kill('SIGTERM');
      setTimeout(() => this.proc.kill('SIGKILL'), 3000).unref();
    }
  }
}

export function createAdapter(o: AdapterOptions) {
  const sessions = new Map<string, Session>();
  const workRoot = o.workRoot ?? path.join(os.tmpdir(), 'kiloframe-sessions');
  let lastUpdate = Math.floor(Date.now() / 1000);
  const busy = () => [...sessions.values()].some((s) => s.turn);

  const readBody = (req: http.IncomingMessage) =>
    new Promise<string>((resolve, reject) => {
      let size = 0;
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY) {
          reject(Object.assign(new Error('request body too large'), { status: 413 }));
          req.destroy();
        } else parts.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
      req.on('error', reject);
    });

  async function invocation(req: http.IncomingMessage, res: http.ServerResponse) {
    const key = String(req.headers[SESSION_HEADER] ?? 'local');
    if (!validSessionKey(key)) return void res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"bad session id"}');
    let body: any;
    try {
      body = JSON.parse(await readBody(req));
    } catch (e) {
      const status = (e as { status?: number }).status ?? 400;
      return void res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: (e as Error).message }));
    }
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
    const write = (line: object) => {
      lastUpdate = Math.floor(Date.now() / 1000);
      if (!res.writableEnded) res.write(JSON.stringify(line) + '\n');
    };
    const closed = new AbortController();
    res.on('close', () => closed.abort());
    const s = sessions.get(key);
    const fail = (e: unknown, sess?: Session) =>
      write({
        type: 'error',
        message: (e as Error).message,
        ...(sess?.exited ? { exited: true } : {}),
        ...(sess?.stderr.length ? { stderr: sess.stderr.join('').slice(-1500) } : {}),
      });
    try {
      switch (body?.type) {
        case 'start': {
          const mcp = body.mcp && o.apiUrl ? { ...body.mcp, api: o.apiUrl } : body.mcp;
          if (mcp && !(typeof mcp.token === 'string' && /^https?:\/\//.test(String(mcp.api))))
            throw new Error('mcp needs an http(s) api and a token');
          const projectId = body.workspace?.projectId;
          if (projectId !== undefined && !validProjectId(projectId)) throw new Error('workspace needs a valid projectId');
          if (s) {
            // An earlier agent on this session (it may have crashed): keep what it wrote before its directory goes
            s.kill();
            await s.saveWorkspace(o.sync);
          }
          // A fresh directory per start: nothing is left over from an earlier agent on this session
          const dir = path.join(workRoot, createHash('sha256').update(key).digest('hex').slice(0, 32));
          fs.rmSync(dir, { recursive: true, force: true });
          const sess = new Session(dir);
          sess.projectId = projectId;
          sessions.set(key, sess);
          try {
            fs.mkdirSync(dir, { recursive: true });
            if (projectId && o.sync) await o.sync.restore(projectId, dir);
            await sess.start(o, mcp);
          } catch (e) {
            sess.kill();
            sessions.delete(key);
            fail(e, Object.assign(sess, { exited: true }));
            break;
          }
          write({ type: 'started', sessionId: sess.acpSession.sessionId, init: sess.init });
          break;
        }
        case 'prompt': {
          if (!s || s.exited) throw Object.assign(new Error('agent not started'), { exited: true });
          if (s.turn) throw new Error('agent is busy with the previous message');
          if (typeof body.prompt !== 'string') throw new Error('prompt must be a string');
          const turnId = body.relay?.turnId;
          if (body.relay && (typeof turnId !== 'string' || !turnId)) throw new Error('relay needs a turnId');
          if (body.relay && !o.control) throw new Error('the relay channel is not configured in the agent container (KILOFRAME_TABLE)');
          try {
            await s.prompt(body.prompt, write, closed.signal, {
              sync: o.sync,
              relay: body.relay ? { inbox: o.control!, key, turnId, pollMs: o.pollMs ?? 1000 } : undefined,
            });
          } catch (e) {
            // A crashed agent closes its pipes before node reports the exit: give it a moment so the error says so
            await Promise.race([s.gone, new Promise((r) => setTimeout(r, 1000))]);
            fail(e, s);
          }
          break;
        }
        case 'permission':
          if (!s?.answer(String(body.requestId), body.response)) throw new Error('no such permission request');
          write({ type: 'ok' });
          break;
        case 'cancel':
          await s?.cancel();
          write({ type: 'ok' });
          break;
        case 'close': {
          let synced = false;
          if (s) {
            s.kill();
            sessions.delete(key);
            synced = await s.saveWorkspace(o.sync);
            fs.rmSync(s.dir, { recursive: true, force: true });
          }
          write({ type: 'ok', synced });
          break;
        }
        default:
          throw new Error(`unknown request type: ${String(body?.type)}`);
      }
    } catch (e) {
      write({ type: 'error', message: (e as Error).message, ...((e as { exited?: boolean }).exited ? { exited: true } : {}) });
    }
    res.end();
  }

  const server = http.createServer((req, res) => {
    const url = (req.url ?? '').split('?')[0];
    if (req.method === 'GET' && url === '/ping') {
      // HealthyBusy keeps AgentCore from ending the session while a turn runs
      res.writeHead(200, { 'content-type': 'application/json' });
      return void res.end(JSON.stringify({ status: busy() ? 'HealthyBusy' : 'Healthy', time_of_last_update: lastUpdate }));
    }
    if (req.method === 'POST' && url === '/invocations')
      return void invocation(req, res).catch((e) => {
        if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ type: 'error', message: (e as Error).message }) + '\n');
      });
    res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not found"}');
  });
  const closeAll = () => {
    for (const s of sessions.values()) s.kill();
    sessions.clear();
  };
  server.on('close', closeAll);
  return Object.assign(server, { sessions, closeAll });
}
