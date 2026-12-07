/**
 * Code-animation RenderRunner: Lambda / Fargate routing, runner selection, the cloud runner (S3 cache, Lambda invoke,
 * Fargate task, errors) and the render Lambda handler. Fake S3 / Lambda / ECS clients and a stub worker: no AWS, no
 * browser.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-runner-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { routeRender, LAMBDA_RENDER_LIMIT_MS, cloudRenderConfig, renderRunner, localRunner } = await import('../src/motion/runner.ts');
const { CloudRenderRunner } = await import('../src/motion/runner-cloud.ts');
const { handleRender, runTask, packProject, unpackProject, noSandboxBrowser, workerEnv, NO_SANDBOX_FLAGS } =
  await import('../src/motion/lambda.ts');
const { renderKey, stillsMode, SceneScanError } = await import('../src/motion/render.ts');
const { scan } = await import('../motion-runtime/scan.mjs');
type SceneJob = import('../src/motion/render.ts').SceneJob;
type RenderEvent = import('../src/motion/lambda.ts').RenderEvent;
type HandlerDeps = import('../src/motion/lambda.ts').HandlerDeps;

const BUCKET = 'render-bucket';
const tmp = (p: string) => fs.mkdtempSync(path.join(TEST_DATA, p));

// ---- fakes ----
function fakeS3(initial: Record<string, Buffer> = {}) {
  const objects = new Map<string, Buffer>(Object.entries(initial));
  const calls: string[] = [];
  const notFound = (name: string) => Object.assign(new Error(name), { name, $metadata: { httpStatusCode: 404 } });
  return {
    objects,
    calls,
    async send(cmd: any) {
      const { Bucket, Key, Body } = cmd.input;
      assert.equal(Bucket, BUCKET);
      calls.push(`${cmd.constructor.name.replace('ObjectCommand', '')} ${Key}`);
      const data = objects.get(Key);
      switch (cmd.constructor.name) {
        case 'HeadObjectCommand':
          if (!data) throw notFound('NotFound');
          return { ContentLength: data.length };
        case 'GetObjectCommand':
          if (!data) throw notFound('NoSuchKey');
          return { Body: { transformToByteArray: async () => new Uint8Array(data), transformToString: async () => data.toString('utf8') } };
        case 'PutObjectCommand':
          objects.set(Key, Buffer.from(Body));
          return {};
      }
      throw new Error(`unexpected ${cmd.constructor.name}`);
    },
  };
}

/** Stub worker: checks the job it gets and writes what worker.mjs would */
function stubWorker(seen: Record<string, unknown>[] = []) {
  return async (jobFile: string, _timeoutMs: number) => {
    const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
    seen.push(job);
    assert.ok(fs.existsSync(path.join(job.project, 'src/scenes/01/index.tsx')), 'project unpacked');
    if (job.stills) for (const f of job.stills) fs.writeFileSync(path.join(job.out, `still-${f}.png`), `png ${f}`);
    else fs.writeFileSync(job.out, 'mp4 bytes');
    return { ok: true, seconds: 4.5 };
  };
}

function handlerDeps(s3: ReturnType<typeof fakeS3>, over: Partial<HandlerDeps> = {}): HandlerDeps {
  return {
    s3,
    runWorker: stubWorker(),
    scan,
    grabFrame: async (_video, at, last, png) => fs.writeFileSync(png, `frame ${at.toFixed(3)} ${last}`),
    workDir: tmp('lambda-'),
    ...over,
  };
}

