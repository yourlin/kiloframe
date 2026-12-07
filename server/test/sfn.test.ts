/**
 * Cloud task runner (Step Functions): graph compilation, the step / finish / notify Lambdas and the runner, run on a
 * fake Step Functions that interprets the real state machine definition (fake-sfn.ts). SQLite repository, mock
 * provider, no AWS.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-sfn-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));

const { repo, now, uid, json } = await import('../src/repo/index.ts');
await repo.init();
const tasks = await import('../src/tasks.ts');
const { createSfnTaskRunner, executionName } = await import('../src/sfn/runner.ts');
const { handleStep } = await import('../src/sfn/step.ts');
const { handleInferenceNotifications } = await import('../src/sfn/notify.ts');
const { compileExecution, topoLayers } = await import('../src/sfn/compile.ts');
const { workflowDefinition, NODE_FAILED } = await import('../src/sfn/definition.ts');
const { DetachedError } = await import('../src/providers/types.ts');
const { inferenceIdOf } = await import('../src/providers/sagemaker.ts');
const { serveLambda } = await import('../src/lambda/runtime.ts');
const { FakeSfn } = await import('./fake-sfn.ts');
type WorkflowGraph = import('@kiloframe/shared').WorkflowGraph;
type NodeRunState = import('@kiloframe/shared').NodeRunState;

const SM = 'arn:aws:states:xx-test-1:111111111111:stateMachine:kiloframe-workflow';
const STEP_FN = 'arn:aws:lambda:xx-test-1:111111111111:function:step';

const userId = uid();
await repo.users.create({
  id: userId,
  username: 'sfn',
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

/** A fake Step Functions running the real definition, its Lambda tasks going to the step handler */
function cloud() {
  const sfn: InstanceType<typeof FakeSfn> = new FakeSfn(workflowDefinition({ stepFunctionArn: STEP_FN }), (arn, payload) => {
    assert.equal(arn, STEP_FN);
    return handleStep(payload, { sfn });
  });
  const runner = createSfnTaskRunner({ stateMachineArn: SM, client: sfn });
  tasks.setTaskRunner(runner);
  const execution = (name: string) => sfn.executions.get(`${SM.replace(':stateMachine:', ':execution:')}:${name}`)!;
  return { sfn, runner, execution };
}
test.after(() => tasks.setTaskRunner(undefined));

/** The text-to-image pilot: text input -> image.generate -> output.save */
const textToImage = (prompt: string): WorkflowGraph => ({
  nodes: [
    node('txt', 'input.text', { text: prompt }),
    node('gen', 'image.generate', { model_id: 'Tongyi-MAI/Z-Image-Turbo', aspect: '1:1', long_edge: '512', num_images: 1, seed: 7 }),
    node('save', 'output.save', { name: 'Cover' }),
  ],
  edges: [edge('txt', 'text', 'gen', 'prompt'), edge('gen', 'image', 'save', 'media')],
});

test('graph compile: topological layers (edges and @refs), graph order within a layer, cycles', () => {
  const g: WorkflowGraph = {
    nodes: [node('d', 'x'), node('a', 'x'), node('b', 'x'), node('c', 'x', { prompt: 'see @{a}' })],
    edges: [edge('a', 'o', 'b', 'i'), edge('b', 'o', 'd', 'i'), edge('c', 'o', 'd', 'j')],
  };
  // c depends on a through its @{a} reference
  assert.deepEqual(topoLayers(g), [['a'], ['b', 'c'], ['d']]);
  assert.deepEqual(topoLayers({ nodes: [node('x', 't'), node('y', 't')], edges: [] }), [['x', 'y']]);
  const cyclic: WorkflowGraph = { nodes: [node('a', 't'), node('b', 't')], edges: [edge('a', 'o', 'b', 'i'), edge('b', 'o', 'a', 'i')] };
  assert.equal(topoLayers(cyclic), null);
  assert.throws(() => compileExecution('t', cyclic, {}), /cycle/);
  // A retry: succeeded nodes are left out, a layer left empty disappears
  assert.deepEqual(compileExecution('t', g, { a: { status: 'succeeded' }, b: { status: 'failed' }, c: { status: 'succeeded' } }), {
    taskId: 't',
    layers: [['b'], ['d']],
  });
});

