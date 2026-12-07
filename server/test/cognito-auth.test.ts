/**
 * Cloud sign-in (src/auth-cognito.ts): Hosted UI redirect with PKCE + state, the callback's code exchange and ID token
 * checks (signature, exp, aud, iss, token_use, nonce), first sign-in creating the studio user, the Cognito admin group
 * deciding the role on every sign-in, the local-account endpoints refused, and agent / tool tokens unaffected.
 * Tokens are signed with a key made here and checked against a local JWKS: nothing calls Cognito.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type CryptoKey } from 'jose';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-cognito-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { repo, now } = await import('../src/repo/index.ts');
await repo.init();
const { CognitoAuth, OAUTH_COOKIE } = await import('../src/auth-cognito.ts');
const { registerRoutes } = await import('../src/routes.ts');
const { hashPassword, createSession } = await import('../src/auth.ts');
const { issueToolToken } = await import('../src/acp/tokens.ts');

const POOL = 'us-east-1_TestPool1';
const ISS = `https://cognito-idp.us-east-1.amazonaws.com/${POOL}`;
const CLIENT = 'client-abc';
const DOMAIN = 'https://kf-test.auth.us-east-1.amazoncognito.com';
const REDIRECT = 'https://studio.example.com/api/auth/callback';
const LOGOUT = 'https://studio.example.com/';

const { publicKey, privateKey } = await generateKeyPair('RS256');
const other = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const jwks = createLocalJWKSet({ keys: [jwk] });

interface TokenOpts {
  sub?: string;
  groups?: string[];
  aud?: string;
  iss?: string;
  exp?: number;
  tokenUse?: string;
  nonce?: string;
  key?: CryptoKey;
  username?: string;
}
async function idToken(o: TokenOpts = {}) {
  const t = Math.floor(Date.now() / 1000);
  return new SignJWT({
    token_use: o.tokenUse ?? 'id',
    'cognito:username': o.username ?? 'alice',
    'cognito:groups': o.groups ?? [],
    email: 'alice@example.com',
    ...(o.nonce !== undefined ? { nonce: o.nonce } : {}),
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setSubject(o.sub ?? '11111111-aaaa-bbbb-cccc-000000000001')
    .setIssuer(o.iss ?? ISS)
    .setAudience(o.aud ?? CLIENT)
    .setIssuedAt(t - 60)
    .setExpirationTime(o.exp ?? t + 3600)
    .sign(o.key ?? privateKey);
}

/** Token endpoint stand-in: records each exchange and answers with the next ID token */
const exchanges: { url: string; headers: Record<string, string>; body: URLSearchParams }[] = [];
let nextToken: (nonce: string) => Promise<string> = (nonce) => idToken({ nonce });
let pendingNonce = '';
const fakeFetch = (async (url: string, init: RequestInit) => {
  exchanges.push({ url, headers: init.headers as Record<string, string>, body: init.body as URLSearchParams });
  return new Response(JSON.stringify({ id_token: await nextToken(pendingNonce), access_token: 'a', token_type: 'Bearer' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}) as typeof fetch;

const cognito = new CognitoAuth(
  { userPoolId: POOL, clientId: CLIENT, domain: DOMAIN, redirectUri: REDIRECT, logoutUri: LOGOUT, adminGroup: 'kiloframe-admin' },
  { clientSecret: async () => 's3cret', jwks, fetch: fakeFetch },
);

const cloudApp = Fastify();
await cloudApp.register(cookie);
await registerRoutes(cloudApp, { cognito });
const localApp = Fastify();
await localApp.register(cookie);
await registerRoutes(localApp);
test.after(() => Promise.all([cloudApp.close(), localApp.close()]));

const cookieOf = (res: { cookies: { name: string; value: string }[] }, name: string) => res.cookies.find((c) => c.name === name);

/** Start a sign-in on the cloud app: the authorize URL and the login cookie */
async function start() {
  const res = await cloudApp.inject({ method: 'GET', url: '/api/auth/cognito/login', headers: { host: 'evil.example.net' } });
  assert.equal(res.statusCode, 302);
  const url = new URL(res.headers.location as string);
  const c = cookieOf(res, OAUTH_COOKIE)!;
  pendingNonce = url.searchParams.get('nonce')!;
  return { url, cookie: c, state: url.searchParams.get('state')! };
}
async function callback(state: string, loginCookie: string | undefined, code = 'the-code') {
  return cloudApp.inject({
    method: 'GET',
    url: `/api/auth/callback?code=${code}&state=${encodeURIComponent(state)}`,
    cookies: loginCookie ? { [OAUTH_COOKIE]: loginCookie } : {},
  });
}
async function signIn(token?: (nonce: string) => Promise<string>) {
  nextToken = token ?? ((nonce) => idToken({ nonce }));
  const s = await start();
  return callback(s.state, s.cookie.value);
}
const authError = (res: { headers: Record<string, unknown> }) =>
  new URL(String(res.headers.location), 'https://x').searchParams.get('auth_error');

test('login redirects to the Hosted UI with PKCE (S256), state and nonce; URLs come from settings, not the Host', async () => {
  const { url, cookie: c, state } = await start();
  assert.equal(`${url.origin}${url.pathname}`, `${DOMAIN}/oauth2/authorize`);
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), CLIENT);
  assert.equal(url.searchParams.get('redirect_uri'), REDIRECT);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(url.searchParams.get('scope')!.split(' ').includes('openid'));
  const [cState, verifier, nonce] = c.value.split('.');
  assert.equal(cState, state);
  assert.equal(url.searchParams.get('nonce'), nonce);
  assert.equal(url.searchParams.get('code_challenge'), createHash('sha256').update(verifier).digest('base64url'));
  assert.ok(state.length >= 40 && verifier.length >= 43, 'enough entropy');
  const attrs = c as unknown as { httpOnly?: boolean; secure?: boolean; sameSite?: string; path?: string; maxAge?: number };
  assert.equal(attrs.httpOnly, true);
  assert.equal(attrs.secure, true);
  assert.equal(attrs.sameSite, 'Lax', 'comes back on the cross-site redirect from Cognito');
  assert.equal(attrs.path, '/');
  assert.ok(attrs.maxAge! > 0 && attrs.maxAge! <= 600);
  assert.notEqual((await start()).state, state, 'a new state per sign-in');
});

test('first sign-in creates the user from the ID token; the session cookie is the studio one (HttpOnly, Secure, Strict)', async () => {
  exchanges.length = 0;
  const before = await repo.users.count();
  const res = await signIn((nonce) => idToken({ nonce, groups: ['kiloframe-admin'] }));
  assert.equal(res.statusCode, 302);
  assert.equal(res.headers.location, '/');
  const sid = cookieOf(res, 'kf_sid')! as unknown as { value: string; httpOnly: boolean; secure: boolean; sameSite: string };
  assert.ok(sid.value);
  assert.equal(sid.httpOnly, true);
  assert.equal(sid.secure, true);
  assert.equal(sid.sameSite, 'Strict');
  assert.equal(cookieOf(res, OAUTH_COOKIE)?.value, '', 'the login cookie is cleared');

  // The code exchange: client secret (Basic), code_verifier, redirect_uri from settings
  assert.equal(exchanges.length, 1);
  const x = exchanges[0];
  assert.equal(x.url, `${DOMAIN}/oauth2/token`);
  assert.equal(x.headers.Authorization, `Basic ${Buffer.from(`${CLIENT}:s3cret`).toString('base64')}`);
  assert.equal(x.body.get('grant_type'), 'authorization_code');
  assert.equal(x.body.get('code'), 'the-code');
  assert.equal(x.body.get('redirect_uri'), REDIRECT);
  assert.ok(x.body.get('code_verifier'));

  assert.equal(await repo.users.count(), before + 1);
  const me = await cloudApp.inject({ method: 'GET', url: '/api/auth/me', cookies: { kf_sid: sid.value } });
  assert.equal(me.statusCode, 200);
  const user = me.json().user;
  assert.equal(user.username, 'alice');
  assert.equal(user.displayName, 'alice@example.com');
  assert.equal(user.role, 'admin');
  assert.equal(user.mustChangePassword, false);
});

test('the admin group decides the role on every sign-in, for the same studio user', async () => {
  const sub = '11111111-aaaa-bbbb-cccc-000000000002';
  const id = cognito.userIdOf({ sub });
  await signIn((nonce) => idToken({ nonce, sub, username: 'bob', groups: ['kiloframe-admin', 'other'] }));
  assert.equal((await repo.users.get(id))!.role, 'admin');
  const count = await repo.users.count();
  // Removed from the group in Cognito: a user from the next sign-in on, even as the only admin left
  for (const u of await repo.users.list()) if (u.role === 'admin' && u.id !== id) await repo.users.setRole(u.id, 'user');
  await signIn((nonce) => idToken({ nonce, sub, username: 'bob', groups: ['other'] }));
  assert.equal((await repo.users.get(id))!.role, 'user');
  await signIn((nonce) => idToken({ nonce, sub, username: 'bob' }));
  assert.equal((await repo.users.get(id))!.role, 'user');
  await signIn((nonce) => idToken({ nonce, sub, username: 'bob', groups: ['kiloframe-admin'] }));
  assert.equal((await repo.users.get(id))!.role, 'admin');
  assert.equal(await repo.users.count(), count, 'no second user for the same sub');
  // Another group name configured: that group is the admin one
  const custom = new CognitoAuth({ ...cognito.cfg, adminGroup: 'studio-admins' }, { clientSecret: async () => 'x', jwks });
  assert.equal(custom.roleOf({ sub, 'cognito:groups': ['kiloframe-admin'] }), 'user');
  assert.equal(custom.roleOf({ sub, 'cognito:groups': ['studio-admins'] }), 'admin');
});

test('a name a local account holds gets the sub appended', async () => {
  await repo.users.create({
    id: 'local-carol',
    username: 'carol',
    display_name: null,
    password_hash: await hashPassword('password123'),
    role: 'user',
    must_change_password: 0,
    disabled: 0,
    created_at: now(),
    updated_at: now(),
  });
  const sub = '22222222-aaaa-bbbb-cccc-000000000003';
  await signIn((nonce) => idToken({ nonce, sub, username: 'carol' }));
  assert.equal((await repo.users.get(cognito.userIdOf({ sub })))!.username, 'carol-22222222');
  assert.equal((await repo.users.get('local-carol'))!.username, 'carol', 'the local account is untouched');
});

test('state that does not match, or no login cookie, is refused before any code exchange', async () => {
  exchanges.length = 0;
  const s = await start();
  assert.equal(authError(await callback('forged-state', s.cookie.value)), 'state_mismatch');
  assert.equal(authError(await callback(s.state, undefined)), 'state_mismatch');
  const s2 = await start();
  assert.equal(authError(await callback(s.state, s2.cookie.value)), 'state_mismatch', "another sign-in's cookie");
  assert.equal(exchanges.length, 0);
  const denied = await cloudApp.inject({
    method: 'GET',
    url: `/api/auth/callback?error=access_denied&state=${s2.state}`,
    cookies: { [OAUTH_COOKIE]: s2.cookie.value },
  });
  assert.equal(authError(denied), 'cognito_denied');
});

test('ID tokens: bad signature, expired, wrong aud, wrong iss, access token or wrong nonce are refused', async () => {
  const t = Math.floor(Date.now() / 1000);
  const cases: [string, (nonce: string) => Promise<string>][] = [
    ['signed with another key', (nonce) => idToken({ nonce, key: other.privateKey })],
    ['expired', (nonce) => idToken({ nonce, exp: t - 30 })],
    ['another app client', (nonce) => idToken({ nonce, aud: 'someone-else' })],
    ['another pool', (nonce) => idToken({ nonce, iss: 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_Other' })],
    ['access token', (nonce) => idToken({ nonce, tokenUse: 'access' })],
    ['nonce of another sign-in', () => idToken({ nonce: 'not-the-one' })],
    ['no nonce', () => idToken()],
    ['not a JWT', async () => 'garbage'],
  ];
  const before = await repo.users.count();
  for (const [what, make] of cases) {
    const res = await signIn((nonce) => make(nonce));
    assert.equal(authError(res), 'invalid_token', what);
    assert.equal(cookieOf(res, 'kf_sid'), undefined, `${what}: no session`);
  }
  assert.equal(await repo.users.count(), before, 'no user created');
  // An unsigned token (alg none) is refused too
  const payload = (await idToken({ nonce: 'n' })).split('.')[1];
  const none = `${Buffer.from(JSON.stringify({ alg: 'none', kid: 'k1' })).toString('base64url')}.${payload}.`;
  await assert.rejects(cognito.verifyIdToken(none, 'n'), /invalid_token/);
});

test('a token exchange that fails ends in a sign-in error', async () => {
  const failing = new CognitoAuth(cognito.cfg, {
    clientSecret: async () => 's',
    jwks,
    fetch: (async () => new Response('{"error":"invalid_grant"}', { status: 400 })) as unknown as typeof fetch,
  });
  const a = Fastify();
  await a.register(cookie);
  await registerRoutes(a, { cognito: failing });
  const s = await a.inject({ method: 'GET', url: '/api/auth/cognito/login' });
  const state = new URL(s.headers.location as string).searchParams.get('state')!;
  const res = await a.inject({
    method: 'GET',
    url: `/api/auth/callback?code=c&state=${state}`,
    cookies: { [OAUTH_COOKIE]: cookieOf(s, OAUTH_COOKIE)!.value },
  });
  assert.equal(authError(res), 'token_exchange_failed');
  await a.close();
});

test('a user disabled in the studio cannot sign in through Cognito', async () => {
  const sub = '33333333-aaaa-bbbb-cccc-000000000004';
  await signIn((nonce) => idToken({ nonce, sub, username: 'dave' }));
  await repo.users.setRoleDisabled(cognito.userIdOf({ sub }), { disabled: 1 });
  const res = await signIn((nonce) => idToken({ nonce, sub, username: 'dave' }));
  assert.equal(authError(res), 'account_disabled');
  assert.equal(cookieOf(res, 'kf_sid'), undefined);
});

/** A signed-in cloud admin's cookie */
async function adminCookie() {
  const res = await signIn((nonce) =>
    idToken({ nonce, sub: '44444444-aaaa-bbbb-cccc-000000000005', username: 'erin', groups: ['kiloframe-admin'] }),
  );
  return { kf_sid: cookieOf(res, 'kf_sid')!.value };
}

test('cloud: password sign-in, password changes, new local users and role changes answer managed_by_cognito', async () => {
  const cookies = await adminCookie();
  const target = cognito.userIdOf({ sub: '11111111-aaaa-bbbb-cccc-000000000001' });
  const refused = [
    await cloudApp.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'carol', password: 'password123' } }),
    await cloudApp.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      cookies,
      payload: { currentPassword: 'x', newPassword: 'longenough1' },
    }),
    await cloudApp.inject({ method: 'POST', url: '/api/users', cookies, payload: { username: 'frank', password: 'longenough1' } }),
    await cloudApp.inject({ method: 'PATCH', url: `/api/users/${target}`, cookies, payload: { role: 'user' } }),
    await cloudApp.inject({ method: 'PATCH', url: `/api/users/${target}`, cookies, payload: { password: 'longenough1' } }),
  ];
  for (const r of refused) {
    assert.equal(r.statusCode, 403, r.body);
    assert.deepEqual(r.json(), { error: 'managed_by_cognito' });
  }
  assert.equal(await repo.users.byUsername('frank'), undefined);
  // Disabling (and enabling) stays: it ends the user's studio sessions at once
  const off = await cloudApp.inject({ method: 'PATCH', url: `/api/users/${target}`, cookies, payload: { disabled: true } });
  assert.equal(off.statusCode, 200);
  assert.equal((await repo.users.get(target))!.disabled, 1);
  await cloudApp.inject({ method: 'PATCH', url: `/api/users/${target}`, cookies, payload: { disabled: false } });
  assert.equal((await repo.users.get(target))!.disabled, 0);
  const list = await cloudApp.inject({ method: 'GET', url: '/api/users', cookies });
  assert.equal(list.statusCode, 200);
});