/** The studio side of a project, as prepareRender writes it (no fonts download, no browser) */
function fakePrepare(opts: { frames?: number; heavy?: boolean } = {}) {
  const calls: string[] = [];
  const prepare = async (job: SceneJob, dir: string, _o: unknown, stills?: { frames: number[]; scale: number }) => {
    calls.push(dir);
    fs.mkdirSync(path.join(dir, 'src/scenes/01'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src/scenes/01/index.tsx'), job.code);
    fs.mkdirSync(path.join(dir, 'public/fonts'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'public/fonts/sans.ttf'), Buffer.from([0, 1, 2, 255]));
    const out = path.join(dir, stills ? 'stills' : 'out.mp4');
    const frames = opts.frames ?? 30;
    const heavy = opts.heavy ?? false;
    const jobFile = path.join(dir, 'job.json');
    fs.writeFileSync(
      jobFile,
      JSON.stringify({
        engine: job.engine,
        project: dir,
        out,
        frames,
        gl: heavy ? 'angle-egl' : undefined,
        trustedPaths: [],
        ...(stills ? { stills: stills.frames, scale: stills.scale } : {}),
      }),
    );
    const timeoutMs = stills ? 300_000 : Math.max(300_000, frames * (heavy ? 2000 : 400));
    return { jobFile, out, frames, heavy, timeoutMs };
  };
  return { prepare, calls };
}

/** Lambda client that runs the handler in-process */
function fakeLambda(s3: ReturnType<typeof fakeS3>, deps?: HandlerDeps) {
  const events: RenderEvent[] = [];
  const d = deps ?? handlerDeps(s3);
  return {
    events,
    async send(cmd: any) {
      assert.equal(cmd.constructor.name, 'InvokeCommand');
      assert.equal(cmd.input.FunctionName, 'kf-render');
      const event = JSON.parse(Buffer.from(cmd.input.Payload).toString('utf8'));
      events.push(event);
      return { StatusCode: 200, Payload: Buffer.from(JSON.stringify(await handleRender(event, d))) };
    },
  };
}

const scene = (code = 'export default () => null;\n'): SceneJob => ({
  engine: 'remotion',
  code,
  width: 1280,
  height: 720,
  fps: 30,
  seconds: 1,
});

function runner(over: Record<string, unknown> = {}) {
  const s3 = (over.s3 as ReturnType<typeof fakeS3>) ?? fakeS3();
  const lambda = (over.lambda as ReturnType<typeof fakeLambda>) ?? fakeLambda(s3);
  const prep = fakePrepare(over as { frames?: number; heavy?: boolean });
  const r = new CloudRenderRunner({
    s3,
    lambda,
    bucket: BUCKET,
    functionName: 'kf-render',
    fargate: null,
    prepare: prep.prepare,
    scan,
    workDir: tmp('studio-'),
    pollMs: 0,
    ...over,
  });
  return { r, s3, lambda, prep };
}

// ---- routing ----
test('routing: Lambda up to the 15-minute limit minus the margin, Fargate above it', () => {
  assert.equal(LAMBDA_RENDER_LIMIT_MS, 14 * 60_000);
  // At least 300 s: short scenes always fit
  assert.equal(routeRender({ frames: 1, heavy: true }), 'lambda');
  // 0.4 s a frame: 2100 frames = 840 s exactly still fits, one more does not
  assert.equal(routeRender({ frames: 2100, heavy: false }), 'lambda');
  assert.equal(routeRender({ frames: 2101, heavy: false }), 'fargate');
  // 3D: 2 s a frame, 420 frames = 840 s
  assert.equal(routeRender({ frames: 420, heavy: true }), 'lambda');
  assert.equal(routeRender({ frames: 421, heavy: true }), 'fargate');
  // Stills get 300 s whatever the length; an explicit limit wins
  assert.equal(routeRender({ frames: 3600, heavy: true, stills: true }), 'lambda');
  assert.equal(routeRender({ frames: 1, heavy: false, timeoutMs: LAMBDA_RENDER_LIMIT_MS }), 'lambda');
  assert.equal(routeRender({ frames: 1, heavy: false, timeoutMs: LAMBDA_RENDER_LIMIT_MS + 1 }), 'fargate');
});

test('runner selection: local unless KILOFRAME_MODE=cloud and a render function is set', async () => {
  const env = (vars: Record<string, string>) => (n: string) => vars[n];
  assert.equal(cloudRenderConfig(env({})), null);
  assert.equal(cloudRenderConfig(env({ RENDER_FUNCTION: 'f', RENDER_BUCKET: 'b' })), null);
  assert.equal(cloudRenderConfig(env({ MODE: 'cloud', RENDER_BUCKET: 'b' })), null);
  assert.throws(() => cloudRenderConfig(env({ MODE: 'cloud', RENDER_FUNCTION: 'f' })), /KILOFRAME_RENDER_BUCKET/);
  assert.deepEqual(cloudRenderConfig(env({ MODE: 'cloud', RENDER_FUNCTION: 'f', RENDER_BUCKET: 'b' })), {
    bucket: 'b',
    functionName: 'f',
    fargate: null,
  });
  assert.deepEqual(
    cloudRenderConfig(
      env({
        MODE: 'cloud',
        RENDER_FUNCTION: 'f',
        RENDER_BUCKET: 'b',
        RENDER_CLUSTER: 'c',
        RENDER_TASK_DEFINITION: 'td:3',
        RENDER_SUBNETS: 'subnet-1, subnet-2',
        RENDER_SECURITY_GROUPS: 'sg-1',
      }),
    )?.fargate,
    { cluster: 'c', taskDefinition: 'td:3', subnets: ['subnet-1', 'subnet-2'], securityGroups: ['sg-1'], container: 'render' },
  );
  // This test process has no KILOFRAME_MODE: the local worker
  assert.equal(await renderRunner(), localRunner);
});

// ---- cloud runner ----
test('cloud: a cached video is returned without preparing or invoking anything', async () => {
  const job = scene();
  const key = `render/cache/${renderKey(job)}.mp4`;
  const { r, lambda, prep, s3 } = runner({ s3: fakeS3({ [key]: Buffer.from('old') }) });
  assert.deepEqual(await r.renderScene(job), { out: { key }, cached: true, seconds: 0 });
  assert.equal(lambda.events.length, 0);
  assert.equal(prep.calls.length, 0);
  assert.deepEqual(s3.calls, [`Head ${key}`]);
});

test('cloud: a miss uploads the project, invokes the Lambda and returns the S3 key', async () => {
  const job = scene();
  const hash = renderKey(job);
  const { r, lambda, prep, s3 } = runner();
  const res = await r.renderScene(job);
  assert.deepEqual(res, { out: { key: `render/cache/${hash}.mp4` }, cached: false, seconds: 4.5 });
  assert.deepEqual(lambda.events, [
    { kind: 'render', bucket: BUCKET, input: `render/in/${hash}.json.gz`, output: `render/cache/${hash}.mp4`, timeoutMs: 300_000 },
  ]);
  assert.equal(s3.objects.get(`render/cache/${hash}.mp4`)?.toString(), 'mp4 bytes');
  // The bundle carries the project files and the job, without this machine's paths or the worker's own files
  const bundle = JSON.parse(zlib.gunzipSync(s3.objects.get(`render/in/${hash}.json.gz`)!).toString());
  assert.deepEqual(bundle.files.map((f: { name: string }) => f.name).sort(), ['public/fonts/sans.ttf', 'src/scenes/01/index.tsx']);
  assert.equal(bundle.job.project, undefined);
  assert.equal(bundle.job.out, undefined);
  // The studio's scratch project is gone
  assert.equal(fs.existsSync(prep.calls[0]), false);
  // Second call: cache hit
  assert.equal((await r.renderScene(job)).cached, true);
  assert.equal(lambda.events.length, 1);
});

test('cloud: scene code that fails the scan never leaves the studio', async () => {
  const { r, lambda, s3 } = runner();
  await assert.rejects(r.renderScene(scene('export default () => { fetch("/x"); return null; };\n')), (e: unknown) => {
    assert.ok(e instanceof SceneScanError);
    assert.deepEqual(
      e.findings.map((f) => f.rule),
      ['network-api'],
    );
    return true;
  });
  assert.equal(lambda.events.length, 0);
  assert.ok(!s3.calls.some((c) => c.startsWith('Put')));
});

test('cloud: Lambda errors reach the caller (function error, scan in the cloud, render error)', async () => {
  const s3 = fakeS3();
  const failing = {
    send: async () => ({ FunctionError: 'Unhandled', Payload: Buffer.from(JSON.stringify({ errorMessage: 'Task timed out' })) }),
  };
  await assert.rejects(runner({ s3, lambda: failing }).r.renderScene(scene()), /Render Lambda failed: Task timed out/);

  const scanInCloud = fakeLambda(s3, handlerDeps(s3, { scan: () => [{ file: 'src/x.tsx', line: 3, rule: 'eval' }] }));
  await assert.rejects(
    runner({ s3, lambda: scanInCloud }).r.renderScene(scene()),
    (e: unknown) => e instanceof SceneScanError && /eval/.test(e.message),
  );

  const crash = fakeLambda(s3, handlerDeps(s3, { runWorker: async () => ({ error: 'render', message: 'Composition not found' }) }));
  await assert.rejects(runner({ s3, lambda: crash }).r.renderScene(scene()), /Composition not found/);
  assert.equal(s3.objects.has(`render/cache/${renderKey(scene())}.mp4`), false);
});

test('cloud: Remotion stills render once per frame set, HTML stills come from the cached video', async () => {
  const job = scene();
  const { r, lambda } = runner();
  const stills = await r.renderStills(job, [0.5, 0, 0.5]);
  const hash = renderKey(job, stillsMode(job, [0, 15]));
  assert.deepEqual(stills, [{ key: `render/cache/${hash}/still-0.png` }, { key: `render/cache/${hash}/still-15.png` }]);
  assert.equal(lambda.events.length, 1);
  await r.renderStills(job, [0, 0.5]);
  assert.equal(lambda.events.length, 1, 'cached');

  const html: SceneJob = { ...job, engine: 'html', code: '<div data-composition-id="m"></div>' };
  const h = runner();
  const keys = await h.r.renderStills(html, [0.99]);
  const video = `render/cache/${renderKey(html)}.mp4`;
  assert.deepEqual(keys, [{ key: `render/cache/${renderKey(html)}/still-29.png` }]);
  assert.deepEqual(
    h.lambda.events.map((e) => e.kind),
    ['render', 'frames'],
  );
  assert.deepEqual(h.lambda.events[1], {
    kind: 'frames',
    bucket: BUCKET,
    video,
    frames: [29],
    fps: 30,
    seconds: 1,
    output: `${video.slice(0, -4)}/`,
  });
  // The last frame of the scene is read from the end of the file, as locally
  assert.match(h.s3.objects.get(keys[0].key!)!.toString(), /frame 0\.967 true/);
});

function fakeEcs(s3: ReturnType<typeof fakeS3>, opts: { writeResult?: boolean } = {}) {
  const calls: { name: string; input: any }[] = [];
  let polls = 0;
  return {
    calls,
    async send(cmd: any) {
      calls.push({ name: cmd.constructor.name, input: cmd.input });
      if (cmd.constructor.name === 'RunTaskCommand') {
        // The task: the same handler, event from the container override
        const env = cmd.input.overrides.containerOverrides[0].environment;
        if (opts.writeResult !== false) await runTask({ RENDER_EVENT: env[0].value }, handlerDeps(s3));
        return { tasks: [{ taskArn: 'arn:task/1' }], failures: [] };
      }
      if (cmd.constructor.name === 'DescribeTasksCommand')
        return {
          tasks: [
            polls++ < 1
              ? { lastStatus: 'RUNNING' }
              : {
                  lastStatus: 'STOPPED',
                  stoppedReason: 'Essential container in task exited',
                  containers: [{ name: 'render', exitCode: 137 }],
                },
          ],
        };
      return {};
    },
  };
}
test('cloud task step (park): a miss is uploaded and handed to the state machine; its result comes back with the next run', async () => {
  const { ParkedError } = await import('../src/providers/types.ts');
  const job = scene();
  const hash = renderKey(job);
  const output = `render/cache/${hash}.mp4`;
  const { r, lambda, s3 } = runner();
  const parked = await r.renderScene(job, { park: {} }).catch((e) => e);
  assert.ok(parked instanceof ParkedError, String(parked));
  assert.deepEqual(parked.park, {
    kind: 'render',
    renders: [
      { target: 'lambda', event: { kind: 'render', bucket: BUCKET, input: `render/in/${hash}.json.gz`, output, timeoutMs: 300_000 } },
    ],
  });
  assert.equal(lambda.events.length, 0, 'not invoked from the step');
  assert.ok(s3.objects.has(`render/in/${hash}.json.gz`), 'the project is uploaded for the render Lambda');
  // The Render state ran it and it failed: its error is the node's
  await assert.rejects(
    r.renderScene(job, {
      park: { results: [{ target: 'lambda', event: { output }, out: { result: { ok: false, error: 'render', message: 'boom' } } }] },
    }),
    /boom/,
  );
  await assert.rejects(
    r.renderScene(job, {
      park: { results: [{ target: 'lambda', event: { output }, out: { Error: 'Lambda.Unknown', Cause: 'out of memory' } }] },
    }),
    /Render failed: Lambda.Unknown: out of memory/,
  );
  // It rendered: the video is in the cache, and downloads to a local file for the voice-over mix
  s3.objects.set(output, Buffer.from('mp4 bytes'));
  const done = await r.renderScene(job, { park: { results: [{ target: 'lambda', event: { output }, out: { result: { ok: true } } }] } });
  assert.deepEqual(done, { out: { key: output }, cached: true, seconds: 0 });
  const file = path.join(tmp('dl-'), 'scene.mp4');
  await r.download(output, file);
  assert.equal(fs.readFileSync(file, 'utf8'), 'mp4 bytes');
});

test('cloud task step (park): a long scene is parked for Fargate with the result key the task writes', async () => {
  const { ParkedError } = await import('../src/providers/types.ts');
  const s3 = fakeS3();
  const { r } = runner({ s3, ecs: fakeEcs(s3), fargate: FARGATE, frames: 2400 });
  const job = scene();
  const hash = renderKey(job);
  const parked = await r.renderScene(job, { park: {} }).catch((e) => e);
  assert.ok(parked instanceof ParkedError);
  assert.equal(parked.park.renders[0].target, 'fargate');
  assert.equal(parked.park.renders[0].event.result, `render/result/${hash}.json`);
  // The task stopped without writing its result
  await assert.rejects(
    r.renderScene(job, {
      park: { results: [{ target: 'fargate', event: { output: `render/cache/${hash}.mp4` }, out: { fargate: 'stopped' } }] },
    }),
    /without a result/,
  );
});

const FARGATE = {
  cluster: 'kf',
  taskDefinition: 'kf-render:1',
  subnets: ['subnet-iso'],
  securityGroups: ['sg-render'],
  container: 'render',
};

test('cloud: a scene over the Lambda limit runs as a Fargate task and polls for its result', async () => {
  const s3 = fakeS3();
  const ecs = fakeEcs(s3);
  const { r, lambda } = runner({ s3, ecs, fargate: FARGATE, frames: 2400 });
  const job = scene();
  const hash = renderKey(job);
  const res = await r.renderScene(job);
  assert.deepEqual(res, { out: { key: `render/cache/${hash}.mp4` }, cached: false, seconds: 4.5 });
  assert.equal(lambda.events.length, 0);
  const run = ecs.calls[0].input;
  assert.equal(run.launchType, 'FARGATE');
  assert.deepEqual(run.networkConfiguration.awsvpcConfiguration, {
    subnets: ['subnet-iso'],
    securityGroups: ['sg-render'],
    assignPublicIp: 'DISABLED',
  });
  const event = JSON.parse(run.overrides.containerOverrides[0].environment[0].value);
  assert.deepEqual(event, {
    kind: 'render',
    bucket: BUCKET,
    input: `render/in/${hash}.json.gz`,
    output: `render/cache/${hash}.mp4`,
    timeoutMs: 2400 * 400,
    result: `render/result/${hash}.json`,
  });
  assert.deepEqual(
    ecs.calls.map((c) => c.name),
    ['RunTaskCommand', 'DescribeTasksCommand', 'DescribeTasksCommand'],
  );
  assert.equal(s3.objects.get(`render/cache/${hash}.mp4`)?.toString(), 'mp4 bytes');
});

test('cloud: Fargate failures (no task configured, no result, task not started) are errors', async () => {
  const none = runner({ frames: 500, heavy: true });
  await assert.rejects(none.r.renderScene(scene()), /no Fargate task is configured/);
  assert.ok(!none.s3.calls.some((c) => c.startsWith('Put')), 'nothing uploaded');

  const s3 = fakeS3();
  const noResult = runner({ s3, ecs: fakeEcs(s3, { writeResult: false }), fargate: FARGATE, frames: 2400 });
  await assert.rejects(noResult.r.renderScene(scene()), /stopped without a result: Essential container in task exited \(exit 137\)/);

  const refused = { send: async () => ({ tasks: [], failures: [{ arn: 'x', reason: 'RESOURCE:ENI' }] }) };
  await assert.rejects(runner({ ecs: refused, fargate: FARGATE, frames: 2400 }).r.renderScene(scene()), /did not start: x RESOURCE:ENI/);
});

// ---- Lambda handler ----
function bundleInS3(files: Record<string, string>, job: Record<string, unknown> = {}) {
  const dir = tmp('bundle-');
  for (const [n, t] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true });
    fs.writeFileSync(path.join(dir, n), t);
  }
  return fakeS3({ 'render/in/h.json.gz': packProject(dir, { engine: 'remotion', project: dir, out: '/x', frames: 30, ...job }) });
}
const SCENE = { 'src/scenes/01/index.tsx': 'export default () => null;\n' };
const ev = (over: Partial<RenderEvent> = {}) =>
  ({ kind: 'render', bucket: BUCKET, input: 'render/in/h.json.gz', output: 'render/cache/h.mp4', timeoutMs: 1000, ...over }) as RenderEvent;

