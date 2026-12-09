/**
 * App startup per mode (app.ts): where it listens, the Host / Origin checks, the health route, and that the cloud API
 * mounts neither the web app nor /media/* and starts no background job. Local mode keeps its routes and static files.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-app-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { allowedHosts, buildApp, listenAddress, parseHosts, startup, HEALTH_PATH } = await import('../src/app.ts');

const WEB = path.join(TEST_DATA, 'web-dist');
fs.mkdirSync(path.join(WEB, 'assets'), { recursive: true });
fs.writeFileSync(path.join(WEB, 'index.html'), '<!doctype html><title>kf</title>');
fs.writeFileSync(path.join(WEB, 'assets', 'app-1a2b.js'), 'console.log(1)');

const PUBLIC = 'studio.example.test';
const ALB = 'internal-kf-123.elb.example.test';
const cloud = await buildApp({ mode: 'cloud', hosts: allowedHosts('cloud', 8080, [PUBLIC, ALB]), webDist: WEB, logger: false });
const local = await buildApp({ mode: 'local', hosts: allowedHosts('local', 8787, []), webDist: WEB, logger: false });
test.after(() => Promise.all([cloud.close(), local.close()]));

test('listen address: local keeps its own; cloud follows the Lambda Web Adapter port on loopback', () => {
  const own = { host: '0.0.0.0', port: 9999 };
  assert.deepEqual(listenAddress('local', own, { AWS_LWA_PORT: '8080' }), own);
  assert.deepEqual(listenAddress('cloud', own, { AWS_LWA_PORT: '9000', PORT: '9001' }), { host: '127.0.0.1', port: 9000 });
  assert.deepEqual(listenAddress('cloud', own, { PORT: '9001' }), { host: '127.0.0.1', port: 9001 });
  assert.deepEqual(listenAddress('cloud', own, {}), { host: '127.0.0.1', port: 8080 });
  assert.throws(() => listenAddress('cloud', own, { AWS_LWA_PORT: 'eighty' }), /not a port/);
});

test('allowed hosts: cloud needs KILOFRAME_ALLOWED_HOSTS and drops the vite dev server', () => {
  assert.deepEqual(parseHosts(' a.test , b.test:8443,, '), ['a.test', 'b.test:8443']);
  assert.throws(() => allowedHosts('cloud', 8080, []), /KILOFRAME_ALLOWED_HOSTS/);
  const c = allowedHosts('cloud', 8080, [PUBLIC]);
  assert.ok(c.has(PUBLIC) && c.has('127.0.0.1:8080'));
  assert.ok(!c.has('localhost:5173'));
  const l = allowedHosts('local', 8787, []);
  for (const h of ['127.0.0.1:8787', 'localhost:8787', '[::1]:8787', 'localhost:5173', '127.0.0.1:5173']) assert.ok(l.has(h), h);
});

test('cloud: health check answers without a session or the public host, and says only that it is up', async () => {
  for (const host of [PUBLIC, '10.0.1.23', 'anything.test']) {
    const r = await cloud.inject({ method: 'GET', url: HEALTH_PATH, headers: { host } });
    assert.equal(r.statusCode, 200, host);
    assert.deepEqual(r.json(), { ok: true });
    assert.equal(r.headers['cache-control'], 'no-store');
  }
  assert.equal((await cloud.inject({ method: 'HEAD', url: HEALTH_PATH, headers: { host: 'x.test' } })).statusCode, 200);
});

test('cloud: Host must be an allowed host; state-changing requests must come from an allowed Origin', async () => {
  const me = (host: string) => cloud.inject({ method: 'GET', url: '/api/auth/me', headers: { host } });
  assert.equal((await me('evil.test')).statusCode, 421);
  assert.equal((await me('localhost:5173')).statusCode, 421);
  for (const h of [PUBLIC, ALB, '127.0.0.1:8080']) assert.notEqual((await me(h)).statusCode, 421, h);
  // Host names compare case-insensitively: an ELB DNS name configured as AWS returns it (mixed case) arrives lower-cased
  const mixed = await buildApp({
    mode: 'cloud',
    hosts: allowedHosts('cloud', 8080, ['Internal-KF-123.ELB.example.test']),
    webDist: WEB,
    logger: false,
  });
  const r = await mixed.inject({ method: 'GET', url: '/api/auth/me', headers: { host: 'internal-kf-123.elb.example.test' } });
  assert.notEqual(r.statusCode, 421);
  await mixed.close();

  const login = (origin: string) =>
    cloud.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { host: PUBLIC, origin, 'content-type': 'application/json' },
      payload: { username: 'nobody', password: 'x' },
    });
  assert.equal((await login('https://evil.test')).statusCode, 403);
  const same = await login(`https://${PUBLIC}`);
  assert.ok(![403, 421].includes(same.statusCode), String(same.statusCode));
});

test('cloud: no web app and no /media/* (both come from S3 through CloudFront)', async () => {
  const get = (url: string) => cloud.inject({ method: 'GET', url, headers: { host: PUBLIC } });
  for (const url of ['/', '/index.html', '/assets/app-1a2b.js', '/projects/p1']) assert.equal((await get(url)).statusCode, 404, url);
  for (const url of ['/media/p/p1/t1/n1/a.png', '/media']) {
    const r = await get(url);
    assert.equal(r.statusCode, 404, url); // not 401: the route is gone, not merely guarded
    assert.deepEqual(r.json(), { error: 'not found' });
  }
});

test('local: unchanged (web app with its cache headers, SPA fallback, /media/* route, no health route)', async () => {
  const get = (url: string, host = 'localhost:8787') => local.inject({ method: 'GET', url, headers: { host } });
  const index = await get('/');
  assert.equal(index.statusCode, 200);
  assert.equal(index.headers['cache-control'], 'no-cache');
  const asset = await get('/assets/app-1a2b.js');
  assert.equal(asset.statusCode, 200);
  assert.equal(asset.headers['cache-control'], 'public, max-age=31536000, immutable');
  const route = await get('/projects/p1');
  assert.equal(route.statusCode, 200);
  assert.match(route.body, /<title>kf<\/title>/);
  assert.equal((await get('/missing.js')).statusCode, 404);
  assert.equal((await get('/api/nope')).statusCode, 404);
  assert.equal((await get('/media/p/p1/a.png')).statusCode, 401); // the route exists and wants a session
  assert.equal((await get(HEALTH_PATH)).statusCode, 404);
  assert.equal((await get('/', 'evil.test')).statusCode, 421);
});

test('startup: local runs every job in order; cloud runs none', async () => {
  const calls: string[] = [];
  const jobs = {
    ensureDefaultAdmin: async () => void calls.push('admin'),
    recoverTasks: async () => void calls.push('recover'),
    startNotificationLoop: () => void calls.push('notify'),
    resumeInterruptedDeploys: () => void calls.push('deploys'),
    startIdleSweep: () => void calls.push('sweep'),
  };
  await startup('cloud', jobs);
  assert.deepEqual(calls, []);
  await startup('local', jobs);
  assert.deepEqual(calls, ['admin', 'recover', 'notify', 'deploys', 'sweep']);
});
