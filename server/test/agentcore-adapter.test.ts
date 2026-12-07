/**
 * AgentCore container adapter (agentcore/src): GET /ping, POST /invocations streaming NDJSON, with a fake ACP agent
 * (test/fixtures/fake-acp-agent.mjs) in place of Claude Code. No AWS, no model.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

const { createAdapter } = await import('../../agentcore/src/server.ts');
const { S3WorkspaceSync, listFiles } = await import('../../agentcore/src/workspace-sync.ts');

const FAKE_AGENT = path.join(import.meta.dirname, 'fixtures', 'fake-acp-agent.mjs');
const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-agentcore-'));
const puts: { Bucket?: string; Key?: string; Body?: unknown }[] = [];
const sync = new S3WorkspaceSync({ send: async (cmd: any) => void puts.push(cmd.input) } as any, 'ws-bucket', 'agent-workspaces');
const server = createAdapter({
  command: process.execPath,
  args: [FAKE_AGENT],
  workRoot,
  bridgePath: '/opt/bridge.mjs',
  sync,
  initTimeoutMs: 10_000,
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
test.after(() => {
  server.closeAll();
  server.close();
  fs.rmSync(workRoot, { recursive: true, force: true });
});

const SESSION = 'kiloframe-chat-0123456789abcdef0123456789abcdef01234567';

/** POST /invocations; yields each NDJSON line as it arrives */
async function* invoke(body: unknown, session = SESSION): AsyncGenerator<any> {
  const res = await fetch(`${base}/invocations`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-amzn-bedrock-agentcore-runtime-session-id': session },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/x-ndjson');
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(chunk, { stream: true });
    const parts = buf.split('\n');
    buf = parts.pop()!;
    for (const p of parts) if (p.trim()) yield JSON.parse(p);
  }
}
const lines = async (body: unknown, session?: string) => {
  const out: any[] = [];
  for await (const l of invoke(body, session)) out.push(l);
  return out;
};
const ping = async () => (await fetch(`${base}/ping`)).json() as Promise<{ status: string; time_of_last_update: number }>;
const texts = (ls: any[]) =>
  ls.filter((l) => l.type === 'update').map((l) => l.notification.update.content?.text ?? l.notification.update.title);

test('GET /ping answers Healthy; unknown routes are 404', async () => {
  const p = await ping();
  assert.equal(p.status, 'Healthy');
  assert.equal(typeof p.time_of_last_update, 'number');
  assert.equal((await fetch(`${base}/nope`)).status, 404);
});

test('start spawns the ACP agent with the studio tools; prompt streams updates then stop', async () => {
  const started = await lines({ type: 'start', mcp: { api: 'https://studio.internal.example', token: 'tok-1' } });
  assert.equal(started.length, 1);
  assert.equal(started[0].type, 'started');
  assert.equal(started[0].sessionId, 'fake-session-1');
  assert.equal(started[0].init.agentInfo.name, 'fake-agent');

  const turn = await lines({ type: 'prompt', prompt: 'hello' });
  assert.deepEqual(texts(turn), ['echo: hello', 'thinking tool']);
  assert.deepEqual(turn.at(-1), { type: 'stop', stopReason: 'end_turn' });
  assert.equal(turn[0].notification.sessionId, 'fake-session-1');

  // The MCP bridge got the callback URL and token from the start request
  const sess = server.sessions.get(SESSION)!;
  const mcp = sess.stderr.join('');
  assert.match(mcp, /"command":"[^"]+","args":\["\/opt\/bridge.mjs"\]/);
  assert.match(mcp, /"name":"KILOFRAME_API","value":"https:\/\/studio.internal.example"/);
  assert.match(mcp, /"name":"KILOFRAME_AGENT_TOKEN","value":"tok-1"/);
});

