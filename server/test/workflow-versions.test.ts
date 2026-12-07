/**
 * Film versions: save the graph (+ film), list, restore, and no access to another user's workflow.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-versions-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run, now } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { createSession } = await import('../src/auth.ts');
const { registerRoutes } = await import('../src/routes.ts');

for (const u of ['u1', 'u2'])
  run(
    'INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
    u,
    u,
    'x',
    'user',
    now(),
    now(),
  );
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'u1', 'P', ?, ?)", now(), now());
const g1 = { nodes: [{ id: 'a', type: 'input.text', position: { x: 0, y: 0 }, data: { params: { text: 'one' } } }], edges: [] };
run(
  "INSERT INTO workflows (id, project_id, name, graph_json, created_at, updated_at) VALUES ('w1', 'p1', 'W', ?, ?, ?)",
  JSON.stringify(g1),
  now(),
  now(),
);

test('save, list, restore a version; other users get no access', async () => {
  const app = Fastify();
  await app.register(cookie);
  await registerRoutes(app);
  const h1 = { cookie: `kf_sid=${await createSession('u1')}` };
  const h2 = { cookie: `kf_sid=${await createSession('u2')}` };
  const saved = await app.inject({ method: 'POST', url: '/api/workflows/w1/versions', headers: h1, payload: {} });
  assert.equal(saved.statusCode, 200, saved.body);
  const vid = saved.json().id;
  // change the workflow, then restore
  const g2 = { ...g1, nodes: [{ ...g1.nodes[0], data: { params: { text: 'two' } } }] };
  assert.equal((await app.inject({ method: 'PUT', url: '/api/workflows/w1', headers: h1, payload: { graph: g2 } })).statusCode, 200);
  const list = await app.inject({ method: 'GET', url: '/api/workflows/w1/versions', headers: h1 });
  assert.equal(list.json().versions.length, 1);
  const r = await app.inject({ method: 'POST', url: `/api/workflows/w1/versions/${vid}/restore`, headers: h1 });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(r.json().workflow.graph.nodes[0].data.params.text, 'one');
  // a film asset from another project is refused
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/workflows/w1/versions', headers: h1, payload: { filmAssetId: 'nope' } })).statusCode,
    400,
  );
  for (const [method, url] of [
    ['GET', '/api/workflows/w1/versions'],
    ['POST', '/api/workflows/w1/versions'],
    ['POST', `/api/workflows/w1/versions/${vid}/restore`],
    ['DELETE', `/api/workflows/w1/versions/${vid}`],
  ] as const)
    assert.ok([403, 404].includes((await app.inject({ method, url, headers: h2, payload: {} })).statusCode), `${method} ${url}`);
});