test('state machine definition: layers one at a time, nodes in parallel, token callback loop, finish on both ends', () => {
  const d = workflowDefinition({ stepFunctionArn: STEP_FN }) as any;
  const layers = d.States.Layers;
  assert.equal(layers.Type, 'Map');
  assert.equal(layers.MaxConcurrency, 1);
  const nodes = layers.ItemProcessor.States.Nodes;
  assert.equal(nodes.Type, 'Map');
  assert.equal(nodes.MaxConcurrency, undefined); // the layer's nodes all at once
  const step = nodes.ItemProcessor.States.Step;
  assert.equal(step.Resource, 'arn:aws:states:::lambda:invoke.waitForTaskToken');
  assert.equal(step.Parameters.Payload['token.$'], '$$.Task.Token');
  assert.ok(step.TimeoutSeconds >= 7 * 3600);
  assert.equal(nodes.ItemProcessor.States.Answered.Choices[0].Next, 'Step');
  assert.deepEqual(layers.Catch[0], { ErrorEquals: ['States.ALL'], ResultPath: '$.error', Next: 'TaskFailed' });
  assert.equal(d.States.TaskSucceeded.Parameters.Payload.outcome, 'succeeded');
  assert.equal(d.States.TaskFailed.Next, 'Failed');
  assert.equal(d.States.Failed.Type, 'Fail');
});

test('text to image on the cloud runner: one execution, a step per node with the mock provider, finish', async () => {
  const { sfn, execution } = cloud();
  const id = await tasks.createTask({ projectId, graph: textToImage('a red fox'), title: 'Fox', source: 'test', userId });
  const t = (await repo.tasks.get(id))!;
  assert.equal(t.status, 'running');
  const start = sfn.calls.find((c) => c.name === 'StartExecution')!;
  assert.equal(start.input.stateMachineArn, SM);
  assert.equal(start.input.name, executionName(t));
  assert.deepEqual(JSON.parse(start.input.input), { taskId: id, layers: [['txt'], ['gen'], ['save']] });
  const ex = execution(start.input.name);
  await ex.done;
  assert.equal(ex.status, 'SUCCEEDED', JSON.stringify(ex.error));

  const done = (await repo.tasks.get(id))!;
  assert.equal(done.status, 'succeeded');
  assert.equal(done.progress, 1);
  assert.ok(done.finished_at);
  const st = await states(id);
  assert.deepEqual(Object.fromEntries(Object.entries(st).map(([k, s]) => [k, s.status])), {
    txt: 'succeeded',
    gen: 'succeeded',
    save: 'succeeded',
  });
  // Upstream outputs came from the repository: the prompt reached the image node, its image reached output.save
  const assets = await repo.assets.listByTask(id);
  assert.equal(assets.length, 1);
  assert.equal(assets[0].kind, 'image');
  assert.ok(assets[0].file_path && fs.existsSync(assets[0].file_path));
  assert.equal(json<any>(assets[0].meta_json, {}).request.prompt, 'a red fox');
  assert.equal(assets[0].favorite, 1);
  assert.equal(assets[0].name, 'Cover');
  assert.deepEqual((st.save.outputs as any).media.assetId, assets[0].id);
  assert.deepEqual(
    sfn.steps.map((s) => `${s.nodeId}:${s.answer}`),
    ['txt:succeeded', 'gen:succeeded', 'save:succeeded'],
  );
  assert.equal(sfn.waiting, 0);
  const logs = (await repo.taskLogs.list(id, 100)).map((l) => l.message);
  assert.ok(logs.includes('Task started (3 nodes)') && logs.includes('Task completed'), logs.join(' | '));
  assert.ok((await repo.notifications.list(userId, 10)).some((n) => n.task_id === id && n.level === 'success'));
});

