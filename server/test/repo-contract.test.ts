/**
 * Repository contract: the same cases against SqliteRepo (this machine) and DynamoRepo (cloud) on an in-memory fake
 * DynamoDB (fake-dynamo.ts), so both keep the behaviour the routes rely on: ordering, filters, cascading deletes, and
 * the atomic steps (claiming a queued task, status changes from an expected status, costs, the first project, the
 * budget alert, the last admin). KILOFRAME_DYNAMODB_ENDPOINT=http://... runs the DynamoRepo cases against DynamoDB
 * Local as well (table KILOFRAME_TABLE, made beforehand).
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-repo-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { SqliteRepo } = await import('../src/repo/sqlite.ts');
const { DynamoRepo, MemorySpillStore } = await import('../src/repo/dynamo.ts');
const { FakeDynamo } = await import('./fake-dynamo.ts');
type Repo = import('../src/repo/repo.ts').Repo;
type NodeRunState = import('@kiloframe/shared').NodeRunState;

let n = 0;
/** Unique ids per case: the SQLite cases share one database file */
const id = (p: string) => `${p}-${++n}`;
const T0 = 1_700_000_000_000;

async function seedUser(r: Repo, o: { role?: 'admin' | 'user'; name?: string; at?: number } = {}) {
  const uid = id('u');
  assert.equal(
    await r.users.create({
      id: uid,
      username: o.name ?? uid,
      display_name: null,
      password_hash: 'x',
      role: o.role ?? 'user',
      must_change_password: 0,
      disabled: 0,
      created_at: o.at ?? T0 + n,
      updated_at: o.at ?? T0 + n,
    }),
    true,
  );
  return uid;
}
async function seedProject(r: Repo, owner: string, at = T0 + n) {
  const pid = id('p');
  await r.projects.create({
    id: pid,
    owner_id: owner,
    name: `P ${pid}`,
    description: '',
    cover_color: null,
    created_at: at,
    updated_at: at,
  });
  return pid;
}
async function seedTask(
  r: Repo,
  pid: string,
  o: {
    at?: number;
    status?: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
    workflow?: string | null;
    chat?: string | null;
    module?: string;
  } = {},
) {
  const tid = id('t');
  await r.tasks.create({
    id: tid,
    project_id: pid,
    workflow_id: o.workflow ?? null,
    chat_id: o.chat ?? null,
    batch_id: null,
    title: `Task ${tid}`,
    source: 'test',
    module: o.module ?? 'image',
    status: o.status ?? 'queued',
    progress: 0,
    graph_json: '{"nodes":[],"edges":[]}',
    node_states_json: '{}',
    provider: '{}',
    created_by: null,
    created_at: o.at ?? T0 + n,
  });
  return tid;
}
async function seedAsset(
  r: Repo,
  pid: string,
  o: { task?: string | null; kind?: string; name?: string; at?: number; file?: string | null } = {},
) {
  const aid = id('a');
  await r.assets.create({
    id: aid,
    project_id: pid,
    task_id: o.task ?? null,
    node_id: null,
    kind: o.kind ?? 'image',
    name: o.name ?? aid,
    file_path: o.file === undefined ? `/x/${aid}.png` : o.file,
    mime: 'image/png',
    size: 1,
    text_content: null,
    meta_json: '{}',
    favorite: 0,
    created_at: o.at ?? T0 + n,
  });
  return aid;
}
async function seedChat(r: Repo, pid: string, user: string, o: { workflow?: string | null; at?: number } = {}) {
  const cid = id('c');
  await r.chats.create({
    id: cid,
    project_id: pid,
    user_id: user,
    workflow_id: o.workflow ?? null,
    title: 'Chat',
    agent_id: null,
    created_at: o.at ?? T0 + n,
    updated_at: o.at ?? T0 + n,
  });
  return cid;
}
async function seedWorkflow(r: Repo, pid: string, at = T0 + n) {
  const wid = id('w');
  await r.workflows.create({
    id: wid,
    project_id: pid,
    name: 'W',
    description: '',
    graph_json: '{"nodes":[],"edges":[]}',
    cover_url: null,
    created_by: null,
    created_at: at,
    updated_at: at,
  });
  return wid;
}
const msg = (chat: string, role: string, at: number) => ({
  id: id('m'),
  chat_id: chat,
  role,
  content: `${role}@${at}`,
  meta_json: '{}',
  created_at: at,
});

