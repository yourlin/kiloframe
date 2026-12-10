/**
 * Multi-Endpoint resource scheduling:
 *
 * 1. Routing (routeFor): assign cloud nodes to suitable Endpoints based on the capabilities the whole task needs
 *    (running ones first, then cheaper ones). The assignment is stored in node state and kept across restarts.
 * 2. Resource gate (acquireEndpoint): submitting to an Endpoint with no instance means starting a new machine, which requires
 *    - instances running for this module < the module's max parallelism (default 1)
 *    - running instances of this instance type < account quota (Service Quotas "<type> for endpoint usage", overridable in settings)
 *    Otherwise the task waits in the resource queue; Endpoints already running / in use need no new resources and pass straight through.
 * 3. Proactive scale-down (scheduleScaleDown): once Studio's tasks on an Endpoint finish and it has been idle for
 *    scaleDownAfterMin minutes (default 1) with zero CloudWatch backlog, set the instance count to 0 instead of waiting
 *    for AWS autoscaling (target tracking takes 15–25 minutes). A sweep (startIdleSweep) does the same for Endpoints
 *    that are up without a Studio task, e.g. after a Studio restart.
 *    In the cloud the steps that use an Endpoint run in separate Lambdas, so nothing here counts them: the scheduled
 *    sweep (EventBridge Scheduler -> runScheduled('resources.idleSweep')) scales an Endpoint down once its CloudWatch
 *    backlog (queued + running async requests) has been zero for scaleDownAfterMin minutes, and the gate counts
 *    Endpoints as in use from their instance counts only.
 * 4. Scaling diagnosis (diagnoseScaling): when an Endpoint does not come up, read Application Auto Scaling activities to tell
 *    insufficient capacity (InsufficientInstanceCapacity -> retry on another Endpoint with the same capability) from quota limits (wait).
 */
import { ApplicationAutoScalingClient, DescribeScalingActivitiesCommand } from '@aws-sdk/client-application-auto-scaling';
import { ListServiceQuotasCommand, ServiceQuotasClient } from '@aws-sdk/client-service-quotas';
import { CloudWatchClient, GetMetricStatisticsCommand } from '@aws-sdk/client-cloudwatch';
import {
  DescribeEndpointCommand,
  DescribeEndpointConfigCommand,
  UpdateEndpointWeightsAndCapacitiesCommand,
} from '@aws-sdk/client-sagemaker';
import {
  INSTANCE_MAP,
  NODE_CAPS,
  entryCaps,
  planRoutes,
  type Capability,
  type EndpointEntry,
  type ModuleKind,
  type NodeRunState,
  type RoutePlan,
  type WorkflowGraph,
} from '@kiloframe/shared';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.ts';
import { scheduler } from './scheduler.ts';
import { MODE } from './mode.ts';
import { json, repo } from './repo/index.ts';
import { endpointsPatch, getSettings, moduleEndpoints, updateSettings } from './settings.ts';
import { awsClientConfig, smClient, variantInstanceType } from './providers/aws.ts';
import { ll, taskLang, type Lang } from './lang.ts';

const MODULES: ModuleKind[] = ['image', 'video', 'music'];

// ---------------- Live Endpoint instance count (20 s cache) ----------------
const capCache = new Map<string, { at: number; current: number; desired: number; status?: string }>();
export async function endpointInstances(name: string, maxAgeMs = 20_000) {
  const hit = capCache.get(name);
  if (hit && Date.now() - hit.at < maxAgeMs) return hit;
  try {
    const d = await smClient().send(new DescribeEndpointCommand({ EndpointName: name }));
    const pv = d.ProductionVariants?.[0];
    const v = { at: Date.now(), current: pv?.CurrentInstanceCount ?? 0, desired: pv?.DesiredInstanceCount ?? 0, status: d.EndpointStatus };
    capCache.set(name, v);
    return v;
  } catch {
    return { at: Date.now(), current: 0, desired: 0, status: 'unknown' };
  }
}
const isActive = (c: { current: number; desired: number }) => c.current > 0 || c.desired > 0;

