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
import { repo, now, uid } from './repo/index.ts';

const sha = (t: string) => createHash('sha256').update(t).digest('hex');
export const TOKEN_PREFIX = 'kf_';
/** Prefix of tokens created before the rename; still accepted */
const LEGACY_TOKEN_PREFIX = 'muse_';

export async function createAgentToken(userId: string, projectId: string, name: string, allowCostly = false) {
  const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
  const id = uid();
  await repo.agentTokens.create({
    id,
    user_id: userId,
    project_id: projectId,
    name: name.trim().slice(0, 60) || 'external agent',
    token_hash: sha(token),
    prefix: token.slice(0, TOKEN_PREFIX.length + 6),
    created_at: now(),
    last_used_at: null,
    allow_costly: allowCostly ? 1 : 0,
  });
  return { id, token };
}

export async function listAgentTokens(userId: string) {
  return (await repo.agentTokens.listByUser(userId)).map((r) => ({
    id: r.id,
    projectId: r.project_id,
    name: r.name,
    prefix: r.prefix,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
    allowCostly: !!r.allow_costly,
  }));
}

export async function revokeAgentToken(userId: string, id: string) {
  return repo.agentTokens.revoke(id, userId);
}

/** Verify a token (constant-time hash compare) -> scope; undefined when invalid. */
export async function scopeFromAgentToken(
  token: string | undefined,
): Promise<{ userId: string; projectId: string; allowCostly: boolean } | undefined> {
  if (!(token?.startsWith(TOKEN_PREFIX) || token?.startsWith(LEGACY_TOKEN_PREFIX)) || token.length > 200) return undefined;
  const h = sha(token);
  const row = await repo.agentTokens.byHash(h);
  if (!row || !timingSafeEqual(Buffer.from(row.token_hash), Buffer.from(h))) return undefined;
  await repo.agentTokens.markUsed(row.token_hash, now());
  return { userId: row.user_id, projectId: row.project_id, allowCostly: !!row.allow_costly };
}
