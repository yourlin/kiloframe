import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { repo, now, uid } from './repo/index.ts';
import { MODE } from './mode.ts';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_COOKIE = 'kf_sid';
/** Cookie name used before the rename; still accepted so existing sign-ins keep working */
export const LEGACY_SESSION_COOKIE = 'yue2_sid';
export const sessionToken = (req: FastifyRequest) => req.cookies[SESSION_COOKIE] ?? req.cookies[LEGACY_SESSION_COOKIE];
// Cloud sessions are short: a role change or deactivation in Cognito only reaches Studio at the next sign-in, and the
// studio is reachable from the internet there. Locally (loopback only) a week.
const SESSION_TTL = (MODE === 'cloud' ? 12 : 7 * 24) * 3600 * 1000;
/** The session cookie: HttpOnly, SameSite=Strict, SESSION_TTL long; `secure` behind HTTPS (cloud, CloudFront) */
export const sessionCookieOptions = (secure = false) => ({
  path: '/',
  httpOnly: true,
  sameSite: 'strict' as const,
  maxAge: SESSION_TTL / 1000,
  ...(secure ? { secure: true } : {}),
});
/** Returned by the local-account endpoints (password sign-in and changes, creating users, roles) when Cognito owns accounts */
export const MANAGED_BY_COGNITO = 'managed_by_cognito';

export interface User {
  id: string;
  username: string;
  display_name: string | null;
  role: 'admin' | 'user';
  must_change_password: number;
  disabled: number;
  created_at: number;
  prefs_json?: string;
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw.normalize('NFKC'), salt, 64, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, N, r, p, saltB64, keyB64] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scryptAsync(pw.normalize('NFKC'), Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

export function validatePasswordStrength(pw: string): string | null {
  if (typeof pw !== 'string' || pw.length < 8) return 'password_too_short';
  if (pw === 'password') return 'password_is_default';
  return null;
}

const tokenHash = (t: string) => createHash('sha256').update(t).digest('hex');

export async function createSession(userId: string, userAgent?: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await repo.sessions.create({
    token_hash: tokenHash(token),
    user_id: userId,
    created_at: now(),
    expires_at: now() + SESSION_TTL,
    user_agent: userAgent ?? null,
  });
  await repo.sessions.deleteExpired(now());
  return token;
}

export async function destroySession(token: string) {
  await repo.sessions.delete(tokenHash(token));
}
export async function destroyUserSessions(userId: string, exceptToken?: string) {
  await repo.sessions.deleteForUser(userId, exceptToken ? tokenHash(exceptToken) : undefined);
}

export async function userFromToken(token: string | undefined): Promise<User | undefined> {
  if (!token) return undefined;
  const row = await repo.sessions.withUser(tokenHash(token));
  if (!row || row.expires_at < now() || row.disabled) return undefined;
  return row;
}

export const publicUser = (u: User) => ({
  id: u.id,
  username: u.username,
  displayName: u.display_name,
  role: u.role,
  mustChangePassword: !!u.must_change_password,
  disabled: !!u.disabled,
  createdAt: u.created_at,
  prefs: userPrefs(u),
});

export interface UserPrefs {
  language?: 'en' | 'zh';
  appearance?: 'paper' | 'cinematic';
}
export function userPrefs(u: { prefs_json?: string | null }): UserPrefs {
  try {
    const p = JSON.parse(u.prefs_json || '{}');
    return {
      ...(p.language === 'en' || p.language === 'zh' ? { language: p.language } : {}),
      ...(p.appearance === 'paper' || p.appearance === 'cinematic' ? { appearance: p.appearance } : {}),
    };
  } catch {
    return {};
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: User;
    sessionToken?: string;
  }
}

export async function requireUser(req: FastifyRequest, reply: FastifyReply) {
  const token = sessionToken(req);
  const user = await userFromToken(token);
  if (!user) return reply.code(401).send({ error: 'unauthorized' });
  req.user = user;
  req.sessionToken = token;
  // Until the default password is changed only the password endpoints are usable.
  if (user.must_change_password && !req.url.startsWith('/api/auth/')) {
    return reply.code(403).send({ error: 'must_change_password' });
  }
}

export async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  await requireUser(req, reply);
  if (reply.sent) return;
  if (req.user?.role !== 'admin') return reply.code(403).send({ error: 'forbidden' });
}

/** Seeds the default admin/password account on first start (forced to change on first login). */
export async function ensureDefaultAdmin() {
  if ((await repo.users.count()) > 0) return;
  const created = await repo.users.create({
    id: uid(),
    username: 'admin',
    display_name: 'Administrator',
    password_hash: await hashPassword('password'),
    role: 'admin',
    must_change_password: 1,
    disabled: 0,
    created_at: now(),
    updated_at: now(),
  });
  if (created) console.log('[auth] created default account admin / password (must be changed on first login)');
}

// Simple in-memory login throttling: 8 failures per username+ip per 10 minutes.
const failures = new Map<string, number[]>();
export function loginThrottled(key: string): boolean {
  const list = (failures.get(key) ?? []).filter((t) => t > now() - 10 * 60_000);
  failures.set(key, list);
  return list.length >= 8;
}
export function recordLoginFailure(key: string) {
  failures.set(key, [...(failures.get(key) ?? []), now()]);
}
export function clearLoginFailures(key: string) {
  failures.delete(key);
}

export async function listUsers() {
  return (await repo.users.list()).map(publicUser);
}