function contract(name: string, make: () => Promise<Repo>) {
  let r: Repo;
  test.before(async () => {
    r = await make();
    await r.init();
  });

  test(`${name}: users: unique names (case-insensitive), order, updates`, async () => {
    const a = await seedUser(r, { name: id('Alice'), at: T0 + 1 });
    const alice = (await r.users.get(a))!;
    assert.equal(
      await r.users.create({ ...alice, id: id('u'), username: alice.username.toUpperCase() }),
      false,
      'the name in other case is taken',
    );
    assert.equal((await r.users.byUsername(alice.username.toLowerCase()))?.id, a);
    await r.users.update(a, { display_name: 'Al', prefs_json: '{"language":"zh"}' });
    assert.equal((await r.users.get(a))!.display_name, 'Al');
    const list = await r.users.list();
    const i = list.findIndex((u) => u.id === a);
    assert.ok(i >= 0 && list.slice(i + 1).every((u) => u.created_at >= alice.created_at), 'oldest first');
    assert.equal(await r.users.count(), list.length);
  });

  test(`${name}: users: the last active admin cannot be demoted or disabled, also by two at once`, async () => {
    // Make this the only active admins: demote earlier ones
    for (const u of await r.users.list()) if (u.role === 'admin') await r.users.setRoleDisabled(u.id, { disabled: 1 });
    const a = await seedUser(r, { role: 'admin' });
    const b = await seedUser(r, { role: 'admin' });
    const results = await Promise.all([r.users.setRoleDisabled(a, { role: 'user' }), r.users.setRoleDisabled(b, { role: 'user' })]);
    assert.deepEqual([...results].sort(), ['last_admin', 'ok']);
    const admins = (await r.users.list()).filter((u) => u.role === 'admin' && !u.disabled);
    assert.equal(admins.length, 1);
    assert.equal(await r.users.setRoleDisabled(admins[0].id, { disabled: 1 }), 'last_admin');
    assert.equal(await r.users.setRoleDisabled(admins[0].id, { role: 'admin', disabled: 0 }), 'ok', 'not a demotion');
    assert.equal(await r.users.setRoleDisabled('nobody', { role: 'user' }), 'not_found');
  });

  test(`${name}: users: setRole needs no other admin (roles owned by an identity provider)`, async () => {
    for (const u of await r.users.list()) if (u.role === 'admin') await r.users.setRoleDisabled(u.id, { disabled: 1 });
    const a = await seedUser(r, { role: 'admin' });
    await r.users.setRole(a, 'user');
    assert.equal((await r.users.get(a))!.role, 'user', 'the last admin is demoted');
    await r.users.setRole(a, 'admin');
    assert.equal((await r.users.get(a))!.role, 'admin');
    await r.users.setRole('nobody', 'admin');
    assert.equal(await r.users.get('nobody'), undefined, 'a missing user is not created');
  });

  test(`${name}: sessions`, async () => {
    const u = await seedUser(r);
    for (const h of ['h1', 'h2', 'h3'].map((x) => `${x}-${u}`))
      await r.sessions.create({ token_hash: h, user_id: u, created_at: T0, expires_at: T0 + 1000, user_agent: null });
    assert.equal((await r.sessions.withUser(`h1-${u}`))?.id, u);
    assert.equal((await r.sessions.withUser(`h1-${u}`))?.expires_at, T0 + 1000);
    await r.sessions.deleteForUser(u, `h2-${u}`);
    assert.equal(await r.sessions.withUser(`h1-${u}`), undefined);
    assert.ok(await r.sessions.withUser(`h2-${u}`), 'the excepted session stays');
    await r.sessions.delete(`h2-${u}`);
    assert.equal(await r.sessions.withUser(`h2-${u}`), undefined);
  });

  test(`${name}: settings`, async () => {
    const k = id('key');
    await r.settings.put(k, '1', T0);
    await r.settings.put(k, '2', T0 + 1);
    assert.equal(await r.settings.get(k), '2');
    assert.equal((await r.settings.list()).filter((s) => s.key === k).length, 1);
    assert.equal(await r.settings.get(id('none')), undefined);
  });

  test(`${name}: projects: newest change first, the first project only once, budget alert once, spend follows costs`, async () => {
    const u = await seedUser(r);
    const made = await Promise.all(
      [1, 2, 3].map((i) =>
        r.projects.createFirst({
          id: `${u}-first-${i}`,
          owner_id: u,
          name: 'First',
          description: '',
          cover_color: null,
          created_at: T0,
          updated_at: T0,
        }),
      ),
    );
    assert.equal(made.filter(Boolean).length, 1, 'two first requests at once make one project');
    const p1 = (await r.projects.listByOwner(u))[0].id;
    const p2 = await seedProject(r, u, T0 + 5);
    await r.projects.update(p1, { updated_at: T0 + 10, name: 'Renamed' });
    assert.deepEqual(
      (await r.projects.listByOwner(u)).map((p) => p.id),
      [p1, p2],
    );
    assert.equal((await r.projects.get(p1))!.name, 'Renamed');
    assert.ok((await r.projects.listAll()).some((p) => p.id === p2));

    await r.projects.setBudget(p1, 1);
    const claims = await Promise.all([r.projects.claimBudgetAlert(p1), r.projects.claimBudgetAlert(p1)]);
    assert.deepEqual([...claims].sort(), [false, true]);
    await r.projects.setBudget(p1, 2);
    assert.equal((await r.projects.get(p1))!.budget_alerted, 0, 'a new budget re-arms the alert');

    const t1 = await seedTask(r, p1, { status: 'succeeded' });
    const t2 = await seedTask(r, p1, { status: 'succeeded' });
    await Promise.all(Array.from({ length: 10 }, () => r.tasks.addCost(t1, 0.25)));
    assert.equal(await r.tasks.addCost(t2, 1), p1);
    assert.equal((await r.tasks.get(t1))!.cost_usd, 2.5, 'no cost lost to a concurrent add');
    assert.equal(await r.projects.spentUsd(p1), 3.5);
    await r.tasks.delete(t2);
    assert.equal(await r.projects.spentUsd(p1), 2.5, 'a deleted task leaves the total');
    assert.equal(await r.tasks.addCost('nope', 1), undefined);
    const a = await seedAsset(r, p1, { kind: 'image' });
    await seedAsset(r, p1, { kind: 'text' });
    await seedWorkflow(r, p1);
    assert.deepEqual({ ...(await r.projects.stats(p1)) }, { tasks: 1, assets: 1, workflows: 1 });
    void a;
  });

  test(`${name}: tasks: the oldest queued is claimed once, statuses change only from the expected one`, async () => {
    // Earlier queued tasks of other cases must not get in the way
    while (await r.tasks.claimNextQueued(T0)) continue;
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const late = await seedTask(r, p, { at: T0 + 300 });
    const early = await seedTask(r, p, { at: T0 + 100 });
    const claimed = await Promise.all([r.tasks.claimNextQueued(T0 + 1), r.tasks.claimNextQueued(T0 + 1), r.tasks.claimNextQueued(T0 + 1)]);
    const ids = claimed.filter(Boolean).map((t) => t!.id);
    assert.equal(ids.length, 2, 'each queued task goes to one caller');
    assert.deepEqual([...ids].sort(), [early, late].sort());
    assert.equal(claimed.find((t) => t?.id === early)?.status, 'running');
    assert.equal((await r.tasks.get(early))!.started_at, T0 + 1);
    assert.deepEqual((await r.tasks.listByStatus('running')).map((t) => t.id).sort(), [early, late].sort());
    assert.equal(await r.tasks.countActiveByModule('image'), 2);

    assert.equal(await r.tasks.transition(early, ['queued'], { status: 'cancelled' }), false, 'not queued any more');
    assert.equal(await r.tasks.transition(early, ['running'], { status: 'failed', error: 'x', finished_at: T0 + 5 }), true);
    const retries = await Promise.all([
      r.tasks.transition(early, ['failed'], { status: 'queued', error: null, started_at: null, prior_run_ms: 4 }),
      r.tasks.transition(early, ['failed'], { status: 'queued', error: null, started_at: null, prior_run_ms: 4 }),
    ]);
    assert.deepEqual([...retries].sort(), [false, true], 'a double retry queues once');
    const again = await r.tasks.claimNextQueued(T0 + 7);
    assert.equal(again?.id, early);
    assert.equal(again?.started_at, T0 + 7);
    assert.equal(again?.prior_run_ms, 4);
    assert.equal(await r.tasks.transition(late, ['running'], { status: 'running' }, { startedAtIfUnset: T0 + 99 }), true);
    assert.equal((await r.tasks.get(late))!.started_at, T0 + 1, 'a set start time stays');
    assert.equal(await r.tasks.deleteIfInactive(late), false, 'running tasks are not deleted');
    await r.tasks.transition(late, ['running'], { status: 'succeeded', finished_at: T0 + 9 });
    await r.tasks.transition(early, ['running'], { status: 'succeeded', finished_at: T0 + 9 });
    assert.equal(await r.tasks.countActiveByModule('image'), 0);
    assert.equal(await r.tasks.claimNextQueued(T0), undefined);
    assert.equal(await r.tasks.deleteIfInactive(late), true);
    assert.equal(await r.tasks.get(late), undefined);
  });

  test(`${name}: tasks: node states from parallel writers are all kept; whileRunning writes stop with the task`, async () => {
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const t = await seedTask(r, p, { status: 'running', module: 'sfn' });
    const nodes = ['a', 'b', 'c', 'd', 'e'];
    await Promise.all(nodes.map((nid) => r.tasks.setNodeState(t, nid, { status: 'running', progress: 0.5 })));
    const both = await Promise.all([
      r.tasks.setNodeState(t, 'a', { status: 'succeeded', outputs: { text: 'A' } }, { whileRunning: true }),
      r.tasks.setNodeState(t, 'b', { status: 'failed', error: 'x' }, { whileRunning: true }),
    ]);
    assert.ok(both.every(Boolean));
    const states = JSON.parse((await r.tasks.get(t))!.node_states_json);
    assert.deepEqual(Object.keys(states).sort(), nodes);
    assert.deepEqual(states.a, { status: 'succeeded', outputs: { text: 'A' } });
    assert.equal(states.b.status, 'failed');
    assert.equal(states.c.status, 'running');
    assert.equal(await r.tasks.transition(t, ['running'], { status: 'cancelled', finished_at: T0 }), true);
    assert.equal(await r.tasks.setNodeState(t, 'c', { status: 'succeeded' }, { whileRunning: true }), undefined, 'the task left running');
    assert.equal((await r.tasks.setNodeState(t, 'c', { status: 'cancelled' }))?.c.status, 'cancelled');
    assert.equal(await r.tasks.setNodeState(id('gone'), 'a', { status: 'pending' }), undefined);
  });

  test(`${name}: node state with onlyIf: of two writers checking the same entry, only one writes`, async () => {
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const t = await seedTask(r, p, { status: 'running', module: 'sfn' });
    await r.tasks.setNodeState(t, 'rv', { status: 'running', review: { status: 'waiting', requestedAt: 1 } });
    const undecided = (cur: NodeRunState | undefined) => cur?.status === 'running' && !cur.reviewDecision;
    const decide = (reviewer: string) =>
      r.tasks.setNodeState(
        t,
        'rv',
        { status: 'running', review: { status: 'waiting', requestedAt: 1 }, reviewDecision: { decision: 'approve', reviewer } },
        { whileRunning: true, onlyIf: undecided },
      );
    const results = await Promise.all([decide('ann'), decide('bob'), decide('cy')]);
    assert.equal(results.filter(Boolean).length, 1, 'exactly one conditional write lands');
    const winner = results.findIndex(Boolean);
    const st = JSON.parse((await r.tasks.get(t))!.node_states_json).rv;
    assert.equal(st.reviewDecision.reviewer, ['ann', 'bob', 'cy'][winner]);
    // A refused check writes nothing; one that holds writes as without it
    assert.equal(await r.tasks.setNodeState(t, 'rv', { status: 'failed' }, { onlyIf: () => false }), undefined);
    assert.equal(JSON.parse((await r.tasks.get(t))!.node_states_json).rv.status, 'running');
    assert.equal(
      (await r.tasks.setNodeState(t, 'rv', { status: 'failed' }, { onlyIf: (c) => c?.status === 'running' }))?.rv.status,
      'failed',
    );
  });

  test(`${name}: task callbacks: the ones waiting since before a time, oldest first, expired ones left out`, async () => {
    // Times well before the other cases' (T0), so their rows are not listed
    const row = (inf: string, at: number, exp = 10_000) => ({
      inference_id: inf,
      task_id: 't',
      node_id: 'n',
      token: `tok-${inf}`,
      created_at: at,
      expires_at: exp,
    });
    const [a, b, c, d] = [id('cbA'), id('cbB'), id('cbC'), id('cbD')];
    await r.taskCallbacks.put(row(b, 2000));
    await r.taskCallbacks.put(row(a, 1000));
    await r.taskCallbacks.put(row(c, 3000));
    await r.taskCallbacks.put(row(d, 1500, 2500)); // expired at 3000
    const listed = await r.taskCallbacks.listCreatedBefore(3000, 3000, 10);
    assert.deepEqual(
      listed.map((x) => x.inference_id),
      [a, b],
    );
    assert.deepEqual({ ...listed[0] }, row(a, 1000));
    assert.deepEqual(
      (await r.taskCallbacks.listCreatedBefore(3000, 3000, 1)).map((x) => x.inference_id),
      [a],
    );
    for (const x of [a, b, c, d]) await r.taskCallbacks.take(x, 0);
    assert.deepEqual(await r.taskCallbacks.listCreatedBefore(3000, 3000, 10), []);
  });

  test(`${name}: cost spans: instance time on one endpoint charged once, concurrent claims included`, async () => {
    const ep = id('ep');
    const at = T0 + 3600_000;
    const s = (x: number) => T0 + x * 1000;
    assert.equal(await r.costSpans.claim(ep, s(0), s(40), at), 40_000);
    assert.equal(await r.costSpans.claim(ep, s(0), s(70), at), 30_000);
    assert.equal(await r.costSpans.claim(ep, s(10), s(20), at), 0);
    assert.equal(await r.costSpans.claim(id('ep'), s(0), s(10), at), 10_000, 'another endpoint');
    // Four steps of one shared wait claiming at the same time: 100 s in all, whoever comes first
    const ep2 = id('ep');
    const got = await Promise.all([40, 70, 90, 100].map((x) => r.costSpans.claim(ep2, s(0), s(x), at)));
    assert.equal(
      got.reduce((a, b) => a + b, 0),
      100_000,
    );
    // Spans that ended more than a day before are forgotten
    assert.equal(await r.costSpans.claim(ep, s(0), s(40), s(40) + 25 * 3600_000), 40_000);
  });

  test(`${name}: task callbacks: one taker per token, replaced by a newer one, expired ones do not count`, async () => {
    const inf = id('inf');
    const row = { inference_id: inf, task_id: 't', node_id: 'n', token: 'tok-1', created_at: T0, expires_at: T0 + 1000 };
    await r.taskCallbacks.put(row);
    await r.taskCallbacks.put({ ...row, token: 'tok-2' });
    const takers = await Promise.all([r.taskCallbacks.take(inf, T0 + 1), r.taskCallbacks.take(inf, T0 + 1)]);
    assert.deepEqual(
      takers.filter(Boolean).map((x) => x!.token),
      ['tok-2'],
    );
    assert.deepEqual({ ...takers.find(Boolean) }, { ...row, token: 'tok-2' });
    await r.taskCallbacks.put(row);
    assert.equal(await r.taskCallbacks.take(inf, T0 + 2000), undefined, 'expired');
    assert.equal(await r.taskCallbacks.take(id('none'), T0), undefined);
  });

  test(`${name}: tasks: lists, filters, workflow moves, logs`, async () => {
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const w = await seedWorkflow(r, p);
    const c = await seedChat(r, p, u, { workflow: w });
    const other = await seedChat(r, p, u);
    const a = await seedTask(r, p, { at: T0 + 1, workflow: w, status: 'succeeded', module: 'video' });
    const b = await seedTask(r, p, { at: T0 + 2, chat: c, status: 'failed' });
    const d = await seedTask(r, p, { at: T0 + 3, chat: other, status: 'succeeded' });
    await r.tasks.addCost(d, 0.5);
    const all = await r.tasks.listForProject(p, { limit: 10 });
    assert.deepEqual(
      all.map((t) => t.id),
      [d, b, a],
      'newest first',
    );
    assert.deepEqual(
      (await r.tasks.listForProject(p, { limit: 2 })).map((t) => t.id),
      [d, b],
    );
    assert.deepEqual(
      (await r.tasks.listForProject(p, { statuses: ['succeeded'], limit: 10 })).map((t) => t.id),
      [d, a],
    );
    assert.deepEqual(
      (await r.tasks.listForProject(p, { module: 'video', limit: 10 })).map((t) => t.id),
      [a],
    );
    assert.deepEqual(
      (await r.tasks.listForProject(p, { workflowId: w, limit: 10 })).map((t) => t.id),
      [a],
    );
    assert.deepEqual(
      (await r.tasks.listForProject(p, { workflowId: w, withChats: true, limit: 10 })).map((t) => t.id),
      [b, a],
    );
    assert.deepEqual(
      (await r.tasks.listForProject(p, { since: T0 + 2, limit: 10 })).map((t) => t.id),
      [d, b],
    );
    assert.deepEqual(
      (await r.tasks.listForProject(p, { costOnly: true, limit: 10 })).map((t) => t.id),
      [d],
    );
    assert.deepEqual(
      (await r.tasks.listWithoutWorkflow(p)).filter((t) => t.project_id === p).map((t) => t.id),
      [b, d],
    );
    await r.tasks.update(d, { workflow_id: w, label: 'v3', title: 'T', node_states_json: '{"x":1}', progress: 0.5 });
    assert.deepEqual(
      (await r.tasks.listByWorkflow(w)).map((t) => t.id),
      [a, d],
      'oldest first, after the move',
    );
    assert.equal((await r.tasks.get(d))!.label, 'v3');
    assert.deepEqual((await r.chats.listForWork(u, w, null)).map((x) => x.id).sort(), [c, other].sort(), 'chats of its runs too');

    for (let i = 0; i < 5; i++) await r.taskLogs.add(a, { ts: T0 + 1, level: 'info', nodeId: i % 2 ? 'n' : null, message: `line ${i}` });
    assert.deepEqual(
      (await r.taskLogs.list(a, 10)).map((l) => l.message),
      ['line 0', 'line 1', 'line 2', 'line 3', 'line 4'],
    );
    assert.deepEqual(
      (await r.taskLogs.list(a, 2)).map((l) => ({ ...l })),
      [
        { ts: T0 + 1, level: 'info', nodeId: null, message: 'line 0' },
        { ts: T0 + 1, level: 'info', nodeId: 'n', message: 'line 1' },
      ],
    );
    await r.tasks.delete(a);
    assert.deepEqual(await r.taskLogs.list(a, 10), [], 'logs go with their task');
  });

  test(`${name}: assets: scoping, merged meta, filters, history`, async () => {
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const q = await seedProject(r, u);
    const t = await seedTask(r, p, { status: 'succeeded' });
    const a1 = await seedAsset(r, p, { task: t, kind: 'image', name: 'Sunset Beach', at: T0 + 1 });
    const a2 = await seedAsset(r, p, { task: t, kind: 'audio', name: 'song', at: T0 + 2 });
    const a3 = await seedAsset(r, p, { task: t, kind: 'text', name: 'notes', at: T0 + 3, file: null });
    const b1 = await seedAsset(r, q, { kind: 'video', name: 'clip', at: T0 + 4 });
    assert.deepEqual(
      (await r.assets.getMany(p, [a1, b1, a1])).map((a) => a.id),
      [a1],
      'only this project',
    );
    await Promise.all(['k1', 'k2', 'k3', 'k4'].map((k) => r.assets.mergeMeta(a1, { [k]: true })));
    await r.assets.mergeMeta(a1, { nested: { x: [1] }, none: null });
    assert.deepEqual(JSON.parse((await r.assets.get(a1))!.meta_json), {
      k1: true,
      k2: true,
      k3: true,
      k4: true,
      nested: { x: [1] },
      none: null,
    });
    await r.assets.setFavorite(q, [a1, b1]);
    assert.equal((await r.assets.get(a1))!.favorite, 0, 'not of that project');
    assert.equal((await r.assets.get(b1))!.favorite, 1);
    await r.assets.update(a2, { name: 'Song 2', favorite: 1 });
    assert.equal(await r.assets.countByTask(t), 3);
    assert.equal(await r.assets.countByTask(t, ['audio', 'image', 'video']), 2);
    assert.deepEqual(
      (await r.assets.listByTask(t)).map((a) => a.id),
      [a1, a2, a3],
    );
    assert.deepEqual(
      (await r.assets.listForProject(p, { limit: 10 })).map((a) => a.id),
      [a3, a2, a1],
    );
    assert.deepEqual(
      (await r.assets.listForProject(p, { kind: 'image', limit: 10 })).map((a) => a.id),
      [a1],
    );
    assert.deepEqual(
      (await r.assets.listForProject(p, { favorite: true, limit: 10 })).map((a) => a.id),
      [a2],
    );
    assert.deepEqual(
      (await r.assets.listForProject(p, { q: 'sunSET', limit: 10 })).map((a) => a.id),
      [a1],
    );
    assert.deepEqual(
      (await r.assets.listForProject(p, { limit: 1 })).map((a) => a.id),
      [a3],
    );

    await r.ratings.set({
      id: id('r'),
      project_id: p,
      target_type: 'asset',
      target_id: a1,
      stars: 4,
      created_by: u,
      created_at: T0,
      updated_at: T0,
    });
    const h = await r.assets.history({ projectIds: [p, q], userId: u, limit: 2, offset: 0 });
    assert.equal(h.total, 3, 'media with a file');
    assert.deepEqual(
      h.rows.map((x) => [x.id, x.project_name, x.stars]),
      [
        [b1, `P ${q}`, null],
        [a2, `P ${p}`, null],
      ],
    );
    assert.deepEqual(
      (await r.assets.history({ projectIds: [p, q], userId: u, limit: 2, offset: 2 })).rows.map((x) => x.id),
      [a1],
    );
    assert.deepEqual(
      (await r.assets.history({ projectIds: [p], userId: u, minStars: 3, limit: 9, offset: 0 })).rows.map((x) => x.id),
      [a1],
    );
    assert.deepEqual(
      (await r.assets.history({ projectIds: [p, q], userId: u, kind: 'video', limit: 9, offset: 0 })).rows.map((x) => x.id),
      [b1],
    );
    assert.deepEqual(
      (await r.assets.history({ projectIds: [p, q], userId: u, favorite: true, q: 'SONG', limit: 9, offset: 0 })).rows.map((x) => x.id),
      [a2],
    );
    await r.assets.deleteByTask(t);
    assert.deepEqual(await r.assets.listByTask(t), []);
    await r.assets.delete(b1);
    assert.equal(await r.assets.get(b1), undefined);
  });

  test(`${name}: chats and messages`, async () => {
    const u = await seedUser(r);
    const v = await seedUser(r);
    const p = await seedProject(r, u);
    const w = await seedWorkflow(r, p);
    const c1 = await seedChat(r, p, u, { at: T0 + 1 });
    const c2 = await seedChat(r, p, u, { at: T0 + 2 });
    const cw = await seedChat(r, p, u, { workflow: w, at: T0 + 3 });
    await seedChat(r, p, v, { at: T0 + 4 });
    await r.chats.update(c1, { updated_at: T0 + 9, director: 'wes', collab_mode: 'manual' });
    assert.deepEqual(
      (await r.chats.listForWorkflow(p, u, null)).map((c) => c.id),
      [c1, c2],
    );
    assert.deepEqual(
      (await r.chats.listForWorkflow(p, u, w)).map((c) => c.id),
      [cw],
    );
    assert.equal((await r.chats.get(c1))!.collab_mode, 'manual');
    assert.equal((await r.chats.get(c2))!.collab_mode, 'auto');
    assert.equal((await r.chats.listByProject(p)).length, 4);
    await r.chats.clearDirector(p, 'wes');
    assert.equal((await r.chats.get(c1))!.director, null);
    await r.chats.update(c2, { workflow_id: w });
    assert.deepEqual((await r.chats.listForWorkflow(p, u, w)).map((c) => c.id).sort(), [c2, cw].sort(), 'moved onto the workflow');

    for (const [role, at] of [
      ['user', 10],
      ['assistant', 11],
      ['task', 12],
      ['user', 13],
      ['assistant', 14],
    ] as const)
      await r.messages.add(msg(cw, role, T0 + at));
    await r.messages.add(msg(c2, 'user', T0 + 12));
    assert.deepEqual(
      (await r.messages.list(cw)).map((m) => m.created_at - T0),
      [10, 11, 12, 13, 14],
    );
    assert.deepEqual(
      (await r.messages.list(cw, { roles: ['assistant'], from: T0 + 11, to: T0 + 13 })).map((m) => m.created_at - T0),
      [11],
    );
    assert.deepEqual(
      (await r.messages.recent(cw, ['user', 'assistant'], 3)).map((m) => m.created_at - T0),
      [14, 13, 11],
    );
    assert.equal(await r.messages.latestAt(cw, 'user', T0 + 12), T0 + 10);
    assert.equal(await r.messages.latestAt(cw, 'user', T0 + 13), T0 + 13, 'at the time itself counts');
    assert.equal(await r.messages.latestAt(cw, 'user', T0 + 9), undefined);
    assert.deepEqual(
      (await r.messages.listForChats([cw, c2], ['user'])).map((m) => m.created_at - T0),
      [10, 12, 13],
    );

    const t = await seedTask(r, p, { chat: cw, status: 'succeeded' });
    void t;
    const ws = await r.workflows.listWithChatActivity(p);
    assert.deepEqual(
      ws.map((x) => [x.id, x.chat_at, x.chat_ran]),
      [[w, T0 + 14, 1]],
    );
    await r.chats.delete(cw);
    assert.equal(await r.chats.get(cw), undefined);
    assert.deepEqual(await r.messages.list(cw), [], 'messages go with their chat');
  });

  test(`${name}: workflows and versions`, async () => {
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const w1 = await seedWorkflow(r, p, T0 + 1);
    const w2 = await seedWorkflow(r, p, T0 + 2);
    await r.workflows.update(w1, { name: 'Moved up', updated_at: T0 + 5, cover_url: '/c.jpg' });
    assert.deepEqual(
      (await r.workflows.listByProject(p)).map((w) => w.id),
      [w1, w2],
    );
    assert.deepEqual(
      (await r.workflows.listWithChatActivity(p)).map((w) => [w.id, w.chat_at, w.chat_ran]),
      [
        [w1, null, 0],
        [w2, null, 0],
      ],
    );
    const vs = [];
    for (let i = 0; i < 3; i++) {
      const vid = id('v');
      vs.push(vid);
      await r.workflowVersions.create({
        id: vid,
        workflow_id: w1,
        name: `V${i}`,
        graph_json: '{}',
        film_asset_id: null,
        created_by: u,
        created_at: T0 + i,
      });
    }
    assert.equal(await r.workflowVersions.count(w1), 3);
    assert.deepEqual(
      (await r.workflowVersions.list(w1, 2)).map((v) => v.name),
      ['V2', 'V1'],
    );
    await r.workflowVersions.delete(vs[0], w2);
    assert.ok(await r.workflowVersions.get(vs[0]), 'another workflow id deletes nothing');
    await r.workflowVersions.delete(vs[0], w1);
    assert.equal(await r.workflowVersions.count(w1), 2);
    await r.workflows.delete(w1);
    assert.equal(await r.workflows.get(w1), undefined);
    assert.equal(await r.workflowVersions.get(vs[1]), undefined, 'versions go with their workflow');
  });

  test(`${name}: notifications`, async () => {
    const u = await seedUser(r);
    const v = await seedUser(r);
    const mk = (user: string, at: number) => ({
      id: id('n'),
      user_id: user,
      project_id: null,
      task_id: null,
      level: 'info',
      title: `t${at}`,
      body: '',
      read: 0,
      created_at: T0 + at,
    });
    const ns = [mk(u, 1), mk(u, 2), mk(u, 3), mk(v, 4)];
    for (const x of ns) await r.notifications.create(x);
    assert.deepEqual(
      (await r.notifications.list(u, 2)).map((x) => x.title),
      ['t3', 't2'],
    );
    await r.notifications.markRead(u, [ns[0].id, ns[3].id]);
    assert.equal(await r.notifications.countUnread(u), 2);
    assert.equal(await r.notifications.countUnread(v), 1, "another user's id is ignored");
    await r.notifications.markRead(u);
    assert.equal(await r.notifications.countUnread(u), 0);
    await r.notifications.deleteForUser(u);
    assert.deepEqual(await r.notifications.list(u, 10), []);
    assert.equal((await r.notifications.list(v, 10)).length, 1);
  });

  test(`${name}: feedback and ratings: one per task (target) and user`, async () => {
    const u = await seedUser(r);
    const v = await seedUser(r);
    const p = await seedProject(r, u);
    const t = await seedTask(r, p, { status: 'succeeded' });
    const fb = (user: string, rating: 'up' | 'down', at: number, reasons = '[]') => ({
      id: id('f'),
      project_id: p,
      task_id: t,
      module: 'image',
      rating,
      reasons_json: reasons,
      comment: '',
      input_json: '{}',
      created_by: user,
      created_at: T0 + at,
      updated_at: T0 + at,
    });
    const first = await r.feedback.upsert(fb(u, 'up', 1));
    const again = await r.feedback.upsert(fb(u, 'down', 5, '["blurry"]'));
    assert.equal(again.id, first.id, 'the same row');
    assert.equal(again.created_at, T0 + 1);
    assert.equal(again.rating, 'down');
    await Promise.all([r.feedback.upsert(fb(v, 'down', 6, '["text_wrong"]')), r.feedback.upsert(fb(v, 'down', 6, '["text_wrong"]'))]);
    assert.equal((await r.feedback.listForProject(p, v)).length, 1);
    assert.deepEqual((await r.feedback.downReasons('image', T0 + 5)).sort(), ['["text_wrong"]'], 'updated after the time');
    const listed = await r.feedback.listForModule('image', u, 10);
    assert.deepEqual(
      listed.filter((x) => x.task_id === t).map((x) => [x.created_by, x.title]),
      [[u, `Task ${t}`]],
    );
    assert.ok((await r.feedback.listForModule('image', undefined, 500)).filter((x) => x.task_id === t).length === 2);
    await r.feedback.delete(t, u);
    assert.equal(await r.feedback.get(t, u), undefined);

    const rt = (stars: number, at: number) => ({
      id: id('r'),
      project_id: p,
      target_type: 'task' as const,
      target_id: t,
      stars,
      created_by: u,
      created_at: T0 + at,
      updated_at: T0 + at,
    });
    await r.ratings.set(rt(3, 1));
    await r.ratings.set(rt(5, 2));
    const mine = await r.ratings.list(p, u);
    assert.deepEqual(
      mine.map((x) => [x.stars, x.created_at, x.updated_at]),
      [[5, T0 + 1, T0 + 2]],
    );
    assert.deepEqual(await r.ratings.list(p, u, 'asset'), []);
    await r.ratings.delete('task', t, u);
    assert.deepEqual(await r.ratings.list(p, u), []);
  });

  test(`${name}: templates, covers, characters, agent tokens`, async () => {
    const u = await seedUser(r);
    const v = await seedUser(r);
    const p = await seedProject(r, u);
    const tpl = (tid: string, at: number) => ({
      id: tid,
      user_id: u,
      name: tid,
      description: '',
      icon: '',
      graph_json: '{}',
      source_workflow_id: null,
      cover_url: null,
      created_at: T0 + at,
      updated_at: T0 + at,
    });
    const t1 = `u:${id('t')}`;
    const t2 = `u:${id('t')}`;
    await r.userTemplates.create(tpl(t1, 1));
    await r.userTemplates.create(tpl(t2, 2));
    await r.userTemplates.updateUnique(t1, { updated_at: T0 + 9, source_workflow_id: 'w9' }, { nameMax: 60 });
    assert.deepEqual(
      (await r.userTemplates.listByUser(u)).map((x) => x.id),
      [t1, t2],
    );
    assert.equal(await r.userTemplates.delete(t2, v), false, "not that user's");
    assert.equal(await r.userTemplates.delete(t2, u), true);
    await r.templateCovers.set({ user_id: u, template_id: 'music-video', cover_url: '/a.jpg' });
    await r.templateCovers.set({ user_id: u, template_id: 'music-video', cover_url: null });
    assert.deepEqual(
      (await r.templateCovers.listByUser(u)).map((c) => ({ ...c })),
      [{ user_id: u, template_id: 'music-video', cover_url: null }],
    );
    const cu = id('cu');
    await r.coverUploads.create({ id: cu, user_id: u, mime: 'image/png', data: new Uint8Array([1, 2, 3]), blob_key: null, created_at: T0 });
    assert.deepEqual([...(await r.coverUploads.get(cu))!.data], [1, 2, 3]);
    const ch = (cid: string, at: number) => ({
      id: cid,
      user_id: u,
      name: cid,
      appearance: '',
      persona: '',
      voice: null,
      images_json: '[]',
      voice_sample: null,
      voice_text: '',
      created_at: T0 + at,
      updated_at: T0 + at,
    });
    const c1 = id('ch');
    const c2 = id('ch');
    await r.characters.create(ch(c1, 1));
    await r.characters.create(ch(c2, 2));
    await r.characters.update(c1, { images_json: '[{"id":"i"}]', updated_at: T0 + 5 });
    assert.deepEqual(
      (await r.characters.listByUser(u)).map((x) => x.id),
      [c1, c2],
    );
    assert.ok((await r.characters.listAll()).some((x) => x.id === c2));
    await r.characters.delete(c2);
    assert.equal(await r.characters.get(c2), undefined);
    const tok = (tid: string, h: string, at: number) => ({
      id: tid,
      user_id: u,
      project_id: p,
      name: tid,
      token_hash: h,
      prefix: 'kf_x',
      created_at: T0 + at,
      last_used_at: null,
      allow_costly: 0,
    });
    const k1 = id('k');
    const k2 = id('k');
    await r.agentTokens.create(tok(k1, `hash-${k1}`, 1));
    await r.agentTokens.create(tok(k2, `hash-${k2}`, 2));
    assert.deepEqual(
      (await r.agentTokens.listByUser(u)).map((x) => x.id),
      [k2, k1],
    );
    await r.agentTokens.markUsed(`hash-${k1}`, T0 + 7);
    assert.equal((await r.agentTokens.byHash(`hash-${k1}`))!.last_used_at, T0 + 7);
    assert.equal(await r.agentTokens.revoke(k1, v), false);
    assert.equal(await r.agentTokens.revoke(k1, u), true);
    assert.equal(await r.agentTokens.byHash(`hash-${k1}`), undefined);
  });

  test(`${name}: version numbers are counted with the write: saves at once get different numbers, deletes count down`, async () => {
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const w = await seedWorkflow(r, p);
    const save = (i: number) =>
      r.workflowVersions.createNumbered(
        { id: id('v'), workflow_id: w, graph_json: '{}', film_asset_id: null, created_by: u, created_at: T0 + i },
        (k) => `Version ${k}`,
      );
    const names = await Promise.all([1, 2, 3, 4].map(save));
    assert.deepEqual([...names].sort(), ['Version 1', 'Version 2', 'Version 3', 'Version 4']);
    const newest = (await r.workflowVersions.list(w, 1))[0];
    await r.workflowVersions.delete(newest.id, w);
    assert.equal(await save(9), `Version 4`, 'n = versions so far + 1');
    assert.equal(
      await r.workflowVersions.createNumbered(
        { id: id('v'), workflow_id: w, graph_json: '{}', film_asset_id: null, created_by: u, created_at: T0 + 10 },
        () => 'Final',
      ),
      'Final',
    );
    assert.equal(await r.workflowVersions.count(w), 5);
  });

  test(`${name}: templates: unique names, the per-user limit and one per canvas hold for saves at once`, async () => {
    const u = await seedUser(r);
    const tpl = (name: string, src: string | null = null) => ({
      id: `u:${id('t')}`,
      user_id: u,
      name,
      description: '',
      icon: '',
      graph_json: '{}',
      source_workflow_id: src,
      cover_url: null,
      created_at: T0,
      updated_at: T0,
    });
    const o = { max: 4, nameMax: 60 };
    const made = await Promise.all([1, 2, 3].map(() => r.userTemplates.createUnique(tpl('Film'), o)));
    assert.deepEqual(made.map((m) => (typeof m === 'object' && 'name' in m ? m.name : m)).sort(), ['Film', 'Film（2）', 'Film（3）']);
    const canvas = await Promise.all([1, 2].map(() => r.userTemplates.createUnique(tpl('From canvas', 'wf-1'), o)));
    assert.equal(canvas.filter((m) => typeof m === 'object' && 'id' in m).length, 1, 'one template per source canvas');
    const winner = canvas.find((m) => typeof m === 'object' && 'id' in m) as { id: string };
    assert.ok(canvas.some((m) => typeof m === 'object' && 'existing' in m && m.existing === winner.id));
    assert.equal(await r.userTemplates.createUnique(tpl('Fifth'), o), 'limit');
    assert.equal((await r.userTemplates.listByUser(u)).length, 4);

    const first = made[0] as { id: string };
    assert.equal(await r.userTemplates.updateUnique(first.id, { name: 'From canvas' }, { nameMax: 60 }), 'From canvas（2）');
    assert.equal(
      await r.userTemplates.updateUnique(first.id, { name: 'Film（2）' }, { nameMax: 60, keepNameOnClash: true }),
      'From canvas（2）',
      'a taken name keeps the old one',
    );
    assert.equal(await r.userTemplates.updateUnique('u:none', { name: 'x' }, { nameMax: 60 }), undefined);
    assert.equal(await r.userTemplates.delete(first.id, u), true);
    const again = await r.userTemplates.createUnique(tpl('From canvas'), o);
    assert.ok(typeof again === 'object' && 'name' in again && again.name === 'From canvas（2）', 'a deleted name is free again');
  });

  test(`${name}: character images change only from the list that was read`, async () => {
    const u = await seedUser(r);
    const c = id('ch');
    await r.characters.create({
      id: c,
      user_id: u,
      name: 'C',
      appearance: '',
      persona: '',
      voice: null,
      images_json: '[]',
      voice_sample: null,
      voice_text: '',
      created_at: T0,
      updated_at: T0,
    });
    const both = await Promise.all([
      r.characters.setImages(c, '[]', '[{"id":"a"}]', T0 + 1),
      r.characters.setImages(c, '[]', '[{"id":"b"}]', T0 + 1),
    ]);
    assert.deepEqual([...both].sort(), [false, true], 'the second change saw a stale list');
    const cur = (await r.characters.get(c))!.images_json;
    assert.equal(await r.characters.setImages(c, cur, '[]', T0 + 2), true);
    assert.equal((await r.characters.get(c))!.updated_at, T0 + 2);
  });

  test(`${name}: settings putIf writes only over the value that was read`, async () => {
    const k = id('key');
    assert.equal(await r.settings.putIf(k, '1', T0, undefined), true);
    assert.equal(await r.settings.putIf(k, '2', T0, undefined), false, 'already there');
    assert.equal(await r.settings.putIf(k, '2', T0, '0'), false, 'another value was stored');
    assert.equal(await r.settings.putIf(k, '2', T0, '1'), true);
    assert.equal(await r.settings.get(k), '2');
  });

  test(`${name}: queued film changes: newest kept, each taken once, gone with the chat`, async () => {
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const c = await seedChat(r, p, u);
    const rev = (n: number) => ({ id: id('rv'), chat_id: c, msg: `m${n}`, text: `t${n}`, lang: 'en', created_at: T0 + n });
    for (let i = 1; i <= 7; i++) await r.revisions.push(rev(i), 5);
    assert.deepEqual(
      (await r.revisions.list(c)).map((x) => x.msg),
      ['m3', 'm4', 'm5', 'm6', 'm7'],
    );
    const [a, b] = await Promise.all([r.revisions.take(c), r.revisions.take(c)]);
    assert.deepEqual([...a, ...b].map((x) => x.msg).sort(), ['m3', 'm4', 'm5', 'm6', 'm7'], 'each change to one caller');
    assert.deepEqual(await r.revisions.take(c), []);
    await r.revisions.push(rev(8), 5);
    await r.revisions.clear(c);
    assert.deepEqual(await r.revisions.list(c), []);
    await r.revisions.push(rev(9), 5);
    await r.chats.delete(c);
    assert.deepEqual(await r.revisions.list(c), []);
  });

  test(`${name}: chat turns: one active turn per chat, conditional changes, the agent session carried over`, async () => {
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const c = await seedChat(r, p, u);
    const turn = (tid: string, at: number) => ({
      chat_id: c,
      id: tid,
      status: 'queued' as const,
      message_id: id('m'),
      message_at: at,
      lang: 'en',
      cancel_requested: 0,
      draft_json: null,
      error: null,
      created_at: at,
      updated_at: at,
      deadline_at: at + 1000,
    });
    assert.equal(await r.chatTurns.get(c), undefined);
    // Two sends at once: one turn
    const claims = await Promise.all([r.chatTurns.claim(turn('t1', T0), T0), r.chatTurns.claim(turn('t2', T0), T0)]);
    assert.deepEqual(claims.sort(), [false, true]);
    const first = (await r.chatTurns.get(c))!;
    assert.equal(first.status, 'queued');
    assert.equal(await r.chatTurns.claim(turn('t3', T0 + 1), T0 + 1), false, 'still active');
    // Only from the expected status, only on this turn
    assert.equal(await r.chatTurns.update(c, first.id, { status: 'running' }, ['queued']), true);
    assert.equal(await r.chatTurns.update(c, first.id, { status: 'running' }, ['queued']), false);
    assert.equal(await r.chatTurns.update(c, 'other', { status: 'done' }), false);
    await r.chatTurns.update(c, first.id, { session_id: 'acp-1', agent_name: 'Claude', draft_json: 'x'.repeat(10) });
    assert.equal((await r.chatTurns.get(c))!.draft_json, 'x'.repeat(10));
    // A turn past its deadline has lost its worker: a new one may start
    assert.equal(await r.chatTurns.claim(turn('t4', T0 + 2000), T0 + 2000), true);
    const next = (await r.chatTurns.get(c))!;
    assert.equal(next.id, 't4');
    assert.equal(next.session_id, 'acp-1', 'the agent session is kept');
    assert.equal(next.agent_name, 'Claude');
    assert.equal(next.draft_json, null);
    await r.chatTurns.update(c, 't4', { status: 'done' });
    assert.equal(await r.chatTurns.claim(turn('t5', T0 + 2001), T0 + 2001), true, 'after done');
    await r.chatTurns.clearSession(c);
    assert.equal((await r.chatTurns.get(c))!.session_id, null);
    await r.chats.delete(c);
    assert.equal(await r.chatTurns.get(c), undefined);
  });

  test(`${name}: chat dialogs are answered once and listed oldest first; grants are charged within their limit`, async () => {
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const c = await seedChat(r, p, u);
    const ap = (aid: string, at: number) => ({
      chat_id: c,
      id: aid,
      turn_id: 't',
      payload_json: JSON.stringify({ requestId: aid }),
      answer_json: null,
      created_at: at,
      expires_at: at + 60_000,
    });
    await r.chatApprovals.put(ap('b', T0 + 2));
    await r.chatApprovals.put(ap('a', T0 + 1));
    assert.deepEqual(
      (await r.chatApprovals.list(c)).map((x) => x.id),
      ['a', 'b'],
    );
    assert.equal((await r.chatApprovals.get(c, 'a'))!.answer_json, null);
    const answers = await Promise.all([r.chatApprovals.answer(c, 'a', '{"optionId":"allow"}'), r.chatApprovals.answer(c, 'a', '{}')]);
    assert.deepEqual(answers.sort(), [false, true], 'one answer');
    assert.equal(await r.chatApprovals.answer(c, 'missing', '{}'), false);
    await r.chatApprovals.delete(c, 'a');
    assert.equal(await r.chatApprovals.get(c, 'a'), undefined);

    assert.equal(await r.chatGrants.spend(c, 1, T0), false, 'no grant');
    await r.chatGrants.put({ chat_id: c, limit_usd: 1, spent_usd: 0, items_json: '[]', songs_json: '["la"]', expires_at: T0 + 100 });
    const spends = await Promise.all([r.chatGrants.spend(c, 0.6, T0), r.chatGrants.spend(c, 0.6, T0)]);
    assert.deepEqual(spends.sort(), [false, true], 'never over the limit');
    assert.equal((await r.chatGrants.get(c))!.spent_usd, 0.6);
    assert.equal(await r.chatGrants.spend(c, 0.1, T0 + 101), false, 'expired');
    assert.deepEqual(JSON.parse((await r.chatGrants.get(c))!.songs_json), ['la']);

    await r.chatGrants.markApproved(c, 'create_image', T0);
    assert.equal(await r.chatGrants.takeApproved(c, 'create_video', T0), false, 'another tool');
    assert.equal(await r.chatGrants.takeApproved(c, 'create_image', T0 + 1), false, 'too old');
    const takes = await Promise.all([r.chatGrants.takeApproved(c, 'create_image', T0), r.chatGrants.takeApproved(c, 'create_image', T0)]);
    assert.deepEqual(takes.sort(), [false, true]);
    await r.chats.delete(c);
    assert.equal(await r.chatGrants.get(c), undefined);
    assert.deepEqual(await r.chatApprovals.list(c), []);
  });

  test(`${name}: agent control messages are taken once, oldest first, per runtime session`, async () => {
    const s1 = id('rs');
    const s2 = id('rs');
    const ctl = (session: string, cid: string, at: number, kind: 'permission' | 'cancel' = 'permission') => ({
      session_id: session,
      id: cid,
      kind,
      body_json: JSON.stringify({ cid }),
      created_at: at,
    });
    await r.agentControl.put(ctl(s1, 'b', T0 + 2));
    await r.agentControl.put(ctl(s1, 'a', T0 + 1, 'cancel'));
    await r.agentControl.put(ctl(s1, 'c', T0 + 3));
    await r.agentControl.put(ctl(s2, 'x', T0));
    assert.deepEqual(await r.agentControl.take(s1), [ctl(s1, 'a', T0 + 1, 'cancel'), ctl(s1, 'b', T0 + 2), ctl(s1, 'c', T0 + 3)]);
    assert.deepEqual(await r.agentControl.take(s1), []);
    assert.deepEqual(await r.agentControl.take(s2), [ctl(s2, 'x', T0)]);
  });

  test(`${name}: deleting a project takes everything in it; deleting a user takes their projects`, async () => {
    const u = await seedUser(r);
    const p = await seedProject(r, u);
    const keep = await seedProject(r, u);
    const w = await seedWorkflow(r, p);
    const vid = id('v');
    await r.workflowVersions.create({
      id: vid,
      workflow_id: w,
      name: 'V',
      graph_json: '{}',
      film_asset_id: null,
      created_by: u,
      created_at: T0,
    });
    const t = await seedTask(r, p, { workflow: w });
    await r.taskLogs.add(t, { ts: T0, level: 'info', nodeId: null, message: 'x' });
    const a = await seedAsset(r, p, { task: t });
    const c = await seedChat(r, p, u, { workflow: w });
    await r.messages.add(msg(c, 'user', T0));
    await r.feedback.upsert({
      id: id('f'),
      project_id: p,
      task_id: t,
      module: 'image',
      rating: 'up',
      reasons_json: '[]',
      comment: '',
      input_json: '{}',
      created_by: u,
      created_at: T0,
      updated_at: T0,
    });
    await r.ratings.set({
      id: id('r'),
      project_id: p,
      target_type: 'asset',
      target_id: a,
      stars: 2,
      created_by: u,
      created_at: T0,
      updated_at: T0,
    });
    const k = id('k');
    await r.agentTokens.create({
      id: k,
      user_id: u,
      project_id: p,
      name: 'k',
      token_hash: `h-${k}`,
      prefix: 'kf',
      created_at: T0,
      last_used_at: null,
      allow_costly: 0,
    });
    const kt = await seedTask(r, keep, { status: 'succeeded' });

    await r.projects.delete(p);
    assert.equal(await r.projects.get(p), undefined);
    assert.equal(await r.workflows.get(w), undefined);
    assert.equal(await r.workflowVersions.get(vid), undefined);
    assert.equal(await r.tasks.get(t), undefined);
    assert.deepEqual(await r.taskLogs.list(t, 9), []);
    assert.equal(await r.assets.get(a), undefined);
    assert.equal(await r.chats.get(c), undefined);
    assert.deepEqual(await r.messages.list(c), []);
    assert.deepEqual(await r.feedback.listForProject(p, u), []);
    assert.deepEqual(await r.ratings.list(p, u), []);
    assert.equal(await r.agentTokens.byHash(`h-${k}`), undefined);
    assert.ok(await r.tasks.get(kt), 'another project is untouched');
    assert.ok(!(await r.tasks.listByStatus('queued')).some((x) => x.id === t), 'no queued task left behind');
    assert.equal(
      await r.projects.createFirst({
        id: id('p'),
        owner_id: u,
        name: 'x',
        description: '',
        cover_color: null,
        created_at: T0,
        updated_at: T0,
      }),
      false,
    );

    await r.sessions.create({ token_hash: `s-${u}`, user_id: u, created_at: T0, expires_at: T0 + 9, user_agent: null });
    const name = (await r.users.get(u))!.username;
    await r.users.delete(u);
    assert.equal(await r.users.get(u), undefined);
    assert.equal(await r.projects.get(keep), undefined);
    assert.equal(await r.tasks.get(kt), undefined);
    assert.equal(await r.sessions.withUser(`s-${u}`), undefined);
    assert.equal(await r.users.byUsername(name), undefined, 'the name is free again');
    assert.equal(await seedUser(r, { name }).then(() => true), true);
  });
}

