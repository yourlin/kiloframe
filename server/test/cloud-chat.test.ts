/**
 * Cloud chats: the API only stores the message and a queued turn and invokes the chat worker asynchronously; the turn
 * runs in the worker (acp/chat-turn.ts) and everything another instance needs (the turn, its dialogs and answers, the
 * approved budget, a cancel) is in the repository. A fake Lambda client runs the worker in this process, a fake
 * AgentCore runner plays the agent, the repository is DynamoRepo on the in-memory fake DynamoDB. No AWS is called.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import type * as acp from '@agentclientprotocol/sdk';
import type { InvokeCommand } from '@aws-sdk/client-lambda';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-cloudchat-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
Object.assign(process.env, {
  KILOFRAME_MODE: 'cloud',
  KILOFRAME_TABLE: 'test-table', // the repository and the token store below use the fake instead
  KILOFRAME_CHAT_FUNCTION: 'test-chat-worker',
  // Browsers would poll; here events go to in-process subscribers only (no event table is written)
  KILOFRAME_EVENT_TRANSPORT: 'sse',
  // Cloud mode signs in through Cognito and needs its settings to register the routes (never called here)
  KILOFRAME_COGNITO_CLIENT_SECRET_ARN: 'arn:aws:secretsmanager:xx-test-1:000000000000:secret:test',
  KILOFRAME_COGNITO_USER_POOL_ID: 'xx-test-1_test',
  KILOFRAME_COGNITO_CLIENT_ID: 'test-client',
  KILOFRAME_COGNITO_DOMAIN: 'https://test.auth.example',
  KILOFRAME_COGNITO_REDIRECT_URI: 'https://studio.example/api/auth/callback',
  KILOFRAME_COGNITO_LOGOUT_URI: 'https://studio.example/',
});
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));

const { FakeDynamo } = await import('./fake-dynamo.ts');
const { DynamoRepo, MemorySpillStore } = await import('../src/repo/dynamo.ts');
const { setRepo, repo, now } = await import('../src/repo/index.ts');
const db = new FakeDynamo();
setRepo(new DynamoRepo({ table: 'kf', client: db as any, spill: new MemorySpillStore() }));
const { setTokenStore, MemoryTokenStore } = await import('../src/acp/tokens.ts');
setTokenStore(new MemoryTokenStore());
const { loadSettings, updateSettings } = await import('../src/settings.ts');
const { createSession } = await import('../src/auth.ts');
const { registerRoutes } = await import('../src/routes.ts');
const { subscribe } = await import('../src/events.ts');
const { setChatLambda, requestBudget, requireCostApproval, chatStatus } = await import('../src/acp/chat.ts');
const { RepoGate, setRepoGate } = await import('../src/acp/chat-gate.ts');
const { runChatTurn, setCloudRunner, timeoutText } = await import('../src/acp/chat-turn.ts');
type TurnSession = import('../src/acp/runner.ts').TurnSession;
type PermissionDecider = import('../src/acp/manager.ts').PermissionDecider;

await repo.users.create({
  id: 'u1',
  username: 'u1',
  display_name: null,
  password_hash: 'x',
  role: 'user',
  must_change_password: 0,
  disabled: 0,
  created_at: now(),
  updated_at: now(),
});
await repo.projects.create({
  id: 'p1',
  owner_id: 'u1',
  name: 'P',
  description: '',
  cover_color: null,
  created_at: now(),
  updated_at: now(),
});
await loadSettings();
await updateSettings({ autoApproveStudioTools: false } as any);
// Priced instances, so estimates and grant charges are not zero
await updateSettings({ modules: { image: { instanceType: 'ml.g5.xlarge' }, video: { instanceType: 'ml.g5.xlarge' } } } as any);
setRepoGate(new RepoGate({ pollMs: 10 }));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(f: () => Promise<T> | T, what: string, ms = 5000): Promise<NonNullable<T>> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v) return v as NonNullable<T>;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(10);
  }
}

// ---- the fake agent: each test sets `script`, which drives one prompt turn ----
interface Ctl {
  text(t: string): void;
  ask(req: acp.RequestPermissionRequest): Promise<acp.RequestPermissionResponse>;
  cancelled(): boolean;
}
let script: (c: Ctl, prompt: string) => Promise<acp.StopReason> = async (c) => {
  c.text('hello');
  return 'end_turn';
};
const prompts: string[] = [];
const runners: FakeRunner[] = [];

class FakeSession implements TurnSession {
  private items: acp.ActiveSessionMessage[] = [];
  private waiters: ((m: acp.ActiveSessionMessage) => void)[] = [];
  constructor(
    readonly sessionId: string,
    private readonly runner: FakeRunner,
  ) {}
  private push(m: acp.ActiveSessionMessage) {
    const w = this.waiters.shift();
    if (w) w(m);
    else this.items.push(m);
  }
  nextUpdate() {
    const m = this.items.shift();
    return m ? Promise.resolve(m) : new Promise<acp.ActiveSessionMessage>((r) => this.waiters.push(r));
  }
  async prompt(text: string) {
    prompts.push(text);
    const r = this.runner;
    const stopReason = await script(
      {
        text: (t) =>
          this.push({
            kind: 'session_update',
            update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t } },
          } as acp.ActiveSessionMessage),
        ask: (req) => r.decide(req),
        cancelled: () => r.cancels > 0,
      },
      text,
    );
    this.push({ kind: 'stop', stopReason, response: { stopReason } } as acp.ActiveSessionMessage);
    return { stopReason };
  }
}

class FakeRunner {
  agent = { id: 'claude', name: 'Claude Code', command: 'x', args: [], env: {}, enabled: true } as any;
  init = { protocolVersion: 1, agentInfo: { name: 'fake-claude', version: '1' } } as acp.InitializeResponse;
  stderr: string[] = [];
  closed = false;
  cancels = 0;
  started = 0;
  closes = 0;
  constructor(readonly decide: PermissionDecider) {
    runners.push(this);
  }
  async start() {
    return this;
  }
  async newSession() {
    this.started++;
    return { session: new FakeSession(`acp-${runners.length}`, this) };
  }
  attach(sessionId: string) {
    return new FakeSession(sessionId, this);
  }
  async cancel() {
    this.cancels++;
  }
  async close() {
    this.closes++;
  }
  detach() {}
  kill() {}
}
setCloudRunner((_chat, decide) => new FakeRunner(decide) as any);

// ---- the fake Lambda: an Event invocation starts the worker in this process and returns 202 at once ----
const invocations: { FunctionName?: string; InvocationType?: string; event: { chatId: string; turnId: string } }[] = [];
const workers: Promise<unknown>[] = [];
let deadlineIn = 15 * 60_000;
setChatLambda({
  async send(cmd: InvokeCommand) {
    const event = JSON.parse(Buffer.from(cmd.input.Payload as Uint8Array).toString());
    invocations.push({ FunctionName: cmd.input.FunctionName, InvocationType: cmd.input.InvocationType, event });
    // The worker has its own gate object: nothing is shared with the API's but the repository
    workers.push(
      runChatTurn(
        event,
        { deadlineMs: Date.now() + deadlineIn },
        { pollMs: 10, graceMs: 200, draftSaveMs: 0, gate: new RepoGate({ pollMs: 10 }) },
      ),
    );
    return { StatusCode: 202 };
  },
});

// Two API instances: the same routes, nothing in common but the repository
const apiA = Fastify();
const apiB = Fastify();
for (const a of [apiA, apiB]) {
  await a.register(cookie);
  await registerRoutes(a);
}
test.after(async () => {
  await apiA.close();
  await apiB.close();
});
const headers = { cookie: `kf_sid=${await createSession('u1')}` };
const post = (app: typeof apiA, url: string, payload: unknown = {}) =>
  app.inject({ method: 'POST', url, headers, payload: payload as any });
const get = async (app: typeof apiA, url: string) => (await app.inject({ method: 'GET', url, headers })).json();

async function newChat() {
  const r = await post(apiA, '/api/projects/p1/chats', {});
  return r.json().chat.id as string;
}
const lastWorker = () => workers.at(-1)!;
const assistant = async (chatId: string) =>
  (await repo.messages.list(chatId, { roles: ['assistant'] })).map((m) => ({ content: m.content, meta: JSON.parse(m.meta_json) }));
/** A gate that blocks the script until the test opens it */
function latch() {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { open, wait: () => p };
}

