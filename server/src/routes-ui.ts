/**
 * UI endpoints around the canvas (LibTV-style):
 * - U12 ratings: 1–5 stars on results (task) / node outputs (asset) / canvas nodes (node), alongside thumbs up/down (feedback.ts).
 * - U11 generation history: assets of this project / all projects, filtered by image / video / audio, paged, newest first; used by the canvas sidebar.
 *
 * Business logic lives in standalone functions (callable directly from node:test); routes only do auth and param parsing.
 */
import type { FastifyInstance } from 'fastify';
import { all, get, json, now, run, uid } from './db.ts';
import { requireUser, type User } from './auth.ts';
import { assetMediaUrls } from './media.ts';

const httpError = (code: number, message: string) => Object.assign(new Error(message), { statusCode: code });

export type RatingTarget = 'task' | 'asset' | 'node';
export const RATING_TARGETS: RatingTarget[] = ['task', 'asset', 'node'];

interface ProjectRow {
  id: string;
  owner_id: string;
  name: string;
}

/** Same access rule as project() in routes.ts: project owner or admin. */
export function projectFor(user: Pick<User, 'id' | 'role'>, id: string): ProjectRow {
  const p = get<ProjectRow>('SELECT id, owner_id, name FROM projects WHERE id = ?', id);
  if (!p || (p.owner_id !== user.id && user.role !== 'admin')) throw httpError(404, 'project not found');
  return p;
}

/** Project that a rating target belongs to; a node's target_id looks like "workflowId:nodeId". */
function targetProject(type: RatingTarget, targetId: string): string {
  if (type === 'node') {
    const [wf, node] = targetId.split(':');
    if (!wf || !node) throw httpError(400, 'node rating id must be "workflowId:nodeId"');
    const w = get<{ project_id: string }>('SELECT project_id FROM workflows WHERE id = ?', wf);
    if (!w) throw httpError(404, 'workflow not found');
    return w.project_id;
  }
  const row = get<{ project_id: string }>(`SELECT project_id FROM ${type === 'task' ? 'tasks' : 'assets'} WHERE id = ?`, targetId);
  if (!row) throw httpError(404, `${type} not found`);
  return row.project_id;
}

export interface RatingView {
  targetType: RatingTarget;
  targetId: string;
  stars: number;
  updatedAt: number;
}

/** Set a rating: stars 1–5; 0 / null clears it. Returns the current rating (null when cleared). */
export function setRating(user: Pick<User, 'id' | 'role'>, type: string, targetId: string, stars: unknown): RatingView | null {
  if (!RATING_TARGETS.includes(type as RatingTarget)) throw httpError(400, 'unknown rating target');
  const t = type as RatingTarget;
  const p = projectFor(user, targetProject(t, String(targetId)));
  const n = stars === null || stars === undefined || stars === '' ? 0 : Math.trunc(Number(stars));
  if (!Number.isFinite(n) || n < 0 || n > 5) throw httpError(400, 'stars must be an integer 0–5');
  if (n === 0) {
    run('DELETE FROM ratings WHERE target_type = ? AND target_id = ? AND created_by = ?', t, targetId, user.id);
    return null;
  }
  const ts = now();
  run(
    `INSERT INTO ratings (id, project_id, target_type, target_id, stars, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (target_type, target_id, created_by) DO UPDATE SET stars = excluded.stars, updated_at = excluded.updated_at`,
    uid(),
    p.id,
    t,
    targetId,
    n,
    user.id,
    ts,
    ts,
  );
  return { targetType: t, targetId, stars: n, updatedAt: ts };
}

/** All of the current user's ratings in this project (optionally filtered by target type). */
export function listRatings(user: Pick<User, 'id' | 'role'>, projectId: string, type?: string): RatingView[] {
  const p = projectFor(user, projectId);
  const typed = type && RATING_TARGETS.includes(type as RatingTarget);
  return all<{ target_type: RatingTarget; target_id: string; stars: number; updated_at: number }>(
    `SELECT target_type, target_id, stars, updated_at FROM ratings WHERE project_id = ? AND created_by = ?${typed ? ' AND target_type = ?' : ''}`,
    ...(typed ? [p.id, user.id, type!] : [p.id, user.id]),
  ).map((r) => ({ targetType: r.target_type, targetId: r.target_id, stars: r.stars, updatedAt: r.updated_at }));
}

