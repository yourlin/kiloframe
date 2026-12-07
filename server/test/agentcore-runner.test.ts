/**
 * AgentRunner on AgentCore (src/acp/agentcore.ts) against a fake InvokeAgentRuntime client that streams NDJSON like
 * the container does: session start with the studio tools, update forwarding into runTurn, permission requests decided
 * by the studio and answered on the same runtime session, cancel, a crashed agent. Plus the runner choice. No AWS.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-agentcore-runner-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { AgentCoreRunner, runtimeSessionIdOf } = await import('../src/acp/agentcore.ts');
const { createAgentRunner } = await import('../src/acp/runner.ts');
const { AgentProcess, runTurn, pickOption } = await import('../src/acp/manager.ts');
const { scopeFromToolToken } = await import('../src/acp/tokens.ts');
const { DEFAULT_AGENTS } = await import('../src/settings.ts');

const ARN = 'arn:aws:bedrock-agentcore:us-east-1:111122223333:runtime/kiloframe-agent-AbCdEf1234';
const agent = DEFAULT_AGENTS[0];
const enc = (lines: object[]) => lines.map((l) => new TextEncoder().encode(JSON.stringify(l) + '\n'));
const update = (text: string) => ({
  type: 'update',
  notification: { sessionId: 's1', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } },
});

/** Fake BedrockAgentCoreClient: records each request, answers from `handle` */
function fakeClient(handle: (body: any, signal?: AbortSignal) => AsyncIterable<Uint8Array> | Iterable<Uint8Array>) {
  const calls: { input: any; body: any }[] = [];
  return {
    calls,
    send: async (cmd: any, opts?: { abortSignal?: AbortSignal }) => {
      const body = JSON.parse(new TextDecoder().decode(cmd.input.payload));
      calls.push({ input: cmd.input, body });
      return { response: Readable.from(handle(body, opts?.abortSignal)), contentType: 'application/x-ndjson' };
    },
  };
}

test('runtime session id is bound to the chat and long enough for AgentCore', () => {
  assert.equal(runtimeSessionIdOf('chat-a'), runtimeSessionIdOf('chat-a'));
  assert.notEqual(runtimeSessionIdOf('chat-a'), runtimeSessionIdOf('chat-b'));
  assert.ok(runtimeSessionIdOf('x').length >= 33);
});

test('start sends the tool token and callback URL; updates reach the turn sink; text split across chunks is joined', async () => {
  const client = fakeClient((b) => {
    if (b.type === 'start')
      return enc([{ type: 'started', sessionId: 's1', init: { protocolVersion: 1, agentInfo: { name: 'claude-agent', version: '1' } } }]);
    if (b.type === 'prompt') {
      const bytes = Buffer.concat(
        enc([
          update('Hel'),
          update('lo'),
          {
            type: 'update',
            notification: { sessionId: 's1', update: { sessionUpdate: 'tool_call', toolCallId: 't1', title: 'list', status: 'pending' } },
          },
          {
            type: 'update',
            notification: { sessionId: 's1', update: { sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'completed' } },
          },
          { type: 'stop', stopReason: 'end_turn' },
        ]),
      );
      // Split mid-line: lines must be reassembled across stream chunks
      return [bytes.subarray(0, 37), bytes.subarray(37, 90), bytes.subarray(90)];
    }
    return enc([{ type: 'ok' }]);
  });
  const r = new AgentCoreRunner(agent, {
    runtimeArn: ARN,
    qualifier: 'live',
    chatId: 'chat-1',
    decide: async () => ({ outcome: { outcome: 'cancelled' } }),
    client: client as any,
    apiUrl: 'https://studio.internal.example',
  });
  await r.start();
  const { session, token } = await r.newSession({ userId: 'u1', projectId: 'p1', chatId: 'chat-1' });
  assert.equal(session.sessionId, 's1');
  assert.equal(r.init?.agentInfo?.name, 'claude-agent');
  const start = client.calls[0];
  assert.equal(start.input.agentRuntimeArn, ARN);
  assert.equal(start.input.qualifier, 'live');
  assert.equal(start.input.runtimeSessionId, runtimeSessionIdOf('chat-1'));
  assert.equal(start.body.mcp.api, 'https://studio.internal.example');
  assert.equal(start.body.mcp.token, token);
  assert.deepEqual(await scopeFromToolToken(token), { userId: 'u1', projectId: 'p1', chatId: 'chat-1' });

  let text = '';
  const tools: any[] = [];
  const stop = await runTurn(session, 'hi', { text: (c) => (text += c), tool: (u) => tools.push(u) }, 5000);
  assert.equal(stop, 'end_turn');
  assert.equal(text, 'Hello');
  assert.deepEqual(
    tools.map((t) => [t.id, t.status]),
    [
      ['t1', 'pending'],
      ['t1', 'completed'],
    ],
  );
  assert.equal(client.calls[1].body.prompt, 'hi');
  assert.ok(client.calls.every((c) => c.input.runtimeSessionId === runtimeSessionIdOf('chat-1')));
});

