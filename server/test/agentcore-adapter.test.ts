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

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-agentcore-data-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
const { createAdapter } = await import('../../agentcore/src/server.ts');
const { S3WorkspaceSync, listFiles } = await import('../../agentcore/src/workspace-sync.ts');
const { DynamoControlInbox } = await import('../../agentcore/src/control.ts');
const { DynamoRepo } = await import('../src/repo/dynamo.ts');
const { FakeDynamo } = await import('./fake-dynamo.ts');

const FAKE_AGENT = path.join(import.meta.dirname, 'fixtures', 'fake-acp-agent.mjs');
const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-agentcore-'));

/** Fake S3: objects in a map; PutObject, GetObject, ListObjectsV2 (one key per page, to follow continuation) */
function fakeS3() {
  const objects = new Map<string, Buffer>();
  const calls: { name: string; input: any }[] = [];
  return {
    objects,
    calls,
    send: async (cmd: any) => {
      const i = cmd.input;
      calls.push({ name: cmd.constructor.name, input: i });
      if (cmd.constructor.name === 'PutObjectCommand') return void objects.set(i.Key, Buffer.from(i.Body));
      if (cmd.constructor.name === 'GetObjectCommand') {
        const b = objects.get(i.Key)!;
        return { Body: { transformToByteArray: async () => new Uint8Array(b) } };
      }
      if (cmd.constructor.name === 'ListObjectsV2Command') {
        const keys = [...objects.keys()].filter((k) => k.startsWith(i.Prefix)).sort();
        const at = i.ContinuationToken ? Number(i.ContinuationToken) : 0;
        return {
          Contents: keys.slice(at, at + 1).map((Key) => ({ Key })),
          IsTruncated: at + 1 < keys.length,
          NextContinuationToken: String(at + 1),
        };
      }
      throw new Error(`fake S3: ${cmd.constructor.name}`);
    },
  };
}
const s3 = fakeS3();
const sync = new S3WorkspaceSync(s3 as any, 'ws-bucket');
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

// A second adapter with the relay channel: the studio's DynamoRepo writes, the container's inbox reads the same table
const dynamo = new (FakeDynamo as any)({ pageSize: 1 });
const studioRepo = new DynamoRepo({ table: 'kf', client: dynamo });
const relayServer = createAdapter({
  command: process.execPath,
  args: [FAKE_AGENT],
  workRoot,
  bridgePath: '/opt/bridge.mjs',
  initTimeoutMs: 10_000,
  control: new DynamoControlInbox(dynamo, 'kf'),
  pollMs: 20,
  apiUrl: 'http://internal-alb.example',
});
await new Promise<void>((r) => relayServer.listen(0, '127.0.0.1', () => r()));
const relayBase = `http://127.0.0.1:${(relayServer.address() as AddressInfo).port}`;
test.after(() => {
  for (const s of [server, relayServer]) {
    s.closeAll();
    s.close();
  }
  fs.rmSync(workRoot, { recursive: true, force: true });
  fs.rmSync(TEST_DATA, { recursive: true, force: true });
});

const SESSION = 'kiloframe-chat-0123456789abcdef0123456789abcdef01234567';

