import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { get, run, now, uid, all } from './db.ts';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_COOKIE = 'kf_sid';
/** Cookie name used before the rename; still accepted so existing sign-ins keep working */
export const LEGACY_SESSION_COOKIE = 'yue2_sid';
export const sessionToken = (req: FastifyRequest) => req.cookies[SESSION_COOKIE] ?? req.cookies[LEGACY_SESSION_COOKIE];
const SESSION_TTL = 7 * 24 * 3600 * 1000;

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

export function createSession(userId: string, userAgent?: string): string {
  const token = randomBytes(32).toString('base64url');
  run(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)',
    tokenHash(token),
    userId,
    now(),
    now() + SESSION_TTL,
    userAgent ?? null,
  );
  run('DELETE FROM sessions WHERE expires_at < ?', now());
  return token;
}

export function destroySession(token: string) {
  run('DELETE FROM sessions WHERE token_hash = ?', tokenHash(token));
}
export function destroyUserSessions(userId: string, exceptToken?: string) {
  if (exceptToken) run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', userId, tokenHash(exceptToken));
  else run('DELETE FROM sessions WHERE user_id = ?', userId);
}

export function userFromToken(token: string | undefined): User | undefined {
  if (!token) return undefined;
  const row = get<User & { expires_at: number }>(
    `SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    tokenHash(token),
  );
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
  const user = userFromToken(token);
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
  const count = get<{ c: number }>('SELECT COUNT(*) AS c FROM users')!.c;
  if (count > 0) return;
  run(
    `INSERT INTO users (id, username, display_name, password_hash, role, must_change_password, created_at, updated_at)
       VALUES (?, 'admin', 'Administrator', ?, 'admin', 1, ?, ?)`,
    uid(),
    await hashPassword('password'),
    now(),
    now(),
  );
  console.log('[auth] created default account admin / password (must be changed on first login)');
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

export function listUsers() {
  return all<User>('SELECT * FROM users ORDER BY created_at').map(publicUser);
}
