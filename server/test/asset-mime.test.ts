/**
 * Uploaded files are typed by their extension, never by the client-supplied MIME type, and are served with
 * nosniff + a sandbox CSP (an SVG / HTML upload must not run script when its URL is opened directly).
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

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-asset-mime-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run, now, get } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { createSession } = await import('../src/auth.ts');
const { registerRoutes } = await import('../src/routes.ts');
const { registerExtraRoutes } = await import('../src/routes-extra.ts');

run(
  'INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
  'u1',
  'u1',
  'x',
  'user',
  now(),
  now(),
);
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'u1', 'P', ?, ?)", now(), now());

test('an upload claiming image/svg+xml is stored and served by its extension, with nosniff and a sandbox CSP', async () => {
  const app = Fastify();
  await app.register(cookie);
  await app.register(multipart);
  await registerRoutes(app);
  await registerExtraRoutes(app);
  const headers = { cookie: `kf_sid=${await createSession('u1')}` };
  const boundary = '----kf-test-boundary';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
  const body =
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="x.png"\r\nContent-Type: image/svg+xml\r\n\r\n` +
    `${svg}\r\n--${boundary}--\r\n`;
  const up = await app.inject({
    method: 'POST',
    url: '/api/projects/p1/assets/upload',
    headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: body,
  });
  assert.equal(up.statusCode, 200, up.body);
  const id = up.json().assetId as string;
  assert.equal(get<{ mime: string }>('SELECT mime FROM assets WHERE id = ?', id)?.mime, 'image/png');
  const file = await app.inject({ method: 'GET', url: `/api/assets/${id}/file`, headers });
  assert.equal(file.headers['content-type'], 'image/png');
  assert.equal(file.headers['x-content-type-options'], 'nosniff');
  assert.match(String(file.headers['content-security-policy']), /sandbox/);
  await app.close();
});