test('a failed node fails the execution and the task; retry is a new execution without the nodes that succeeded', async () => {
  const { sfn, execution } = cloud();
  const graph: WorkflowGraph = {
    nodes: [
      node('txt', 'input.text', { text: 'a cat' }),
      node('ok', 'image.generate', { model_id: 'Tongyi-MAI/Z-Image-Turbo', num_images: 1 }),
      node('bad', 'image.generate', { model_id: 'Tongyi-MAI/Z-Image-Turbo', num_images: 1, prompt: ' ' }),
    ],
    edges: [edge('txt', 'text', 'ok', 'prompt')],
  };
  const id = await tasks.createTask({ projectId, graph, title: 'Two', source: 'test', userId });
  const first = executionName((await repo.tasks.get(id))!);
  await execution(first).done;
  assert.equal(execution(first).status, 'FAILED');
  assert.equal(execution(first).error?.Error, NODE_FAILED);
  const failed = (await repo.tasks.get(id))!;
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error, 'Prompt is empty');
  const st = await states(id);
  assert.equal(st.txt.status, 'succeeded');
  assert.equal(st.bad.status, 'failed');
  assert.ok((await repo.notifications.list(userId, 10)).some((n) => n.task_id === id && n.level === 'error'));

  // Fix the prompt and retry: only the nodes that did not succeed run again, under a new execution name
  const g = json<WorkflowGraph>(failed.graph_json, { nodes: [], edges: [] });
  g.nodes.find((n) => n.id === 'bad')!.data.params.prompt = 'a dog';
  await repo.tasks.update(id, { graph_json: JSON.stringify(g) });
  const txtRun = st.txt.finishedAt;
  assert.equal(await tasks.retryTask(id), true);
  const second = executionName((await repo.tasks.get(id))!);
  assert.notEqual(second, first);
  const layers = JSON.parse(sfn.calls.filter((c) => c.name === 'StartExecution').at(-1)!.input.input).layers;
  assert.deepEqual(layers, [['bad'], ['ok']]);
  await execution(second).done;
  assert.equal(execution(second).status, 'SUCCEEDED', JSON.stringify(execution(second).error));
  assert.equal((await repo.tasks.get(id))!.status, 'succeeded');
  assert.equal((await states(id)).txt.finishedAt, txtRun); // not run again
  // Active or unknown tasks are not retried
  assert.equal(await tasks.retryTask(uid()), false);
});

/** A node that behaves like a SageMaker async node: submits (resume state), detaches, and collects on the next run */
const submits: string[] = [];
tasks.EXECUTORS['test.async'] = async (ctx) => {
  if (!ctx.state.resume) {
    submits.push(ctx.nodeId);
    ctx.state.resume = { inferenceId: inferenceIdOf(tasks.nodeJobId(ctx.taskId, ctx.nodeId)) };
    ctx.update({ stage: 'queued' });
    if (ctx.detach) throw new DetachedError(String(ctx.state.resume.inferenceId));
  }
  return { text: `result of ${ctx.nodeId}` };
};
test.after(() => delete tasks.EXECUTORS['test.async']);

async function asyncTask() {
  const id = uid();
  const graph: WorkflowGraph = {
    nodes: [node('n1', 'test.async'), node('out', 'output.text')],
    edges: [edge('n1', 'text', 'out', 'value')],
  };
  await repo.tasks.create({
    id,
    project_id: projectId,
    workflow_id: null,
    chat_id: null,
    title: 'Async',
    source: 'test',
    module: 'workflow',
    status: 'queued',
    progress: 0,
    graph_json: JSON.stringify(graph),
    node_states_json: JSON.stringify({ n1: { status: 'pending' }, out: { status: 'pending' } }),
    provider: '{}',
    created_by: userId,
    created_at: now(),
    batch_id: null,
  });
  return id;
}
const until = async (fn: () => boolean | Promise<boolean>, ms = 10_000) => {
  const t0 = Date.now();
  while (!(await fn())) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 20));
  }
};
const sns = (inferenceId: string, invocationStatus = 'Completed') =>
  JSON.stringify({ inferenceId, invocationStatus, responseParameters: { outputLocation: 's3://b/o.out' } });

