// Reuse across runs of a workflow: a cloud generation node (voice-over, AI shot, song, image…) whose type, settings and
// everything upstream of it are the same as in an earlier run of the same workflow keeps that run's result instead of
// paying for it again. Only paid cloud steps are reused; local steps (inputs, captions, code animation, composing) run
// again as before (they are free, and code animation has its own render cache).
import crypto from 'node:crypto';
import { NODE_CAPS, type NodeRunState, type WorkflowGraph } from '@kiloframe/shared';
import { all, get, json } from './db.ts';

/** Node types whose result is reused when nothing about them changed */
export const reusableType = (type: string) => !!NODE_CAPS[type] || type.startsWith('saas.');

/** JSON with sorted keys (so the same settings give the same text whatever order they were written in) */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return JSON.stringify(v ?? null);
}

/**
 * A fingerprint per node: its type and settings, plus the fingerprints of every node it depends on — wired inputs
 * (with the handles) and nodes its text refers to as @{id}. Two runs give a node the same fingerprint only when it
 * would be asked for exactly the same thing.
 */
export function fingerprints(graph: WorkflowGraph): Map<string, string> {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const out = new Map<string, string>();
  const visiting = new Set<string>();
  const fp = (id: string): string => {
    const known = out.get(id);
    if (known) return known;
    const n = byId.get(id);
    if (!n) return 'missing';
    if (visiting.has(id)) return 'cycle';
    visiting.add(id);
    const params = (n.data?.params ?? {}) as Record<string, unknown>;
    const wired = graph.edges
      .filter((e) => e.target === id)
      .map((e) => `${e.targetHandle}<${e.sourceHandle}:${fp(e.source)}`)
      .sort();
    const refs = [...new Set([...stable(params).matchAll(/@\{([\w-]+)\}/g)].map((m) => m[1]))]
      .filter((r) => byId.has(r))
      .sort()
      .map((r) => `${r}:${fp(r)}`);
    const h = crypto
      .createHash('sha256')
      .update(stable({ type: n.type, params, wired, refs }))
      .digest('hex')
      .slice(0, 32);
    visiting.delete(id);
    out.set(id, h);
    return h;
  };
  for (const n of graph.nodes) fp(n.id);
  return out;
}

/** Asset ids a node's outputs point at (all must still exist for the result to be reused) */
function assetIds(v: unknown, acc: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => assetIds(x, acc));
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.assetId === 'string') acc.push(o.assetId);
    Object.values(o).forEach((x) => assetIds(x, acc));
  }
  return acc;
}

export interface Reused {
  /** Node states to start the new run with: reused nodes already succeeded */
  states: Record<string, NodeRunState>;
  /** nodeId -> the run its result comes from */
  from: Record<string, string>;
}

/**
 * Results the new run of `workflowId` can keep from its earlier runs (newest first; a failed run's finished steps count
 * too). `regenerate` lists nodes to make again even when unchanged (a re-roll of one shot).
 */
export function reusable(projectId: string, workflowId: string, graph: WorkflowGraph, regenerate: string[] = []): Reused {
  const now = fingerprints(graph);
  const want = new Map(
    graph.nodes.filter((n) => reusableType(n.type) && !regenerate.includes(n.id)).map((n) => [n.id, now.get(n.id)!] as const),
  );
  const states: Record<string, NodeRunState> = {};
  const from: Record<string, string> = {};
  if (!want.size) return { states, from };
  const runs = all<{ id: string; graph_json: string; node_states_json: string }>(
    'SELECT id, graph_json, node_states_json FROM tasks WHERE project_id = ? AND workflow_id = ? ORDER BY created_at DESC LIMIT 30',
    projectId,
    workflowId,
  );
  for (const r of runs) {
    const old = json<WorkflowGraph>(r.graph_json, { nodes: [], edges: [] });
    const oldFp = fingerprints(old);
    const oldStates = json<Record<string, NodeRunState>>(r.node_states_json, {});
    // Any node of the old run with the same fingerprint will do (ids may have changed between versions)
    const byFp = new Map<string, NodeRunState>();
    for (const n of old.nodes) {
      const st = oldStates[n.id];
      if (st?.status === 'succeeded' && st.outputs && !byFp.has(oldFp.get(n.id)!)) byFp.set(oldFp.get(n.id)!, st);
    }
    for (const [id, f] of want) {
      if (states[id]) continue;
      const st = byFp.get(f);
      if (!st) continue;
      const ids = assetIds(st.outputs);
      if (!ids.length || ids.some((a) => !get('SELECT 1 FROM assets WHERE id = ?', a))) continue;
      states[id] = { status: 'succeeded', progress: 1, outputs: st.outputs, reusedFrom: r.id };
      from[id] = r.id;
    }
    if (Object.keys(states).length === want.size) break;
  }
  return { states, from };
}