test('sending returns at once: the message and a queued turn are stored and the worker is invoked asynchronously', async () => {
  const c = await newChat();
  const hold = latch();
  script = async (ctl) => {
    ctl.text('working');
    await hold.wait();
    ctl.text(' done');
    return 'end_turn';
  };
  const events: { type: string; data: any }[] = [];
  const off = subscribe((e) => events.push(e as any));
  const before = invocations.length;
  const r = await post(apiA, `/api/chats/${c}/messages`, { text: 'make a song', lang: 'en' });
  assert.equal(r.statusCode, 200);
  const turnId = r.json().turnId;
  assert.ok(turnId);
  assert.equal(invocations.length, before + 1);
  assert.deepEqual(invocations.at(-1), { FunctionName: 'test-chat-worker', InvocationType: 'Event', event: { chatId: c, turnId } });
  const users = await repo.messages.list(c, { roles: ['user'] });
  assert.deepEqual(
    users.map((m) => m.content),
    ['make a song'],
  );
  // The turn is busy (from the turn row) while the agent works; the streamed reply is in events and in the turn row
  await until(async () => (await repo.chatTurns.get(c))?.status === 'running', 'running');
  const st = (await get(apiB, `/api/chats/${c}/messages`)).status;
  assert.equal(st.busy, true);
  assert.equal(st.turn.status, 'running');
  await until(
    () => events.some((e) => e.type === 'chat.message' && e.data.role === 'assistant' && e.data.content === 'working'),
    'draft event',
  );
  const draft = await until(async () => (await get(apiB, `/api/chats/${c}/messages`)).status.draft, 'draft in status');
  assert.equal(draft.content, 'working');
  assert.equal(draft.meta.streaming, true);
  hold.open();
  assert.deepEqual(await lastWorker(), { status: 'done' });
  off();
  assert.deepEqual(
    (await assistant(c)).map((m) => [m.content, m.meta.streaming]),
    [['working done', false]],
  );
  const after = (await get(apiA, `/api/chats/${c}/messages`)).status;
  assert.equal(after.busy, false);
  assert.equal(after.turn.status, 'done');
  assert.equal(after.agent, 'Claude Code');
  assert.ok(events.some((e) => e.type === 'chat.status' && e.data.phase === 'idle'));
  // The first turn of an agent carries the studio instructions; the next one goes to the same agent session, without them
  assert.match(prompts.at(-1)!, /studio-instructions/);
  const startedBefore = runners.reduce((n, x) => n + x.started, 0);
  script = async (ctl) => {
    ctl.text('again');
    return 'end_turn';
  };
  assert.equal((await post(apiB, `/api/chats/${c}/messages`, { text: 'one more', lang: 'en' })).statusCode, 200);
  await lastWorker();
  assert.doesNotMatch(prompts.at(-1)!, /studio-instructions/);
  assert.equal(
    runners.reduce((n, x) => n + x.started, 0),
    startedBefore,
    'no new agent',
  );
});

