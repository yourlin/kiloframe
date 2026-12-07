/**
 * SecretStore and Semaphore, both implementations: the environment / in-memory ones used locally, and the Secrets
 * Manager / DynamoDB ones driven by fake clients (no AWS calls).
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DeleteItemCommand, PutItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import type { GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-secsem-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { EnvSecretStore, SecretsManagerStore, secrets } = await import('../src/secrets.ts');
const { MemorySemaphore, DynamoSemaphore, semaphore } = await import('../src/semaphore.ts');
const { CancelledError } = await import('../src/providers/types.ts');
const { MODE } = await import('../src/mode.ts');

const tick = () => new Promise((r) => setImmediate(r));

test('local mode is the default', () => {
  assert.equal(MODE, 'local');
  assert.ok(secrets instanceof EnvSecretStore);
  assert.ok(semaphore instanceof MemorySemaphore);
});

test('KILOFRAME_MODE=cloud picks the cloud implementations and needs a table name', () => {
  const run = (env: Record<string, string>) =>
    spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '-e',
        "const s = await import('./src/secrets.ts'); const m = await import('./src/semaphore.ts'); console.log(s.secrets.constructor.name, m.semaphore.constructor.name);",
      ],
      { cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, MUSE_DATA_DIR: TEST_DATA, ...env }, encoding: 'utf8' },
    );
  const ok = run({ KILOFRAME_MODE: 'cloud', KILOFRAME_TABLE: 'kf' });
  assert.equal(ok.stdout.trim(), 'SecretsManagerStore DynamoSemaphore', ok.stderr);
  const missing = run({ KILOFRAME_MODE: 'cloud', KILOFRAME_TABLE: '' });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /KILOFRAME_MODE=cloud needs KILOFRAME_TABLE/);
});

test('env secret store: trimmed value, unset or blank is undefined', async () => {
  const s = new EnvSecretStore({ FAL_KEY: '  abc1234 \n', KIE_API_KEY: '  ' });
  assert.equal(await s.get('FAL_KEY'), 'abc1234');
  assert.equal(await s.get('KIE_API_KEY'), undefined);
  assert.equal(await s.get('ARK_API_KEY'), undefined);
});

test('secrets manager store: prefix, missing secret, cache expiry, errors not cached', async () => {
  let now = 1_000_000;
  const calls: string[] = [];
  const values: Record<string, string> = { 'kf/saas/FAL_KEY': ' v1 ' };
  let fail = false;
  const client = {
    async send(cmd: GetSecretValueCommand) {
      const id = cmd.input.SecretId!;
      calls.push(id);
      if (fail) throw Object.assign(new Error('throttled'), { name: 'ThrottlingException' });
      if (!(id in values)) throw Object.assign(new Error('not found'), { name: 'ResourceNotFoundException' });
      return { SecretString: values[id] };
    },
  };
  const s = new SecretsManagerStore({ prefix: 'kf/saas/', client, ttlMs: 1000, now: () => now });
  assert.equal(await s.get('FAL_KEY'), 'v1');
  assert.equal(await s.get('KLING_API_KEY'), undefined);
  values['kf/saas/FAL_KEY'] = 'v2';
  values['kf/saas/KLING_API_KEY'] = 'k1';
  // Within the TTL: cached, including the missing one
  assert.equal(await s.get('FAL_KEY'), 'v1');
  assert.equal(await s.get('KLING_API_KEY'), undefined);
  assert.deepEqual(calls, ['kf/saas/FAL_KEY', 'kf/saas/KLING_API_KEY']);
  now += 1001;
  assert.equal(await s.get('FAL_KEY'), 'v2');
  assert.equal(await s.get('KLING_API_KEY'), 'k1');
  assert.equal(calls.length, 4);
  now += 1001;
  fail = true;
  await assert.rejects(s.get('FAL_KEY'), /throttled/);
  fail = false;
  assert.equal(await s.get('FAL_KEY'), 'v2');
  assert.equal(calls.length, 6);
});

test('memory semaphore: limit, FIFO hand-off, double release', async () => {
  const sem = new MemorySemaphore();
  const sig = new AbortController().signal;
  const r1 = await sem.acquire('k', 2, sig);
  const r2 = await sem.acquire('k', 2, sig);
  const order: number[] = [];
  const waits = [3, 4, 5].map((n) => sem.acquire('k', 2, sig).then((r) => (order.push(n), r)));
  await tick();
  assert.deepEqual(order, []);
  // Another key is independent
  (await sem.acquire('other', 1, sig))();
  r1();
  r1(); // no-op: does not free a second place
  await tick();
  assert.deepEqual(order, [3]);
  r2();
  await tick();
  assert.deepEqual(order, [3, 4]);
  const [r3, r4, r5p] = [await waits[0], await waits[1], waits[2]];
  // A newcomer does not jump the queue while someone waits
  const late = sem.acquire('k', 2, sig).then((r) => (order.push(6), r));
  r3();
  await tick();
  assert.deepEqual(order, [3, 4, 5]);
  r4();
  await tick();
  assert.deepEqual(order, [3, 4, 5, 6]);
  (await r5p)();
  (await late)();
});

test('memory semaphore: cancel while waiting, and an already aborted signal', async () => {
  const sem = new MemorySemaphore();
  const r1 = await sem.acquire('k', 1, new AbortController().signal);
  const ac = new AbortController();
  const waiting = sem.acquire('k', 1, ac.signal);
  const next = sem.acquire('k', 1, new AbortController().signal);
  ac.abort();
  await assert.rejects(waiting, CancelledError);
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(sem.acquire('k', 1, aborted.signal), CancelledError);
  r1();
  // The cancelled waiter left the queue: the place goes to the next one
  (await next)();
});

type DynamoCmd = PutItemCommand | UpdateItemCommand | DeleteItemCommand;
function fakeDynamo() {
  const items = new Map<string, Record<string, any>>();
  const calls: { op: string; input: any }[] = [];
  let nowSec = 0;
  const client = {
    async send(cmd: DynamoCmd) {
      const op = cmd.constructor.name;
      const input = cmd.input as any;
      calls.push({ op, input });
      const id = (k: any) => `${k.PK.S}|${k.SK.S}`;
      const conflict = () => Object.assign(new Error('conditional'), { name: 'ConditionalCheckFailedException' });
      if (op === 'PutItemCommand') {
        assert.equal(input.ConditionExpression, 'attribute_not_exists(PK) OR expiresAt < :now');
        const cur = items.get(id(input.Item));
        if (cur && Number(cur.expiresAt.N) >= Number(input.ExpressionAttributeValues[':now'].N)) throw conflict();
        items.set(id(input.Item), input.Item);
      } else {
        const cur = items.get(id(input.Key));
        if (!cur || cur.holder.S !== input.ExpressionAttributeValues[':me'].S) throw conflict();
        if (op === 'DeleteItemCommand') items.delete(id(input.Key));
        else cur.expiresAt = input.ExpressionAttributeValues[':exp'];
      }
      return {};
    },
  };
  return { client, items, calls, setNow: (s: number) => (nowSec = s), now: () => nowSec * 1000 };
}

test('dynamo semaphore: conditional put, TTL field, retry after conflict, release', async () => {
  const f = fakeDynamo();
  f.setNow(1000);
  const sleeps: number[] = [];
  const sem = new DynamoSemaphore({
    table: 'kf',
    client: f.client,
    leaseMs: 60_000,
    now: f.now,
    sleep: async (ms) => {
      sleeps.push(ms);
      if (sleeps.length === 2) release1(); // another holder finishes while we back off
      await tick();
    },
  });
  const sig = new AbortController().signal;
  const release1 = await sem.acquire('saas:fal:video', 1, sig);
  assert.equal(f.items.size, 1);
  const [item] = f.items.values();
  assert.equal(item.PK.S, 'SEM#saas:fal:video');
  assert.equal(item.SK.S, 'SLOT#0');
  assert.equal(item.expiresAt.N, '1060'); // now + lease, epoch seconds (the table's TTL attribute)
  assert.equal(f.calls[0].input.TableName, 'kf');

  // Full: conflicts, backs off (growing), retries and gets the place once it is released
  const release2 = await sem.acquire('saas:fal:video', 1, sig);
  assert.ok(sleeps.length >= 2);
  assert.ok(sleeps[1] >= 500 && sleeps[1] <= 1000); // round 1: 1000 ms with jitter
  const puts = f.calls.filter((c) => c.op === 'PutItemCommand');
  assert.ok(puts.length >= 3);
  const holder2 = [...f.items.values()][0].holder.S;
  assert.notEqual(holder2, item.holder.S);

  release2();
  release2(); // no-op
  await tick();
  assert.equal(f.items.size, 0);
  const deletes = f.calls.filter((c) => c.op === 'DeleteItemCommand');
  assert.equal(deletes.length, 2);
  assert.equal(deletes[1].input.ConditionExpression, 'holder = :me');
  assert.equal(deletes[1].input.ExpressionAttributeValues[':me'].S, holder2);
});

test('dynamo semaphore: an expired place is taken over; the old holder cannot delete it', async () => {
  const f = fakeDynamo();
  f.setNow(1000);
  const sem = new DynamoSemaphore({ table: 'kf', client: f.client, leaseMs: 30_000, now: f.now });
  const sig = new AbortController().signal;
  const crashed = await sem.acquire('k', 1, sig);
  f.setNow(1031); // lease ran out with no renewal (the instance died)
  const fresh = await sem.acquire('k', 1, sig);
  crashed(); // late release of the old holder: condition fails, the new holder keeps the place
  await tick();
  assert.equal(f.items.size, 1);
  fresh();
  await tick();
  assert.equal(f.items.size, 0);
});

test('dynamo semaphore: limit spreads over slots; cancel while backing off', async () => {
  const f = fakeDynamo();
  f.setNow(1000);
  const sem = new DynamoSemaphore({ table: 'kf', client: f.client, now: f.now, minBackoffMs: 5, maxBackoffMs: 10 });
  const sig = new AbortController().signal;
  const a = await sem.acquire('k', 2, sig);
  const b = await sem.acquire('k', 2, sig);
  assert.deepEqual([...f.items.values()].map((i) => i.SK.S).sort(), ['SLOT#0', 'SLOT#1']);
  const ac = new AbortController();
  const waiting = sem.acquire('k', 2, ac.signal);
  setTimeout(() => ac.abort(), 30);
  await assert.rejects(waiting, CancelledError);
  // Other errors are not retried
  const broken = new DynamoSemaphore({
    table: 'kf',
    client: { send: async () => Promise.reject(Object.assign(new Error('denied'), { name: 'AccessDeniedException' })) },
  });
  await assert.rejects(broken.acquire('k', 1, sig), /denied/);
  a();
  b();
});

test('dynamo semaphore: the holder renews its lease', async () => {
  const f = fakeDynamo();
  f.setNow(1000);
  const sem = new DynamoSemaphore({ table: 'kf', client: f.client, leaseMs: 60, now: f.now });
  const release = await sem.acquire('k', 1, new AbortController().signal);
  f.setNow(2000);
  await new Promise((r) => setTimeout(r, 50));
  const updates = f.calls.filter((c) => c.op === 'UpdateItemCommand');
  assert.ok(updates.length >= 1);
  assert.equal(updates[0].input.ConditionExpression, 'holder = :me');
  assert.equal([...f.items.values()][0].expiresAt.N, '2001');
  release();
  await tick();
  const n = f.calls.length;
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(f.calls.length, n); // no renewals after release
});

test('tryAcquire takes a free place at once or answers null, both implementations', async () => {
  const f = fakeDynamo();
  f.setNow(1000);
  for (const sem of [new MemorySemaphore(), new DynamoSemaphore({ table: 'kf', client: f.client, now: f.now })]) {
    const first = await sem.tryAcquire('export:t1', 1);
    assert.ok(first);
    assert.equal(await sem.tryAcquire('export:t1', 1), null, 'taken: no waiting');
    assert.ok(await sem.tryAcquire('export:t2', 1), 'another key is free');
    first();
    await tick();
    const again = await sem.tryAcquire('export:t1', 1);
    assert.ok(again, 'free again after release');
    again();
  }
});

test('named holders (a cloud task across its steps): idempotent per holder, the limit across holders, drop, expiry', async () => {
  const { FakeDynamo } = await import('./fake-dynamo.ts');
  let at = 1_000_000;
  const table = new FakeDynamo();
  for (const sem of [new MemorySemaphore(), new DynamoSemaphore({ table: 'kf', client: table as any, now: () => at })]) {
    assert.equal(await sem.hold('tasks', 2, 'a', 60_000), true);
    assert.equal(await sem.hold('tasks', 2, 'a', 60_000), true, 'held already: a renewal');
    assert.equal(await sem.hold('tasks', 2, 'b', 60_000), true);
    assert.equal(await sem.hold('tasks', 2, 'c', 60_000), false, 'two places, both held');
    await sem.drop('tasks', 'a');
    await sem.drop('tasks', 'nobody'); // not a holder: nothing happens
    assert.equal(await sem.hold('tasks', 2, 'c', 60_000), true, "a's place");
    assert.equal(await sem.hold('tasks', 2, 'a', 60_000), false);
    await sem.drop('tasks', 'b');
    await sem.drop('tasks', 'c');
  }
  // DynamoDB: a holder that never drops its place loses it after the lease (a crashed step); no table scan needed
  const sem = new DynamoSemaphore({ table: 'kf', client: table as any, now: () => at });
  assert.equal(await sem.hold('saas:x', 1, 'job-1', 60_000), true);
  assert.equal(await sem.hold('saas:x', 1, 'job-2', 60_000), false);
  at += 61_000;
  assert.equal(await sem.hold('saas:x', 1, 'job-2', 60_000), true);
  await sem.drop('saas:x', 'job-1'); // its place is job-2's now: left alone
  assert.equal(await sem.hold('saas:x', 1, 'job-3', 60_000), false);
});
