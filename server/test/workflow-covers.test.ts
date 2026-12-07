import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';

process.env.MUSE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-covers-'));
const { run, now, get } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { createSession } = await import('../src/auth.ts');
const { registerWorkflowCoverRoutes } = await import('../src/workflow-covers.ts');
const { registerRoutes } = await import('../src/routes.ts');
const { allTemplates, findTemplate, saveTemplate } = await import('../src/usertemplates.ts');
for (const id of ['one', 'two'])
  run('INSERT INTO users (id,username,password_hash,role,created_at,updated_at) VALUES (?,?,?, ?,?,?)', id, id, 'x', 'user', now(), now());
run("INSERT INTO projects (id,owner_id,name,created_at,updated_at) VALUES ('p','one','P',?,?)", now(), now());
run(
  "INSERT INTO workflows (id,project_id,name,graph_json,created_at,updated_at) VALUES ('w','p','W',?, ?,?)",
  JSON.stringify({ nodes: [], edges: [] }),
  now(),
  now(),
);
const app = Fastify();
await app.register(cookie);
await app.register(multipart);
await registerRoutes(app); // GET /media serves uploaded covers
registerWorkflowCoverRoutes(app);
const sessions = { one: await createSession('one'), two: await createSession('two') };
const auth = (who: 'one' | 'two') => ({ cookie: `kf_sid=${sessions[who]}` });

test('builtin defaults have artwork; custom overrides persist per user and reset', async () => {
  assert.ok((await allTemplates('one')).every((template) => template.coverUrl?.startsWith('/workflow-covers/')));
  const result = await app.inject({
    method: 'PUT',
    url: '/api/workflow-covers/template/music-video',
    headers: auth('one'),
    payload: { coverUrl: '/workflow-covers/product.jpg' },
  });
  assert.equal(result.statusCode, 200);
  assert.equal((await findTemplate('one', 'music-video'))?.coverUrl, '/workflow-covers/product.jpg');
  assert.equal((await findTemplate('two', 'music-video'))?.coverUrl, '/workflow-covers/music.jpg');
  await app.inject({ method: 'PUT', url: '/api/workflow-covers/template/music-video', headers: auth('one'), payload: { coverUrl: null } });
  assert.equal((await findTemplate('one', 'music-video'))?.coverUrl, '/workflow-covers/music.jpg');
});

test('workflow covers are scoped to project access and unrelated saves preserve them', async () => {
  const denied = await app.inject({
    method: 'PUT',
    url: '/api/workflow-covers/workflow/w',
    headers: auth('two'),
    payload: { coverUrl: '/workflow-covers/design.jpg' },
  });
  assert.equal(denied.statusCode, 404);
  const saved = await app.inject({
    method: 'PUT',
    url: '/api/workflow-covers/workflow/w',
    headers: auth('one'),
    payload: { coverUrl: '/workflow-covers/cinema.jpg' },
  });
  assert.equal(saved.statusCode, 200);
  run("UPDATE workflows SET name = 'Changed' WHERE id = 'w'");
  assert.equal(get<{ cover_url: string }>("SELECT cover_url FROM workflows WHERE id='w'")?.cover_url, '/workflow-covers/cinema.jpg');
});

test('user template cover survives graph updates and is private', async () => {
  const graph = { nodes: [{ id: 'n', type: 'input.text', position: { x: 0, y: 0 }, data: { params: { text: 'hi' } } }], edges: [] };
  const id = await saveTemplate('one', { name: 'Cover test', graph });
  const route = `/api/workflow-covers/template/${encodeURIComponent(id)}`;
  assert.equal(
    (await app.inject({ method: 'PUT', url: route, headers: auth('two'), payload: { coverUrl: '/workflow-covers/portrait.jpg' } }))
      .statusCode,
    404,
  );
  assert.equal(
    (await app.inject({ method: 'PUT', url: route, headers: auth('one'), payload: { coverUrl: '/workflow-covers/portrait.jpg' } }))
      .statusCode,
    200,
  );
  await saveTemplate('one', { id, name: 'Renamed', graph });
  assert.equal((await findTemplate('one', id))?.coverUrl, '/workflow-covers/portrait.jpg');
});

test('uploads are persistent, authenticated, and reject scripts and foreign URLs', async () => {
  const image = fs.readFileSync(new URL('../../web/public/workflow-covers/product.jpg', import.meta.url));
  const boundary = 'muse-cover-test';
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="cover.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
    image,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const result = await app.inject({
    method: 'PUT',
    url: '/api/workflow-covers/workflow/w',
    headers: { ...auth('one'), 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload,
  });
  assert.equal(result.statusCode, 200, result.body);
  const url = result.json().coverUrl;
  const read = await app.inject({ url, headers: auth('one') });
  assert.equal(read.headers['content-type'], 'image/jpeg');
  assert.deepEqual(read.rawPayload, image);
  assert.equal((await app.inject({ url, headers: auth('two') })).statusCode, 404);
  assert.equal((await app.inject({ url })).statusCode, 401);
  for (const coverUrl of [
    'javascript:alert(1)',
    'https://example.com/cover.jpg',
    '/workflow-covers/../../secret',
    '/api/workflow-cover-images/nonexistent',
  ])
    assert.equal(
      (await app.inject({ method: 'PUT', url: '/api/workflow-covers/workflow/w', headers: auth('one'), payload: { coverUrl } })).statusCode,
      400,
    );
  const invalid = await app.inject({
    method: 'PUT',
    url: '/api/workflow-covers/workflow/w',
    headers: { ...auth('one'), 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="cover.svg"\r\nContent-Type: image/svg+xml\r\n\r\n<svg></svg>\r\n--${boundary}--\r\n`,
  });
  assert.equal(invalid.statusCode, 400);
});

test.after(() => app.close());