contract('sqlite', async () => new SqliteRepo());
const fake = new (FakeDynamo as any)({ pageSize: 2, unprocessedOnce: true });
const spill = new MemorySpillStore();
contract('dynamodb (fake)', async () => new DynamoRepo({ table: 'kf', client: fake, spill }));

const endpoint = process.env.KILOFRAME_DYNAMODB_ENDPOINT;
if (endpoint) {
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  contract(
    'dynamodb (local)',
    async () =>
      new DynamoRepo({
        table: process.env.KILOFRAME_TABLE ?? 'kiloframe-test',
        client: new DynamoDBClient({ endpoint, region: 'local', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } }),
        spill: new MemorySpillStore(),
      }),
  );
}

test('dynamodb: fields too big for an item go to the spill store and come back', async () => {
  const db = new FakeDynamo();
  const store = new MemorySpillStore();
  const r = new DynamoRepo({ table: 'kf', client: db as any, spill: store });
  const u = await seedUser(r);
  const p = await seedProject(r, u);
  const t = await seedTask(r, p);
  const big = JSON.stringify({ nodes: Array.from({ length: 30_000 }, (_, i) => ({ id: `n${i}`, type: 'image.generate' })) });
  assert.ok(big.length > 400 * 1024);
  await r.tasks.update(t, { graph_json: big, node_states_json: big });
  assert.equal((await r.tasks.get(t))!.graph_json, big);
  assert.equal(store.objects.size, 2);
  await r.tasks.update(t, { graph_json: '{}' });
  assert.equal((await r.tasks.get(t))!.graph_json, '{}', 'small again: inline');
  assert.equal((await r.tasks.get(t))!.node_states_json, big);
  const w = await seedWorkflow(r, p);
  await r.workflows.update(w, { graph_json: big });
  assert.equal((await r.workflows.get(w))!.graph_json, big);
  await r.projects.delete(p);
  assert.equal(store.objects.size, 0, 'spilled fields go with their items');
  const bare = new DynamoRepo({ table: 'kf', client: new FakeDynamo() as any });
  const q = await seedProject(bare, await seedUser(bare));
  const w2 = await seedWorkflow(bare, q);
  await assert.rejects(bare.workflows.update(w2, { graph_json: big }), /no spill store/);
});

test('dynamodb: settings and semaphore / tool-token items share the table without clashing', async () => {
  const db = new FakeDynamo();
  const r = new DynamoRepo({ table: 'kf', client: db as any });
  await r.settings.put('language', '"zh"', T0);
  const { DynamoTokenStore } = await import('../src/acp/tokens.ts');
  const tokens = new DynamoTokenStore(db as any, 'kf', () => T0);
  await tokens.put('tok', { userId: 'u', projectId: 'p' }, 60_000);
  assert.deepEqual(await r.settings.list(), [{ key: 'language', value: '"zh"' }]);
  assert.deepEqual(await tokens.get('tok'), { userId: 'u', projectId: 'p' });
  const keys = [...db.items.values()].map((it) => it.PK.S);
  assert.ok(keys.some((k) => k?.startsWith('TOOLTOK#')) && keys.includes('SETTINGS'));
});
