/**
 * EventStore contract: the same cases against MemoryEventStore (this machine) and DynamoEventStore on the in-memory
 * fake DynamoDB (fake-dynamo.ts): first read hands out a cursor, later reads return what the viewer may see in order
 * (own + public; admins everything), the cursor moves forward without repeats, bad or expired cursors read as reset.
 * DynamoDB only: several instances on one table answer one cursor alike, a page that is full continues where it
 * stopped, chat drafts are written at most once a second (the newest), an oversized event becomes a resync marker.
 *   pnpm --filter server test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryEventStore, DynamoEventStore, dropSuperseded, type EventStore, type StudioEvent, type Viewer } from '../src/events.ts';
import { FakeDynamo } from './fake-dynamo.ts';

const T0 = 1_800_000_000_000;
const alice: Viewer = { userId: 'alice', isAdmin: false };
const bob: Viewer = { userId: 'bob', isAdmin: false };
const boss: Viewer = { userId: 'boss', isAdmin: true };
const ns = (r: { events: StudioEvent[] }) => r.events.map((e) => (e.data as { n: number }).n);

interface Rig {
  store: EventStore;
  /** Move time on (the cloud store returns events once they are a few seconds old) */
  tick(ms?: number): void;
}

function contract(name: string, make: () => Rig) {
  test(`${name}: first read is a cursor; later reads give what the viewer may see, in order, once`, async () => {
    const { store, tick } = make();
    const [a0, b0, z0] = await Promise.all([alice, bob, boss].map((v) => store.read(v, undefined)));
    assert.deepEqual([a0.events, a0.reset], [[], false]);
    await store.append({ type: 'x', userId: 'alice', data: { n: 1 } });
    await store.append({ type: 'x', userId: 'bob', data: { n: 2 } });
    await store.append({ type: 'x', data: { n: 3 } });
    await store.append({ type: 'x', userId: 'alice', data: { n: 4 } });
    await store.flush?.();
    tick();
    const a1 = await store.read(alice, a0.cursor);
    assert.deepEqual(ns(a1), [1, 3, 4]);
    assert.deepEqual(ns(await store.read(bob, b0.cursor)), [2, 3]);
    assert.deepEqual(ns(await store.read(boss, z0.cursor)), [1, 2, 3, 4]);
    const a2 = await store.read(alice, a1.cursor);
    assert.deepEqual([a2.events, a2.reset], [[], false]);
    await store.append({ type: 'x', userId: 'alice', data: { n: 5 } });
    await store.flush?.();
    tick();
    assert.deepEqual(ns(await store.read(alice, a2.cursor)), [5]);
  });

  test(`${name}: a malformed cursor reads as reset with a cursor that works`, async () => {
    const { store, tick } = make();
    const r = await store.read(alice, 'garbage');
    assert.equal(r.reset, true);
    await store.append({ type: 'x', userId: 'alice', data: { n: 1 } });
    await store.flush?.();
    tick();
    const next = await store.read(alice, r.cursor);
    assert.deepEqual([next.reset, ns(next)], [false, [1]]);
  });
}

contract('memory', () => ({ store: new MemoryEventStore(), tick: () => {} }));

function dynamoRig(o: { db?: FakeDynamo; clock?: { t: number }; coalesceMs?: number; maxEvents?: number } = {}) {
  const clock = o.clock ?? { t: T0 };
  const db = o.db ?? new FakeDynamo({ pageSize: 2 });
  const store = new DynamoEventStore({
    table: 'kf',
    client: db as any,
    clock: () => clock.t,
    coalesceMs: o.coalesceMs ?? 1000,
    maxEvents: o.maxEvents,
  });
  return { store, db, clock, tick: (ms = 2500) => void (clock.t += ms) };
}
contract('dynamodb (fake)', () => dynamoRig());

test('dynamodb: two instances on one table answer the same cursor with the same events', async () => {
  const clock = { t: T0 };
  const db = new FakeDynamo({ pageSize: 2 });
  const a = dynamoRig({ db, clock });
  const b = dynamoRig({ db, clock });
  const c0 = (await a.store.read(alice, undefined)).cursor;
  for (const [n, s, userId] of [
    [1, a, 'alice'],
    [2, b, undefined],
    [3, a, 'alice'],
  ] as const) {
    clock.t += 5;
    await s.store.append({ type: 'x', userId, data: { n } });
  }
  a.tick();
  const ra = await a.store.read(alice, c0);
  const rb = await b.store.read(alice, c0);
  assert.deepEqual(ns(ra), [1, 2, 3]);
  assert.deepEqual(rb, ra);
  assert.deepEqual(ns(await b.store.read(boss, c0)), [1, 2, 3], 'admins read the index');
});

