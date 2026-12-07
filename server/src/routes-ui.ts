/**
 * UI endpoints around the canvas (LibTV-style):
 * - U12 ratings: 1–5 stars on results (task) / node outputs (asset) / canvas nodes (node), alongside thumbs up/down (feedback.ts).
 * - U11 generation history: assets of this project / all projects, filtered by image / video / audio, paged, newest first; used by the canvas sidebar.
 *
 * Business logic lives in standalone functions (callable directly from node:test); routes only do auth and param parsing.
 */
import type { FastifyInstance } from 'fastify';
import { repo, json, now, uid, type RatingTarget } from './repo/index.ts';
import { requireUser, type User } from './auth.ts';
import { assetMediaUrls } from './media.ts';

const httpError = (code: number, message: string) => Object.assign(new Error(message), { statusCode: code });

export type { RatingTarget };
export const RATING_TARGETS: RatingTarget[] = ['task', 'asset', 'node'];

type ProjectRow = Pick<import('./repo/index.ts').ProjectRow, 'id' | 'owner_id' | 'name'>;

/** Same access rule as project() in routes.ts: project owner or admin. */
export async function projectFor(user: Pick<User, 'id' | 'role'>, id: string): Promise<ProjectRow> {
  const p = await repo.projects.get(id);
  if (!p || (p.owner_id !== user.id && user.role !== 'admin')) throw httpError(404, 'project not found');
  return p;
}

/** Project that a rating target belongs to; a node's target_id looks like "workflowId:nodeId". */
async function targetProject(type: RatingTarget, targetId: string): Promise<string> {
  if (type === 'node') {
    const [wf, node] = targetId.split(':');
    if (!wf || !node) throw httpError(400, 'node rating id must be "workflowId:nodeId"');
    const w = await repo.workflows.get(wf);
    if (!w) throw httpError(404, 'workflow not found');
    return w.project_id;
  }
  const row = type === 'task' ? await repo.tasks.get(targetId) : await repo.assets.get(targetId);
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
export async function setRating(
  user: Pick<User, 'id' | 'role'>,
  type: string,
  targetId: string,
  stars: unknown,
): Promise<RatingView | null> {
  if (!RATING_TARGETS.includes(type as RatingTarget)) throw httpError(400, 'unknown rating target');
  const t = type as RatingTarget;
  const p = await projectFor(user, await targetProject(t, String(targetId)));
  const n = stars === null || stars === undefined || stars === '' ? 0 : Math.trunc(Number(stars));
  if (!Number.isFinite(n) || n < 0 || n > 5) throw httpError(400, 'stars must be an integer 0–5');
  if (n === 0) {
    await repo.ratings.delete(t, targetId, user.id);
    return null;
  }
  const ts = now();
  await repo.ratings.set({
    id: uid(),
    project_id: p.id,
    target_type: t,
    target_id: targetId,
    stars: n,
    created_by: user.id,
    created_at: ts,
    updated_at: ts,
  });
  return { targetType: t, targetId, stars: n, updatedAt: ts };
}

/** All of the current user's ratings in this project (optionally filtered by target type). */
export async function listRatings(user: Pick<User, 'id' | 'role'>, projectId: string, type?: string): Promise<RatingView[]> {
  const p = await projectFor(user, projectId);
  const typed = type && RATING_TARGETS.includes(type as RatingTarget);
  return (await repo.ratings.list(p.id, user.id, typed ? (type as RatingTarget) : undefined)).map((r) => ({
    targetType: r.target_type,
    targetId: r.target_id,
    stars: r.stars,
    updatedAt: r.updated_at,
  }));
}

export const HISTORY_KINDS = ['image', 'video', 'audio'] as const;

/**
 * Generation history: scope=project covers only projectId; scope=all covers every project the current user owns
 * (admins also see only their own, so other users' assets don't mix in).
 * Lists media assets only (image / video / audio), newest first; filterable by favorite, minimum stars and name.
 */
export async function assetHistory(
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
  let projectIds: string[];
  if (q.scope === 'all') projectIds = (await repo.projects.listByOwner(user.id)).map((p) => p.id);
  else {
    if (!q.projectId) throw httpError(400, 'projectId is required');
    projectIds = [(await projectFor(user, q.projectId)).id];
  }
  const minStars = Math.trunc(Number(q.minStars) || 0);
  const limit = Math.max(1, Math.min(200, Math.trunc(Number(q.limit)) || 40));
  const offset = Math.max(0, Math.trunc(Number(q.offset)) || 0);
  const { total, rows } = await repo.assets.history({
    projectIds,
    userId: user.id,
    kind: q.kind && (HISTORY_KINDS as readonly string[]).includes(q.kind) ? q.kind : undefined,
    favorite: q.favorite === '1' || q.favorite === true,
    minStars: minStars >= 1 && minStars <= 5 ? minStars : undefined,
    q: q.q && String(q.q).trim() ? String(q.q).trim().slice(0, 100) : undefined,
    limit,
    offset,
  });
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
    ratings: await listRatings(req.user!, (req.params as any).pid, (req.query as any).type),
  }));
  app.put('/api/ratings/:type/:id', { preHandler: requireUser }, async (req) => {
    const { type, id } = req.params as { type: string; id: string };
    return { rating: await setRating(req.user!, type, id, (req.body as any)?.stars) };
  });

  // ---------- U11 generation history ----------
  app.get('/api/asset-history', { preHandler: requireUser }, async (req) => assetHistory(req.user!, req.query as any));
}
