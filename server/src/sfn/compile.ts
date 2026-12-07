// A task's workflow graph -> the input of one Step Functions execution (./definition.ts).
import { dependencyEdges, type NodeRunState, type WorkflowGraph } from '@kiloframe/shared';
import type { ExecutionInput } from './definition.ts';

/**
 * Node ids in topological layers: a node is in the layer after the last of its dependencies (edges and @{ref}s), so
 * the nodes of one layer can run in parallel. Within a layer, graph order. Null when the graph has a cycle.
 */
export function topoLayers(graph: WorkflowGraph): string[][] | null {
  const ids = graph.nodes.map((n) => n.id);
  const deps = dependencyEdges(graph).filter((e) => ids.includes(e.source) && ids.includes(e.target));
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const depthOf = (id: string): number | null => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return null;
    visiting.add(id);
    let d = 0;
    for (const e of deps)
      if (e.target === id) {
        const s = depthOf(e.source);
        if (s === null) return null;
        d = Math.max(d, s + 1);
      }
    visiting.delete(id);
    depth.set(id, d);
    return d;
  };
  const layers: string[][] = [];
  for (const id of ids) {
    const d = depthOf(id);
    if (d === null) return null;
    (layers[d] ??= []).push(id);
  }
  return layers;
}

/** The execution input of a run: every node that has not succeeded yet (a retry keeps the ones that did) */
export function compileExecution(taskId: string, graph: WorkflowGraph, states: Record<string, NodeRunState>): ExecutionInput {
  const layers = topoLayers(graph);
  if (!layers) throw new Error('the workflow graph has a cycle');
  return {
    taskId,
    layers: layers.map((l) => l.filter((id) => states[id]?.status !== 'succeeded')).filter((l) => l.length),
  };
}