test('async node: submit step detaches, the notification answers the token, the node is collected in a new step', async () => {
  const { sfn, runner, execution } = cloud();
  const id = await asyncTask();
  await runner.start(id);
  const ex = execution(executionName((await repo.tasks.get(id))!));
  // The submit step has returned once its state (with the resume info) is written
  await until(async () => sfn.waiting === 1 && !!(await states(id)).n1.resume);
  const waiting = (await states(id)).n1;
  assert.equal(waiting.status, 'running');
  assert.ok(waiting.resume?.inferenceId);
  const started = waiting.startedAt;

  // Not ours, or not a notification: nothing answered
  assert.deepEqual(await handleInferenceNotifications([{ messageId: 'x', body: sns('someone-else') }, { body: 'not json' }], sfn), {
    batchItemFailures: [],
  });
  assert.equal(sfn.waiting, 1);

  const inferenceId = inferenceIdOf(tasks.nodeJobId(id, 'n1'));
  await handleInferenceNotifications([{ messageId: 'm1', body: sns(inferenceId) }], sfn);
  await ex.done;
  assert.equal(ex.status, 'SUCCEEDED', JSON.stringify(ex.error));
  assert.deepEqual(
    sfn.steps.map((s) => `${s.nodeId}:${s.answer}`),
    ['n1:notified', 'n1:succeeded', 'out:succeeded'],
  );
  assert.deepEqual(submits.filter((n) => n === 'n1').length, 1); // submitted once, collected once
  const st = await states(id);
  assert.equal(st.n1.status, 'succeeded');
  assert.equal(st.n1.startedAt, started); // the node's start is the submit, not the collect
  assert.equal((st.out.outputs as any).value, 'result of n1');
  assert.equal((await repo.tasks.get(id))!.status, 'succeeded');

  // A duplicate delivery finds no token: dropped
  const calls = sfn.calls.length;
  await handleInferenceNotifications([{ messageId: 'm2', body: sns(inferenceId) }], sfn);
  assert.equal(sfn.calls.length, calls);
});

test('cancel: StopExecution, the task cancelled, the running node cancelled and the rest skipped; no finish step', async () => {
  const { sfn, runner, execution } = cloud();
  const id = await asyncTask();
  await runner.start(id);
  const name = executionName((await repo.tasks.get(id))!);
  await until(async () => sfn.waiting === 1 && !!(await states(id)).n1.resume);
  assert.equal(await tasks.cancelTask(id), true);
  const stop = sfn.calls.find((c) => c.name === 'StopExecution')!;
  assert.equal(stop.input.executionArn, `${SM.replace(':stateMachine:', ':execution:')}:${name}`);
  assert.equal(execution(name).status, 'ABORTED');
  const t = (await repo.tasks.get(id))!;
  assert.equal(t.status, 'cancelled');
  const st = await states(id);
  assert.equal(st.n1.status, 'cancelled');
  assert.equal(st.out.status, 'skipped');
  // A notification arriving after the cancel answers a token nobody waits on: no error
  await handleInferenceNotifications([{ messageId: 'late', body: sns(inferenceIdOf(tasks.nodeJobId(id, 'n1'))) }], sfn);
  assert.equal((await repo.tasks.get(id))!.status, 'cancelled');
  assert.equal(await tasks.cancelTask(id), true);
  assert.equal(sfn.calls.filter((c) => c.name === 'StopExecution').length, 1);
});

