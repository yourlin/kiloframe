/**
 * Cloud task runner, nodes longer than one step: human review decided from another instance (and timed out), quality
 * check re-roll up to the hand-over to a person, an input waiting for another task, an external service polled through
 * Wait states, renders in the Render Map, ffmpeg nodes forwarded to the media step Lambda, the sweep that answers a
 * SageMaker token without its notification, and the task slots of maxConcurrentTasks. The real state machine runs in
 * fake-sfn.ts; SQLite repository, mock providers, mocked vendor, fake Lambdas, no AWS.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-sfn-long-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
process.env.FAL_KEY = 'test-fal-key-1234';
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));

const { repo, now, uid, json } = await import('../src/repo/index.ts');
await repo.init();
const tasks = await import('../src/tasks.ts');
const { createSfnTaskRunner, executionName } = await import('../src/sfn/runner.ts');
const { handleStep, MEDIA_NODES, TASK_SLOTS } = await import('../src/sfn/step.ts');
const { workflowDefinition } = await import('../src/sfn/definition.ts');
const { setReviewSfnClient } = await import('../src/sfn/review.ts');
const { sweepInferenceCallbacks } = await import('../src/sfn/sweep.ts');
const { submitReview, RetryUpstreamError } = await import('../src/human.ts');
const { DetachedError, ParkedError } = await import('../src/providers/types.ts');
const { inferenceIdOf } = await import('../src/providers/sagemaker.ts');
const { MemorySemaphore, semaphore: vendorSlots } = await import('../src/semaphore.ts');
const { updateSettings } = await import('../src/settings.ts');
const { FakeSfn } = await import('./fake-sfn.ts');
const { createSession } = await import('../src/auth.ts');
const { registerRoutes } = await import('../src/routes.ts');
type WorkflowGraph = import('@kiloframe/shared').WorkflowGraph;
type NodeRunState = import('@kiloframe/shared').NodeRunState;

const SM = 'arn:aws:states:xx-test-1:111111111111:stateMachine:kiloframe-workflow';
const STEP_FN = 'arn:aws:lambda:xx-test-1:111111111111:function:step';
const RENDER_FN = 'arn:aws:lambda:xx-test-1:111111111111:function:render';
const MEDIA_FN = 'kiloframe-media-step';

const userId = uid();
await repo.users.create({
  id: userId,
  username: 'long',
  display_name: null,
  password_hash: 'x',
  role: 'admin',
  must_change_password: 0,
  disabled: 0,
  created_at: now(),
  updated_at: now(),
});
const projectId = uid();
await repo.projects.create({
  id: projectId,
  owner_id: userId,
  name: 'p',
  description: '',
  cover_color: null,
  created_at: now(),
  updated_at: now(),
});

const node = (id: string, type: string, params: Record<string, unknown> = {}) => ({ id, type, position: { x: 0, y: 0 }, data: { params } });
const edge = (s: string, sh: string, t: string, th: string) => ({
  id: `${s}-${t}`,
  source: s,
  sourceHandle: sh,
  target: t,
  targetHandle: th,
});
const states = async (id: string) => json<Record<string, NodeRunState>>((await repo.tasks.get(id))!.node_states_json, {});
const until = async (fn: () => boolean | Promise<boolean>, ms = 30_000) => {
  const t0 = Date.now();
  while (!(await fn())) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 20));
  }
};

/**
 * The real definition on a fake Step Functions (one state machine second = `secondMs`), its Step tasks going to the
 * step handler, the render Lambda to `render`, ffmpeg nodes through a fake media step Lambda (`media.calls`)
 */