test('dynamodb: events younger than the settle time wait for the next poll, so a late write is not skipped', async () => {
  const r = dynamoRig();
  const c0 = (await r.store.read(alice, undefined)).cursor;
  r.clock.t += 10;
  await r.store.append({ type: 'x', userId: 'alice', data: { n: 1 } });
  const early = await r.store.read(alice, c0);
  assert.deepEqual(early.events, [], 'too fresh');
  assert.ok(early.cursor.slice(3) < `${String(r.clock.t).padStart(15, '0')}#`, 'the cursor stays behind the event');
  r.tick();
  assert.deepEqual(ns(await r.store.read(alice, early.cursor)), [1]);
});

test('dynamodb: a cursor older than the TTL or in the future reads as reset', async () => {
  const r = dynamoRig();
  const c0 = (await r.store.read(alice, undefined)).cursor;
  r.clock.t += 16 * 60_000;
  assert.equal((await r.store.read(alice, c0)).reset, true);
  const future = `e1.${String(T0 + 3_600_000 * 24).padStart(15, '0')}#~`;
  assert.equal((await r.store.read(alice, future)).reset, true);
});

test('dynamodb: a full page ends the cursor there; the next poll goes on without gaps or repeats', async () => {
  const r = dynamoRig({ maxEvents: 3 });
  let cursor = (await r.store.read(alice, undefined)).cursor;
  r.clock.t += 10;
  for (let n = 1; n <= 8; n++) {
    await r.store.append({ type: 'x', userId: n % 2 ? 'alice' : undefined, data: { n } });
    r.clock.t += 1;
  }
  r.tick();
  const seen: number[] = [];
  for (let i = 0; i < 6; i++) {
    const p = await r.store.read(alice, cursor);
    assert.ok(p.events.length <= 3);
    seen.push(...ns(p));
    cursor = p.cursor;
  }
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('dynamodb: chat drafts are stored at most once per second, the newest; the final reply drops a waiting draft', async () => {
  const r = dynamoRig();
  const c0 = (await r.store.read(alice, undefined)).cursor;
  const draft = (content: string, streaming = true): StudioEvent => ({
    type: 'chat.message',
    userId: 'alice',
    data: { id: 'm1', content, meta: { streaming } },
  });
  r.clock.t += 10;
  for (let i = 1; i <= 10; i++) {
    r.store.append(draft(`v${i}`));
    r.clock.t += 80; // 10 drafts in 800 ms
  }
  await r.store.flush();
  const stored = () => [...r.db.items.values()].filter((it) => it.PK.S?.startsWith('EVENTS#')).length;
  assert.equal(stored(), 2, 'the first at once, the newest at flush');
  r.clock.t += 1100; // a new window: written at once
  r.store.append(draft('v11'));
  r.clock.t += 100;
  r.store.append(draft('v12')); // waits for its window
  r.store.append(draft('final', false)); // the final reply: always written, v12 is dropped
  await r.store.flush();
  r.tick();
  const got = (await r.store.read(alice, c0)).events.map((e) => (e.data as { content: string }).content);
  assert.deepEqual(got, ['final']);
  assert.equal(stored(), 4, 'v1, v10, v11, final');
});

test('dynamodb: a waiting draft is written when its window ends (timer)', async () => {
  const r = dynamoRig({ coalesceMs: 20 });
  r.store.append({ type: 'chat.message', userId: 'alice', data: { id: 'm2', meta: { streaming: true }, content: 'a' } });
  r.store.append({ type: 'chat.message', userId: 'alice', data: { id: 'm2', meta: { streaming: true }, content: 'b' } });
  await new Promise((res) => setTimeout(res, 60));
  await r.store.flush();
  const bodies = [...r.db.items.values()].map((it) => JSON.parse(it.e.S!).data.content);
  assert.deepEqual(bodies, ['a', 'b']);
});

test('dynamodb: an event too big for an item is stored as a resync marker for its viewer', async () => {
  const r = dynamoRig();
  const c0 = (await r.store.read(alice, undefined)).cursor;
  r.clock.t += 10;
  await r.store.append({ type: 'task', userId: 'alice', data: { big: 'x'.repeat(300 * 1024) } });
  r.tick();
  assert.deepEqual((await r.store.read(alice, c0)).events, [{ type: 'resync', userId: 'alice', data: { type: 'task' } }]);
});

test('superseded snapshots in one batch are dropped, other events keep their order', () => {
  const p = (taskId: string, n: number): StudioEvent => ({ type: 'task.progress', data: { taskId, n } });
  const out = dropSuperseded([p('a', 1), { type: 'task', data: { n: 2 } }, p('b', 3), p('a', 4)]);
  assert.deepEqual(
    out.map((e) => (e.data as { n: number }).n),
    [2, 3, 4],
  );
});
