// Performance of runs and projects: where the time went (by stage, on the wall clock), which platforms and models were
// called (with their time and cost), and what the agent spent its turns on. Everything is derived from what a run
// already keeps: node start / finish, the route (endpoint) and cost of cloud nodes, the cloud wait / run of async
// results, the agent's chat (request time, tool calls with their start / end).
import { NODE_TYPE_MAP, type NodeRunState, type WorkflowGraph } from '@kiloframe/shared';
import { all, get, json } from './db.ts';
import { getSettings, moduleEndpoints } from './settings.ts';

/** Stages a run's time is split into (fixed order: the chart colours follow it) */
export const PERF_STAGES = ['plan', 'wait', 'generate', 'render', 'voice', 'music', 'compose', 'other'] as const;
export type PerfStage = (typeof PERF_STAGES)[number];

interface TaskRow {
  id: string;
  project_id: string;
  workflow_id: string | null;
  chat_id: string | null;
  title: string;
  label?: string | null;
  status: string;
  graph_json: string;
  node_states_json: string;
  provider: string | null;
  cost_usd: number;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
}

export interface PerfNode {
  id: string;
  type: string;
  title: string;
  stage: PerfStage;
  platform: string;
  model: string;
  status: string;
  startedAt: number | null;
  finishedAt: number | null;
  ms: number;
  waitMs: number;
  costUsd: number;
  reused: boolean;
}
export interface PerfCall {
  platform: string;
  model: string;
  stage: PerfStage;
  calls: number;
  ms: number;
  costUsd: number;
}
export interface PerfTool {
  title: string;
  calls: number;
  ms: number;
}

const STAGE_OF = (type: string): PerfStage | null =>
  type.startsWith('input.') || type.startsWith('output.') || type === 'flow.review'
    ? null
    : type === 'motion.scene'
      ? 'render'
      : type.startsWith('edit.')
        ? 'compose'
        : /^audio\.(tts|polly)$/.test(type)
          ? 'voice'
          : type.startsWith('music.')
            ? 'music'
            : /^(image|video)\./.test(type) || type.startsWith('model3d')
              ? 'generate'
              : 'other';

/** Assets made by a run, grouped by node (their meta says the cloud wait / run, an external vendor, a catalog cost) */
function assetsByNode(taskId: string) {
  const m = new Map<string, Record<string, any>[]>();
  for (const a of all<{ node_id: string | null; meta_json: string }>('SELECT node_id, meta_json FROM assets WHERE task_id = ?', taskId)) {
    if (!a.node_id) continue;
    m.set(a.node_id, [...(m.get(a.node_id) ?? []), json<Record<string, any>>(a.meta_json, {})]);
  }
  return m;
}

/** Platform and model a node ran on, in words a person reads */
function platformOf(
  type: string,
  params: Record<string, unknown>,
  st: NodeRunState,
  metas: Record<string, any>[],
  providers: Record<string, string>,
) {
  const meta = metas[0] ?? {};
  if (type === 'motion.scene') return { platform: '本机 · 代码动画', model: String(params.engine ?? 'remotion') };
  if (type.startsWith('edit.')) return { platform: '本机 · ffmpeg', model: NODE_TYPE_MAP[type]?.title?.zh ?? type };
  if (type === 'music.procedural')
    return { platform: '本机 · muser', model: params.arrangement ? 'Agent 编曲' : String(params.mood ?? '') };
  if (type === 'audio.polly') return { platform: 'Amazon Polly', model: `${params.voice ?? ''} · ${params.engine ?? 'neural'}` };
  if (meta.vendor || meta.source) return { platform: String(meta.vendor ?? 'external'), model: String(meta.model ?? meta.source ?? '') };
  const mod = NODE_TYPE_MAP[type]?.module;
  const provider = (mod && providers[mod]) || '';
  if (provider === 'mock') return { platform: '演示（mock）', model: type };
  if (st.route?.endpointName) {
    // The deployment behind the endpoint: its model profile and instance (an endpoint deleted since keeps its name)
    const e = moduleEndpoints(st.route.module).find((x) => x.endpointName === st.route!.endpointName);
    return { platform: 'SageMaker', model: e ? `${e.profile} · ${e.instanceType}` : st.route.endpointName };
  }
  if (provider) return { platform: provider === 'sagemaker' ? 'SageMaker' : provider, model: String(params.model_id ?? type) };
  return { platform: '本机', model: NODE_TYPE_MAP[type]?.title?.zh ?? type };
}

/**
 * Wall-clock split: between any two moments the stages running then share the time equally, so stages that overlap do
 * not count twice and the parts add up to the time anything was running. Time with nothing running is `idle`.
 */