function cloud(o: { secondMs?: number; render?: (event: any) => Promise<unknown>; withMedia?: boolean } = {}) {
  const semaphore = new MemorySemaphore();
  const media = { calls: [] as any[] };
  // eslint-disable-next-line prefer-const
  let runner: ReturnType<typeof createSfnTaskRunner>;
  const mediaLambda = {
    async send(cmd: any) {
      media.calls.push(cmd.input);
      const event = JSON.parse(Buffer.from(cmd.input.Payload).toString('utf8'));
      // An asynchronous invoke: the media step runs on its own and answers the token itself
      setImmediate(() => void handleStep(event, { sfn, semaphore, pump: () => runner.pump() }).catch(() => {}));
      return { StatusCode: 202 };
    },
  };
  const sfn: InstanceType<typeof FakeSfn> = new FakeSfn(
    workflowDefinition({ stepFunctionArn: STEP_FN, renderFunctionArn: RENDER_FN }),
    (arn, payload) => {
      if (arn === RENDER_FN) return o.render ? o.render(payload) : Promise.reject(new Error('no render Lambda'));
      assert.equal(arn, STEP_FN);
      return handleStep(payload, {
        sfn,
        semaphore,
        pump: () => runner.pump(),
        mediaStep: o.withMedia ? { functionName: MEDIA_FN, lambda: mediaLambda } : undefined,
      });
    },
    { secondMs: o.secondMs ?? 1 },
  );
  runner = createSfnTaskRunner({ stateMachineArn: SM, client: sfn, semaphore });
  tasks.setTaskRunner(runner);
  setReviewSfnClient(sfn);
  const execution = async (id: string) =>
    sfn.executions.get(`${SM.replace(':stateMachine:', ':execution:')}:${executionName((await repo.tasks.get(id))!)}`)!;
  return { sfn, runner, execution, semaphore, media };
}
// A failed case must not leave executions polling (their Wait timers would keep the test process alive)
test.afterEach(async () => {
  for (const status of ['queued', 'running'] as const)
    for (const t of await repo.tasks.listByStatus(status)) await tasks.cancelTask(t.id).catch(() => {});
});
test.after(() => {
  tasks.setTaskRunner(undefined);
  setReviewSfnClient(null);
});

/** A task with test-only node types (createTask checks types against the catalog), started by the runner */
async function rawTask(graph: WorkflowGraph, title = 'Raw') {
  const id = uid();
  await repo.tasks.create({
    id,
    project_id: projectId,
    workflow_id: null,
    chat_id: null,
    title,
    source: 'test',
    module: 'workflow',
    status: 'queued',
    progress: 0,
    graph_json: JSON.stringify(graph),
    node_states_json: JSON.stringify(Object.fromEntries(graph.nodes.map((n) => [n.id, { status: 'pending' }]))),
    provider: '{}',
    created_by: userId,
    created_at: now(),
    batch_id: null,
  });
  await (await tasks.taskRunner()).start(id);
  return id;
}

/** As on another cloud instance: cloud mode and the state machine set (the repo stays SQLite) */
async function asCloud<T>(fn: () => Promise<T>) {
  const saved = { mode: process.env.KILOFRAME_MODE, sm: process.env.KILOFRAME_STATE_MACHINE };
  process.env.KILOFRAME_MODE = 'cloud';
  process.env.KILOFRAME_STATE_MACHINE = SM;
  try {
    return await fn();
  } finally {
    if (saved.mode === undefined) delete process.env.KILOFRAME_MODE;
    else process.env.KILOFRAME_MODE = saved.mode;
    if (saved.sm === undefined) delete process.env.KILOFRAME_STATE_MACHINE;
    else process.env.KILOFRAME_STATE_MACHINE = saved.sm;
  }
}
/** submitReview as a route on another instance calls it */
const submitAsCloud = (taskId: string, nodeId: string, d: Parameters<typeof submitReview>[2]) =>
  asCloud(() => submitReview(taskId, nodeId, d));

/** The review route (registered as on this machine; the calls run as in the cloud) */
const routes = Fastify();
await routes.register(cookie);
await registerRoutes(routes);
test.after(() => routes.close());
const routeHeaders = { cookie: `kf_sid=${await createSession(userId)}` };

const reviewGraph = (timeoutHours: number): WorkflowGraph => ({
  nodes: [
    node('txt', 'input.text', { text: 'draft' }),
    node('rv', 'human.review', { instructions: 'check it', allowEdit: true, timeoutHours }),
    node('out', 'output.text'),
  ],
  edges: [edge('txt', 'text', 'rv', 'value'), edge('rv', 'value', 'out', 'value')],
});