// ---------------- Routing ----------------
const plans = new Map<string, Promise<RoutePlan>>();
export function routeFor(taskId: string, graph: WorkflowGraph): Promise<RoutePlan> {
  if (!plans.has(taskId))
    plans.set(
      taskId,
      (async () => {
        const s = getSettings();
        const endpoints = Object.fromEntries(MODULES.map((m) => [m, moduleEndpoints(m, s)])) as Record<ModuleKind, EndpointEntry[]>;
        const names = Object.values(endpoints)
          .flat()
          .map((e) => e.endpointName);
        const warm = new Set<string>();
        await Promise.all(names.map(async (n) => isActive(await endpointInstances(n)) && warm.add(n)));
        return planRoutes(graph, endpoints, warm, (t) => INSTANCE_MAP[t]?.pricePerHour ?? 99, taskLang(taskId));
      })(),
    );
  const p = plans.get(taskId)!;
  setTimeout(() => plans.delete(taskId), 6 * 3600_000).unref?.();
  return p;
}
export const forgetRoute = (taskId: string) => plans.delete(taskId);
/** Whether a node needs a cloud Endpoint (decides whether it goes through routing / the resource gate). */
export const needsEndpoint = (nodeType: string) => !!NODE_CAPS[nodeType];

// ---------------- Instance quotas ----------------
// SageMaker has thousands of quotas and listing them all takes minutes: load in the background and cache in
// data/quota-cache.json (24 h). No limit until loaded (scaling diagnosis is the fallback); never blocks tasks.
const QUOTA_FILE = path.join(DATA_DIR, 'quota-cache.json');
let quotaCache: { at: number; map: Record<string, number> } | null = (() => {
  try {
    return JSON.parse(fs.readFileSync(QUOTA_FILE, 'utf8'));
  } catch {
    return null;
  }
})();
let quotaLoading: Promise<void> | null = null;
function refreshQuotas() {
  quotaLoading ??= (async () => {
    const map: Record<string, number> = {};
    try {
      const sq = new ServiceQuotasClient(awsClientConfig());
      let token: string | undefined;
      do {
        const r = await sq.send(new ListServiceQuotasCommand({ ServiceCode: 'sagemaker', NextToken: token, MaxResults: 100 }));
        for (const q of r.Quotas ?? []) {
          const m = q.QuotaName?.match(/^(ml\.[\w.-]+) for endpoint usage$/);
          if (m && typeof q.Value === 'number') map[m[1]] = q.Value;
        }
        token = r.NextToken;
      } while (token);
      quotaCache = { at: Date.now(), map };
      fs.writeFileSync(QUOTA_FILE, JSON.stringify(quotaCache));
    } catch {
      /* no servicequotas permission: no limit, scaling diagnosis is the fallback */
    } finally {
      quotaLoading = null;
    }
  })();
  return quotaLoading;
}
/** Endpoint quota per instance type: settings override first, then the Service Quotas cache; unlimited when unknown. */
export async function instanceQuota(instanceType: string): Promise<number> {
  const override = getSettings().aws.instanceQuotas?.[instanceType];
  if (override && override > 0) return override;
  if (!quotaCache || Date.now() - quotaCache.at > 24 * 3600_000) void refreshQuotas();
  return quotaCache?.map[instanceType] ?? Infinity;
}

// ---------------- Resource gate ----------------
/** Endpoints Studio currently occupies (tasks running / queued) -> occupancy count. */
const occupied = new Map<string, number>();
const waiters: (() => void)[] = [];
const wake = () => waiters.splice(0).forEach((w) => w());

interface Target {
  module: ModuleKind;
  endpointName: string;
  instanceType: string;
}
function entryOf(endpointName: string): Target | null {
  const s = getSettings();
  for (const m of MODULES) {
    const e = moduleEndpoints(m, s).find((x) => x.endpointName === endpointName);
    if (e) return { module: m, endpointName, instanceType: e.instanceType };
  }
  return null;
}

