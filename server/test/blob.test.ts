/**
 * Blob store (local): object keys, media URLs and GET /media/<key>.
 * Project files are readable by the owner and admins only, keys cannot leave their prefix, Range and download work,
 * and asset JSON carries the media URL (files kept outside the store keep the per-asset route).
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-blob-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run, now } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { createSession } = await import('../src/auth.ts');
const { ASSETS_DIR } = await import('../src/config.ts');
const { LocalBlobStore, validKey, parseProjectKey, assetUrls } = await import('../src/blob.ts');
const { registerRoutes } = await import('../src/routes.ts');

const user = (id: string, role = 'user') =>
  run(
    'INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
    id,
    id,
    'x',
    role,
    now(),
    now(),
  );
user('owner');
user('other');
user('boss', 'admin');
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'owner', 'P', ?, ?)", now(), now());

const dir = path.join(ASSETS_DIR, 'p1', 't1', 'n1');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'clip 1%.mp4');
fs.writeFileSync(file, Buffer.from('0123456789'));
const outside = path.join(TEST_DATA, 'elsewhere.png');
fs.writeFileSync(outside, 'png');
fs.writeFileSync(path.join(TEST_DATA, 'secret.txt'), 'secret');
const asset = (id: string, p: string, kind = 'video') =>
  run(
    "INSERT INTO assets (id, project_id, kind, name, file_path, mime, size, meta_json, created_at) VALUES (?, 'p1', ?, ?, ?, 'x', 1, '{}', ?)",
    id,
    kind,
    `Asset ${id}`,
    p,
    now(),
  );
asset('a1', file);
asset('a2', outside, 'image');

const app = Fastify();
await app.register(cookie);
await app.register(multipart);
await registerRoutes(app);
test.after(() => app.close());
const as = async (who: string) => ({ cookie: `kf_sid=${await createSession(who)}` });

test('keys: project files map to p/<projectId>/..., nothing else does', async () => {
  const store = new LocalBlobStore({ p: ASSETS_DIR });
  assert.equal(store.keyOf(file), 'p/p1/t1/n1/clip 1%.mp4');
  assert.equal(store.keyOf(outside), null);
  assert.equal(store.keyOf(path.join(ASSETS_DIR, 'loose.png')), null);
  assert.equal(await store.localPath('p/p1/t1/n1/clip 1%.mp4'), file);
  assert.equal(store.url('p/p1/t1/n1/clip 1%.mp4'), '/media/p/p1/t1/n1/clip%201%25.mp4');
  for (const bad of ['', 'p/p1/../x', 'p/p1/./x', 'p//x', 'p/p1/a\\b', 'p/p1/a\0b'])
    assert.equal(validKey(bad), false, JSON.stringify(bad));
  assert.deepEqual(parseProjectKey('p/p1/a/b'), { projectId: 'p1', rest: 'a/b' });
  assert.equal(parseProjectKey('u/x/a'), null);
});

test('list: every file under a folder prefix as keys, sorted; symlinks skipped, bad prefixes refused', async () => {
  const root = fs.mkdtempSync(path.join(TEST_DATA, 'list-'));
  const store = new LocalBlobStore({ p: root });
  await store.put('p/p9/ws/b.md', 'bb');
  await store.put('p/p9/ws/a/c.md', 'c');
  await store.put('p/p9/other.md', 'x');
  fs.symlinkSync(path.join(TEST_DATA, 'secret.txt'), path.join(root, 'p9', 'ws', 'link.md'));
  const got = await store.list('p/p9/ws/');
  assert.deepEqual(
    got.map((e) => [e.key, e.size]),
    [
      ['p/p9/ws/a/c.md', 1],
      ['p/p9/ws/b.md', 2],
    ],
  );
  assert.ok(got.every((e) => e.mtimeMs > 0));
  assert.deepEqual(await store.list('p/p9/none/'), []);
  for (const bad of ['p/p9/ws', 'p/p9/../', 'p//']) await assert.rejects(store.list(bad), /invalid key prefix/, bad);
});

test('asset JSON carries media URLs; files outside the store keep the per-asset route', async () => {
  assert.deepEqual(assetUrls({ id: 'a1', name: 'Asset a1', file_path: file }), {
    url: '/media/p/p1/t1/n1/clip%201%25.mp4',
    downloadUrl: '/media/p/p1/t1/n1/clip%201%25.mp4?download=Asset%20a1.mp4',
  });
  assert.deepEqual(assetUrls({ id: 'a2', name: 'x', file_path: outside }), {
    url: '/api/assets/a2/file',
    downloadUrl: '/api/assets/a2/file?download=1',
  });
});

test('the task asset list returns the media URL', async () => {
  run(
    "INSERT INTO tasks (id, project_id, title, source, status, graph_json, created_at) VALUES ('t1', 'p1', 'T', 'test', 'succeeded', '{}', ?)",
    now(),
  );
  run("UPDATE assets SET task_id = 't1' WHERE id = 'a1'");
  const r = await app.inject({ method: 'GET', url: '/api/tasks/t1/assets', headers: await as('owner') });
  assert.equal(r.statusCode, 200, r.body);
  const a1 = r.json().assets.find((a: { id: string }) => a.id === 'a1');
  assert.equal(a1.url, '/media/p/p1/t1/n1/clip%201%25.mp4');
});

test('GET /media serves the owner and admins, with nosniff, a sandbox CSP and Range', async () => {
  const url = assetUrls({ id: 'a1', name: 'Asset a1', file_path: file }).url!;
  for (const who of ['owner', 'boss']) {
    const r = await app.inject({ method: 'GET', url, headers: await as(who) });
    assert.equal(r.statusCode, 200, who);
    assert.equal(r.body, '0123456789');
    assert.equal(r.headers['content-type'], 'video/mp4');
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.match(String(r.headers['content-security-policy']), /sandbox/);
  }
  const part = await app.inject({ method: 'GET', url, headers: { ...(await as('owner')), range: 'bytes=2-5' } });
  assert.equal(part.statusCode, 206);
  assert.equal(part.body, '2345');
  assert.equal(part.headers['content-range'], 'bytes 2-5/10');
  const past = await app.inject({ method: 'GET', url, headers: { ...(await as('owner')), range: 'bytes=50-' } });
  assert.equal(past.statusCode, 416);
});

test('GET /media?download= sets the saved file name', async () => {
  const { downloadUrl } = assetUrls({ id: 'a1', name: 'Asset a1', file_path: file });
  const r = await app.inject({ method: 'GET', url: downloadUrl!, headers: await as('owner') });
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['content-disposition'], "attachment; filename*=UTF-8''Asset%20a1.mp4");
  const sneaky = await app.inject({
    method: 'GET',
    url: '/media/p/p1/t1/n1/clip%201%25.mp4?download=..%2F..%2Fx.mp4',
    headers: await as('owner'),
  });
  assert.equal(sneaky.headers['content-disposition'], "attachment; filename*=UTF-8''x.mp4");
});

test('GET /media refuses other users, anonymous requests, unknown keys and traversal', async () => {
  const url = '/media/p/p1/t1/n1/clip%201%25.mp4';
  assert.equal((await app.inject({ method: 'GET', url })).statusCode, 401);
  assert.equal((await app.inject({ method: 'GET', url, headers: await as('other') })).statusCode, 404);
  for (const bad of [
    '/media/p/p1/t1/n1/missing.mp4',
    '/media/p/nope/t1/n1/clip%201%25.mp4',
    '/media/p/p1/..%2F..%2Fsecret.txt',
    '/media/p/p1/%2E%2E/%2E%2E/secret.txt',
    '/media/p/p1/t1',
    '/media/u/owner/x.png',
  ])
    assert.equal((await app.inject({ method: 'GET', url: bad, headers: await as('owner') })).statusCode, 404, bad);
  // A malformed escape is rejected by Fastify before the route runs
  assert.equal((await app.inject({ method: 'GET', url: '/media/p/p1/t1/n1/%E0%A4%A', headers: await as('owner') })).statusCode, 400);
});