test('human review: the node parks, its token waits in the repository, a decision from another instance resumes it', async () => {
  const { sfn, execution } = cloud();
  const id = await tasks.createTask({ projectId, graph: reviewGraph(24), title: 'Review', source: 'test', userId });
  await until(async () => (await states(id)).rv?.review?.status === 'waiting' && sfn.waiting === 1);
  const rv = (await states(id)).rv;
  assert.equal(rv.status, 'running');
  // 24 hours, as asked (under the cloud cap)
  assert.ok(Math.abs(rv.review!.deadline! - rv.review!.requestedAt! - 24 * 3600_000) < 5000);
  assert.ok((await repo.notifications.list(userId, 10)).some((n) => n.task_id === id && /waiting for your review/.test(n.title)));
  // Not waiting: refused
  assert.equal(await submitAsCloud(id, 'txt', { decision: 'approve' }), false);
  assert.equal(await submitAsCloud(id, 'rv', { decision: 'approve', value: 'edited draft', reviewer: 'ann' }), true);
  // Decided already: a second decision is refused as a conflict
  assert.equal(await submitAsCloud(id, 'rv', { decision: 'reject' }), 'decided');
  const ex = await execution(id);
  await ex.done;
  assert.equal(ex.status, 'SUCCEEDED', JSON.stringify(ex.error));
  const st = await states(id);
  assert.equal(st.rv.review?.status, 'approved');
  assert.equal(st.rv.review?.reviewer, 'ann');
  assert.equal(st.rv.reviewDecision, undefined);
  assert.equal((st.out.outputs as any).value, 'edited draft');
  assert.deepEqual(
    sfn.steps.filter((s) => s.nodeId === 'rv').map((s) => `${s.action}:${s.answer}`),
    ['node:review', 'park:notified', 'node:succeeded'],
  );
  assert.equal(sfn.waiting, 0);
});

test('human review: two decisions at the same moment -> the first lands, the second gets a 409 conflict', async () => {
  const { execution } = cloud();
  const id = await tasks.createTask({ projectId, graph: reviewGraph(24), title: 'Race', source: 'test', userId });
  await until(async () => (await states(id)).rv?.review?.status === 'waiting');
  // Both pass the "waiting, undecided" read before either writes: only the conditional write tells them apart
  const results = await Promise.all([
    submitAsCloud(id, 'rv', { decision: 'approve', value: 'from ann', reviewer: 'ann' }),
    submitAsCloud(id, 'rv', { decision: 'reject', comment: 'no', reviewer: 'bob' }),
  ]);
  assert.deepEqual([...results].sort(), ['decided', true].sort());
  const winner = results[0] === true ? 'ann' : 'bob';
  const ex = await execution(id);
  await ex.done;
  const st = await states(id);
  assert.equal(st.rv.review?.reviewer, winner, 'the decision that landed is the one applied');
  assert.equal(st.rv.review?.status, winner === 'ann' ? 'approved' : 'rejected');
  // Through the route: a decision after another one is a 409 with its own message, in the user's language
  for (const [lang, re] of [
    ['en', /^Someone else already submitted a decision for this review/],
    ['zh', /^该节点已有其他人提交了审核决定/],
  ] as const) {
    await repo.users.update(userId, { prefs_json: JSON.stringify({ language: lang }) });
    const res = await asCloud(() =>
      routes.inject({ method: 'POST', url: `/api/tasks/${id}/review/rv`, headers: routeHeaders, payload: { decision: 'approve' } }),
    );
    assert.equal(res.statusCode, 409);
    assert.match(res.json().error, re);
  }
  await repo.users.update(userId, { prefs_json: '{}' });
});

test('human review: no decision in time -> Review times out, the node records it and the task fails', async () => {
  const { execution } = cloud({ secondMs: 2 });
  // 0.0005 h = 1.8 s -> a 2-second wait, 4 ms here
  const id = await tasks.createTask({ projectId, graph: reviewGraph(0.0005), title: 'Late', source: 'test', userId });
  await until(async () => (await repo.tasks.get(id))!.status === 'failed');
  await (
    await execution(id)
  ).done;
  const st = await states(id);
  assert.equal(st.rv.review?.status, 'expired');
  assert.match((await repo.tasks.get(id))!.error ?? '', /Review timed out/);
  // A decision now finds nothing waiting
  assert.equal(await submitAsCloud(id, 'rv', { decision: 'approve' }), false);
});