test('a permission request goes to the studio on the stream; its answer comes back as another invocation', async () => {
  const seen: any[] = [];
  for await (const l of invoke({ type: 'prompt', prompt: 'permission please' })) {
    seen.push(l);
    if (l.type === 'permission') {
      assert.match(l.request.toolCall.title, /create_image/);
      assert.equal((await ping()).status, 'HealthyBusy');
      // A wrong id is refused, the right one resolves the agent's request
      assert.equal(
        (await lines({ type: 'permission', requestId: 'nope', response: { outcome: { outcome: 'cancelled' } } }))[0].type,
        'error',
      );
      const ok = await lines({
        type: 'permission',
        requestId: l.requestId,
        response: { outcome: { outcome: 'selected', optionId: 'yes' } },
      });
      assert.deepEqual(ok, [{ type: 'ok' }]);
    }
  }
  assert.ok(seen.some((l) => l.type === 'permission'));
  assert.ok(texts(seen).includes('outcome: yes'));
  assert.equal(seen.at(-1).stopReason, 'end_turn');
  assert.equal((await ping()).status, 'Healthy');
});

test('cancel stops the open turn with "cancelled"; a second prompt meanwhile is refused', async () => {
  const seen: any[] = [];
  for await (const l of invoke({ type: 'prompt', prompt: 'wait for me' })) {
    seen.push(l);
    if (l.type === 'update' && l.notification.update.sessionUpdate === 'tool_call') {
      const busy = await lines({ type: 'prompt', prompt: 'again' });
      assert.equal(busy[0].type, 'error');
      assert.match(busy[0].message, /busy/);
      assert.deepEqual(await lines({ type: 'cancel' }), [{ type: 'ok' }]);
    }
  }
  assert.deepEqual(seen.at(-1), { type: 'stop', stopReason: 'cancelled' });
});

test('the studio dropping the prompt stream cancels the turn', async () => {
  const abort = new AbortController();
  const res = await fetch(`${base}/invocations`, {
    method: 'POST',
    headers: { 'x-amzn-bedrock-agentcore-runtime-session-id': SESSION },
    body: JSON.stringify({ type: 'prompt', prompt: 'wait forever' }),
    signal: abort.signal,
  });
  const reader = res.body!.getReader();
  await reader.read();
  assert.equal((await ping()).status, 'HealthyBusy');
  abort.abort();
  for (let i = 0; i < 50 && (await ping()).status !== 'Healthy'; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal((await ping()).status, 'Healthy');
});

test('fs writes stay in the session workspace; close syncs it to S3 and removes it', async () => {
  const turn = await lines({ type: 'prompt', prompt: 'write a file' });
  assert.equal(turn.at(-1).stopReason, 'end_turn');
  const dir = server.sessions.get(SESSION)!.dir;
  assert.ok(dir.startsWith(workRoot));
  assert.deepEqual(listFiles(dir), ['out.txt']);
  assert.deepEqual(await lines({ type: 'close' }), [{ type: 'ok', synced: true }]);
  assert.equal(puts.length, 1);
  assert.equal(puts[0].Bucket, 'ws-bucket');
  assert.equal(puts[0].Key, `agent-workspaces/${SESSION}/out.txt`);
  assert.equal(String(puts[0].Body), 'written by the agent');
  assert.equal(fs.existsSync(dir), false);
  assert.equal(server.sessions.has(SESSION), false);
});

test('errors: prompt before start, agent crash (exited), bad session id, unknown type', async () => {
  const S2 = 'kiloframe-chat-other-session-000000000000000000';
  const early = await lines({ type: 'prompt', prompt: 'x' }, S2);
  assert.equal(early[0].type, 'error');
  assert.equal(early[0].exited, true);

  assert.equal((await lines({ type: 'start' }, S2))[0].type, 'started');
  const crash = await lines({ type: 'prompt', prompt: 'crash now' }, S2);
  assert.equal(crash.at(-1).type, 'error');
  assert.equal(crash.at(-1).exited, true);
  // Without mcp in start the agent gets no studio tools
  assert.match(crash.at(-1).stderr, /mcp: \[\]/);

  const bad = await fetch(`${base}/invocations`, {
    method: 'POST',
    headers: { 'x-amzn-bedrock-agentcore-runtime-session-id': '../etc' },
    body: '{}',
  });
  assert.equal(bad.status, 400);
  assert.equal((await lines({ type: 'what' }, S2))[0].type, 'error');
  assert.equal((await lines({ type: 'start', mcp: { api: 'file:///x', token: 't' } }, S2))[0].type, 'error');
});
