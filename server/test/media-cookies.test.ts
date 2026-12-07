/**
 * CloudFront signed cookies and upload URLs (media-cookies.ts), with a key pair made here: the policy CloudFront reads
 * (resource prefix, expiry, no spaces), the RSA-SHA256 signature over it, CloudFront's base64 alphabet, the cookie
 * attributes per prefix, and that this machine sets no cookies. No AWS call is made.
 *   pnpm --filter server test
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-media-cookies-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { MediaSigner, signedCookieValues, signedUrl, cloudFrontBase64, mediaSigner } = await import('../src/media-cookies.ts');
const { EnvSecretStore } = await import('../src/secrets.ts');

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
const key = { keyPairId: 'K2JCJMDEHXQW5F', privateKeyPem: PEM };
/** CloudFront's base64 back to bytes */
const unCf = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '=').replace(/~/g, '/'), 'base64');
const verified = (text: string, signature: string) => crypto.verify('sha256', Buffer.from(text), publicKey, unCf(signature));

test('CloudFront base64 replaces + = / with - _ ~', () => {
  const bytes = Buffer.from([0xfb, 0xff, 0xfe, 0x3e]); // base64 "+//+Pg=="
  assert.equal(Buffer.from(bytes).toString('base64'), '+//+Pg==');
  assert.equal(cloudFrontBase64(bytes), '-~~-Pg__');
});

test('signed cookie: a custom policy for the prefix until the expiry, signed with RSA-SHA256', () => {
  const v = signedCookieValues('https://studio.example.test/media/p/p1/*', 1767290400, key);
  assert.deepEqual(Object.keys(v), ['CloudFront-Policy', 'CloudFront-Signature', 'CloudFront-Key-Pair-Id', 'CloudFront-Hash-Algorithm']);
  const policy = unCf(v['CloudFront-Policy']).toString('utf8');
  assert.equal(
    policy,
    '{"Statement":[{"Resource":"https://studio.example.test/media/p/p1/*","Condition":{"DateLessThan":{"AWS:EpochTime":1767290400}}}]}',
  );
  assert.ok(verified(policy, v['CloudFront-Signature']), 'signature verifies with the public key');
  assert.ok(!verified(policy.replace('p1', 'p2'), v['CloudFront-Signature']), 'and only for this policy');
  for (const x of [v['CloudFront-Policy'], v['CloudFront-Signature']]) assert.match(x, /^[A-Za-z0-9\-_~]+$/);
  assert.equal(v['CloudFront-Key-Pair-Id'], 'K2JCJMDEHXQW5F');
  assert.equal(v['CloudFront-Hash-Algorithm'], 'SHA256');
});

test('signed upload URL: a canned policy for exactly that object', () => {
  const url = 'https://studio.example.test/media/p/p1/uploads/0b7e5c1e-8d1f-4c55-9a51-2f0c6d1e9a10/file.mp4';
  const u = new URL(signedUrl(url, 1767290400, key));
  assert.equal(u.origin + u.pathname, url);
  assert.deepEqual([...u.searchParams.keys()], ['Expires', 'Signature', 'Key-Pair-Id', 'Hash-Algorithm']);
  assert.equal(u.searchParams.get('Expires'), '1767290400');
  assert.equal(u.searchParams.get('Hash-Algorithm'), 'SHA256');
  const canned = `{"Statement":[{"Resource":"${url}","Condition":{"DateLessThan":{"AWS:EpochTime":1767290400}}}]}`;
  assert.ok(verified(canned, u.searchParams.get('Signature')!));
  // A wildcard character in a key would widen the policy: it is encoded
  assert.match(signedUrl('https://h.test/media/p/p1/a*b?.png', 1, key), /a%2Ab%3F\.png\?Expires=/);
});