test('quality check: re-roll through the Reroll loop N times, then handed to a person, approved', async () => {
  const { sfn, execution } = cloud();
  const graph: WorkflowGraph = {
    nodes: [
      node('gen', 'image.generate', {
        prompt: 'cat',
        model_id: 'Tongyi-MAI/Z-Image-Turbo',
        aspect: '1:1',
        long_edge: '1024',
        num_images: 1,
        seed: 1,
      }),
      node('qc', 'quality.check', { mode: 'technical', onFail: 'retry', maxRetries: 2, minEdge: 99999, timeoutHours: 0 }),
      node('out', 'output.save', { name: 'x' }),
    ],
    edges: [edge('gen', 'image', 'qc', 'value'), edge('qc', 'value', 'out', 'media')],
  };
  const id = await tasks.createTask({ projectId, graph, title: 'QC', source: 'test', userId });
  await until(async () => (await states(id)).qc?.review?.status === 'waiting' && sfn.waiting === 1);
  const st = await states(id);
  assert.equal(st.qc.attempts, 2, 'two automatic re-rolls');
  // No time-out asked: the cloud waits its longest (7 days)
  assert.ok(Math.abs(st.qc.review!.deadline! - st.qc.review!.requestedAt! - 7 * 24 * 3600_000) < 5000);
  assert.equal(await repo.assets.countByTask(id, ['image']), 3, '1 original + 2 re-rolls');
  const seed = json<WorkflowGraph>((await repo.tasks.get(id))!.graph_json, { nodes: [], edges: [] }).nodes.find((n) => n.id === 'gen')!.data
    .params.seed;
  assert.notEqual(seed, 1, 'new seed after the re-roll');
  assert.deepEqual(
    sfn.steps.filter((s) => s.action === 'node').map((s) => `${s.nodeId}:${s.answer}`),
    ['gen:succeeded', 'qc:reroll', 'gen:succeeded', 'qc:reroll', 'gen:succeeded', 'qc:review'],
  );
  assert.equal(await submitAsCloud(id, 'qc', { decision: 'approve', comment: 'fine' }), true);
  const ex = await execution(id);
  await ex.done;
  assert.equal(ex.status, 'SUCCEEDED', JSON.stringify(ex.error));
  assert.equal((await repo.tasks.get(id))!.status, 'succeeded');
  assert.match(String(((await states(id)).qc.outputs as any).report), /Human decision: let through/);
});

// A check that passes or asks for a re-roll by a script, one entry per run of the node in the task
const qcScript = new Map<string, boolean[]>();
const qcRuns = new Map<string, number>();
tasks.EXECUTORS['test.qc'] = async (ctx) => {
  const key = `${ctx.taskId}:${ctx.nodeId}`;
  const run = qcRuns.get(key) ?? 0;
  qcRuns.set(key, run + 1);
  if (qcScript.get(ctx.nodeId)![run] === false) throw new RetryUpstreamError(`${ctx.nodeId} failed`, (ctx.state.attempts ?? 0) + 1);
  return { value: ctx.inputs.value };
};
test.after(() => delete tasks.EXECUTORS['test.qc']);

test('quality check inside a re-roll re-rolls too (iteratively, as on this machine) instead of failing the task', async () => {
  // gen -> inner -> outer -> save: the outer check fails once; in its re-roll the inner check fails once
  qcScript.set('inner', [true, false, true]).set('outer', [false, true]);
  const graph = (): WorkflowGraph => ({
    nodes: [
      node('gen', 'image.generate', { prompt: 'cat', model_id: 'Tongyi-MAI/Z-Image-Turbo', num_images: 1, seed: 1 }),
      node('inner', 'test.qc'),
      node('outer', 'test.qc'),
      node('save', 'output.save', { name: 'x' }),
    ],
    edges: [edge('gen', 'image', 'inner', 'value'), edge('inner', 'value', 'outer', 'value'), edge('outer', 'value', 'save', 'media')],
  });
  const runs = (id: string) => ['inner', 'outer'].map((n) => qcRuns.get(`${id}:${n}`));

  const { sfn, execution } = cloud();
  const id = await rawTask(graph(), 'Nested QC');
  const ex = await execution(id);
  await ex.done;
  assert.equal(ex.status, 'SUCCEEDED', JSON.stringify(ex.error));
  assert.equal((await repo.tasks.get(id))!.status, 'succeeded');
  assert.equal(await repo.assets.countByTask(id, ['image']), 3, '1 original + the outer re-roll + the inner re-roll');
  assert.deepEqual(runs(id), [3, 2]);
  assert.deepEqual(
    sfn.steps.filter((s) => s.action === 'node').map((s) => `${s.nodeId}:${s.answer}`),
    [
      'gen:succeeded',
      'inner:succeeded',
      'outer:reroll', // the check fails: gen and inner run again in the Reroll loop
      'gen:succeeded',
      'inner:deferred', // inside the loop the inner check fails: gen reset, left pending
      'outer:reroll', // back from the loop, gen and inner are pending: through the loop again
      'gen:succeeded',
      'inner:succeeded',
      'outer:succeeded',
      'save:succeeded',
    ],
  );
  const st = await states(id);
  assert.equal(st.inner.attempts, 1);
  assert.equal(st.outer.attempts, 1);

  // The same graph on this machine: the same runs and re-rolls
  tasks.setTaskRunner(undefined);
  const local = await rawTask(graph(), 'Nested QC local');
  await until(async () => ['succeeded', 'failed'].includes((await repo.tasks.get(local))!.status));
  assert.equal((await repo.tasks.get(local))!.status, 'succeeded', (await repo.tasks.get(local))!.error ?? '');
  assert.equal(await repo.assets.countByTask(local, ['image']), 3);
  assert.deepEqual(runs(local), [3, 2]);
});

