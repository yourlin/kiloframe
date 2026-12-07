/**
 * EventBus short polling: GET /api/events/poll?since=<cursor> returns the events this user may see (owner or admin,
 * the same rule as SSE), the cursor moves forward, and a cursor that is too old or from another process reads as reset.
 * Also: /api/system tells the browser which transport to use (SSE locally by default).
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-events-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
// The studio-wide bus only buffers events for polling when browsers poll
process.env.KILOFRAME_EVENT_TRANSPORT = 'poll';
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run, now } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { createSession } = await import('../src/auth.ts');
const { emit, subscribe, MemoryEventStore, LocalEventBus } = await import('../src/events.ts');
const { registerRoutes } = await import('../src/routes.ts');

const user = (id: string, role = 'user') =>
  run(
    'INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
    id,
    id,
    'x',
    role,
    now(),
    now(),
  );
user('alice');
user('bob');
user('boss', 'admin');

const app = Fastify();
await app.register(cookie);
await app.register(multipart);
await registerRoutes(app);
test.after(() => app.close());
const as = async (who: string) => ({ cookie: `kf_sid=${await createSession(who)}` });

type Poll = { events: { type: string; userId?: string; data: any }[]; cursor: string; reset: boolean };
const poll = async (who: string, since?: string) => {
  const res = await app.inject({ url: `/api/events/poll${since ? `?since=${encodeURIComponent(since)}` : ''}`, headers: await as(who) });
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(res.headers['cache-control'], 'no-store');
  return res.json() as Poll;
};
const mine = (p: Poll) => p.events.filter((e) => e.type.startsWith('t.'));

test('poll needs a signed-in user', async () => {
  assert.equal((await app.inject({ url: '/api/events/poll' })).statusCode, 401);
});

test('/api/system reports the configured transport (KILOFRAME_EVENT_TRANSPORT=poll here; SSE is the local default)', async () => {
  const res = await app.inject({ url: '/api/system', headers: await as('alice') });
  assert.equal(res.json().eventTransport, 'poll');
});

test('poll: the first call only hands out a cursor; later calls get what this user may see, in order', async () => {
  const a0 = await poll('alice');
  const b0 = await poll('bob');
  const z0 = await poll('boss');
  assert.deepEqual([a0.events, a0.reset], [[], false]);

  emit({ type: 't.alice', userId: 'alice', data: { n: 1 } });
  emit({ type: 't.bob', userId: 'bob', data: { n: 2 } });
  emit({ type: 't.all', data: { n: 3 } });
  emit({ type: 't.alice', userId: 'alice', data: { n: 4 } });

  const a1 = await poll('alice', a0.cursor);
  assert.deepEqual(
    mine(a1).map((e) => e.data.n),
    [1, 3, 4],
  );
  assert.equal(a1.reset, false);
  assert.deepEqual(
    mine(await poll('bob', b0.cursor)).map((e) => e.data.n),
    [2, 3],
  );
  assert.deepEqual(
    mine(await poll('boss', z0.cursor)).map((e) => e.data.n),
    [1, 2, 3, 4],
  );

  // the cursor moves forward: nothing new, nothing repeated
  assert.notEqual(a1.cursor, a0.cursor);
  const a2 = await poll('alice', a1.cursor);
  assert.deepEqual(mine(a2), []);
  assert.equal(a2.cursor, a1.cursor);
  emit({ type: 't.alice', userId: 'alice', data: { n: 5 } });
  const a3 = await poll('alice', a2.cursor);
  assert.deepEqual(
    mine(a3).map((e) => e.data.n),
    [5],
  );
  // an event alice may not see still advances her cursor
  emit({ type: 't.bob', userId: 'bob', data: { n: 6 } });
  const a4 = await poll('alice', a3.cursor);
  assert.deepEqual(mine(a4), []);
  assert.notEqual(a4.cursor, a3.cursor);
  assert.deepEqual(mine(await poll('alice', a4.cursor)), []);
});

test('poll: a malformed, future or foreign cursor reads as reset with a fresh cursor', async () => {
  const head = (await poll('alice')).cursor;
  const [epoch, seq] = head.split('.');
  for (const bad of ['garbage', `${epoch}.${Number(seq) + 5}`, `deadbeef.${seq}`]) {
    const r = await poll('alice', bad);
    assert.equal(r.reset, true, bad);
    assert.deepEqual(r.events, []);
    assert.equal(r.cursor, head);
    assert.equal((await poll('alice', r.cursor)).reset, false);
  }
});

test('SSE and polling share the visibility rule', async () => {
  const got: string[] = [];
  const off = subscribe((e) => got.push(e.type), { userId: 'bob', isAdmin: false });
  emit({ type: 't.alice', userId: 'alice', data: {} });
  emit({ type: 't.bob', userId: 'bob', data: {} });
  emit({ type: 't.all', data: {} });
  off();
  emit({ type: 't.bob', userId: 'bob', data: {} });
  assert.deepEqual(got, ['t.bob', 't.all']);
});

const V = { userId: 'u', isAdmin: true };

test('memory store: a cursor older than the kept events (count or age) reads as reset', async () => {
  let t = 0;
  const store = new MemoryEventStore(3, 1000, () => t);
  const start = (await store.read(V, undefined)).cursor;
  for (let i = 1; i <= 3; i++) store.append({ type: 'x', data: i });
  let r = await store.read(V, start);
  assert.deepEqual([r.reset, r.events.map((e) => e.data)], [false, [1, 2, 3]]);
  // a 4th event pushes out the 1st: `start` now misses one
  store.append({ type: 'x', data: 4 });
  r = await store.read(V, start);
  assert.equal(r.reset, true);
  const one = r.cursor;
  // events 2-4 expire; the reader at 4 only needs 5, which is kept
  t = 5000;
  store.append({ type: 'x', data: 5 });
  r = await store.read(V, one);
  assert.deepEqual([r.reset, r.events.map((e) => e.data)], [false, [5]]);
  const five = r.cursor;
  // everything expired: a reader that is up to date is fine, one that missed 5 is reset
  t = 7000;
  assert.equal((await store.read(V, five)).reset, false);
  assert.equal((await store.read(V, one)).reset, true);
});

test('memory store: expiry drops events a lagging cursor never read', async () => {
  let t = 0;
  const store = new MemoryEventStore(100, 1000, () => t);
  const c = (await store.read(V, undefined)).cursor;
  store.append({ type: 'x', data: 1 });
  t = 2000;
  const r = await store.read(V, c);
  assert.equal(r.reset, true);
});

test('bus.poll filters by viewer', async () => {
  const bus = new LocalEventBus(new MemoryEventStore());
  const c = (await bus.poll({ userId: 'u1', isAdmin: false }, undefined)).cursor;
  bus.emit({ type: 'a', userId: 'u1', data: 1 });
  bus.emit({ type: 'b', userId: 'u2', data: 2 });
  assert.deepEqual(
    (await bus.poll({ userId: 'u1', isAdmin: false }, c)).events.map((e) => e.type),
    ['a'],
  );
  assert.deepEqual(
    (await bus.poll({ userId: 'x', isAdmin: true }, c)).events.map((e) => e.type),
    ['a', 'b'],
  );
});

test('a bus without buffering (SSE transport) keeps nothing but still delivers to subscribers', async () => {
  const bus = new LocalEventBus(new MemoryEventStore(), false);
  const got: string[] = [];
  bus.subscribe((e) => got.push(e.type), { userId: 'u1', isAdmin: false });
  const c = (await bus.poll({ userId: 'u1', isAdmin: false }, undefined)).cursor;
  bus.emit({ type: 'a', userId: 'u1', data: 1 });
  assert.deepEqual(got, ['a']);
  assert.deepEqual((await bus.poll({ userId: 'u1', isAdmin: false }, c)).events, []);
});