test('handler: project from S3 -> worker -> video to S3, with cloud settings forced', async () => {
  const s3 = bundleInS3(SCENE, { gl: 'angle-egl', trustedKit: true, trustedPaths: ['src/slate', 'src/scenes'] });
  const seen: Record<string, unknown>[] = [];
  const deps = handlerDeps(s3, { runWorker: stubWorker(seen) });
  assert.deepEqual(await handleRender(ev(), deps), { ok: true, seconds: 4.5, keys: ['render/cache/h.mp4'] });
  assert.equal(s3.objects.get('render/cache/h.mp4')?.toString(), 'mp4 bytes');
  const job = seen[0];
  assert.ok(String(job.project).startsWith(deps.workDir));
  assert.equal(job.gl, 'swangle', 'no GPU in Lambda');
  assert.equal(job.concurrency, 1);
  // Only renderer-generated paths may skip the scan
  assert.deepEqual(job.trustedPaths, ['src/slate']);
  // Scratch files are removed
  assert.deepEqual(
    fs.readdirSync(path.join(deps.workDir, 'work')).filter((n) => n !== 'node_modules'),
    [],
  );
});

test('handler: the scan runs in the cloud too, whatever the input asks', async () => {
  const s3 = bundleInS3(
    { ...SCENE, 'src/scenes/01/net.ts': 'new WebSocket("ws://x")\n', 'src/slate/x.ts': 'eval("1")\n' },
    { trustedPaths: ['src/scenes/01'] },
  );
  let ran = false;
  const r = await handleRender(ev(), handlerDeps(s3, { runWorker: async () => ((ran = true), { ok: true }) }));
  assert.equal(r.ok, false);
  assert.equal(r.ok === false && r.error, 'scan');
  assert.ok(r.ok === false && r.error === 'scan' && r.findings.some((f) => f.file === 'src/scenes/01/net.ts'));
  assert.equal(ran, false, 'the worker never starts');
});

