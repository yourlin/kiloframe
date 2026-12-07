/**
 * External agent access tokens: let local Claude Code / Codex etc. call Kiloframe tools over MCP (mcp/bridge.mjs, stdio).
 * - Token = 32 random bytes (base64url), returned only once at creation; the DB stores only its sha256 and an
 *   8-char prefix (to identify it in lists).
 * - Scope: one user + one project; invalid immediately once the user is disabled/deleted, the project is deleted,
 *   or the token is revoked.
 * - The server listens on 127.0.0.1 only; tokens are not for external exposure, they only let other agent
 *   processes on the same machine call tools as you.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { all, get, now, run, uid } from './db.ts';

const sha = (t: string) => createHash('sha256').update(t).digest('hex');
export const TOKEN_PREFIX = 'kf_';
/** Prefix of tokens created before the rename; still accepted */
const LEGACY_TOKEN_PREFIX = 'muse_';

export function createAgentToken(userId: string, projectId: string, name: string, allowCostly = false) {
  const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
  const id = uid();
  run(
    'INSERT INTO agent_tokens (id, user_id, project_id, name, token_hash, prefix, created_at, allow_costly) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    userId,
    projectId,
    name.trim().slice(0, 60) || 'external agent',
    sha(token),
    token.slice(0, TOKEN_PREFIX.length + 6),
    now(),
    allowCostly ? 1 : 0,
  );
  return { id, token };
}

export function listAgentTokens(userId: string) {
  return all<{
    id: string;
    project_id: string;
    name: string;
    prefix: string;
    created_at: number;
    last_used_at: number | null;
    allow_costly: number;
  }>(
    'SELECT id, project_id, name, prefix, created_at, last_used_at, allow_costly FROM agent_tokens WHERE user_id = ? ORDER BY created_at DESC',
    userId,
  ).map((r) => ({
    id: r.id,
    projectId: r.project_id,
    name: r.name,
    prefix: r.prefix,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
    allowCostly: !!r.allow_costly,
  }));
}

export function revokeAgentToken(userId: string, id: string) {
  return run('DELETE FROM agent_tokens WHERE id = ? AND user_id = ?', id, userId).changes > 0;
}

/** Verify a token (constant-time hash compare) -> scope; undefined when invalid. */
export function scopeFromAgentToken(token: string | undefined): { userId: string; projectId: string; allowCostly: boolean } | undefined {
  if (!(token?.startsWith(TOKEN_PREFIX) || token?.startsWith(LEGACY_TOKEN_PREFIX)) || token.length > 200) return undefined;
  const h = sha(token);
  const row = get<{ id: string; user_id: string; project_id: string; token_hash: string; allow_costly: number }>(
    'SELECT id, user_id, project_id, token_hash, allow_costly FROM agent_tokens WHERE token_hash = ?',
    h,
  );
  if (!row || !timingSafeEqual(Buffer.from(row.token_hash), Buffer.from(h))) return undefined;
  run('UPDATE agent_tokens SET last_used_at = ? WHERE id = ?', now(), row.id);
  return { userId: row.user_id, projectId: row.project_id, allowCostly: !!row.allow_costly };
}