test('two sends at once: one turn; the other gets 409 busy', async () => {
  const c = await newChat();
  const hold = latch();
  script = async () => {
    await hold.wait();
    return 'end_turn';
  };
  const before = invocations.length;
  const [a, b] = await Promise.all([
    post(apiA, `/api/chats/${c}/messages`, { text: 'one', lang: 'en' }),
    post(apiB, `/api/chats/${c}/messages`, { text: 'two', lang: 'en' }),
  ]);
  assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 409]);
  assert.equal(invocations.length, before + 1);
  assert.equal((await repo.messages.list(c, { roles: ['user'] })).length, 1, 'the refused message is not stored');
  hold.open();
  await lastWorker();
  // A duplicate delivery of the same event does nothing
  assert.deepEqual(await runChatTurn(invocations.at(-1)!.event, { deadlineMs: Date.now() + 60_000 }), { skipped: 'not queued' });
});

test('a permission request waits in the repository; answered on another instance, the turn goes on', async () => {
  const c = await newChat();
  await post(apiA, `/api/chats/${c}/messages`, { text: 'x', lang: 'en' }); // a first turn starts the agent
  await lastWorker();
  let outcome: acp.RequestPermissionResponse | undefined;
  script = async (ctl) => {
    ctl.text('asking');
    outcome = await ctl.ask({
      sessionId: 's',
      toolCall: { toolCallId: 't1', title: 'mcp__kiloframe__create_image', rawInput: { prompt: 'cat', num_images: 1 } },
      options: [
        { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
        { optionId: 'no', name: 'Reject', kind: 'reject_once' },
      ],
    } as any);
    ctl.text(' after');
    return 'end_turn';
  };
  const events: { type: string; data: any }[] = [];
  const off = subscribe((e) => events.push(e as any));
  await post(apiA, `/api/chats/${c}/messages`, { text: 'draw a cat', lang: 'en' });
  // The dialog: a turn status, an event, and in the status a reloaded page reads on any instance
  await until(async () => (await repo.chatTurns.get(c))?.status === 'waiting_approval', 'waiting_approval');
  const ev = await until(() => events.find((e) => e.type === 'chat.permission'), 'permission event');
  off();
  const pending = (await get(apiB, `/api/chats/${c}/messages`)).status.pending;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].requestId, ev.data.requestId);
  assert.equal(pending[0].manual, true, 'a costly tool always asks');
  assert.ok(pending[0].estimate, 'with its cost estimate');
  // Answered through the other instance
  const ans = await post(apiB, `/api/chats/${c}/permission`, { requestId: ev.data.requestId, optionId: 'yes' });
  assert.deepEqual(ans.json(), { ok: true });
  assert.deepEqual(await lastWorker(), { status: 'done' });
  assert.deepEqual(outcome, { outcome: { outcome: 'selected', optionId: 'yes' } });
  assert.equal((await assistant(c)).at(-1)!.content, 'asking after');
  assert.deepEqual((await chatStatus(c)).pending, []);
  // The server-side gate lets the approved tool through once (the agent's tool call reaches another API instance)
  assert.equal(await requireCostApproval(c, 'create_image', { prompt: 'cat' }, { sliceMs: 50 }), true);
  // A second answer to the same dialog is refused
  assert.deepEqual((await post(apiA, `/api/chats/${c}/permission`, { requestId: ev.data.requestId, optionId: 'no' })).json(), {
    ok: false,
  });
});