/** null = may start; otherwise the reason to wait. */
async function blockedReason(t: Target, lang: Lang = 'en'): Promise<string | null> {
  if ((occupied.get(t.endpointName) ?? 0) > 0) return null; // already in use: just queue on the same instance
  if (isActive(await endpointInstances(t.endpointName, 10_000))) return null; // already running: no new machine needed
  const s = getSettings();
  const activeNames = new Set<string>();
  const all = MODULES.flatMap((m) => moduleEndpoints(m, s).map((e) => ({ ...e, module: m })));
  await Promise.all(
    all.map(async (e) => {
      if ((occupied.get(e.endpointName) ?? 0) > 0 || isActive(await endpointInstances(e.endpointName))) activeNames.add(e.endpointName);
    }),
  );
  const maxParallel = Math.max(1, s.modules[t.module].maxParallel ?? 1);
  const moduleActive = all.filter((e) => e.module === t.module && activeNames.has(e.endpointName)).length;
  if (moduleActive >= maxParallel)
    return ll(
      lang,
      `${t.module} 模块已开启 ${moduleActive} 台实例，达到最大并行度 ${maxParallel}`,
      `The ${t.module} module has ${moduleActive} instance(s) running, reaching its max parallelism of ${maxParallel}`,
    );
  const quota = await instanceQuota(t.instanceType);
  const typeActive = all.filter((e) => e.instanceType === t.instanceType && activeNames.has(e.endpointName)).length;
  if (typeActive >= quota)
    return ll(
      lang,
      `${t.instanceType} 已有 ${typeActive} 台在运行，达到账号配额 ${quota}`,
      `${t.instanceType} already has ${typeActive} instance(s) running, reaching the account quota of ${quota}`,
    );
  return null;
}

/**
 * Occupy an Endpoint: when a new machine is needed but parallelism / quota is exceeded, wait in the queue
 * (re-checked every 20 s or when resources are released).
 * Returns a release function; onWait shows the "waiting for resources" reason on the node.
 * lang: language of the reason / scale-down texts (the task owner's language; English by default).
 */
export async function acquireEndpoint(
  endpointName: string,
  signal: AbortSignal,
  onWait?: (reason: string) => void,
  onScaledDown?: (message: string) => void,
  lang: Lang = 'en',
) {
  cancelScaleDown(endpointName);
  const t = entryOf(endpointName);
  if (t) {
    let reason = await blockedReason(t, lang);
    while (reason) {
      onWait?.(reason);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(done, 20_000);
        function done() {
          clearTimeout(timer);
          signal.removeEventListener('abort', ab);
          const i = waiters.indexOf(done);
          if (i >= 0) waiters.splice(i, 1);
          resolve();
        }
        function ab() {
          done();
          reject(new Error('cancelled'));
        }
        waiters.push(done);
        signal.addEventListener('abort', ab, { once: true });
      });
      reason = await blockedReason(t, lang);
    }
  }
  cancelScaleDown(endpointName);
  idleSince.delete(endpointName);
  occupied.set(endpointName, (occupied.get(endpointName) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const n = (occupied.get(endpointName) ?? 1) - 1;
    if (n > 0) occupied.set(endpointName, n);
    else {
      occupied.delete(endpointName);
      if (t) scheduleScaleDown(t, onScaledDown, 5, lang);
    }
    capCache.delete(endpointName);
    wake();
  };
}

// ---------------- Proactive scale-down ----------------
const downTimers = new Map<string, NodeJS.Timeout>();
function cancelScaleDown(name: string) {
  clearTimeout(downTimers.get(name));
  downTimers.delete(name);
}
/** Max async backlog (queued + in flight) of the Endpoint over the last 5 minutes; null when unavailable. */
async function recentBacklog(name: string, since = Date.now() - 5 * 60_000): Promise<number | null> {
  try {
    const r = await new CloudWatchClient(awsClientConfig()).send(
      new GetMetricStatisticsCommand({
        Namespace: 'AWS/SageMaker',
        MetricName: 'ApproximateBacklogSize',
        Dimensions: [{ Name: 'EndpointName', Value: name }],
        StartTime: new Date(Math.min(since, Date.now() - 5 * 60_000)),
        EndTime: new Date(),
        Period: 60,
        Statistics: ['Maximum'],
      }),
    );
    // Only minutes that started after the Endpoint went idle: the minute the last job ran in still shows it
    const pts = (r.Datapoints ?? []).filter((p) => +p.Timestamp! >= since);
    // Cloud: the metric arrives minutes late, so a short window often has no point yet; none is "unknown", not "zero"
    // (the scheduled sweep scaled Endpoints with queued jobs to 0 on an empty window)
    if (MODE === 'cloud' && !pts.length) return null;
    return pts.reduce((m, p) => Math.max(m, p.Maximum ?? 0), 0);
  } catch {
    return null;
  }
}
const idleSince = new Map<string, number>();
export function scheduleScaleDown(t: Target, onDone?: (message: string) => void, retries = 5, lang: Lang = 'en') {
  // Cloud: a timer would die with the step Lambda; the scheduled sweep decides from the backlog
  if (MODE === 'cloud') return;
  const min = getSettings().modules[t.module].scaleDownAfterMin ?? 1;
  if (!idleSince.has(t.endpointName)) idleSince.set(t.endpointName, Date.now());
  if (!(min > 0)) return;
  cancelScaleDown(t.endpointName);
  const timer = setTimeout(async () => {
    downTimers.delete(t.endpointName);
    if ((occupied.get(t.endpointName) ?? 0) > 0) return; // in use again
    const msg = await scaleToZero(t.endpointName, lang, idleSince.get(t.endpointName));
    if (msg === 'retry' && retries > 0) scheduleScaleDown(t, onDone, retries - 1, lang);
    else if (msg && msg !== 'retry') onDone?.(msg);
  }, min * 60_000);
  timer.unref?.();
  downTimers.set(t.endpointName, timer);
}
/**
 * Every 30 s: an Endpoint that is up, not used by any Studio task and has no scale-down pending gets one (it came up
 * outside a task, or Studio restarted while it was running). Same idle time and backlog check as after a task.
 */
