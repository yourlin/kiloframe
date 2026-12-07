/** Prompt @ references: dependency ordering, validation, runtime substitution (text inlined, media become references) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-refs-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { topoSort, validateGraph, paramRefs, quickActionsFor } = await import('@kiloframe/shared');
const { resolveRefs } = await import('../src/tasks.ts');

const n = (id: string, type: string, params: Record<string, unknown> = {}) => ({ id, type, position: { x: 0, y: 0 }, data: { params } });

test('@ references take part in dependency ordering; missing / self / cyclic references are errors', () => {
  const g = {
    nodes: [
      n('v', 'video.generate', { prompt: '@{who} walks into @{place}' }),
      n('who', 'input.text', { text: 'a girl' }),
      n('place', 'input.image'),
    ],
    edges: [],
  };
  const order = topoSort(g)!;
  assert.ok(order.indexOf('who') < order.indexOf('v') && order.indexOf('place') < order.indexOf('v'));
  assert.deepEqual(paramRefs(g.nodes[0].data.params), ['who', 'place']);
  const bad = validateGraph({ nodes: [n('a', 'input.text', { text: '@{a} @{ghost}' })], edges: [] }).map((i) => i.message);
  assert.ok(bad.some((m) => m.includes('references itself')));
  assert.ok(
    validateGraph({ nodes: [n('a', 'input.text', { text: '@{a}' })], edges: [] }, 'zh').some((i) => i.message.includes('引用了自己')),
  );
  assert.ok(bad.some((m) => m.includes('ghost')));
  const loop = {
    nodes: [n('a', 'text.template', { template: '@{b}' }), n('b', 'text.template', { template: '{a}' })],
    edges: [{ id: 'e', source: 'a', sourceHandle: 'text', target: 'b', targetHandle: 'a' }],
  };
  assert.equal(topoSort(loop), null);
});

test('runtime: text is inlined, media are numbered in order of appearance and passed as references', () => {
  const states: any = {
    who: { status: 'succeeded', outputs: { text: 'a young woman in a red coat' } },
    p1: { status: 'succeeded', outputs: { image: { assetId: 'img1', kind: 'image', name: 'x' } } },
    p2: { status: 'succeeded', outputs: { image: { assetId: 'img2', kind: 'image', name: 'y' } } },
  };
  const r = resolveRefs({ prompt: '@{who} stands in @{p1}, then walks to @{p2}; @{p1} again', seed: 3 }, states);
  assert.equal(
    r.params.prompt,
    'a young woman in a red coat stands in [reference image 1], then walks to [reference image 2]; [reference image 1] again',
  );
  assert.equal(r.params.seed, 3);
  assert.deepEqual(
    r.mediaRefs.map((m) => m.assetId),
    ['img1', 'img2'],
  );
  assert.equal(resolveRefs({ prompt: 'no refs' }, states).mediaRefs.length, 0);
});

test('node toolbar: offers derivable downstream nodes by output type', () => {
  const v = quickActionsFor('video.generate').map((a) => a.to);
  for (const t of ['video.upscale', 'video.lipsync', 'video.extend', 'video.frame', 'video.trim']) assert.ok(v.includes(t), t);
  const img = quickActionsFor('image.generate');
  assert.ok(img.some((a) => a.to === 'video.generate' && a.toPort === 'first_frame'));
  assert.ok(quickActionsFor('input.audio').some((a) => a.to === 'video.lipsync' && a.toPort === 'audio'));
  assert.equal(quickActionsFor('output.save').length, 0);
});

test('storyboard: tolerant parsing of agent output (code fences, chatter around it), durations clamped to 4–15 s, at most 8 shots', async () => {
  const { parseStoryboard, storyboardTable } = await import('../src/acp/prompts.ts');
  const raw =
    'Sure, here is the storyboard:\n```json\n{"title":"Rainy night","shots":[{"seconds":2,"size":"Wide","camera":"Static","action":"Street","first_frame_prompt":"rainy street at night","video_prompt":"rainy street"},' +
    '{"seconds":30,"size":"Close-up","camera":"Push in","action":"She looks up","line":"You came","first_frame_prompt":"close-up of a girl","video_prompt":"close-up"}]}\n```\nHope this helps';
  const sb = parseStoryboard(raw);
  assert.equal(sb.title, 'Rainy night');
  assert.deepEqual(
    sb.shots.map((s) => s.seconds),
    [4, 15],
  );
  assert.match(storyboardTable(sb), /1\. 0–4s · Wide/);
  assert.match(storyboardTable(sb), /"You came"/);
  // Chinese-language tasks get Chinese quotes
  assert.match(storyboardTable(sb, 'zh'), /「You came」/);
  assert.throws(() => parseStoryboard('no JSON here'), /JSON/);
  const many = JSON.stringify({ shots: Array.from({ length: 12 }, () => ({ seconds: 5, video_prompt: 'x' })) });
  assert.equal(parseStoryboard(many).shots.length, 8);
});
