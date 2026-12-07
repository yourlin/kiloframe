/**
 * Scheduler (local timers / cloud registry) and the cloud side of SQS completion notifications.
 * This file runs in cloud mode (KILOFRAME_MODE=cloud): no timer starts, runScheduled runs a job by name, the SQS long
 * polling loop stays off and a batch handed to handleNotificationBatch is dispatched to the waiting task.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-sched-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
process.env.KILOFRAME_MODE = 'cloud';
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { LocalScheduler, CloudScheduler, scheduler, runScheduled } = await import('../src/scheduler.ts');
const { handleNotificationBatch, waitForNotification, startNotificationLoop, notificationStatus } =
  await import('../src/providers/notifications.ts');
// registers the deploy log pruning job at module load
await import('../src/deploy.ts');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('local scheduler: runs each job on its interval, keeps running after an error, first registration wins', async () => {
  const s = new LocalScheduler();
  let a = 0;
  let b = 0;
  s.register('a', 10, () => {
    a++;
    throw new Error('boom');
  });
  s.register('a', 10, () => (b += 100)); // ignored
  s.register('b', 10, async () => {
    b++;
    throw new Error('async boom');
  });
  await sleep(80);
  s.stop();
  assert.ok(a >= 3, `a ran ${a} times`);
  assert.ok(b >= 3 && b < 100, `b ran ${b}`);
  const after = a;
  await sleep(30);
  assert.equal(a, after, 'stopped');
  assert.deepEqual(s.jobs(), [
    { name: 'a', intervalMs: 10 },
    { name: 'b', intervalMs: 10 },
  ]);
  await s.run('b').catch(() => {});
  assert.ok(b > 3);
});

test('local scheduler: timers are unref-ed (they never keep the process alive)', async () => {
  const s = new LocalScheduler();
  const handles = () => process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length;
  const before = handles();
  s.register('idle', 60_000, () => {});
  assert.equal(handles(), before, 'an unref-ed interval is not an active resource');
  s.stop();
});

test('cloud scheduler: register starts nothing; run(name) runs the job and propagates its error', async () => {
  const s = new CloudScheduler();
  let n = 0;
  s.register('tick', 10, () => n++);
  s.register('fail', 10, async () => {
    throw new Error('job failed');
  });
  await sleep(40);
  assert.equal(n, 0);
  await s.run('tick');
  assert.equal(n, 1);
  await assert.rejects(s.run('fail'), /job failed/);
  await assert.rejects(s.run('nope'), /no scheduled job named nope/);
});

test('cloud mode: the module scheduler is the cloud one and existing periodic jobs are registered with it', async () => {
  assert.ok(scheduler instanceof CloudScheduler);
  assert.deepEqual(
    scheduler.jobs().find((j) => j.name === 'deploy.pruneFailedLogs'),
    { name: 'deploy.pruneFailedLogs', intervalMs: 3600_000 },
  );
  await runScheduled('deploy.pruneFailedLogs'); // no log dir yet: a no-op
  await assert.rejects(runScheduled('missing'));
});

test('cloud mode: the SQS long polling loop does not start', () => {
  startNotificationLoop();
  assert.equal(notificationStatus().running, false);
});

test('handleNotificationBatch: raw and SNS-wrapped messages reach the waiting task, junk is skipped', async () => {
  const ac = new AbortController();
  const done = waitForNotification('inf-1', ac.signal);
  const failed = waitForNotification('inf-2', ac.signal);
  const before = notificationStatus().received;
  const n = handleNotificationBatch([
    { body: JSON.stringify({ inferenceId: 'inf-1', invocationStatus: 'Completed', responseParameters: { outputLocation: 's3://b/out' } }) },
    {
      body: JSON.stringify({
        Type: 'Notification',
        Message: JSON.stringify({ inferenceId: 'inf-2', invocationStatus: 'Failed', failureReason: 'OOM' }),
      }),
    },
    { body: 'not json' },
    { body: JSON.stringify({ hello: 'world' }) },
    {},
  ]);
  assert.equal(n, 2);
  assert.equal(notificationStatus().received - before, 2);
  const a = await done;
  assert.equal(a.invocationStatus, 'Completed');
  assert.equal(a.outputLocation, 's3://b/out');
  const b = await failed;
  assert.equal(b.invocationStatus, 'Failed');
  assert.equal(b.failureReason, 'OOM');
  assert.equal(notificationStatus().waiting, 0);
  // a notification that arrived before anyone waited is still found
  const late = await waitForNotification('inf-1', ac.signal);
  assert.equal(late.outputLocation, 's3://b/out');
});