function splitWall(spans: { from: number; to: number; stage: PerfStage }[], start: number, end: number) {
  const out: Record<string, number> = {};
  const pts = [...new Set([start, end, ...spans.flatMap((s) => [s.from, s.to])])]
    .filter((x) => x >= start && x <= end)
    .sort((a, b) => a - b);
  let idle = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const on = spans.filter((s) => s.from <= a && s.to >= b && s.to > s.from);
    if (!on.length) {
      idle += b - a;
      continue;
    }
    for (const s of on) out[s.stage] = (out[s.stage] ?? 0) + (b - a) / on.length;
  }
  return { stages: out as Partial<Record<PerfStage, number>>, idle };
}

const agentName = (chatId: string | null) => {
  if (!chatId) return '';
  const c = get<{ agent_id: string | null }>('SELECT agent_id FROM chats WHERE id = ?', chatId);
  const s = getSettings();
  return (s.agents.find((a) => a.id === (c?.agent_id || s.defaultAgentId)) ?? s.agents[0])?.name ?? 'Agent';
};

/** One run: its nodes on a timeline, the stage split, platforms / models, the agent's turns and tools */
export function taskPerf(t: TaskRow) {
  const graph = json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] });
  const states = json<Record<string, NodeRunState>>(t.node_states_json, {});
  const providers = json<Record<string, string>>(t.provider, {});
  const metas = assetsByNode(t.id);
  // The request that led to this run (the agent planned and wrote between it and the run's creation)
  const ask = t.chat_id
    ? get<{ created_at: number }>(
        "SELECT created_at FROM chat_messages WHERE chat_id = ? AND role = 'user' AND created_at <= ? ORDER BY created_at DESC LIMIT 1",
        t.chat_id,
        t.created_at,
      )
    : undefined;
  const requestedAt = ask && t.created_at - ask.created_at < 6 * 3600_000 ? ask.created_at : null;
  const start = requestedAt ?? t.created_at;
  const end = t.finished_at ?? Date.now();
  const nodes: PerfNode[] = [];
  const spans: { from: number; to: number; stage: PerfStage }[] = [];
  if (requestedAt) spans.push({ from: requestedAt, to: t.created_at, stage: 'plan' });
  for (const n of graph.nodes) {
    const stage = STAGE_OF(n.type);
    if (!stage) continue;
    const st = states[n.id] ?? ({ status: 'pending' } as NodeRunState);
    const m = metas.get(n.id) ?? [];
    const own = m.length > 0 || !!st.startedAt;
    const ms = st.startedAt ? (st.finishedAt ?? end) - st.startedAt : 0;
    const cloud = m.find((x) => x.cloud)?.cloud as { waitSeconds?: number; runSeconds?: number } | undefined;
    const waitMs = Math.min(ms, Math.round((cloud?.waitSeconds ?? 0) * 1000));
    const costUsd = (st.costUsd ?? 0) + m.reduce((s, x) => s + (Number(x.costUsd) || 0), 0);
    const { platform, model } = platformOf(n.type, (n.data?.params ?? {}) as Record<string, unknown>, st, m, providers);
    nodes.push({
      id: n.id,
      type: n.type,
      title: String(n.data?.label || NODE_TYPE_MAP[n.type]?.title?.zh || n.type),
      stage,
      platform,
      model,
      status: st.status,
      startedAt: st.startedAt ?? null,
      finishedAt: st.finishedAt ?? null,
      ms,
      waitMs,
      costUsd,
      // Succeeded without running here: its result came from an earlier run
      reused: st.status === 'succeeded' && !own,
    });
    if (st.startedAt) {
      const to = st.finishedAt ?? end;
      if (waitMs) spans.push({ from: st.startedAt, to: st.startedAt + waitMs, stage: 'wait' });
      spans.push({ from: st.startedAt + waitMs, to, stage });
    }
  }
  const { stages, idle } = splitWall(spans, start, end);
  // Platforms and models: calls, time (node time, not wall), cost
  const calls = new Map<string, PerfCall>();
  const agent = agentName(t.chat_id);
  if (requestedAt)
    calls.set(`agent`, { platform: 'Agent', model: agent, stage: 'plan', calls: 1, ms: t.created_at - requestedAt, costUsd: 0 });
  for (const n of nodes) {
    if (n.reused || !n.startedAt) continue;
    const k = `${n.platform}|${n.model}`;
    const c = calls.get(k) ?? { platform: n.platform, model: n.model, stage: n.stage, calls: 0, ms: 0, costUsd: 0 };
    c.calls++;
    c.ms += n.ms;
    c.costUsd += n.costUsd;
    calls.set(k, c);
  }
  return {
    id: t.id,
    title: t.label || t.title,
    workflowId: t.workflow_id,
    status: t.status,
    createdAt: t.created_at,
    requestedAt,
    wallMs: end - start,
    runMs: t.started_at ? end - t.started_at : 0,
    agentMs: requestedAt ? t.created_at - requestedAt : 0,
    idleMs: idle,
    costUsd: t.cost_usd,
    stages,
    nodes: nodes.sort((a, b) => (a.startedAt ?? Infinity) - (b.startedAt ?? Infinity)),
    calls: [...calls.values()].sort((a, b) => b.ms - a.ms),
    tools: toolsOf(t.chat_id, start, t.created_at),
  };
}

