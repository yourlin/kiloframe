/**
 * Cost estimates and project budgets (SageMaker instances bill hourly; estimated as instance price x busy time, for reference only).
 *  - estimateCost: pre-submit estimate (shown in the approval dialog in Agent manual mode). Cold Endpoints add cold-start time.
 *  - recordTaskCost: after a cloud node finishes, add to tasks.cost_usd; notify once when the project exceeds its budget.
 */
import { INSTANCE_MAP, type ModuleKind, type WorkflowGraph, NODE_CAPS } from '@kiloframe/shared';
import { all, get, run } from './db.ts';
import { getSettings, moduleEndpoints } from './settings.ts';
import { notify } from './tasks.ts';
import { ll, userIdLang } from './lang.ts';

/** Approximate cold-start seconds per module (instance boot + image pull + weight load). */
const COLD_START_S: Record<ModuleKind, number> = { image: 360, video: 600, music: 420 };

export interface CostEstimate {
  usd: number;
  seconds: number;
  instanceType: string;
  pricePerHour: number;
  coldStart: boolean;
}

export function priceOf(instanceType: string) {
  return INSTANCE_MAP[instanceType]?.pricePerHour ?? 0;
}

/** Estimate the cost of one generation. warm = the Endpoint has a running instance (no cold start). */
export function estimateCost(module: ModuleKind, opts: { count?: number; seconds?: number; warm?: boolean } = {}): CostEstimate {
  const s = getSettings();
  const ep = moduleEndpoints(module, s)[0];
  const instanceType = ep?.instanceType ?? s.modules[module].instanceType ?? '';
  const price = priceOf(instanceType);
  const each = opts.seconds ?? s.modules[module].expectedSeconds ?? 60;
  const n = Math.max(1, opts.count ?? 1);
  const seconds = each * n + (opts.warm ? 0 : COLD_START_S[module]);
  return { usd: round((seconds / 3600) * price), seconds, instanceType, pricePerHour: price, coldStart: !opts.warm };
}

/** Estimate for all cloud nodes in a workflow (one cold start per module). */
export function estimateGraph(graph: WorkflowGraph, count = 1): CostEstimate & { modules: ModuleKind[] } {
  const mods = new Map<ModuleKind, number>();
  let extra = 0;
  for (const n of graph.nodes) {
    const other = nodeEstimator?.(n.type, n.data?.params ?? {});
    if (other != null) {
      extra += other * count;
      continue;
    }
    const m = NODE_CAPS[n.type]?.[0]?.module;
    if (m) mods.set(m, (mods.get(m) ?? 0) + 1);
  }
  let usd = extra,
    seconds = 0;
  for (const [m, k] of mods) {
    const e = estimateCost(m, { count: k * count });
    usd += e.usd;
    seconds += e.seconds;
  }
  const first = [...mods.keys()][0];
  return {
    usd: round(usd),
    seconds,
    instanceType: first ? estimateCost(first).instanceType : '',
    pricePerHour: 0,
    coldStart: true,
    modules: [...mods.keys()],
  };
}

const round = (x: number) => Math.round(x * 100) / 100;

export function projectSpend(projectId: string) {
  return round(get<{ s: number | null }>('SELECT SUM(cost_usd) AS s FROM tasks WHERE project_id = ?', projectId)?.s ?? 0);
}

export function projectBudget(projectId: string) {
  const p = get<{ budget_usd: number | null }>('SELECT budget_usd FROM projects WHERE id = ?', projectId);
  return { budgetUsd: p?.budget_usd ?? null, spentUsd: projectSpend(projectId) };
}

export function setProjectBudget(projectId: string, budgetUsd: number | null) {
  run('UPDATE projects SET budget_usd = ?, budget_alerted = 0 WHERE id = ?', budgetUsd && budgetUsd > 0 ? budgetUsd : null, projectId);
  checkBudget(projectId);
}

/** Record a fixed charge (external services bill per call at their catalog price). */
export function recordTaskUsd(taskId: string, usd: number) {
  if (!(usd > 0)) return 0;
  run('UPDATE tasks SET cost_usd = cost_usd + ? WHERE id = ?', usd, taskId);
  const t = get<{ project_id: string }>('SELECT project_id FROM tasks WHERE id = ?', taskId);
  if (t) checkBudget(t.project_id);
  return usd;
}

/** Optional per-node estimator for nodes routed to another source (returns USD, or null when the node uses an endpoint) */
let nodeEstimator: ((type: string, params: Record<string, unknown>) => number | null) | null = null;
export const setNodeEstimator = (f: typeof nodeEstimator) => (nodeEstimator = f);

/** Record cost after a cloud node finishes: busy seconds x instance price. */
export function recordTaskCost(taskId: string, instanceType: string, seconds: number) {
  const usd = (Math.max(0, seconds) / 3600) * priceOf(instanceType);
  if (!(usd > 0)) return 0;
  run('UPDATE tasks SET cost_usd = cost_usd + ? WHERE id = ?', usd, taskId);
  const t = get<{ project_id: string }>('SELECT project_id FROM tasks WHERE id = ?', taskId);
  if (t) checkBudget(t.project_id);
  return usd;
}

function checkBudget(projectId: string) {
  const p = get<{ budget_usd: number | null; budget_alerted: number; owner_id: string; name: string }>(
    'SELECT budget_usd, budget_alerted, owner_id, name FROM projects WHERE id = ?',
    projectId,
  );
  if (!p?.budget_usd || p.budget_alerted) return;
  const spent = projectSpend(projectId);
  if (spent < p.budget_usd) return;
  run('UPDATE projects SET budget_alerted = 1 WHERE id = ?', projectId);
  const lang = userIdLang(p.owner_id);
  notify(p.owner_id, {
    projectId,
    level: 'info',
    title: ll(lang, `项目「${p.name}」已达到成本预算`, `Project "${p.name}" has reached its cost budget`),
    body: ll(
      lang,
      `估算累计 $${spent.toFixed(2)}，预算 $${p.budget_usd.toFixed(2)}。可以在项目设置里调高预算；估算按实例单价 × 占用时长计算，以 AWS 账单为准。`,
      `Estimated total $${spent.toFixed(2)}, budget $${p.budget_usd.toFixed(2)}. You can raise the budget in project settings; the estimate is instance price x busy time, and your AWS bill is authoritative.`,
    ),
  });
}

/** Recent task costs (project cost panel). */
export function recentCosts(projectId: string, limit = 20) {
  return all<{ id: string; title: string; cost_usd: number; created_at: number }>(
    'SELECT id, title, cost_usd, created_at FROM tasks WHERE project_id = ? AND cost_usd > 0 ORDER BY created_at DESC LIMIT ?',
    projectId,
    limit,
  ).map((t) => ({ taskId: t.id, title: t.title, usd: round(t.cost_usd), createdAt: t.created_at }));
}