test('handler: Remotion stills go under the output prefix; bad input is refused', async () => {
  const s3 = bundleInS3(SCENE, { stills: [0, 12] });
  const r = await handleRender(ev({ output: 'render/cache/s/' }), handlerDeps(s3));
  assert.deepEqual(r, { ok: true, seconds: 4.5, keys: ['render/cache/s/still-0.png', 'render/cache/s/still-12.png'] });
  assert.equal(s3.objects.get('render/cache/s/still-12.png')?.toString(), 'png 12');

  await assert.rejects(handleRender(ev({ output: 'p/other/x.mp4' }), handlerDeps(s3)), /under render\//);
  await assert.rejects(handleRender(ev({ input: 'render/../secret' }), handlerDeps(s3)), /under render\//);
  const evil = fakeS3({
    'render/in/h.json.gz': zlib.gzipSync(JSON.stringify({ v: 1, job: {}, files: [{ name: '../../etc/x', data: '' }] })),
  });
  const bad = await handleRender(ev(), handlerDeps(evil));
  assert.ok(bad.ok === false && bad.error === 'render' && /Invalid file in bundle/.test(bad.message));
});

test('handler: worker failures, Fargate entry and the no-sandbox browser', async () => {
  const s3 = bundleInS3(SCENE);
  const timeout = await handleRender(
    ev(),
    handlerDeps(s3, { runWorker: async () => ({ error: 'render', message: 'Render timed out after 1s' }) }),
  );
  assert.deepEqual(timeout, { ok: false, error: 'render', message: 'Render timed out after 1s' });

  // Fargate: event from RENDER_EVENT, result written to S3
  const r = await runTask({ RENDER_EVENT: JSON.stringify(ev({ result: 'render/result/h.json' })) }, handlerDeps(s3));
  assert.equal(r.ok, true);
  assert.deepEqual(JSON.parse(s3.objects.get('render/result/h.json')!.toString()), r);
  await assert.rejects(runTask({ RENDER_EVENT: JSON.stringify(ev()) }, handlerDeps(s3)), /result key/);

  // The browser the wrapper execs gets --no-sandbox; the worker gets no AWS credentials
  const dir = tmp('chrome-');
  const sh = fs.readFileSync(noSandboxBrowser(dir, "/opt/chrome's/chrome-headless-shell"), 'utf8');
  assert.equal(sh, `#!/bin/sh\nexec '/opt/chrome'\\''s/chrome-headless-shell' ${NO_SANDBOX_FLAGS.join(' ')} "$@"\n`);
  assert.ok(NO_SANDBOX_FLAGS.includes('--no-sandbox'));
  const env = workerEnv(
    { PATH: '/bin', AWS_SECRET_ACCESS_KEY: 's', AWS_SESSION_TOKEN: 't', ECS_CONTAINER_METADATA_URI_V4: 'u' },
    { HOME: '/tmp' },
  );
  assert.deepEqual(env, { PATH: '/bin', NODE_OPTIONS: '', HOME: '/tmp' });
});

test('bundle: round trip keeps files, drops worker output and build dirs', () => {
  const dir = tmp('pack-');
  for (const n of [
    'src/scenes/01/index.tsx',
    'src/scenes/01/stills/keep.ts',
    'out.mp4',
    'job.json',
    'stills/still-0.png',
    '.bundle/x.js',
    'public/a.png',
  ]) {
    fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true });
    fs.writeFileSync(path.join(dir, n), n);
  }
  const into = tmp('unpack-');
  const job = unpackProject(packProject(dir, { project: dir, out: 'x', fps: 30 }), into);
  assert.deepEqual(job, { fps: 30 });
  const names: string[] = [];
  const walk = (d: string, rel = '') => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }))
      if (e.isDirectory()) walk(path.join(d, e.name), rel + e.name + '/');
      else names.push(rel + e.name);
  };
  walk(into);
  assert.deepEqual(names.sort(), ['public/a.png', 'src/scenes/01/index.tsx', 'src/scenes/01/stills/keep.ts']);
});
