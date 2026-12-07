/**
 * Cost estimates and project budgets (SageMaker instances bill hourly; estimated as instance price x busy time, for reference only).
 *  - estimateCost: pre-submit estimate (shown in the approval dialog in Agent manual mode). Cold Endpoints add cold-start time.
 *  - recordTaskCost: after a cloud node finishes, add to tasks.cost_usd; notify once when the project exceeds its budget.
 */
import { INSTANCE_MAP, type ModuleKind, type WorkflowGraph, NODE_CAPS } from '@kiloframe/shared';
import { repo } from './repo/index.ts';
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

export async function projectSpend(projectId: string) {
  return round(await repo.projects.spentUsd(projectId));
}

export async function projectBudget(projectId: string) {
  const p = await repo.projects.get(projectId);
  return { budgetUsd: p?.budget_usd ?? null, spentUsd: await projectSpend(projectId) };
}

export async function setProjectBudget(projectId: string, budgetUsd: number | null) {
  await repo.projects.setBudget(projectId, budgetUsd && budgetUsd > 0 ? budgetUsd : null);
  await checkBudget(projectId);
}

/** Record a fixed charge (external services bill per call at their catalog price). */
export async function recordTaskUsd(taskId: string, usd: number) {
  if (!(usd > 0)) return 0;
  const projectId = await repo.tasks.addCost(taskId, usd);
  if (projectId) await checkBudget(projectId);
  return usd;
}

/** Optional per-node estimator for nodes routed to another source (returns USD, or null when the node uses an endpoint) */
let nodeEstimator: ((type: string, params: Record<string, unknown>) => number | null) | null = null;
export const setNodeEstimator = (f: typeof nodeEstimator) => (nodeEstimator = f);

/** Record cost after a cloud node finishes: busy seconds x instance price. */
export async function recordTaskCost(taskId: string, instanceType: string, seconds: number) {
  const usd = (Math.max(0, seconds) / 3600) * priceOf(instanceType);
  if (!(usd > 0)) return 0;
  const projectId = await repo.tasks.addCost(taskId, usd);
  if (projectId) await checkBudget(projectId);
  return usd;
}

async function checkBudget(projectId: string) {
  const p = await repo.projects.get(projectId);
  if (!p?.budget_usd || p.budget_alerted) return;
  const spent = await projectSpend(projectId);
  if (spent < p.budget_usd) return;
  // Two costs recorded at once may both cross the budget: only the one that flips the flag sends the alert
  if (!(await repo.projects.claimBudgetAlert(projectId))) return;
  const lang = await userIdLang(p.owner_id);
  await notify(p.owner_id, {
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
export async function recentCosts(projectId: string, limit = 20) {
  return (await repo.tasks.listForProject(projectId, { costOnly: true, limit })).map((t) => ({
    taskId: t.id,
    title: t.title,
    usd: round(t.cost_usd),
    createdAt: t.created_at,
  }));
}