test('input with fromTaskId: polled through Wait states until the other task succeeds, then its asset', async () => {
  const { sfn, execution } = cloud();
  // The source task: an image held at a review
  const src = await tasks.createTask({
    projectId,
    graph: {
      nodes: [
        node('gen', 'image.generate', { prompt: 'dog', model_id: 'Tongyi-MAI/Z-Image-Turbo', num_images: 1 }),
        node('rv', 'human.review', { timeoutHours: 1 }),
      ],
      edges: [edge('gen', 'image', 'rv', 'value')],
    },
    title: 'Source',
    source: 'test',
    userId,
  });
  await until(async () => (await states(src)).rv?.review?.status === 'waiting');
  const id = await tasks.createTask({
    projectId,
    graph: {
      nodes: [node('img', 'input.image', { fromTaskId: src }), node('save', 'output.save')],
      edges: [edge('img', 'image', 'save', 'media')],
    },
    title: 'Uses source',
    source: 'test',
    userId,
  });
  await until(() => sfn.waits.filter((w) => w === tasks.FROM_TASK_POLL_SECONDS).length >= 2);
  const waiting = (await states(id)).img;
  assert.equal(waiting.status, 'running');
  assert.ok(Number(waiting.resume?.waitingSince) > 0);
  assert.equal(await submitAsCloud(src, 'rv', { decision: 'approve' }), true);
  const ex = await execution(id);
  await ex.done;
  assert.equal(ex.status, 'SUCCEEDED', JSON.stringify(ex.error));
  const st = await states(id);
  const srcImage = (await repo.assets.listByTask(src)).find((a) => a.kind === 'image')!;
  assert.equal((st.img.outputs as any).image.assetId, srcImage.id);
  assert.equal(st.img.resume, undefined);
});

test('external service: submit step, then one poll per step with Wait states in between; the place is held across them', async (t) => {
  const png = path.join(TEST_DATA, 'fixture.png');
  spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x36', '-frames:v', '1', png]);
  let submits = 0;
  let polls = 0;
  let looked = false;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const j = (o: unknown) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    if (url.startsWith('https://queue.fal.run/bytedance/seedream/v5/lite/text-to-image')) {
      submits++;
      return j({ request_id: 'r1', status_url: 'https://queue.fal.run/s/r1/status', response_url: 'https://queue.fal.run/s/r1' });
    }
    // Running until the test has looked at the held place, then done on the next poll
    if (url.endsWith('/status')) return j({ status: ++polls < 3 || !looked ? 'IN_PROGRESS' : 'COMPLETED' });
    if (url === 'https://queue.fal.run/s/r1') return j({ images: [{ url: 'https://cdn.example/out.png', width: 64, height: 36 }] });
    if (url === 'https://cdn.example/out.png') return new Response(fs.readFileSync(png), { headers: { 'content-type': 'image/png' } });
    throw new Error(`unexpected ${url}`);
  });
  const { sfn, execution } = cloud();
  const id = await tasks.createTask({
    projectId,
    graph: {
      nodes: [node('gen', 'image.generate', { prompt: 'red', source: 'fal/seedream-5-lite', aspect: '16:9', num_images: 1 })],
      edges: [],
    },
    title: 'Vendor',
    source: 'test',
    userId,
  });
  try {
    await until(async () => polls >= 1 || (await repo.tasks.get(id))!.status !== 'running').catch(() => {});
    const t1 = (await repo.tasks.get(id))!;
    assert.ok(polls >= 1, `task ${t1.status}: ${t1.error ?? ''} ${JSON.stringify((await states(id)).gen)}`);
    // Between polls the vendor place is held by the node's name, not by a running step
    assert.equal(await vendorSlots.hold('saas:fal:image', 1, 'someone-else', 60_000), false);
  } finally {
    looked = true;
  }
  const ex = await execution(id);
  await ex.done;
  assert.equal(ex.status, 'SUCCEEDED', JSON.stringify(ex.error));
  assert.equal(submits, 1, 'submitted once');
  assert.ok(polls >= 3);
  // The submit step and one step per poll still running, each followed by a Wait; the last poll collects
  const answers = sfn.steps.map((s) => s.answer);
  assert.equal(answers.at(-1), 'succeeded');
  assert.equal(answers.length, polls + 1);
  assert.ok(answers.slice(0, -1).every((a) => a === 'wait'));
  assert.ok(sfn.waits.length >= 3 && sfn.waits.every((w) => w >= 1));
  assert.equal((await repo.assets.listByTask(id)).filter((a) => a.kind === 'image').length, 1);
  assert.equal((await states(id)).gen.resume, undefined);
  // Given back when done
  assert.equal(await vendorSlots.hold('saas:fal:image', 1, 'someone-else', 60_000), true);
  await vendorSlots.drop('saas:fal:image', 'someone-else');
});