test('auth config, logout: cloud names the Hosted UI; local is unchanged', async () => {
  assert.deepEqual((await cloudApp.inject({ method: 'GET', url: '/api/auth/config' })).json(), {
    kind: 'cognito',
    loginUrl: '/api/auth/cognito/login',
  });
  assert.deepEqual((await localApp.inject({ method: 'GET', url: '/api/auth/config' })).json(), { kind: 'local' });
  const cookies = await adminCookie();
  const out = await cloudApp.inject({ method: 'POST', url: '/api/auth/logout', cookies });
  const logoutUrl = new URL(out.json().logoutUrl);
  assert.equal(`${logoutUrl.origin}${logoutUrl.pathname}`, `${DOMAIN}/logout`);
  assert.equal(logoutUrl.searchParams.get('client_id'), CLIENT);
  assert.equal(logoutUrl.searchParams.get('logout_uri'), LOGOUT);
  assert.equal(cookieOf(out, 'kf_sid')?.value, '');
  assert.equal((await cloudApp.inject({ method: 'GET', url: '/api/auth/me', cookies })).statusCode, 401, 'the studio session is gone');
  // The Cognito routes do not exist locally
  assert.equal((await localApp.inject({ method: 'GET', url: '/api/auth/cognito/login' })).statusCode, 404);
  assert.equal((await localApp.inject({ method: 'GET', url: '/api/auth/callback?code=x&state=y' })).statusCode, 404);
});