test('budget: the plan dialog outlives one tool call (resumed by id); the grant is shared and charged in the repository', async () => {
  const c = await newChat();
  const items = [{ tool: 'create_image' as const, label: 'Cover', count: 2 }];
  // One wait slice passes without an answer: "still waiting" with the dialog's id (the route answers 202 { pending })
  const first = (await requestBudget(c, items, 'plan', { sliceMs: 30 })) as { later: string };
  assert.ok(first.later);
  const pending = (await get(apiA, `/api/chats/${c}/messages`)).status.pending;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].plan.items[0].label, 'Cover');
  // The bridge calls again with the id; the user approves on another instance meanwhile
  const resumed = requestBudget(c, items, 'plan', { resume: first.later, sliceMs: 5000 });
  await sleep(30);
  assert.deepEqual((await post(apiB, `/api/chats/${c}/permission`, { requestId: first.later, optionId: 'allow' })).json(), { ok: true });
  const out = (await resumed) as Record<string, any>;
  assert.equal(out.approved, true);
  assert.ok(out.limitUsd > 0);
  const g = (await repo.chatGrants.get(c))!;
  assert.ok(g.limit_usd > 0 && g.spent_usd === 0);
  // Inside the grant: no dialog, the spend is recorded
  assert.equal(await requireCostApproval(c, 'create_image', { num_images: 1 }, { sliceMs: 30 }), true);
  assert.ok((await repo.chatGrants.get(c))!.spent_usd > 0);
  assert.ok((await get(apiB, `/api/chats/${c}/messages`)).status.grant.remainingUsd >= 0);
  // A paid call the grant does not cover asks again: the route waits, then answers 403 when the user rejects
  const ask = requireCostApproval(c, 'create_video', {}, { sliceMs: 5000 });
  const p = await until(async () => (await chatStatus(c)).pending[0], 'video dialog');
  await post(apiA, `/api/chats/${c}/permission`, { requestId: p.requestId, optionId: 'reject' });
  assert.equal(await ask, false);
});