test('notify Lambda: a failed answer keeps the token and reports the message for redelivery', async () => {
  const inferenceId = `t-${uid()}.n`;
  await repo.taskCallbacks.put({
    inference_id: inferenceId,
    task_id: 't',
    node_id: 'n',
    token: 'tok',
    created_at: now(),
    expires_at: now() + 60_000,
  });
  let fail = true;
  const sent: any[] = [];
  const client = {
    async send(cmd: any) {
      if (fail) {
        fail = false;
        throw Object.assign(new Error('throttled'), { name: 'ThrottlingException' });
      }
      sent.push({ name: cmd.constructor.name, ...cmd.input });
    },
  };
  assert.deepEqual(await handleInferenceNotifications([{ messageId: 'm', body: sns(inferenceId, 'Failed') }], client), {
    batchItemFailures: [{ itemIdentifier: 'm' }],
  });
  assert.deepEqual(await handleInferenceNotifications([{ messageId: 'm', body: sns(inferenceId, 'Failed') }], client), {
    batchItemFailures: [],
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].name, 'SendTaskSuccessCommand');
  assert.equal(sent[0].taskToken, 'tok');
  assert.deepEqual(JSON.parse(sent[0].output), { status: 'notified', invocationStatus: 'Failed' });
});

test('this machine keeps the in-process runner unless cloud mode names a state machine', async () => {
  tasks.setTaskRunner(undefined);
  assert.equal(await tasks.taskRunner(), tasks.localTaskRunner);
  assert.equal(tasks.stateMachineArn({ KILOFRAME_STATE_MACHINE: SM }), undefined);
  assert.equal(tasks.stateMachineArn({ KILOFRAME_MODE: 'cloud', KILOFRAME_STATE_MACHINE: SM }), SM);
});

test('Lambda runtime loop: results posted as responses, thrown errors with their name as the error type', async () => {
  const events = [{ n: 1 }, { n: 2 }];
  const posted: { path: string; type?: string; body: any }[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (req.url === '/2018-06-01/runtime/invocation/next') {
        const e = events.shift();
        res.writeHead(200, { 'lambda-runtime-aws-request-id': `r${e?.n}`, 'content-type': 'application/json' });
        return res.end(JSON.stringify(e));
      }
      posted.push({
        path: req.url!,
        type: req.headers['lambda-runtime-function-error-type'] as string | undefined,
        body: JSON.parse(body),
      });
      res.writeHead(202);
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };
  try {
    await serveLambda(
      async (e: any) => {
        if (e.n === 2) throw Object.assign(new Error('boom'), { name: 'NodeFailed' });
        return { ok: e.n };
      },
      { api: `127.0.0.1:${port}`, max: 2 },
    );
  } finally {
    server.close();
  }
  assert.deepEqual(posted, [
    { path: '/2018-06-01/runtime/invocation/r1/response', type: undefined, body: { ok: 1 } },
    { path: '/2018-06-01/runtime/invocation/r2/error', type: 'NodeFailed', body: { errorType: 'NodeFailed', errorMessage: 'boom' } },
  ]);
});

test('state machine: every state name is unique across the whole definition (nested Maps included)', () => {
  const fargate = { cluster: 'c', taskDefinition: 'td', subnets: ['s'], securityGroups: ['g'], container: 'render' };
  for (const d of [
    workflowDefinition({ stepFunctionArn: STEP_FN }),
    workflowDefinition({ stepFunctionArn: STEP_FN, renderFunctionArn: 'r', renderFargate: fargate }),
  ]) {
    const names: string[] = [];
    const walk = (states: Record<string, any>) => {
      for (const [name, s] of Object.entries(states)) {
        names.push(name);
        if (s.ItemProcessor?.States) walk(s.ItemProcessor.States);
        for (const b of s.Branches ?? []) walk(b.States);
      }
    };
    walk((d as any).States);
    const dup = names.filter((n, i) => names.indexOf(n) !== i);
    assert.deepEqual(dup, [], `duplicate state names: ${dup.join(', ')}`);
  }
});