/** POST /invocations; yields each NDJSON line as it arrives */
async function* invoke(body: unknown, session = SESSION, at = base): AsyncGenerator<any> {
  const res = await fetch(`${at}/invocations`, {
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
const lines = async (body: unknown, session?: string, at?: string) => {
  const out: any[] = [];
  for await (const l of invoke(body, session, at)) out.push(l);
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

test('without a workspace in start nothing is restored or kept', async () => {
  const turn = await lines({ type: 'prompt', prompt: 'write a file' });
  assert.equal(turn.at(-1).stopReason, 'end_turn');
  const dir = server.sessions.get(SESSION)!.dir;
  assert.ok(dir.startsWith(workRoot));
  assert.deepEqual(listFiles(dir), ['out.txt']);
  assert.deepEqual(await lines({ type: 'close' }), [{ type: 'ok', synced: false }]);
  assert.equal(s3.calls.length, 0);
  assert.equal(fs.existsSync(dir), false);
  assert.equal(server.sessions.has(SESSION), false);
});

test("the project's workspace is restored from S3 at start, saved after each turn and at close", async () => {
  const P = 'proj-1';
  s3.objects.set(`media/p/${P}/workspace/.claude/skills/noir/SKILL.md`, Buffer.from('# Noir'));
  s3.objects.set(`media/p/${P}/workspace/notes/plan.md`, Buffer.from('plan'));
  s3.objects.set(`media/p/other/workspace/secret.md`, Buffer.from('not this project'));
  s3.objects.set(`media/p/${P}/workspace/../escape.md`, Buffer.from('never written outside'));
  assert.equal((await lines({ type: 'start', workspace: { projectId: P } }))[0].type, 'started');
  const dir = server.sessions.get(SESSION)!.dir;
  assert.deepEqual(listFiles(dir), ['.claude/skills/noir/SKILL.md', 'notes/plan.md']);
  assert.equal(fs.readFileSync(path.join(dir, '.claude/skills/noir/SKILL.md'), 'utf8'), '# Noir');
  assert.equal(fs.existsSync(path.join(dir, '..', 'escape.md')), false);
  assert.ok(s3.calls.filter((c) => c.name === 'ListObjectsV2Command').every((c) => c.input.Prefix === `media/p/${P}/workspace/`));

  // Saved before the turn's stop line, so the studio's next step sees it
  const turn = await lines({ type: 'prompt', prompt: 'write a file' });
  assert.equal(turn.at(-1).stopReason, 'end_turn');
  assert.equal(String(s3.objects.get(`media/p/${P}/workspace/out.txt`)), 'written by the agent');
  assert.ok(s3.calls.filter((c) => c.name === 'PutObjectCommand').every((c) => c.input.Bucket === 'ws-bucket'));

  fs.writeFileSync(path.join(dir, 'late.txt'), 'after the turn');
  assert.deepEqual(await lines({ type: 'close' }), [{ type: 'ok', synced: true }]);
  assert.equal(String(s3.objects.get(`media/p/${P}/workspace/late.txt`)), 'after the turn');
  assert.equal(fs.existsSync(dir), false);

  // A bad project id never becomes a key
  const bad = await lines({ type: 'start', workspace: { projectId: '../other' } });
  assert.equal(bad[0].type, 'error');
  assert.match(bad[0].message, /projectId/);
});

test('relay channel: permission answers and cancels come from the table while the prompt stream is open', async () => {
  const R = 'kiloframe-chat-relay-000000000000000000000000000000';
  const started = await lines({ type: 'start', mcp: { api: 'https://from-the-request.example', token: 't' } }, R, relayBase);
  assert.equal(started[0].type, 'started');
  // The container's own KILOFRAME_AGENT_API_URL wins over the request's
  assert.match(relayServer.sessions.get(R)!.stderr.join(''), /"name":"KILOFRAME_API","value":"http:\/\/internal-alb.example"/);

  const seen: any[] = [];
  for await (const l of invoke({ type: 'prompt', prompt: 'permission please', relay: { turnId: 'turn-1' } }, R, relayBase)) {
    seen.push(l);
    if (l.type === 'permission') {
      // An answer for another request is dropped; the right one reaches the agent
      for (const [id, optionId] of [
        ['someone-else', 'no'],
        [l.requestId, 'yes'],
      ])
        await studioRepo.agentControl.put({
          session_id: R,
          id,
          kind: 'permission',
          body_json: JSON.stringify({ requestId: id, response: { outcome: { outcome: 'selected', optionId } } }),
          created_at: Date.now(),
        });
    }
  }
  assert.ok(texts(seen).includes('outcome: yes'));
  assert.equal(seen.at(-1).stopReason, 'end_turn');

  const wait: any[] = [];
  for await (const l of invoke({ type: 'prompt', prompt: 'wait for me', relay: { turnId: 'turn-2' } }, R, relayBase)) {
    wait.push(l);
    if (l.type === 'update' && l.notification.update.sessionUpdate === 'tool_call') {
      const cancel = (turnId: string) =>
        studioRepo.agentControl.put({
          session_id: R,
          id: `c-${turnId}`,
          kind: 'cancel',
          body_json: JSON.stringify({ turnId }),
          created_at: Date.now(),
        });
      // A cancel of an earlier turn does nothing; this turn's stops it
      await cancel('turn-1');
      await new Promise((r) => setTimeout(r, 100));
      assert.equal((await fetch(`${relayBase}/ping`).then((r) => r.json())).status, 'HealthyBusy');
      await cancel('turn-2');
    }
  }
  assert.deepEqual(wait.at(-1), { type: 'stop', stopReason: 'cancelled' });
  assert.deepEqual(await studioRepo.agentControl.take(R), [], 'the container took every message');

  // relay asked of a container without the channel
  const early = await lines({ type: 'prompt', prompt: 'x', relay: { turnId: 't' } });
  assert.equal(early[0].type, 'error');
  await lines({ type: 'start' });
  const none = await lines({ type: 'prompt', prompt: 'x', relay: { turnId: 't' } });
  assert.match(none[0].message, /relay channel is not configured/);
  await lines({ type: 'close' });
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