let sweeping = false;
export function startIdleSweep(log: (message: string) => void, deploying: (m: ModuleKind) => unknown = () => false) {
  if (sweeping) return;
  const run = async () => {
    await backfillInstanceTypes().catch((e) => log(`instance type backfill: ${(e as Error).message}`));
    const s = getSettings();
    let busy: Promise<Set<string>> | undefined;
    const waiting = () => (busy ??= endpointsWithWaitingJobs());
    for (const m of MODULES) {
      // a deploy / adopt of this module is in progress: leave its Endpoints alone
      if (!((s.modules[m].scaleDownAfterMin ?? 1) > 0) || deploying(m)) continue;
      const min = s.modules[m].scaleDownAfterMin ?? 1;
      for (const e of moduleEndpoints(m, s)) {
        const name = e.endpointName;
        if (MODE === 'cloud') {
          // Idle = no backlog over the last scaleDownAfterMin minutes (scaleToZero reads it), whoever submitted, and
          // no studio job still waiting on it (the backlog metric lags: a job just submitted is not in it yet)
          if (!name || (await waiting()).has(name)) continue;
          const msg = await scaleToZero(name, 'en', Date.now() - min * 60_000);
          if (msg && msg !== 'retry') log(msg);
          continue;
        }
        if (!name || (occupied.get(name) ?? 0) > 0 || downTimers.has(name)) continue;
        const c = await endpointInstances(name, 25_000);
        if (!isActive(c) || c.status !== 'InService') {
          idleSince.delete(name);
          continue;
        }
        const t = entryOf(name);
        if (t) scheduleScaleDown(t, log);
      }
    }
  };
  sweeping = true;
  scheduler.register('resources.idleSweep', 30_000, run);
  if (MODE !== 'cloud') void run().catch(() => {});
}

/**
 * Endpoint entries stored without an instance type (adopted before instance pools were read: their config has
 * InstancePools and no InstanceType) price at $0, so estimates say "free" and no cost is recorded. Read the type from
 * the Endpoint config once and store it. Costs no SageMaker call when every entry has its type.
 */
const backfillTried = new Set<string>();
export async function backfillInstanceTypes() {
  const s = getSettings();
  const found = new Map<string, string>();
  for (const m of MODULES)
    for (const e of moduleEndpoints(m, s)) {
      const name = e.endpointName;
      if (!name || e.instanceType || backfillTried.has(name)) continue;
      backfillTried.add(name);
      const d = await smClient().send(new DescribeEndpointCommand({ EndpointName: name }));
      const c = await smClient().send(new DescribeEndpointConfigCommand({ EndpointConfigName: d.EndpointConfigName }));
      const type = variantInstanceType(c.ProductionVariants?.[0]);
      if (type) found.set(name, type);
    }
  if (!found.size) return;
  const cur = getSettings();
  const modules = { ...cur.modules };
  for (const m of MODULES) {
    const list = moduleEndpoints(m, cur);
    if (!list.some((e) => found.has(e.endpointName))) continue;
    modules[m] = endpointsPatch(
      m,
      list.map((e) => (found.has(e.endpointName) && !e.instanceType ? { ...e, instanceType: found.get(e.endpointName)! } : e)),
      cur,
    ) as any;
  }
  await updateSettings({ modules } as any);
}

/**
 * Cloud: Endpoints a studio job is still waiting on, from the task tokens of submitted inferences (repo.taskCallbacks)
 * and the route stored on each node. On a read error every Endpoint counts as busy: then nothing is scaled down.
 */
