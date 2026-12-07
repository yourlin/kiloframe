/**
 * 3D assets: model code rules, inspect report cleaning, scene model references, generated projects (no rendering).
 *   Real render: pnpm --filter server test:model3d
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-model3d-'));
process.env.MUSE_DATA_DIR = DATA;
// The data dir gets a render runtime (~500 MB): remove it when the tests end
test.after(() => fs.rmSync(DATA, { recursive: true, force: true }));
const m3d = await import('../src/motion/model3d.ts');
const { sceneModels, MODEL3D_FILES } = await import('../src/motion/model3d-agent.ts');
const { cacheKey } = await import('../src/motion/render.ts');
const { STYLES_DIR } = await import('../src/motion/styles.ts');
const { scan } = await import('../motion-runtime/scan.mjs');

const robot = fs.readFileSync(path.join(STYLES_DIR, '_model3d', 'examples', 'robot.js'), 'utf8');
const ok = (body: string, head = "import * as THREE from 'three';\n") =>
  `${head}export function createBoxModel() {\n  const g = new THREE.Group();\n${body}\n  return g;\n}\n`;

test('the example model passes the checks', async () => {
  assert.equal(m3d.checkModelCode(robot), 'createRobotModel');
});

test('imports: three and its modelling add-ons only', async () => {
  assert.equal(
    m3d.checkModelCode(
      ok('', "import * as THREE from 'three';\nimport { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';\n"),
    ),
    'createBoxModel',
  );
  assert.equal(
    m3d.checkModelCode(
      ok('', "import * as THREE from 'three';\nimport { ImprovedNoise } from 'three/examples/jsm/math/ImprovedNoise.js';\n"),
    ),
    'createBoxModel',
  );
  for (const bad of ['three/addons/loaders/GLTFLoader.js', 'three/addons/exporters/GLTFExporter.js', 'react', './other.js', 'node:fs'])
    assert.throws(() => m3d.checkModelCode(ok('', `import * as THREE from 'three';\nimport x from '${bad}';\n`)), /import/);
  assert.throws(() => m3d.checkModelCode(ok('', `import * as THREE from 'three';\nexport { x } from 'react';\n`)), /import/);
});

test('unsafe constructs are found anywhere in the source, canvas creation is allowed', async () => {
  for (const bad of [
    'fetch("x")',
    '// uses window here',
    'const s = "uses localStorage here";',
    'globalThis.x = 1',
    'self.postMessage(1)',
    'setTimeout(() => 0)',
    'x.constructor.constructor("y")',
    'g["constructor"]',
    'import("three")',
    'const i = new Image()',
    'document.body',
    'require("fs")',
  ])
    assert.throws(() => m3d.checkModelCode(ok(`  ${bad};`)), /not allowed|import/, bad);
  assert.equal(m3d.checkModelCode(ok("  const c = document.createElement('canvas');")), 'createBoxModel');
  assert.equal(m3d.checkModelCode(ok('  const img = new THREE.ImageLoader();')), 'createBoxModel');
  assert.deepEqual(m3d.unsafeConstruct('a\nb\n  window.x'), [3, 'window']);
});

test('factory export and size limit', async () => {
  assert.throws(() => m3d.checkModelCode("import * as THREE from 'three';\nexport function makeBox() {}\n"), /createXxxModel/);
  assert.equal(
    m3d.checkModelCode("import * as THREE from 'three';\nfunction createCarModel() {}\nexport { createCarModel };\n"),
    'createCarModel',
  );
  assert.throws(() => m3d.checkModelCode(ok(`  // ${'x'.repeat(m3d.MAX_CODE_BYTES)}`)), /KB/);
});

test('inspect report: known fields only, names and lengths checked, triangle budget', async () => {
  const r = m3d.cleanReport({
    meshes: 3,
    triangles: 300_000,
    size: { width: 1, height: 2, depth: NaN, evil: 3 },
    actions: {
      run: { loop: true, period: 0.5, speed: 1.7, note: 'x'.repeat(500), extra: 1 },
      'bad name': { duration: 1 },
      cast: { duration: 1.1, hold: true },
    },
    optional: ['base', '../x'],
    nodes: ['hips', 'neck', 3],
    problems: ['p'.repeat(1000)],
    warnings: 'not a list',
    notes: '  faces +Z  ',
  });
  assert.deepEqual(Object.keys(r.actions), ['run', 'cast']);
  assert.equal(r.actions.run.note!.length, 160);
  assert.equal((r.actions.run as Record<string, unknown>).extra, undefined);
  assert.deepEqual(r.size, { width: 1, height: 2 });
  assert.deepEqual(r.optional, ['base']);
  assert.deepEqual(r.nodes, ['hips', 'neck']);
  assert.equal(r.problems[0].length, 300);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.notes, 'faces +Z');
  assert.equal(m3d.withBudget(r, 'animation').problems.length, 1);
  assert.equal(m3d.withBudget(r, 'product').problems.length, 2);
  assert.deepEqual(m3d.actionSpan({ loop: true, period: 0.5 }), { once: false, span: 0.5 });
  assert.deepEqual(m3d.actionSpan({ duration: 1.1 }), { once: true, span: 1.1 });
  assert.deepEqual(m3d.cleanReport(null).actions, {});
});

test('generated projects: agent code is scanned, renderer code is trusted', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-m3d-proj-'));
  assert.equal(m3d.buildModelProject(dir, robot, 'animation', false), 'createRobotModel');
  const root = fs.readFileSync(path.join(dir, 'src/slate/Root.tsx'), 'utf8');
  assert.doesNotMatch(root, /__[A-Z_]+__/);
  assert.match(root, /const LOOK = "animation"/);
  assert.match(root, /import \* as M from "\.\.\/model"/);
  assert.deepEqual(scan(dir, { skipPaths: ['public', 'src/slate'] }), []);
  // The same scan catches agent code in src/model.js
  fs.writeFileSync(path.join(dir, 'src/model.js'), robot + '\nconst t = Date.now();\n');
  assert.equal(scan(dir, { skipPaths: ['public', 'src/slate'] })[0]?.rule, 'nondeterministic');

  const scene = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-m3d-scene-'));
  m3d.installSceneModels(scene, [{ id: 'm01', name: '机器人 "R"', style: 'animation', code: robot }]);
  const tsx = fs.readFileSync(path.join(scene, 'src/slate/model3d.tsx'), 'utf8');
  assert.match(tsx, /import \* as M01 from "\.\.\/models\/m01"/);
  assert.match(tsx, /m01: \{ id: "m01", name: "机器人 \\"R\\"", style: "animation", asset: assetOf\(M01, "createRobotModel"\) \}/);
  assert.doesNotMatch(tsx, /__[A-Z_]+__/);
  assert.throws(() => m3d.installSceneModels(scene, [{ id: 'x1', name: 'x', style: 'product', code: robot }]), /m01/);
});

test('scene references: saved assets of the project only, ids m01…', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-m3d-asset-'));
  fs.writeFileSync(path.join(dir, MODEL3D_FILES.code), robot);
  fs.writeFileSync(path.join(dir, MODEL3D_FILES.meta), JSON.stringify({ name: 'Robot', look: 'animation' }));
  const file = path.join(dir, 'turntable.mp4');
  fs.writeFileSync(file, '');
  const host = { assetPath: (id: string) => (id === 'a1' ? file : id === 'plain' ? path.join(os.tmpdir(), 'x.mp4') : null) };
  const got = await sceneModels('m01 a1\n\n', host);
  assert.deepEqual(
    got.map((m) => [m.id, m.name, m.style]),
    [['m01', 'Robot', 'animation']],
  );
  await assert.rejects(async () => sceneModels('m01 nope', host), /not a saved 3D asset/);
  await assert.rejects(async () => sceneModels('m01 plain', host), /not a saved 3D asset/);
  await assert.rejects(async () => sceneModels('model a1', host), /m01/);
  await assert.rejects(async () => sceneModels('m01 a1\nm01 a1', host), /twice/);
  // Models are part of the scene cache key
  const base = { engine: 'remotion' as const, code: 'export default () => null', width: 640, height: 360, fps: 30, seconds: 1 };
  assert.notEqual(cacheKey(base), cacheKey({ ...base, models: got }));
  assert.notEqual(cacheKey({ ...base, models: got }), cacheKey({ ...base, models: [{ ...got[0], code: robot + '\n' }] }));
});

test('check budget: 2 view renders per round (6 with review), reset by saving', async () => {
  const { model3dTool, resetBudget, CHECK_BUDGET } = await import('../src/motion/model3d-agent.ts');
  // Model code that fails the static check: counts as a check, never reaches the browser
  const bad = ok('  window.x = 1;');
  const host = { lang: 'en' as const, getGraph: () => null, scopeKey: 'chat-budget-test' };
  const call = (extra = {}) => model3dTool('model3d_render', { code: bad, ...extra }, host) as Promise<{ reply: Record<string, unknown> }>;
  for (let i = 0; i < CHECK_BUDGET.normal; i++) assert.notEqual((await call()).reply.budget_exhausted, true);
  const over = (await call()).reply;
  assert.equal(over.budget_exhausted, true);
  assert.match(String(over.error), /save_model3d/);
  // Action sheets have their own count; review raises the cap
  assert.notEqual((await call({ action: 'wave' })).reply.budget_exhausted, true);
  resetBudget('chat-budget-test');
  for (let i = 0; i < CHECK_BUDGET.review; i++) assert.notEqual((await call({ review: true })).reply.budget_exhausted, true);
  assert.equal((await call({ review: true })).reply.budget_exhausted, true);
  // Another chat has its own budget
  const other = (await model3dTool('model3d_render', { code: bad }, { ...host, scopeKey: 'other' })) as { reply: Record<string, unknown> };
  assert.notEqual(other.reply.budget_exhausted, true);
});

test('replace_asset_id must name a saved 3D asset of this project', async () => {
  const { model3dTool } = await import('../src/motion/model3d-agent.ts');
  const host = {
    lang: 'en' as const,
    getGraph: () => null,
    saveAsset: () => 'x',
    assetDir: () => '/tmp/x',
    updateAsset: () => {},
    assetPath: () => null,
  };
  await assert.rejects(model3dTool('save_model3d', { code: robot, name: 'r', replace_asset_id: 'nope' }, host), /not a saved 3D asset/);
});