/** A node that renders like motion.scene in the cloud: parks with its scenes, collects the Render Map's results */
tasks.EXECUTORS['test.scenes'] = async (ctx) => {
  const results = ctx.previous?.results;
  if (!results) {
    const scenes = Number(ctx.params.scenes);
    throw new ParkedError({
      kind: 'render',
      renders: Array.from({ length: scenes }, (_, i) => ({
        target: 'lambda',
        event: { kind: 'render', output: `render/cache/s${i}.mp4` },
      })),
    });
  }
  const failed = results.find((r) => r.out?.Error);
  if (failed) throw new Error(`Render failed: ${failed.out!.Cause}`);
  return { text: results.map((r) => (r.out?.result as any).keys[0]).join(',') };
};
test.after(() => delete tasks.EXECUTORS['test.scenes']);

test('render: the scenes run in parallel in the Render Map (fake render Lambda), then the node collects and composes', async () => {
  let inFlight = 0;
  let most = 0;
  const { sfn, execution } = cloud({
    render: async (event) => {
      inFlight++;
      most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 20));
      inFlight--;
      return { ok: true, seconds: 1, keys: [event.output] };
    },
  });
  const id = await rawTask({
    nodes: [node('m', 'test.scenes', { scenes: 3 }), node('out', 'output.text')],
    edges: [edge('m', 'text', 'out', 'value')],
  });
  const ex = await execution(id);
  await ex.done;
  assert.equal(ex.status, 'SUCCEEDED', JSON.stringify(ex.error));
  assert.equal(most, 3, 'the three scenes rendered at the same time');
  assert.equal(((await states(id)).out.outputs as any).value, 'render/cache/s0.mp4,render/cache/s1.mp4,render/cache/s2.mp4');
  assert.deepEqual(
    sfn.steps.filter((s) => s.nodeId === 'm').map((s) => s.answer),
    ['render', 'succeeded'],
  );

  // A render Lambda that fails: its error is the node's result, the node fails with it
  const bad = cloud({ render: async () => Promise.reject(Object.assign(new Error('chrome crashed'), { name: 'RenderError' })) });
  const id2 = await rawTask({ nodes: [node('m', 'test.scenes', { scenes: 2 })], edges: [] });
  await (
    await bad.execution(id2)
  ).done;
  assert.match((await repo.tasks.get(id2))!.error ?? '', /Render failed: chrome crashed/);
});

/** Stands for an ffmpeg node: records where it ran */
const ranIn: string[] = [];
tasks.EXECUTORS['test.ffmpeg'] = async ({ inputs }) => {
  ranIn.push(String(inputs.value));
  return { text: `cut ${inputs.value}` };
};
MEDIA_NODES.add('test.ffmpeg');
test.after(() => {
  delete tasks.EXECUTORS['test.ffmpeg'];
  MEDIA_NODES.delete('test.ffmpeg');
});

test('ffmpeg nodes: the step forwards them to the media step Lambda (async invoke), which answers the token', async () => {
  const { sfn, execution, media } = cloud({ withMedia: true });
  const id = await rawTask({
    nodes: [node('txt', 'input.text', { text: 'clip' }), node('cut', 'test.ffmpeg'), node('out', 'output.text')],
    edges: [edge('txt', 'text', 'cut', 'value'), edge('cut', 'text', 'out', 'value')],
  });
  const ex = await execution(id);
  await ex.done;
  assert.equal(ex.status, 'SUCCEEDED', JSON.stringify(ex.error));
  // Only the ffmpeg node went to the media function, once, as an Event invoke with the Step's own token
  assert.equal(media.calls.length, 1);
  assert.equal(media.calls[0].FunctionName, MEDIA_FN);
  assert.equal(media.calls[0].InvocationType, 'Event');
  const ev = JSON.parse(Buffer.from(media.calls[0].Payload).toString('utf8'));
  assert.equal(ev.nodeId, 'cut');
  assert.ok(ev.token);
  assert.deepEqual(ranIn, ['clip']);
  assert.equal(((await states(id)).out.outputs as any).value, 'cut clip');
  assert.deepEqual(
    sfn.steps.map((s) => `${s.nodeId}:${s.answer}`),
    ['txt:succeeded', 'cut:succeeded', 'out:succeeded'],
  );
});

