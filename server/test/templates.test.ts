/** Built-in templates are runnable + user templates (save / dedupe / auto-save / delete / isolation) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGraph } from '@kiloframe/shared';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-tpl-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run, now } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { TEMPLATES } = await import('../src/templates.ts');
const ut = await import('../src/usertemplates.ts');

for (const id of ['u1', 'u2'])
  run(
    'INSERT INTO users (id, username, display_name, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    id,
    id,
    id,
    'x',
    'user',
    now(),
    now(),
  );

test('every built-in template is a valid graph with a category', async () => {
  assert.ok(TEMPLATES.length >= 16);
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
  for (const t of TEMPLATES) {
    assert.ok(t.category, `${t.id} category`);
    assert.deepEqual(validateGraph(t.graph), [], t.id);
    for (const w of t.wizard)
      assert.ok(
        t.graph.nodes.some((n) => n.id === w.nodeId),
        `${t.id} wizard ${w.nodeId}`,
      );
  }
});

const graph = {
  nodes: [
    { id: 'img', type: 'input.image', position: { x: 0, y: 0 }, data: { params: { assetId: 'asset-of-p1' } } },
    { id: 'up', type: 'image.upscale', position: { x: 300, y: 0 }, data: { params: {} } },
  ],
  edges: [{ id: 'e', source: 'img', sourceHandle: 'image', target: 'up', targetHandle: 'image' }],
};

test('save clears project assets, derives wizard, dedupes by source workflow', async () => {
  const id = await ut.saveTemplate('u1', { name: 'Upscale', graph, sourceWorkflowId: 'w1' });
  assert.match(id, /^u:/);
  const again = await ut.saveTemplate('u1', { name: 'Upscale v2', graph, sourceWorkflowId: 'w1' });
  assert.equal(again, id);
  const mine = await ut.userTemplates('u1');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].name.en, 'Upscale v2');
  assert.equal(mine[0].category, 'mine');
  assert.equal(mine[0].graph.nodes[0].data.params.assetId, null);
  assert.deepEqual(
    mine[0].wizard.map((w) => [w.nodeId, w.kind]),
    [['img', 'asset']],
  );
  assert.equal((await ut.findTemplate('u1', id))?.id, id);
  assert.equal((await ut.allTemplates('u1'))[0].id, id);
});

test('auto-save from agent workflows; single nodes are skipped', async () => {
  assert.equal(await ut.autoSaveFromWorkflow('u1', 'w9', 'Single node', '', { nodes: [graph.nodes[1]], edges: [] }), null);
  const id = await ut.autoSaveFromWorkflow('u1', 'w2', 'Agent flow', 'Notes', graph);
  assert.ok(id);
  assert.equal(await ut.autoSaveFromWorkflow('u1', 'w2', 'Agent flow (edited)', '', graph), id);
});

test('templates are private and deletable only by the owner', async () => {
  const id = (await ut.userTemplates('u1'))[0].id;
  assert.equal(await ut.findTemplate('u2', id), undefined);
  assert.equal((await ut.userTemplates('u2')).length, 0);
  assert.equal(await ut.deleteTemplate('u2', id), false);
  assert.equal(await ut.deleteTemplate('u1', id), true);
  await assert.rejects(async () => await ut.saveTemplate('u1', { name: ' ', graph }), /name/);
});

test('layoutGraph arranges columns by depth without overlap', async () => {
  const { layoutGraph, estimateNodeHeight } = await import('@kiloframe/shared');
  const g = layoutGraph({
    nodes: [
      { id: 'a', type: 'input.text', position: { x: 999, y: 999 }, data: { params: {} } },
      { id: 'b', type: 'input.text', position: { x: 5, y: 5 }, data: { params: {} } },
      { id: 'c', type: 'video.wan', position: { x: 0, y: 0 }, data: { params: {} } },
    ],
    edges: [{ id: 'e', source: 'a', sourceHandle: 'text', target: 'c', targetHandle: 'prompt' }],
  });
  const p = Object.fromEntries(g.nodes.map((n) => [n.id, n.position]));
  assert.deepEqual(p.a, { x: 0, y: 0 });
  assert.equal(p.b.x, 0);
  assert.equal(p.b.y, estimateNodeHeight({ type: 'input.text' }) + 40);
  assert.deepEqual(p.c, { x: 360, y: 0 });
});

test('English templates: sample text / prompts / output names / node labels on the canvas are all translated, no Chinese left', async () => {
  const { untranslated, templatesFor } = await import('../src/templates.ts');
  assert.deepEqual(untranslated(), []);
  const en = templatesFor('en');
  const drama = en.find((t) => t.id === 'short-drama')!;
  assert.ok(drama.graph.nodes.some((n) => (n.data as { label?: string }).label === 'Shot 1 · First frame'));
  assert.equal(en.find((t) => t.id === 'music-video')!.graph.nodes.find((n) => n.id === 'lyr')!.data.params.language, 'en');
  // The Chinese version is unchanged
  assert.equal(
    templatesFor('zh')
      .find((t) => t.id === 'music-video')!
      .graph.nodes.find((n) => n.id === 'lyr')!.data.params.language,
    'zh',
  );
});