test('cancel: written on one instance, the worker stops the agent and ends the turn', async () => {
  const c = await newChat();
  script = async (ctl) => {
    ctl.text('long job');
    await until(() => ctl.cancelled(), 'cancel reaches the agent');
    return 'cancelled';
  };
  await post(apiA, `/api/chats/${c}/messages`, { text: 'go', lang: 'en' });
  await until(async () => (await repo.chatTurns.get(c))?.status === 'running', 'running');
  assert.deepEqual((await post(apiB, `/api/chats/${c}/cancel`)).json(), { ok: true });
  assert.deepEqual(await lastWorker(), { status: 'cancelled' });
  assert.equal((await repo.chatTurns.get(c))!.status, 'cancelled');
  assert.ok(runners.at(-1)!.cancels > 0);
  assert.equal((await get(apiA, `/api/chats/${c}/messages`)).status.busy, false);
  assert.deepEqual((await post(apiB, `/api/chats/${c}/cancel`)).json(), { ok: false }, 'nothing to cancel');
  // A dialog open when the turn ends is closed with it
  script = async (ctl) => {
    await ctl.ask({
      sessionId: 's',
      toolCall: { toolCallId: 't', title: 'Bash', rawInput: {} },
      options: [{ optionId: 'y', name: 'Allow', kind: 'allow_once' }],
    } as any);
    return 'end_turn';
  };
  await post(apiA, `/api/chats/${c}/messages`, { text: 'again', lang: 'en' });
  await until(async () => (await chatStatus(c)).pending.length === 1, 'dialog');
  await post(apiA, `/api/chats/${c}/cancel`);
  await lastWorker();
  assert.deepEqual(await repo.chatApprovals.list(c), []);
});

test('the 15-minute limit: near the deadline the turn is stopped and marked timeout, with a message saying so', async () => {
  const c = await newChat();
  script = async (ctl) => {
    ctl.text('partial');
    await until(() => ctl.cancelled(), 'stop', 10_000);
    return 'cancelled';
  };
  deadlineIn = 60_000 + 300; // the worker keeps a 60 s margin: it stops after about 300 ms
  try {
    await post(apiA, `/api/chats/${c}/messages`, { text: 'a very long film', lang: 'zh' });
    assert.deepEqual(await lastWorker(), { status: 'timeout' });
  } finally {
    deadlineIn = 15 * 60_000;
  }
  const t = (await repo.chatTurns.get(c))!;
  assert.equal(t.status, 'timeout');
  assert.equal(t.error, timeoutText('zh'));
  const reply = (await assistant(c)).at(-1)!;
  assert.equal(reply.content, 'partial', 'what was done so far stays');
  assert.equal(reply.meta.error, timeoutText('zh'));
  assert.match(reply.meta.error, /15 分钟/);
});

test('a worker that died leaves no stuck chat: past its deadline the turn no longer counts as busy', async () => {
  const c = await newChat();
  const at = now();
  await repo.chatTurns.claim(
    {
      chat_id: c,
      id: 'dead',
      status: 'running',
      message_id: 'm',
      message_at: at,
      lang: 'en',
      cancel_requested: 0,
      draft_json: null,
      error: null,
      created_at: at - 20 * 60_000,
      updated_at: at - 20 * 60_000,
      deadline_at: at - 1,
    },
    at,
  );
  assert.equal((await chatStatus(c)).busy, false);
  script = async (ctl) => {
    ctl.text('ok');
    return 'end_turn';
  };
  assert.equal((await post(apiA, `/api/chats/${c}/messages`, { text: 'hi', lang: 'en' })).statusCode, 200);
  assert.deepEqual(await lastWorker(), { status: 'done' });
});

test('an agent the container no longer has is started again, with the conversation so far', async () => {
  const c = await newChat();
  script = async (ctl) => {
    ctl.text('first');
    return 'end_turn';
  };
  await post(apiA, `/api/chats/${c}/messages`, { text: 'remember: blue', lang: 'en' });
  await lastWorker();
  // The microVM idled out: the next prompt to the old session fails before any update
  let failOnce = true;
  script = async (ctl, prompt) => {
    if (failOnce) {
      failOnce = false;
      runners.at(-1)!.closed = true;
      throw new Error('agent not started');
    }
    assert.match(prompt, /previous-conversation[\s\S]*remember: blue/);
    ctl.text('second');
    return 'end_turn';
  };
  await post(apiA, `/api/chats/${c}/messages`, { text: 'which color?', lang: 'en' });
  assert.deepEqual(await lastWorker(), { status: 'done' });
  assert.equal((await assistant(c)).at(-1)!.content, 'second');
  // Reset closes the agent in the container and forgets the session
  await post(apiB, `/api/chats/${c}/reset`);
  assert.equal((await repo.chatTurns.get(c))!.session_id, null);
  assert.ok(runners.at(-1)!.closes > 0);
});