export async function endpointsWithWaitingJobs(): Promise<Set<string>> {
  const busy = new Set<string>();
  try {
    const at = Date.now();
    const tokens = await repo.taskCallbacks.listCreatedBefore(at + 1, at, 1000);
    const tasks = new Map<string, Record<string, NodeRunState>>();
    for (const cb of tokens) {
      if (!tasks.has(cb.task_id)) tasks.set(cb.task_id, json((await repo.tasks.get(cb.task_id))?.node_states_json, {}));
      const st = tasks.get(cb.task_id)![cb.node_id];
      if (st?.status === 'running' && st.route?.endpointName) busy.add(st.route.endpointName);
    }
  } catch (e) {
    console.error(`[resources] waiting jobs unknown, no scale-down this round: ${(e as Error).message}`);
    for (const m of MODULES) for (const e of moduleEndpoints(m)) busy.add(e.endpointName);
  }
  return busy;
}

/** Returns a message; 'retry' = cannot scale down yet (backlog / Endpoint updating), try later; null = nothing to do. */
export async function scaleToZero(name: string, lang: Lang = 'en', since?: number): Promise<string | 'retry' | null> {
  try {
    const d = await smClient().send(new DescribeEndpointCommand({ EndpointName: name }));
    const pv = d.ProductionVariants?.[0];
    if (!pv?.VariantName || ((pv.DesiredInstanceCount ?? 0) === 0 && (pv.CurrentInstanceCount ?? 0) === 0)) return null;
    if (d.EndpointStatus !== 'InService') return 'retry';
    const backlog = await recentBacklog(name, since);
    if (backlog === null) return null; // backlog unknown: don't risk it, leave it to AWS autoscaling
    if (backlog > 0) return 'retry';
    if ((occupied.get(name) ?? 0) > 0) return null;
    await smClient().send(
      new UpdateEndpointWeightsAndCapacitiesCommand({
        EndpointName: name,
        DesiredWeightsAndCapacities: [{ VariantName: pv.VariantName, DesiredInstanceCount: 0 }],
      }),
    );
    capCache.delete(name);
    idleSince.delete(name);
    return ll(lang, `${name} 空闲，已主动缩容到 0 台实例`, `${name} is idle; scaled down to 0 instances`);
  } catch (e) {
    return ll(
      lang,
      `${name} 主动缩容失败（将由 AWS 自动缩容）：${(e as Error).message}`,
      `${name} scale-down failed (AWS autoscaling will handle it): ${(e as Error).message}`,
    );
  }
}

// ---------------- Scaling diagnosis ----------------
export type ScalingProblem = { kind: 'capacity' | 'quota' | 'other'; message: string } | null;
/** Read the Endpoint's latest scaling activity: on failure return the cause (capacity / quota / other). */
export async function diagnoseScaling(endpointName: string): Promise<ScalingProblem> {
  try {
    const aas = new ApplicationAutoScalingClient(awsClientConfig());
    const r = await aas.send(
      new DescribeScalingActivitiesCommand({
        ServiceNamespace: 'sagemaker',
        ResourceId: `endpoint/${endpointName}/variant/AllTraffic`,
        ScalableDimension: 'sagemaker:variant:DesiredInstanceCount',
        MaxResults: 5,
      }),
    );
    const a = r.ScalingActivities?.[0];
    if (!a || !['Failed', 'Unfulfilled'].includes(a.StatusCode ?? '')) return null;
    const msg = `${a.StatusMessage ?? ''} ${a.Details ?? ''}`;
    if (/InsufficientInstanceCapacity|insufficient capacity/i.test(msg)) return { kind: 'capacity', message: msg.trim() };
    if (/ResourceLimitExceeded|quota|limit/i.test(msg)) return { kind: 'quota', message: msg.trim() };
    return { kind: 'other', message: msg.trim() };
  } catch {
    return null;
  }
}

/** Fallback Endpoint on insufficient capacity: same module, same capability, different instance type, not the current one. */
export function alternativeEndpoint(module: ModuleKind, cap: Capability, current: string): EndpointEntry | null {
  const list = moduleEndpoints(module);
  const cur = list.find((e) => e.endpointName === current);
  return list.find((e) => e.endpointName !== current && e.instanceType !== cur?.instanceType && entryCaps(e).includes(cap)) ?? null;
}