/** The agent's tool calls in a window of its chat: per tool, how many and how long (calls recorded with times only) */
function toolsOf(chatId: string | null, from: number, to: number): PerfTool[] {
  if (!chatId) return [];
  const m = new Map<string, PerfTool>();
  for (const row of all<{ meta_json: string }>(
    "SELECT meta_json FROM chat_messages WHERE chat_id = ? AND role = 'assistant' AND created_at >= ? AND created_at <= ?",
    chatId,
    from,
    to + 60_000,
  ))
    for (const x of json<{ tools?: { title?: string; startedAt?: number; endedAt?: number }[] }>(row.meta_json, {}).tools ?? []) {
      const title = String(x.title ?? 'tool').replace(/^mcp__kiloframe__/, '');
      const e = m.get(title) ?? { title, calls: 0, ms: 0 };
      e.calls++;
      if (x.startedAt && x.endedAt) e.ms += x.endedAt - x.startedAt;
      m.set(title, e);
    }
  return [...m.values()].sort((a, b) => b.ms - a.ms || b.calls - a.calls);
}

const dayOf = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A project over the last `days` days: headline numbers, per day, the stage split, platforms / models, slow runs, tools */
export function projectPerf(projectId: string, days: number) {
  const since = Date.now() - days * 86400_000;
  const rows = all<TaskRow>(
    "SELECT * FROM tasks WHERE project_id = ? AND created_at >= ? AND status IN ('succeeded', 'failed', 'cancelled') ORDER BY created_at DESC LIMIT 400",
    projectId,
    since,
  );
  const runs = rows.map(taskPerf);
  const ok = runs.filter((r) => r.status === 'succeeded');
  const walls = ok.map((r) => r.wallMs).sort((a, b) => a - b);
  const stages: Partial<Record<PerfStage, number>> = {};
  const calls = new Map<string, PerfCall>();
  const tools = new Map<string, PerfTool>();
  const daily = new Map<string, { day: string; runs: number; failed: number; wallMs: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const day = dayOf(Date.now() - i * 86400_000);
    daily.set(day, { day, runs: 0, failed: 0, wallMs: 0 });
  }
  let cloudWaitMs = 0;
  for (const r of runs) {
    for (const [k, v] of Object.entries(r.stages)) stages[k as PerfStage] = (stages[k as PerfStage] ?? 0) + (v ?? 0);
    for (const c of r.calls) {
      const k = `${c.platform}|${c.model}`;
      const e = calls.get(k) ?? { ...c, calls: 0, ms: 0, costUsd: 0 };
      e.calls += c.calls;
      e.ms += c.ms;
      e.costUsd += c.costUsd;
      calls.set(k, e);
    }
    for (const x of r.tools) {
      const e = tools.get(x.title) ?? { title: x.title, calls: 0, ms: 0 };
      e.calls += x.calls;
      e.ms += x.ms;
      tools.set(x.title, e);
    }
    cloudWaitMs += r.nodes.reduce((s, n) => s + n.waitMs, 0);
    const d = daily.get(dayOf(r.createdAt));
    if (d) {
      d.runs++;
      if (r.status !== 'succeeded') d.failed++;
      else d.wallMs += r.wallMs;
    }
  }
  return {
    days,
    truncated: rows.length >= 400,
    kpi: {
      runs: runs.length,
      succeeded: ok.length,
      failed: runs.length - ok.length,
      works: new Set(runs.map((r) => r.workflowId ?? r.id)).size,
      avgWallMs: walls.length ? walls.reduce((a, b) => a + b, 0) / walls.length : null,
      medianWallMs: walls.length ? walls[Math.floor(walls.length / 2)] : null,
      costUsd: runs.reduce((s, r) => s + r.costUsd, 0),
      cloudWaitMs,
    },
    daily: [...daily.values()].map((d) => ({ ...d, avgWallMs: d.runs - d.failed > 0 ? d.wallMs / (d.runs - d.failed) : null })),
    stages,
    calls: [...calls.values()].sort((a, b) => b.ms - a.ms),
    tools: [...tools.values()].sort((a, b) => b.ms - a.ms || b.calls - a.calls).slice(0, 20),
    slow: [...ok]
      .sort((a, b) => b.wallMs - a.wallMs)
      .slice(0, 15)
      .map((r) => ({
        id: r.id,
        title: r.title,
        workflowId: r.workflowId,
        createdAt: r.createdAt,
        wallMs: r.wallMs,
        costUsd: r.costUsd,
        stages: r.stages,
      })),
  };
}