interface AssetRow {
  id: string;
  project_id: string;
  task_id: string | null;
  node_id: string | null;
  kind: string;
  name: string;
  file_path: string | null;
  mime: string | null;
  size: number;
  meta_json: string;
  favorite: number;
  created_at: number;
  project_name: string;
  stars: number | null;
}

export const HISTORY_KINDS = ['image', 'video', 'audio'] as const;

/**
 * Generation history: scope=project covers only projectId; scope=all covers every project the current user owns
 * (admins also see only their own, so other users' assets don't mix in).
 * Lists media assets only (image / video / audio), newest first; filterable by favorite, minimum stars and name.
 */
export function assetHistory(
  user: Pick<User, 'id' | 'role'>,
  q: {
    scope?: string;
    projectId?: string;
    kind?: string;
    limit?: unknown;
    offset?: unknown;
    minStars?: unknown;
    favorite?: unknown;
    q?: string;
  },
) {
  const conds: string[] = [];
  const args: (string | number)[] = [user.id];
  if (q.scope === 'all') {
    conds.push('p.owner_id = ?');
    args.push(user.id);
  } else {
    if (!q.projectId) throw httpError(400, 'projectId is required');
    conds.push('a.project_id = ?');
    args.push(projectFor(user, q.projectId).id);
  }
  if (q.kind && (HISTORY_KINDS as readonly string[]).includes(q.kind)) {
    conds.push('a.kind = ?');
    args.push(q.kind);
  } else conds.push(`a.kind IN ('image','video','audio')`);
  conds.push('a.file_path IS NOT NULL');
  if (q.favorite === '1' || q.favorite === true) conds.push('a.favorite = 1');
  const minStars = Math.trunc(Number(q.minStars) || 0);
  if (minStars >= 1 && minStars <= 5) {
    conds.push('r.stars >= ?');
    args.push(minStars);
  }
  if (q.q && String(q.q).trim()) {
    conds.push('a.name LIKE ?');
    args.push(`%${String(q.q).trim().slice(0, 100)}%`);
  }
  const limit = Math.max(1, Math.min(200, Math.trunc(Number(q.limit)) || 40));
  const offset = Math.max(0, Math.trunc(Number(q.offset)) || 0);
  const from = `FROM assets a JOIN projects p ON p.id = a.project_id
    LEFT JOIN ratings r ON r.target_type = 'asset' AND r.target_id = a.id AND r.created_by = ?
    WHERE ${conds.join(' AND ')}`;
  const total = get<{ n: number }>(`SELECT COUNT(*) AS n ${from}`, ...args)!.n;
  const rows = all<AssetRow>(
    `SELECT a.id, a.project_id, a.task_id, a.node_id, a.kind, a.name, a.file_path, a.mime, a.size, a.meta_json, a.favorite, a.created_at,
            p.name AS project_name, r.stars AS stars
     ${from} ORDER BY a.created_at DESC, a.id DESC LIMIT ${limit} OFFSET ${offset}`,
    ...args,
  );
  return {
    assets: rows.map((a) => ({
      id: a.id,
      projectId: a.project_id,
      projectName: a.project_name,
      taskId: a.task_id,
      nodeId: a.node_id,
      kind: a.kind,
      name: a.name,
      mime: a.mime,
      size: a.size,
      text: null,
      meta: json(a.meta_json, {}),
      favorite: !!a.favorite,
      createdAt: a.created_at,
      ...assetMediaUrls(a),
      stars: a.stars ?? 0,
    })),
    total,
    offset,
    limit,
    hasMore: offset + rows.length < total,
  };
}

export function registerUiRoutes(app: FastifyInstance) {
  // ---------- U12 ratings ----------
  app.get('/api/projects/:pid/ratings', { preHandler: requireUser }, async (req) => ({
    ratings: listRatings(req.user!, (req.params as any).pid, (req.query as any).type),
  }));
  app.put('/api/ratings/:type/:id', { preHandler: requireUser }, async (req) => {
    const { type, id } = req.params as { type: string; id: string };
    return { rating: setRating(req.user!, type, id, (req.body as any)?.stars) };
  });

  // ---------- U11 generation history ----------
  app.get('/api/asset-history', { preHandler: requireUser }, async (req) => assetHistory(req.user!, req.query as any));
}
