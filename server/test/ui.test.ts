/** U11 generation history / U12 ratings */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-ui-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run, now } = await import('../src/db.ts');
const { setRating, listRatings, assetHistory } = await import('../src/routes-ui.ts');

const u1 = { id: 'u1', role: 'user' as const };
const u2 = { id: 'u2', role: 'user' as const };
const admin = { id: 'ad', role: 'admin' as const };
for (const [id, role] of [
  ['u1', 'user'],
  ['u2', 'user'],
  ['ad', 'admin'],
])
  run(
    'INSERT INTO users (id, username, display_name, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
    id,
    id,
    id,
    'x',
    role,
    now(),
    now(),
  );
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'u1', 'One', ?, ?)", now(), now());
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p2', 'u1', 'Two', ?, ?)", now(), now());
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p3', 'u2', 'Someone else', ?, ?)", now(), now());
run(
  "INSERT INTO tasks (id, project_id, title, source, module, status, progress, graph_json, node_states_json, created_by, created_at) VALUES ('t1', 'p1', 't', 'test', 'video', 'succeeded', 1, '{}', '{}', 'u1', ?)",
  now(),
);
run("INSERT INTO workflows (id, project_id, name, graph_json, created_at, updated_at) VALUES ('w1', 'p1', 'w', '{}', ?, ?)", now(), now());
const asset = (id: string, project: string, kind: string, at: number, file = true) =>
  run(
    'INSERT INTO assets (id, project_id, kind, name, file_path, size, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
    id,
    project,
    kind,
    `Asset ${id}`,
    file ? `/tmp/${id}` : null,
    at,
  );
asset('a1', 'p1', 'image', 1000);
asset('a2', 'p1', 'video', 2000);
asset('a3', 'p1', 'audio', 3000);
asset('a4', 'p2', 'image', 4000);
asset('a5', 'p3', 'image', 5000);
asset('a6', 'p1', 'text', 6000, false);
asset('a7', 'p1', 'image', 7000);

test("ratings: 1–5 stars on task / asset / node, can be changed and cleared; out of range and other users' projects rejected", () => {
  assert.equal(setRating(u1, 'task', 't1', 4)!.stars, 4);
  assert.equal(setRating(u1, 'task', 't1', 5)!.stars, 5, 'rating again overwrites');
  setRating(u1, 'asset', 'a1', 3);
  setRating(u1, 'node', 'w1:vid', 2);
  assert.deepEqual(
    listRatings(u1, 'p1')
      .map((r) => `${r.targetType}:${r.targetId}=${r.stars}`)
      .sort(),
    ['asset:a1=3', 'node:w1:vid=2', 'task:t1=5'],
  );
  assert.equal(listRatings(u1, 'p1', 'task').length, 1);
  assert.equal(setRating(u1, 'asset', 'a1', 0), null);
  assert.equal(listRatings(u1, 'p1', 'asset').length, 0);
  assert.throws(() => setRating(u1, 'task', 't1', 6), /0–5/);
  assert.throws(() => setRating(u1, 'bogus', 't1', 3), /unknown/);
  assert.throws(() => setRating(u1, 'node', 'w1', 3), /workflowId:nodeId/);
  assert.throws(() => setRating(u2, 'task', 't1', 3), /not found/, "cannot rate another user's project");
  assert.throws(() => listRatings(u2, 'p1'), /not found/);
  // Admins can rate; ratings are isolated per user
  setRating(admin, 'task', 't1', 1);
  assert.equal(listRatings(u1, 'p1', 'task')[0].stars, 5);
  assert.equal(listRatings(admin, 'p1', 'task')[0].stars, 1);
});

test("history: this project / all projects, kind filter, paging, newest first; media files only; no other users' projects", () => {
  const p1 = assetHistory(u1, { projectId: 'p1' });
  assert.deepEqual(
    p1.assets.map((a) => a.id),
    ['a7', 'a3', 'a2', 'a1'],
  );
  assert.equal(p1.total, 4);
  assert.equal(p1.hasMore, false);
  assert.deepEqual(
    assetHistory(u1, { projectId: 'p1', kind: 'image' }).assets.map((a) => a.id),
    ['a7', 'a1'],
  );
  const all = assetHistory(u1, { scope: 'all' });
  assert.deepEqual(
    all.assets.map((a) => a.id),
    ['a7', 'a4', 'a3', 'a2', 'a1'],
  );
  assert.equal(all.assets[1].projectName, 'Two');
  const page1 = assetHistory(u1, { scope: 'all', limit: 2 });
  const page2 = assetHistory(u1, { scope: 'all', limit: 2, offset: 2 });
  assert.deepEqual(
    [...page1.assets, ...page2.assets].map((a) => a.id),
    ['a7', 'a4', 'a3', 'a2'],
  );
  assert.ok(page1.hasMore && page2.hasMore);
  assert.equal(assetHistory(u1, { scope: 'all', limit: 2, offset: 4 }).hasMore, false);
  assert.throws(() => assetHistory(u2, { projectId: 'p1' }), /not found/);
  assert.deepEqual(
    assetHistory(u2, { scope: 'all' }).assets.map((a) => a.id),
    ['a5'],
  );
  assert.throws(() => assetHistory(u1, {}), /projectId/);
});

test("history: includes the current user's stars and filters by minimum stars", () => {
  setRating(u1, 'asset', 'a2', 4);
  setRating(u1, 'asset', 'a7', 2);
  setRating(admin, 'asset', 'a1', 5);
  const h = assetHistory(u1, { projectId: 'p1' });
  assert.equal(h.assets.find((a) => a.id === 'a2')!.stars, 4);
  assert.equal(h.assets.find((a) => a.id === 'a1')!.stars, 0, "other users' ratings do not count");
  assert.deepEqual(
    assetHistory(u1, { projectId: 'p1', minStars: 3 }).assets.map((a) => a.id),
    ['a2'],
  );
});

test('U23 featured templates: short drama / ad / talking-head graphs are valid; shot nodes are labelled "Shot N" (zh: "镜头 N")', async () => {
  const { TEMPLATES } = await import('../src/templates.ts');
  const { validateGraph } = await import('@kiloframe/shared');
  for (const id of ['short-drama', 'product-ad', 'talking-head']) {
    const tp = TEMPLATES.find((x) => x.id === id);
    assert.ok(tp, id);
    assert.deepEqual(validateGraph(tp!.graph), [], id);
    for (const w of tp!.wizard)
      assert.ok(
        tp!.graph.nodes.some((n) => n.id === w.nodeId),
        `${id} wizard → ${w.nodeId}`,
      );
  }
  const drama = TEMPLATES.find((x) => x.id === 'short-drama')!;
  assert.equal(drama.graph.edges.filter((e) => e.target === 'film' && e.targetHandle.startsWith('clip_')).length, 3);
  assert.ok(drama.graph.nodes.filter((n) => n.type === 'video.generate').every((n) => /^镜头 \d$/.test(n.data.label ?? '')));
  const { templatesFor } = await import('../src/templates.ts');
  const dramaEn = templatesFor('en').find((x) => x.id === 'short-drama')!;
  assert.ok(dramaEn.graph.nodes.filter((n) => n.type === 'video.generate').every((n) => /^Shot \d$/.test(n.data.label ?? '')));
});
