/**
 * Multi-endpoint routing and resource gate tests (no real AWS: credentials are invalid, so a failed DescribeEndpoint means not running)
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MUSE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-res-'));
process.env.AWS_ACCESS_KEY_ID = 'test-access-key-id'; // fake; requests never leave the machine (see below)
// never reach AWS: fail fast on a closed local port, no SDK retries
process.env.AWS_ENDPOINT_URL = 'http://127.0.0.1:9';
process.env.AWS_MAX_ATTEMPTS = '1';
process.env.AWS_SECRET_ACCESS_KEY = 'test';
process.env.AWS_REGION = 'us-west-2';
process.env.AWS_EC2_METADATA_DISABLED = 'true';
const { db } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { updateSettings, moduleEndpoints, endpointsPatch, getSettings } = await import('../src/settings.ts');
const { acquireEndpoint } = await import('../src/resources.ts');
const { planRoutes, registerModels, defaultProfile } = await import('@kiloframe/shared');
// Two video profiles, "generate only" / "generate + upscale + lip sync" (in the public build they come from the local model config; registered here)
registerModels({
  profiles: [
    {
      id: 'video',
      module: 'video',
      title: { zh: '仅生成', en: 'gen' },
      note: { zh: '', en: '' },
      capabilities: ['generate'],
      available: true,
    },
    {
      id: 'video-plus',
      module: 'video',
      title: { zh: '生成 + 超分', en: 'plus' },
      note: { zh: '', en: '' },
      capabilities: ['generate', 'upscale', 'lipsync', 'tts', 'asr', 'separate'],
      available: true,
    },
  ],
});

async function until(fn: () => boolean, ms = 30_000) {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 100));
  }
}
const n = (id: string, type: string) => ({ id, type, position: { x: 0, y: 0 }, data: { params: {} } });
const E = (endpointName: string, profile: string, instanceType = 'ml.g7.4xlarge') => ({
  endpointName,
  profile,
  variantId: 'wan22-a14b-q8',
  instanceType,
});

test('generate-only video -> "generate only" endpoint; generate + upscale -> the whole flow goes to "video + upscale"', async () => {
  const eps = {
    video: [E('v-basic', 'video', 'ml.g6e.xlarge'), E('v-plus', 'video-plus', 'ml.g7.4xlarge')],
    image: [E('img', 'image', 'ml.g7.2xlarge')],
  };
  const price = (t: string) => ({ 'ml.g6e.xlarge': 2.6, 'ml.g7.4xlarge': 3.8, 'ml.g7.2xlarge': 3.15 })[t] ?? 9;
  const only = planRoutes({ nodes: [n('g', 'video.generate')], edges: [] }, eps, new Set(), price);
  assert.equal(only.routes.g.endpointName, 'v-basic', 'generate-only picks the cheaper one');
  const both = planRoutes({ nodes: [n('g', 'video.generate'), n('u', 'video.upscale')], edges: [] }, eps, new Set(), price);
  assert.equal(both.routes.g.endpointName, 'v-plus');
  assert.equal(both.routes.u.endpointName, 'v-plus', 'one instance does it all, one cold start');
  const warm = planRoutes({ nodes: [n('g', 'video.generate')], edges: [] }, eps, new Set(['v-plus']), price);
  assert.equal(warm.routes.g.endpointName, 'v-plus', 'a running endpoint wins, saving the cold start');
});

test('without a video endpoint that upscales, video upscaling falls back to the image endpoint', async () => {
  const eps = { video: [E('v-basic', 'video')], image: [E('img', 'image')] };
  const p = planRoutes({ nodes: [n('g', 'video.generate'), n('u', 'video.upscale')], edges: [] }, eps, new Set());
  assert.equal(p.routes.g.endpointName, 'v-basic');
  assert.deepEqual([p.routes.u.module, p.routes.u.endpointName], ['image', 'img']);
  assert.ok(p.notes.some((x) => x.includes('using the image endpoint')));
  const zh = planRoutes({ nodes: [n('g', 'video.generate'), n('u', 'video.upscale')], edges: [] }, eps, new Set(), () => 0, 'zh');
  assert.ok(zh.notes.some((x) => x.includes('改用 image')));
});

test('lip sync: only routed to endpoints that really have it; "generate + upscale" deployed before lip sync existed does not count', async () => {
  await updateSettings({
    modules: {
      ...getSettings().modules,
      video: endpointsPatch('video', [
        E('v-old-plus', 'video-plus'),
        { ...E('v-new-plus', 'video-plus'), capabilities: ['generate', 'upscale', 'lipsync'] },
      ]),
    },
  } as any);
  const eps = { video: moduleEndpoints('video') };
  assert.deepEqual(eps.video[0].capabilities, ['generate', 'upscale'], 'old records keep their deploy-time capabilities');
  const g = { nodes: [n('g', 'video.generate'), n('l', 'video.lipsync'), n('u', 'video.upscale')], edges: [] };
  const p = planRoutes(g, eps, new Set(['v-old-plus']));
  for (const id of ['g', 'l', 'u']) assert.equal(p.routes[id].endpointName, 'v-new-plus', 'all three steps on one instance');
  const none = planRoutes({ nodes: [n('l', 'video.lipsync')], edges: [] }, { video: [eps.video[0]] }, new Set());
  assert.equal(none.routes.l, undefined);
  assert.ok(none.notes.some((x) => x.includes('lipsync')));
  await updateSettings({ modules: { ...getSettings().modules, video: endpointsPatch('video', []) } } as any);
});

test('legacy single-endpoint config is treated as a one-item list; writing back syncs the primary endpoint', async () => {
  await updateSettings({
    modules: {
      ...getSettings().modules,
      video: {
        ...getSettings().modules.video,
        provider: 'sagemaker',
        endpointName: 'old-ep',
        variantId: 'wan22-a14b-q8',
        instanceType: 'ml.g7.4xlarge',
      },
    },
  } as any);
  assert.deepEqual(
    moduleEndpoints('video').map((e) => [e.endpointName, e.profile]),
    [['old-ep', defaultProfile('video')]],
  );
  const patch = endpointsPatch('video', [E('a', 'video'), E('b', 'video-plus')]);
  assert.equal(patch.endpointName, 'a');
  assert.equal(patch.provider, 'sagemaker');
  assert.equal(endpointsPatch('video', []).provider, 'mock');
});

test('module max parallelism 1: a second endpoint waits for the first to be released; the same endpoint is not limited', async () => {
  const s = getSettings();
  await updateSettings({
    modules: { ...s.modules, video: { ...endpointsPatch('video', [E('va', 'video'), E('vb', 'video-plus')], s), maxParallel: 1 } },
    aws: { ...s.aws, instanceQuotas: { 'ml.g7.4xlarge': 3 } },
  } as any);
  const ac = new AbortController();
  const r1 = await acquireEndpoint('va', ac.signal);
  const r1b = await acquireEndpoint('va', ac.signal); // same endpoint: queues on the same instance, no new machine
  let waited = '';
  let got = false;
  const p2 = acquireEndpoint('vb', ac.signal, (reason) => (waited = reason)).then((rel) => {
    got = true;
    return rel;
  });
  await until(() => !!waited);
  assert.equal(got, false, 'over the parallelism limit it enters the resource queue');
  assert.match(waited, /max parallelism of 1/);
  r1();
  r1b();
  const r2 = await p2;
  assert.equal(got, true, 'starts automatically after release');
  r2();
});

test('instance quota: queue when instances of the same type reach the quota (counted across modules); zh task gets a zh reason', async () => {
  const s = getSettings();
  await updateSettings({
    modules: {
      ...s.modules,
      video: { ...endpointsPatch('video', [E('q1', 'video')], s), maxParallel: 5 },
      image: { ...endpointsPatch('image', [E('q2', 'image')], s), maxParallel: 5 },
    },
    aws: { ...s.aws, instanceQuotas: { 'ml.g7.4xlarge': 1 } },
  } as any);
  const ac = new AbortController();
  const r1 = await acquireEndpoint('q1', ac.signal);
  let reason = '';
  const p2 = acquireEndpoint('q2', ac.signal, (x) => (reason = x), undefined, 'zh');
  await until(() => !!reason);
  assert.match(reason, /达到账号配额 1/);
  r1();
  (await p2)();
});

test.after(() => db.close());

test('node pins a model variant -> only endpoints with that variant; unpinned -> automatic as before', async () => {
  const q8 = {
    endpointName: 'wan-q8',
    profile: 'video-wan',
    variantId: 'wan22-a14b-q8',
    instanceType: 'ml.g7.4xlarge',
    capabilities: ['wan' as const],
  };
  const q4 = {
    endpointName: 'wan-q4',
    profile: 'video-wan-q4',
    variantId: 'wan22-a14b-q4km',
    instanceType: 'ml.g7.4xlarge',
    capabilities: ['wan' as const],
  };
  const eps = { video: [q8, q4] };
  const pinned = { id: 'w', type: 'video.wan', position: { x: 0, y: 0 }, data: { params: { variant: 'wan22-a14b-q4km' } } };
  const auto = { id: 'a', type: 'video.wan', position: { x: 0, y: 0 }, data: { params: {} } };
  const plan = planRoutes({ nodes: [pinned, auto], edges: [] }, eps, new Set(), () => 1);
  assert.equal(plan.routes.w.endpointName, 'wan-q4');
  assert.equal(plan.routes.a.endpointName, 'wan-q8');
  const missing = planRoutes({ nodes: [{ ...pinned, data: { params: { variant: 'nope' } } }], edges: [] }, eps, new Set(), () => 1);
  assert.equal(missing.routes.w, undefined);
  assert.ok(missing.notes.some((x) => x.includes('nope')));
});

test('generic video nodes: with only Wan endpoints use the wan capability; with both prefer generate', async () => {
  const wanOnly = { video: [E('v-wan', 'video-wan')] };
  const r = planRoutes({ nodes: [n('g', 'video.generate'), n('x', 'video.extend')], edges: [] }, wanOnly, new Set());
  assert.deepEqual([r.routes.g.endpointName, r.routes.g.cap], ['v-wan', 'wan']);
  assert.equal(r.routes.x.cap, 'wan');
  const both = { video: [E('v-wan', 'video-wan'), E('v-basic', 'video')] };
  assert.equal(planRoutes({ nodes: [n('g', 'video.generate')], edges: [] }, both, new Set()).routes.g.cap, 'generate');
});