test('MediaSigner: one cookie set per prefix (Path, Secure, HttpOnly, SameSite=Strict, no Max-Age); key from the secret store', async () => {
  const now = Date.UTC(2026, 11, 7, 10, 0, 0);
  const signer = new MediaSigner({
    keyPairId: 'KTEST',
    secretName: 'MEDIA_KEY',
    // A PEM kept on one line with literal \n, as some secret tools store it
    secrets: new EnvSecretStore({ MEDIA_KEY: PEM.replace(/\n/g, '\\n') }),
    cookieTtlSec: 3600,
    now: () => now,
  });
  assert.deepEqual(MediaSigner.prefixes({ id: 'u1', role: 'user' }, ['p1']), ['u/u1/', 'p/p1/']);
  assert.deepEqual(MediaSigner.prefixes({ id: 'a1', role: 'admin' }), ['u/a1/', 'admin/']);

  const app = Fastify();
  await app.register(cookie);
  app.get('/x', async (_req, reply) => ({ expiresAt: await signer.setCookies(reply, 'https://studio.example.test', ['u/u1/', 'p/p1/']) }));
  const r = await app.inject({ url: '/x' });
  assert.equal(r.json().expiresAt, now + 3600_000);
  const set = ([] as string[]).concat(r.headers['set-cookie'] as string[]);
  assert.equal(set.length, 8);
  for (const prefix of ['u/u1/', 'p/p1/']) {
    const mine = set.filter((c) => c.includes(`Path=/media/${prefix};`) || c.endsWith(`Path=/media/${prefix}`));
    assert.equal(mine.length, 4, prefix);
    for (const c of mine) {
      assert.match(c, /; Secure/);
      assert.match(c, /; HttpOnly/);
      assert.match(c, /; SameSite=Strict/);
      assert.doesNotMatch(c, /Max-Age|Expires=/);
    }
    const value = (name: string) =>
      mine
        .find((c) => c.startsWith(`${name}=`))!
        .split(';')[0]
        .slice(name.length + 1);
    const policy = unCf(value('CloudFront-Policy')).toString('utf8');
    assert.equal(JSON.parse(policy).Statement[0].Resource, `https://studio.example.test/media/${prefix}*`);
    assert.equal(JSON.parse(policy).Statement[0].Condition.DateLessThan['AWS:EpochTime'], now / 1000 + 3600);
    assert.ok(verified(policy, value('CloudFront-Signature')));
    assert.equal(value('CloudFront-Key-Pair-Id'), 'KTEST');
  }
  const up = await signer.uploadUrl('https://studio.example.test', 'p/p1/uploads/x/file.mp4');
  assert.equal(up.expiresAt, now + 30 * 60_000);
  assert.match(up.url, /^https:\/\/studio\.example\.test\/media\/p\/p1\/uploads\/x\/file\.mp4\?Expires=/);

  const unset = new MediaSigner({ keyPairId: 'K', secretName: 'NONE', secrets: new EnvSecretStore({}) });
  await assert.rejects(unset.uploadUrl('https://h.test', 'p/p1/x'), /signing key/);
  await app.close();
});

test('this machine signs nothing: /media/* checks the session', () => {
  assert.equal(mediaSigner(), null);
});

test('this machine: no cookies from the route, no direct uploads (uploads stay multipart)', async () => {
  const { run, now } = await import('../src/db.ts');
  await (await import('../src/repo/index.ts')).repo.init();
  const { createSession } = await import('../src/auth.ts');
  const { registerUploadRoutes } = await import('../src/uploads.ts');
  run(
    "INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES ('u1', 'u1', 'x', 'user', 0, ?, ?)",
    now(),
    now(),
  );
  run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'u1', 'P', ?, ?)", now(), now());
  const app = Fastify();
  await app.register(cookie);
  registerUploadRoutes(app);
  const headers = { cookie: `kf_sid=${await createSession('u1')}` };
  const c = await app.inject({ method: 'POST', url: '/api/media/cookies', headers, payload: { projectId: 'p1' } });
  assert.deepEqual(c.json(), { expiresAt: null });
  assert.equal(c.headers['set-cookie'], undefined);
  const u = await app.inject({
    method: 'POST',
    url: '/api/uploads',
    headers,
    payload: { purpose: 'asset', projectId: 'p1', filename: 'a.png', size: 1 },
  });
  assert.equal(u.statusCode, 400);
  await app.close();
});
