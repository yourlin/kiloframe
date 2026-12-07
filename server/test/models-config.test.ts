/** Pluggable model catalog: YAML validation, merging, capability profiles and weight manifests */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-models-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
process.env.MUSE_MODELS_FILE = path.join(process.env.MUSE_DATA_DIR, 'none.yaml'); // tests don't read the local config
const { parseCatalog } = await import('../src/models-config.ts');
const shared = await import('@kiloframe/shared');

const example = fs.readFileSync(new URL('../../config/models.example.yaml', import.meta.url), 'utf8');

test('built-in catalog only contains permissively licensed models', () => {
  const families = new Set(shared.MODEL_VARIANTS.filter((v) => v.source !== 'local').map((v) => v.family));
  for (const f of ['h3', 'yue2', 'qwen-image', 'flux3-klein']) assert.equal(families.has(f), false, f);
  for (const m of shared.IMAGE_MODELS.filter((x) => x.source !== 'local')) assert.match(m.license, /Apache|MIT|BSD/i, m.id);
});

test('example config parses cleanly and registers a deployable profile + variant', () => {
  const { ext, report } = parseCatalog(example);
  assert.deepEqual(report.warnings, []);
  shared.registerModels(ext);
  const v = shared.MODEL_VARIANTS.find((x) => x.id === 'wan22-a14b-q4km')!;
  assert.equal(v.source, 'local');
  assert.equal(shared.capsOf('video-wan-q4').includes('wan'), true);
  assert.equal(shared.profileAllowsVariant('video-wan-q4', v), true);
  assert.equal(shared.profileAllowsVariant('video-wan-q4', { module: 'video', family: 'h3' }), false);
  assert.deepEqual(shared.deployPlan(v), { flavor: 'video-plus', weightsKey: 'wan22-a14b-q4km' });
  assert.equal(v.weights!.sources.length, 4);
  // The g6 family is excluded by instanceFamilies; g7 / g7e are recommended
  assert.match(shared.recommendInstance(v)!.type, /^ml\.g7e?\./);
  assert.equal(
    shared.localCatalog().profiles!.some((p) => p.id === 'video-wan-q4'),
    true,
  );
});

test('invalid entries are skipped with a reason instead of breaking startup', () => {
  const { ext, report } = parseCatalog(`
profiles:
  - { id: p1, module: video, title: { zh: a, en: a }, capabilities: [teleport] }
  - { id: p2, module: nope, title: { zh: a, en: a }, capabilities: [generate] }
variants:
  - { id: v1, module: video }
  - id: v2
    module: video
    family: wan
    model: x/y
    title: { zh: a, en: a }
    note: { zh: a, en: a }
    vramGB: 8
    gpus: 1
    ramGB: 16
    quality: 3
    weights: { sources: [] }
`);
  assert.equal(ext.profiles!.length, 0);
  assert.equal(ext.variants!.length, 0);
  assert.equal(report.warnings.length, 4);
  assert.ok(report.warnings.some((w) => w.includes('teleport')));
  assert.ok(report.warnings.some((w) => w.includes('weights.sources')));
});

test('missing license and unpinned revisions produce warnings but still load', () => {
  const { ext, report } = parseCatalog(`
variants:
  - id: v3
    module: image
    family: zimage
    model: a/b
    title: { zh: a, en: a }
    note: { zh: a, en: a }
    vramGB: 8
    gpus: 1
    ramGB: 16
    quality: 3
    deploy: { flavor: image, weightsKey: v3 }
    weights: { sources: [{ repo: a/b }] }
`);
  assert.equal(ext.variants!.length, 1);
  assert.ok(report.warnings.some((w) => w.includes('license')));
  assert.ok(report.warnings.some((w) => w.includes('revision')));
});

