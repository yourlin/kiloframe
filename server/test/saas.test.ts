/**
 * External generation services: request building per vendor, submit -> poll -> download through runSaas with a mocked
 * fetch (no network, no keys), resume after a restart, and the cost estimate.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-saas-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
process.env.FAL_KEY = 'test-fal-key-1234';
process.env.KIE_API_KEY = 'test-kie-key-5678';
const { runSaas, sourcesFor, priceOf, estimateNode, vendorStatus, CATALOG } = await import('../src/saas/index.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { fal } = await import('../src/saas/vendors/fal.ts');
const { kie } = await import('../src/saas/vendors/kie.ts');
const { kling } = await import('../src/saas/vendors/kling.ts');
const { byteplus } = await import('../src/saas/vendors/byteplus.ts');
const { nearestRatio, imageSize, areaSize } = await import('../src/saas/vendors/common.ts');

const png = path.join(process.env.MUSE_DATA_DIR, 'fixture.png');
spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x36', '-frames:v', '1', png]);

test('sizes and ratios', async () => {
  assert.equal(nearestRatio(1920, 1080), '16:9');
  assert.equal(nearestRatio(1000, 1010), '1:1');
  assert.deepEqual(imageSize('16:9', '2K'), { width: 2048, height: 1152 });
  const a = areaSize('1:1', '2K');
  assert.equal(a.width, 2048);
});

test('vendor request bodies', async () => {
  const ask = {
    kind: 'video' as const,
    prompt: 'a cat',
    ratio: '9:16',
    seconds: 30,
    resolution: '1080p',
    refUrls: ['https://x/1.png', 'https://x/2.png'],
  };
  const f = fal.build(CATALOG['fal/seedance-2'], ask);
  assert.equal(f.endpoint, 'bytedance/seedance-2.0/reference-to-video');
  assert.equal(f.body.duration, '15'); // clamped to the model's max
  assert.equal(f.body.resolution, '1080p');
  assert.equal(f.body.generate_audio, false);
  const k = kling.build(CATALOG['kling/kling-v3-omni-video'], ask);
  const contents = k.body.contents as { type: string; text?: string }[];
  assert.equal(contents[1].type, 'first_frame');
  assert.match(contents[0].text!, /@image_2/);
  assert.equal((k.body.settings as Record<string, unknown>).aspect_ratio, undefined); // follows the first frame
  const ki = kie.build(CATALOG['kie/kling-v3-omni-video'], ask);
  assert.equal(ki.endpoint, 'kling-3.0-omni/image-to-video');
  assert.equal(ki.body.aspect_ratio, 'auto');
  const b = byteplus.build(CATALOG['byteplus/seedream-5-lite'], { kind: 'image', prompt: 'p', ratio: '1:1', refUrls: [] });
  assert.match(String(b.body.size), /^\d+x\d+$/);
  // Song with lyrics: Suno custom mode with vocals; no lyrics = instrumental
  const song = kie.build(CATALOG['kie/suno-v6'], { kind: 'music', prompt: '', style: 'pop', lyrics: '[Verse]\nhello', refUrls: [] });
  assert.equal(song.body.instrumental, false);
  assert.equal(song.body.prompt, '[Verse]\nhello');
  const inst = fal.build(CATALOG['fal/elevenlabs-music-v2-5'], {
    kind: 'music',
    prompt: '',
    style: 'calm',
    lyrics: '',
    seconds: 30,
    refUrls: [],
  });
  assert.equal(inst.body.force_instrumental, true);
  assert.equal(inst.body.music_length_ms, 30000);
});

test('sources only for vendors with a key; key never exposed', async () => {
  const img = (await sourcesFor('image')).map((s) => s.provider ?? s.id.split('/')[0]);
  assert.ok(img.length > 0);
  assert.ok((await sourcesFor('image')).every((s) => s.id.startsWith('fal/') || s.id.startsWith('kie/')));
  const st = await vendorStatus();
  assert.equal(st.find((v) => v.id === 'fal')!.hint, '…1234');
  assert.equal(st.find((v) => v.id === 'kling')!.configured, false);
  assert.ok(!JSON.stringify(st).includes('test-fal-key'));
});

test('prices and estimate', async () => {
  assert.equal(priceOf('fal/seedream-5-lite'), 0.035);
  assert.ok(Math.abs(priceOf('kie/seedance-2', 10) - 2.05) < 1e-9);
  assert.equal(estimateNode('image.generate', { source: '' }), null);
  assert.equal(estimateNode('video.generate', { source: 'kie/seedance-2', duration_seconds: 4 }), priceOf('kie/seedance-2', 4));
});

function ctxOf(outDir: string, state: { resume?: Record<string, unknown> } = {}) {
  const logs: string[] = [];
  return {
    logs,
    ctx: {
      taskId: 't1',
      projectId: 'p1',
      nodeId: 'gen',
      outDir,
      state,
      signal: new AbortController().signal,
      update: () => {},
      saveResume: (r: Record<string, unknown> | undefined) => (state.resume = r),
      log: (m: string) => logs.push(m),
      tl: (_zh: string, en: string) => en,
    },
  };
}

test('fal image: submit, poll, download; the key goes only to fal', async (t) => {
  const calls: { url: string; auth?: string }[] = [];
  let polls = 0;
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    calls.push({ url, auth });
    const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    if (url.startsWith('https://queue.fal.run/bytedance/seedream/v5/lite/text-to-image'))
      return json({ request_id: 'r1', status_url: 'https://queue.fal.run/s/r1/status', response_url: 'https://queue.fal.run/s/r1' });
    if (url.endsWith('/status')) return json({ status: ++polls < 2 ? 'IN_PROGRESS' : 'COMPLETED' });
    if (url === 'https://queue.fal.run/s/r1') return json({ images: [{ url: 'https://cdn.example/out.png', width: 64, height: 36 }] });
    if (url === 'https://cdn.example/out.png') return new Response(fs.readFileSync(png), { headers: { 'content-type': 'image/png' } });
    throw new Error(`unexpected ${url}`);
  });
  const out = path.join(process.env.MUSE_DATA_DIR!, 'out1');
  const { ctx } = ctxOf(out);
  const job = {
    module: 'image',
    jobId: 't1.gen',
    outDir: '',
    request: { model_id: 'x', prompt: 'red', width: 1920, height: 1080, steps: 1, seed: 1, num_images: 1 },
  };
  const r = await runSaas(ctx, 'fal/seedream-5-lite', job as never);
  assert.equal(r.files[0].kind, 'image');
  assert.equal(r.files[0].width, 64);
  assert.ok(fs.existsSync(r.files[0].path));
  assert.equal(ctx.state.resume, undefined); // cleared when done
  // The API key is sent to fal only, never to the result CDN
  assert.ok(calls.filter((c) => c.url.startsWith('https://queue.fal.run')).every((c) => c.auth === 'Key test-fal-key-1234'));
  assert.equal(calls.find((c) => c.url.startsWith('https://cdn.example'))!.auth, undefined);
});

test('resume: an already-submitted job is polled, not resubmitted', async (t) => {
  let submitted = false;
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') submitted = true;
    const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    if (url.includes('recordInfo'))
      return json({ code: 200, data: { state: 'success', resultJson: JSON.stringify({ resultUrls: ['https://cdn.example/a.png'] }) } });
    if (url === 'https://cdn.example/a.png') return new Response(fs.readFileSync(png), { headers: { 'content-type': 'image/png' } });
    throw new Error(`unexpected ${url}`);
  });
  const state = {
    resume: {
      saas: {
        model: 'kie/seedream-5-lite',
        requestId: 'k1',
        statusUrl: 'https://api.kie.ai/api/v1/jobs/recordInfo?taskId=k1',
        submittedAt: Date.now(),
      },
    },
  };
  const { ctx } = ctxOf(path.join(process.env.MUSE_DATA_DIR!, 'out2'), state);
  const job = {
    module: 'image',
    jobId: 't1.gen',
    outDir: '',
    request: { model_id: 'x', prompt: 'red', width: 1024, height: 1024, steps: 1, seed: 1, num_images: 1 },
  };
  const r = await runSaas(ctx, 'kie/seedream-5-lite', job as never);
  assert.equal(submitted, false);
  assert.equal(r.files.length, 1);
});

test('vendor failure surfaces the reason; missing key is explained', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ code: 422, msg: 'prompt blocked' }), { status: 200 }));
  const { ctx } = ctxOf(path.join(process.env.MUSE_DATA_DIR!, 'out3'));
  const job = {
    module: 'image',
    jobId: 't1.gen',
    outDir: '',
    request: { model_id: 'x', prompt: 'p', width: 512, height: 512, steps: 1, seed: 1, num_images: 1 },
  };
  await assert.rejects(runSaas(ctx, 'kie/seedream-5-lite', job as never), /prompt blocked/);
  await assert.rejects(runSaas(ctx, 'kling/kling-v3-omni', job as never), /KLING_API_KEY/);
});