/** A SageMaker-like node: submits, detaches, collects when run again */
tasks.EXECUTORS['test.async'] = async (ctx) => {
  if (!ctx.state.resume) {
    ctx.state.resume = { inferenceId: inferenceIdOf(tasks.nodeJobId(ctx.taskId, ctx.nodeId)), outputLocation: 's3://b/o.out' };
    ctx.update({ stage: 'queued' });
    if (ctx.detach) throw new DetachedError(String(ctx.state.resume.inferenceId));
  }
  return { text: `result of ${ctx.nodeId}` };
};
test.after(() => delete tasks.EXECUTORS['test.async']);
const asyncGraph = (): WorkflowGraph => ({
  nodes: [node('n1', 'test.async'), node('out', 'output.text')],
  edges: [edge('n1', 'text', 'out', 'value')],
});

test('sweep: a SageMaker token with no notification is answered once its output is in S3; not before', async () => {
  const { sfn, execution } = cloud();
  const id = await rawTask(asyncGraph());
  await until(async () => sfn.waiting === 1 && !!(await states(id)).n1.resume);
  const seen: unknown[] = [];
  // Still running at SageMaker: left alone
  let r = await sweepInferenceCallbacks({ sfn, olderThanMs: 0, outcome: async (resume) => (seen.push(resume), null) });
  assert.deepEqual(r.answered, []);
  assert.equal((seen[0] as any).outputLocation, 's3://b/o.out');
  // Younger than the threshold: not looked at
  r = await sweepInferenceCallbacks({ sfn, olderThanMs: 3600_000, outcome: async () => 'Completed' });
  assert.deepEqual(r.answered, []);
  r = await sweepInferenceCallbacks({ sfn, olderThanMs: 0, outcome: async () => 'Completed' });
  assert.deepEqual(r.answered, [{ inferenceId: inferenceIdOf(tasks.nodeJobId(id, 'n1')), invocationStatus: 'Completed' }]);
  const ex = await execution(id);
  await ex.done;
  assert.equal(ex.status, 'SUCCEEDED', JSON.stringify(ex.error));
  assert.equal(((await states(id)).out.outputs as any).value, 'result of n1');
  // Nothing left to sweep; review tokens are never swept
  r = await sweepInferenceCallbacks({ sfn, olderThanMs: 0, outcome: async () => 'Completed' });
  assert.deepEqual(r.answered, []);
});

test('maxConcurrentTasks across instances: a task starts only with a slot; a finish or a review gives it to the next', async () => {
  await updateSettings({ maxConcurrentTasks: 1 } as any);
  try {
    const { sfn, execution, semaphore, runner } = cloud();
    const a = await rawTask(asyncGraph(), 'A');
    await until(async () => sfn.waiting === 1 && !!(await states(a)).n1.resume);
    const b = await tasks.createTask({ projectId, graph: reviewGraph(1), title: 'B', source: 'test', userId });
    const c = await rawTask(asyncGraph(), 'C');
    assert.equal((await repo.tasks.get(b))!.status, 'queued');
    assert.equal((await repo.tasks.get(c))!.status, 'queued');
    // The tick changes nothing while A runs
    await runner.renewSlots();
    assert.equal((await repo.tasks.get(b))!.status, 'queued');
    // A ends: its finish step gives the slot to B (the oldest queued)
    await sweepInferenceCallbacks({ sfn, olderThanMs: 0, outcome: async () => 'Completed' });
    await (
      await execution(a)
    ).done;
    await until(async () => (await repo.tasks.get(b))!.status === 'running');
    assert.equal((await repo.tasks.get(c))!.status, 'queued');
    // B parks on its review: as locally, a task waiting for a person holds no slot, so C starts
    await until(async () => (await repo.tasks.get(c))!.status === 'running');
    assert.equal(await semaphore.hold(TASK_SLOTS, 1, 'other', 1000), false, 'C holds the one slot');
    assert.equal(await submitAsCloud(b, 'rv', { decision: 'approve' }), true);
    await (
      await execution(b)
    ).done;
    assert.equal((await repo.tasks.get(b))!.status, 'succeeded');
    await sweepInferenceCallbacks({ sfn, olderThanMs: 0, outcome: async () => 'Completed' });
    await (
      await execution(c)
    ).done;
    assert.equal((await repo.tasks.get(c))!.status, 'succeeded');
    assert.equal(await semaphore.hold(TASK_SLOTS, 1, 'other', 1000), true, 'every slot given back');
  } finally {
    await updateSettings({ maxConcurrentTasks: 4 } as any);
  }
});