test('local: password sign-in, the session cookie and logout are as before', async () => {
  const res = await localApp.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'carol', password: 'password123' } });
  assert.equal(res.statusCode, 200);
  const sid = cookieOf(res, 'kf_sid') as unknown as {
    value: string;
    httpOnly: boolean;
    secure?: boolean;
    sameSite: string;
    maxAge: number;
  };
  assert.equal(sid.httpOnly, true);
  assert.equal(sid.secure, undefined, 'plain http on this machine');
  assert.equal(sid.sameSite, 'Strict');
  assert.equal(sid.maxAge, 7 * 24 * 3600);
  const out = await localApp.inject({ method: 'POST', url: '/api/auth/logout', cookies: { kf_sid: sid.value } });
  assert.deepEqual(out.json(), { ok: true });
});

test('agent tokens and MCP bridge tool tokens work for a Cognito user (they do not use the session cookie)', async () => {
  const cookies = await adminCookie();
  const userId = cognito.userIdOf({ sub: '44444444-aaaa-bbbb-cccc-000000000005' });
  await repo.projects.create({
    id: 'pc1',
    owner_id: userId,
    name: 'P',
    description: '',
    cover_color: null,
    created_at: now(),
    updated_at: now(),
  });
  const made = await cloudApp.inject({ method: 'POST', url: '/api/agent-tokens', cookies, payload: { projectId: 'pc1', name: 'cli' } });
  assert.equal(made.statusCode, 200, made.body);
  const agentToken = made.json().token as string;
  const toolToken = await issueToolToken({ userId, projectId: 'pc1', chatId: 'c1' });
  for (const t of [agentToken, toolToken]) {
    const r = await cloudApp.inject({
      method: 'POST',
      url: '/api/agent-tools/list_node_types',
      headers: { authorization: `Bearer ${t}` },
      payload: {},
    });
    assert.equal(r.statusCode, 200, r.body);
  }
  const bad = await cloudApp.inject({
    method: 'POST',
    url: '/api/agent-tools/list_node_types',
    headers: { authorization: 'Bearer kf_nope' },
    payload: {},
  });
  assert.equal(bad.statusCode, 401);
  // A session token is not an agent token
  const sess = await createSession(userId);
  const r = await cloudApp.inject({
    method: 'POST',
    url: '/api/agent-tools/list_node_types',
    headers: { authorization: `Bearer ${sess}` },
    payload: {},
  });
  assert.equal(r.statusCode, 401);
});