test('built-in music runtime: ACE-Step variants, music image + pinned weight keys, g7 / g7e only', () => {
  const ace = shared.MODEL_VARIANTS.filter((v) => v.family === 'ace-step' && v.source !== 'local');
  assert.deepEqual(
    ace.map((v) => v.id),
    ['ace-step-15-turbo', 'ace-step-15-xl-sft'],
  );
  for (const v of ace) {
    assert.equal(v.module, 'music');
    assert.equal(v.license?.id, 'mit');
    assert.equal(v.license?.commercial, true);
    assert.equal(v.deployArgs[0], '--runtime');
    assert.equal(v.deployArgs[1], 'ace-step');
    assert.equal(shared.profileAllowsVariant('music', v), true);
    assert.match(shared.recommendInstance(v)!.type, /^ml\.g7e?\./);
  }
  assert.deepEqual(shared.deployPlan(ace[0]), { flavor: 'music', weightsKey: 'ace-step-15' });
  assert.deepEqual(shared.deployPlan(ace[1]), { flavor: 'music', weightsKey: 'ace-step-15-xl' });
  assert.equal(shared.recommendInstance(ace[0])!.type, 'ml.g7.2xlarge');
  assert.equal(shared.recommendInstance(ace[1])!.type, 'ml.g7e.2xlarge');
  // Wizard auto-recommendation: g7.2xlarge and g7e.2xlarge are both cost tier 3, and within a tier the higher-quality XL-sft wins; the deploy script defaults to turbo
  assert.equal(shared.variantsOf('music')[0].id, 'ace-step-15-turbo');
  assert.equal(shared.recommendVariant('music', 'ace-step')!.family, 'ace-step');
  // Profiles don't set flavor: music variants in the local config that carry deploy.flavor keep their own image
  assert.equal(shared.ENDPOINT_PROFILES.find((p) => p.id === 'music')!.flavor, undefined);
  assert.ok(shared.MODEL_GUIDES.some((g) => g.family === 'ace-step' && g.module === 'music' && /\[Chorus\]/.test(g.text)));
});

test('score planning: only runtimes that provide the score capability get the plan node', () => {
  assert.deepEqual(shared.NODE_CAPS['music.plan'], [{ module: 'music', cap: 'score' }]);
  assert.deepEqual(shared.NODE_CAPS['music.generate'], [{ module: 'music', cap: 'generate' }]);
  assert.deepEqual(
    shared.deployCaps(
      'music',
      shared.MODEL_VARIANTS.find((v) => v.id === 'ace-step-15-turbo'),
    ),
    ['generate'],
  );
  // A score-planning runtime from the local config (explicit capabilities)
  const { ext, report } = parseCatalog(`
variants:
  - id: song-score
    module: music
    family: scorefam
    model: a/b
    runtime: diffusers
    capabilities: [generate, score]
    title: { zh: a, en: a }
    note: { zh: a, en: a }
    vramGB: 14
    gpus: 1
    ramGB: 24
    quality: 4
    license: { id: x }
  - id: song-explicit
    module: music
    family: scorefam
    model: a/b
    runtime: diffusers
    capabilities: [score]
    title: { zh: a, en: a }
    note: { zh: a, en: a }
    vramGB: 14
    gpus: 1
    ramGB: 24
    quality: 4
    license: { id: x }
  - id: song-bad
    module: music
    family: scorefam
    model: a/b
    runtime: diffusers
    capabilities: [teleport]
    title: { zh: a, en: a }
    note: { zh: a, en: a }
    vramGB: 14
    gpus: 1
    ramGB: 24
    quality: 4
`);
  assert.deepEqual(
    ext.variants!.map((v) => v.id),
    ['song-score', 'song-explicit'],
  );
  assert.ok(report.warnings.some((w) => w.includes('song-bad') && w.includes('capabilities')));
  shared.registerModels(ext);
  assert.deepEqual(shared.deployCaps('music', ext.variants![0]), ['generate', 'score']);
  assert.deepEqual(shared.deployCaps('music', ext.variants![1]), ['generate', 'score']);
  // Endpoints deployed before the score capability existed (only generate recorded) get score back from their model variant
  const old = { endpointName: 'kiloframe-music-20260101-000000', profile: 'music', variantId: 'song-score', instanceType: 'ml.g7.2xlarge' };
  assert.deepEqual(shared.entryCaps({ ...old, capabilities: ['generate'] }), ['generate', 'score']);
  assert.deepEqual(shared.entryCaps({ ...old, variantId: 'ace-step-15-turbo', capabilities: ['generate'] }), ['generate']);
});

test('music node: duration parameter, score-only parameters marked as partial', () => {
  const gen = shared.NODE_TYPES.find((n) => n.type === 'music.generate')!;
  const dur = gen.params.find((p) => p.id === 'duration_seconds')!;
  assert.equal(dur.default, 0);
  assert.equal(dur.max, 600);
  for (const id of ['cot', 'cfg_scale', 'abc_sampling', 'semantic_sampling']) {
    const p = gen.params.find((x) => x.id === id)!;
    assert.equal(p.advanced, true, id);
    assert.match(p.label.en, /some models only/, id);
    assert.match(p.label.zh, /部分模型支持/, id);
  }
  const g = shared.simpleSongGraph({ style: 's', lyrics: 'l', cot: 'full', seed: 1, duration_seconds: 120 });
  assert.equal(g.nodes.find((n) => n.id === 'gen')!.data.params.duration_seconds, 120);
});