test('a permission request in the stream goes to the studio decider; the answer is sent on the same session', async () => {
  let answered!: (b: any) => void;
  const answer = new Promise<any>((r) => (answered = r));
  const request = {
    sessionId: 's1',
    toolCall: { toolCallId: 't2', title: 'mcp__kiloframe__create_image' },
    options: [
      { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
      { optionId: 'no', name: 'Reject', kind: 'reject_once' },
    ],
  };
  const client = fakeClient((b) => {
    if (b.type === 'start') return enc([{ type: 'started', sessionId: 's1' }]);
    if (b.type === 'permission') {
      answered(b);
      return enc([{ type: 'ok' }]);
    }
    return (async function* () {
      yield* enc([{ type: 'permission', requestId: 'perm-1', request }]);
      const a = await answer;
      yield* enc([update(`got ${a.response.outcome.optionId}`), { type: 'stop', stopReason: 'end_turn' }]);
    })();
  });
  const asked: any[] = [];
  const r = new AgentCoreRunner(agent, {
    runtimeArn: ARN,
    chatId: 'chat-2',
    client: client as any,
    decide: async (req) => {
      asked.push(req);
      return pickOption(req, ['allow_once']);
    },
  });
  const { session, token } = await r.newSession();
  assert.equal(token, undefined);
  assert.equal(client.calls[0].body.mcp, undefined);
  let text = '';
  assert.equal(await runTurn(session, 'make a cat', { text: (c) => (text += c) }, 5000), 'end_turn');
  assert.equal(asked.length, 1);
  assert.equal(asked[0].toolCall.title, 'mcp__kiloframe__create_image');
  const sent = client.calls.find((c) => c.body.type === 'permission')!;
  assert.deepEqual(sent.body, { type: 'permission', requestId: 'perm-1', response: { outcome: { outcome: 'selected', optionId: 'yes' } } });
  assert.equal(sent.input.runtimeSessionId, runtimeSessionIdOf('chat-2'));
  assert.equal(text, 'got yes');
});

test('cancel sends a cancel request; the open turn ends with "cancelled"; kill closes the session', async () => {
  let cancelled!: () => void;
  const cancel = new Promise<void>((r) => (cancelled = r));
  const client = fakeClient((b) => {
    if (b.type === 'start') return enc([{ type: 'started', sessionId: 's1' }]);
    if (b.type === 'cancel') {
      cancelled();
      return enc([{ type: 'ok' }]);
    }
    if (b.type === 'close') return enc([{ type: 'ok', synced: false }]);
    return (async function* () {
      yield* enc([update('working')]);
      await cancel;
      yield* enc([{ type: 'stop', stopReason: 'cancelled' }]);
    })();
  });
  const r = new AgentCoreRunner(agent, {
    runtimeArn: ARN,
    chatId: 'chat-3',
    client: client as any,
    decide: async () => ({ outcome: { outcome: 'cancelled' } }),
  });
  const { session } = await r.newSession();
  const turn = runTurn(session, 'long job', { text: () => void r.cancel(session.sessionId) }, 5000);
  assert.equal(await turn, 'cancelled');
  assert.ok(client.calls.some((c) => c.body.type === 'cancel'));
  r.kill();
  assert.equal(r.closed, true);
  await new Promise((res) => setImmediate(res));
  assert.equal(client.calls.at(-1)!.body.type, 'close');
  await assert.rejects(() => session.prompt('after kill'), /agent closed/);
});

test('an agent that died in the container: the turn fails with its reason and the runner is closed', async () => {
  const client = fakeClient((b) =>
    b.type === 'start'
      ? enc([{ type: 'started', sessionId: 's1' }])
      : enc([update('partial'), { type: 'error', message: 'agent exited (code 3)', exited: true, stderr: 'Error: not logged in' }]),
  );
  const r = new AgentCoreRunner(agent, {
    runtimeArn: ARN,
    chatId: 'chat-4',
    client: client as any,
    decide: async () => ({ outcome: { outcome: 'cancelled' } }),
  });
  const { session } = await r.newSession();
  let text = '';
  await assert.rejects(() => runTurn(session, 'x', { text: (c) => (text += c) }, 5000), /agent exited \(code 3\)/);
  assert.equal(text, 'partial');
  assert.equal(r.closed, true);
  assert.deepEqual(r.stderr, ['Error: not logged in']);
});

test('start failure is reported', async () => {
  const client = fakeClient(() => enc([{ type: 'error', message: 'failed to start agent "claude-agent-acp": ENOENT', exited: true }]));
  const r = new AgentCoreRunner(agent, {
    runtimeArn: ARN,
    chatId: 'chat-5',
    client: client as any,
    decide: async () => ({ outcome: { outcome: 'cancelled' } }),
  });
  await assert.rejects(() => r.newSession(), /ENOENT/);
});

test('runner choice: AgentCore only with KILOFRAME_MODE=cloud and a runtime ARN', () => {
  const o = { agent, cwd: TEST_DATA, chatId: 'c', decide: async () => ({ outcome: { outcome: 'cancelled' as const } }) };
  assert.ok(createAgentRunner(o, {}) instanceof AgentProcess);
  assert.ok(createAgentRunner(o, { KILOFRAME_AGENTCORE_RUNTIME_ARN: ARN }) instanceof AgentProcess);
  assert.ok(createAgentRunner(o, { KILOFRAME_MODE: 'cloud' }) instanceof AgentProcess);
  const cloud = createAgentRunner(o, {
    KILOFRAME_MODE: 'cloud',
    KILOFRAME_AGENTCORE_RUNTIME_ARN: ARN,
    KILOFRAME_AGENTCORE_QUALIFIER: 'live',
  });
  assert.ok(cloud instanceof AgentCoreRunner);
  assert.equal((cloud as InstanceType<typeof AgentCoreRunner>).runtimeSessionId, runtimeSessionIdOf('c'));
});