test('agent node in a cloud step: a turn that keeps streaming past the step limit is stopped and fails the node clearly', async () => {
  const { setOneShotRunnerFactory } = await import('../src/acp/oneshot.ts');
  let killed = 0;
  // An agent that never ends its turn but never goes quiet either (the idle time-out alone would never fire)
  setOneShotRunnerFactory(
    (o) =>
      ({
        agent: o.agent,
        stderr: [],
        closed: false,
        async start() {
          return this;
        },
        async newSession() {
          return {
            session: {
              sessionId: 's',
              prompt: () => new Promise(() => {}),
              nextUpdate: () =>
                new Promise((r) =>
                  setTimeout(
                    () =>
                      r({
                        kind: 'update',
                        update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'la ' } },
                      } as any),
                    5,
                  ),
                ),
            },
          };
        },
        async cancel() {},
        kill: () => void killed++,
      }) as any,
  );
  const saved = tasks.agentStepLimit.ms;
  tasks.agentStepLimit.ms = 150;
  try {
    const { execution } = cloud();
    const id = await tasks.createTask({
      projectId,
      graph: { nodes: [node('ag', 'agent.image_prompt', { brief: 'a fox' })], edges: [] },
      title: 'Agent',
      source: 'test',
      userId,
    });
    await (
      await execution(id)
    ).done;
    assert.equal((await repo.tasks.get(id))!.status, 'failed');
    assert.match((await repo.tasks.get(id))!.error ?? '', /did not finish within 0 min \(the cloud step limit\)/);
    assert.ok(killed >= 1, 'the agent was stopped');
  } finally {
    tasks.agentStepLimit.ms = saved;
    setOneShotRunnerFactory();
  }
});

test('state machine definition: the long-node states', () => {
  const fargate = { cluster: 'kf', taskDefinition: 'kf-render:1', subnets: ['subnet-iso'], securityGroups: ['sg-r'], container: 'render' };
  const d = workflowDefinition({ stepFunctionArn: STEP_FN, renderFunctionArn: RENDER_FN, renderFargate: fargate }) as any;
  assert.ok(d.TimeoutSeconds >= 8 * 24 * 3600, 'the execution outlives the longest review');
  const loop = d.States.Layers.ItemProcessor.States.Nodes.ItemProcessor.States;
  assert.equal(loop.Step.Parameters.Payload['previous.$'], '$.answer');
  assert.deepEqual(
    loop.Answered.Choices.map((c: any) => `${c.StringEquals}>${c.Next}`),
    ['notified>Step', 'wait>Pause', 'review>Review', 'render>Render', 'reroll>Reroll'],
  );
  assert.equal(loop.Pause.SecondsPath, '$.answer.seconds');
  assert.equal(loop.Review.Resource, 'arn:aws:states:::lambda:invoke.waitForTaskToken');
  assert.equal(loop.Review.Parameters.Payload.action, 'park');
  assert.equal(loop.Review.TimeoutSecondsPath, '$.answer.seconds');
  assert.deepEqual(loop.Review.Catch, [{ ErrorEquals: ['States.Timeout'], ResultPath: '$.answer', Next: 'Step' }]);
  const render = loop.Render.ItemProcessor.States;
  assert.equal(render.RenderLambda.Parameters.FunctionName, RENDER_FN);
  assert.equal(render.RenderFargate.Resource, 'arn:aws:states:::ecs:runTask.sync');
  assert.equal(render.RenderFargate.Parameters.Overrides.ContainerOverrides[0].Environment[0]['Value.$'], '$.eventJson');
  // Inside a re-roll the loop has no Reroll of its own, and its steps say so
  const nested = loop.Reroll.ItemProcessor.States.RerollNodes.ItemProcessor.States;
  assert.equal(nested.Reroll, undefined);
  assert.equal(nested.RerolledStep.Parameters.Payload.nested, true);
  assert.equal(nested.RerolledAnswered.Default, 'RerolledNodeDone');
  assert.equal(loop.Reroll.MaxConcurrency, 1);
  // Without Fargate the Render items go straight to the Lambda (a Choice needs at least one rule)
  const plain = workflowDefinition({ stepFunctionArn: STEP_FN }) as any;
  assert.equal(plain.States.Layers.ItemProcessor.States.Nodes.ItemProcessor.States.Render.ItemProcessor.StartAt, 'RenderLambda');
});
