import { uiLang } from '../../lib/i18n';
import type { Edge } from '@xyflow/react';
import {
  NODE_TYPE_MAP,
  GENERIC_MAP,
  defaultParams,
  dependencyEdges,
  genericOf,
  portsCompatible,
  type GenericKind,
  type PortType,
} from '@kiloframe/shared';
import { fromFlow, newNodeId, styledEdge, sourcePortType, type StudioFlowNode } from '../flow/graph';

/** Canvas graph: nodes + edges (pure functions that return a new graph) */
export interface FlowGraph {
  nodes: StudioFlowNode[];
  edges: Edge[];
}

export const edgeId = (s: string, sh: string, t: string, th: string) => `${s}.${sh}-${t}.${th}`;
const ctxOf = (nodes: StudioFlowNode[]) => ({ nodes: nodes.map((n) => ({ id: n.id, data: n.data })) });

/** Params starting with _ are canvas-internal (e.g. grouping), not part of any node spec; kept when the type changes */
const uiParams = (p: Record<string, unknown>) => Object.fromEntries(Object.entries(p).filter(([k]) => k.startsWith('_')));

/** Create a node (default params + overrides) and select it */
export function makeNode(
  type: string,
  existing: { id: string }[],
  position: { x: number; y: number },
  params?: Record<string, unknown>,
  label?: string,
): StudioFlowNode {
  return {
    id: newNodeId(type, existing),
    type: 'studio',
    position,
    selected: true,
    data: { type, params: { ...defaultParams(type, uiLang()), ...(params ?? {}) }, ...(label ? { label } : {}), fresh: true },
  };
}

/** Add a node (deselecting all others) */
export function addNodeTo(g: FlowGraph, node: StudioFlowNode): FlowGraph {
  return { nodes: [...g.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), node], edges: g.edges };
}

/** Connect (one edge per input) */
export function connect(g: FlowGraph, s: string, sh: string, t: string, th: string): FlowGraph {
  const rest = g.edges.filter((e) => !(e.target === t && e.targetHandle === th));
  const e = styledEdge({ id: edgeId(s, sh, t, th), source: s, sourceHandle: sh, target: t, targetHandle: th }, ctxOf(g.nodes));
  return { nodes: g.nodes, edges: [...rest, e] };
}

/** Derive a connected downstream node to the right of srcId (staggered downward on repeated derives) */
export function deriveNode(
  g: FlowGraph,
  srcId: string,
  fromPort: string,
  toType: string,
  toPort: string,
  params?: Record<string, unknown>,
  label?: string,
): { graph: FlowGraph; id: string } | null {
  const src = g.nodes.find((n) => n.id === srcId);
  if (!src || !NODE_TYPE_MAP[toType]) return null;
  const siblings = g.edges.filter((e) => e.source === srcId).length;
  const node = makeNode(toType, g.nodes, { x: src.position.x + 340, y: src.position.y + siblings * 200 }, params, label);
  node.data.fresh = false;
  const added = addNodeTo(g, node);
  return { graph: connect(added, srcId, fromPort, node.id, toPort), id: node.id };
}

/** Port type */
const inType = (type: string, port: string | null | undefined) => NODE_TYPE_MAP[type]?.inputs.find((p) => p.id === port)?.type;

/**
 * Switch a generic node's mode: replace the node with another existing type.
 * Params: new type defaults ← same-named old params ← mode params; canvas-internal params (starting with _) are kept.
 * Edges: kept on same-named compatible ports; otherwise moved to the first free compatible port; else removed (returns the count removed).
 */
export function switchNodeType(
  g: FlowGraph,
  nodeId: string,
  newType: string,
  modeParams?: Record<string, unknown>,
): { graph: FlowGraph; dropped: number } {
  const node = g.nodes.find((n) => n.id === nodeId);
  const spec = NODE_TYPE_MAP[newType];
  if (!node || !spec) return { graph: g, dropped: 0 };
  const old = node.data.params;
  const params: Record<string, unknown> = { ...defaultParams(newType, uiLang()) };
  for (const p of spec.params) if (p.id in old && old[p.id] !== undefined) params[p.id] = old[p.id];
  Object.assign(params, uiParams(old), modeParams ?? {});
  const nodes = g.nodes.map((n) =>
    n.id === nodeId ? { ...n, data: { ...n.data, type: newType, params, run: undefined, fresh: false } } : n,
  );
  const byId = new Map(nodes.map((n) => [n.id, n]));
  let dropped = 0;
  const usedIn = new Set<string>();
  const edges: Edge[] = [];
  // Handle incoming edges first, then outgoing ones
  const incoming = g.edges.filter((e) => e.target === nodeId);
  const outgoing = g.edges.filter((e) => e.source === nodeId);
  const others = g.edges.filter((e) => e.target !== nodeId && e.source !== nodeId);
  for (const e of incoming) {
    const st = sourcePortType(byId.get(e.source)?.data.type, e.sourceHandle);
    if (!st) {
      dropped++;
      continue;
    }
    const same = spec.inputs.find((p) => p.id === e.targetHandle && portsCompatible(st, p.type) && !usedIn.has(p.id));
    const alt = same ?? spec.inputs.find((p) => portsCompatible(st, p.type) && !usedIn.has(p.id) && p.type !== 'any');
    if (!alt) {
      dropped++;
      continue;
    }
    usedIn.add(alt.id);
    edges.push({ ...e, id: edgeId(e.source, e.sourceHandle ?? '', nodeId, alt.id), targetHandle: alt.id });
  }
  for (const e of outgoing) {
    const tt = inType(byId.get(e.target)?.data.type ?? '', e.targetHandle);
    if (!tt) {
      dropped++;
      continue;
    }
    const same = spec.outputs.find((p) => p.id === e.sourceHandle && portsCompatible(p.type, tt));
    const alt = same ?? spec.outputs.find((p) => portsCompatible(p.type, tt));
    if (!alt) {
      dropped++;
      continue;
    }
    edges.push({ ...e, id: edgeId(nodeId, alt.id, e.target, e.targetHandle ?? ''), sourceHandle: alt.id });
  }
  const ctx = ctxOf(nodes);
  return { graph: { nodes, edges: [...others, ...edges.map((e) => styledEdge(e, ctx))] }, dropped };
}

/** Duplicate selected nodes and edges: edges among selected nodes are copied between the copies; unselected upstream nodes connect to the copies */
export function duplicateWithEdges(g: FlowGraph, ids: string[]): { graph: FlowGraph; newIds: string[] } {
  const pick = new Set(ids);
  const map = new Map<string, string>();
  const all = [...g.nodes];
  const copies: StudioFlowNode[] = [];
  for (const n of g.nodes) {
    if (!pick.has(n.id)) continue;
    const id = newNodeId(n.data.type, all);
    map.set(n.id, id);
    const copy: StudioFlowNode = {
      ...n,
      id,
      position: { x: n.position.x + 60, y: n.position.y + 60 },
      selected: true,
      data: structuredClone({ ...n.data, run: undefined, fresh: false }),
    };
    all.push(copy);
    copies.push(copy);
  }
  const nodes = [...g.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), ...copies];
  const ctx = ctxOf(nodes);
  const extra: Edge[] = [];
  for (const e of g.edges) {
    const t = map.get(e.target);
    if (!t) continue;
    const s = map.get(e.source) ?? e.source;
    extra.push(
      styledEdge(
        {
          id: edgeId(s, e.sourceHandle ?? '', t, e.targetHandle ?? ''),
          source: s,
          sourceHandle: e.sourceHandle,
          target: t,
          targetHandle: e.targetHandle,
        },
        ctx,
      ),
    );
  }
  return { graph: { nodes, edges: [...g.edges, ...extra] }, newIds: copies.map((c) => c.id) };
}

// ---------------- Groups (stored in members' params._group; the server saves it as-is) ----------------
export interface GroupTag {
  id: string;
  label: string;
}
export const groupOf = (n: StudioFlowNode): GroupTag | undefined => {
  const g = n.data.params._group as GroupTag | undefined;
  return g && typeof g === 'object' && typeof g.id === 'string' ? g : undefined;
};
const withGroup = (n: StudioFlowNode, tag?: GroupTag): StudioFlowNode => {
  const params = { ...n.data.params };
  if (tag) params._group = tag;
  else delete params._group;
  return { ...n, data: { ...n.data, params } };
};

export function groupNodes(g: FlowGraph, ids: string[], label: string): FlowGraph {
  if (ids.length < 1) return g;
  let i = 1;
  const taken = new Set(g.nodes.map((n) => groupOf(n)?.id).filter(Boolean));
  while (taken.has(`g${i}`)) i++;
  const tag = { id: `g${i}`, label };
  const pick = new Set(ids);
  return { ...g, nodes: g.nodes.map((n) => (pick.has(n.id) ? withGroup(n, tag) : n)) };
}
/** Ungroup: dissolve every group containing a selected node */
export function ungroupNodes(g: FlowGraph, ids: string[]): FlowGraph {
  const pick = new Set(ids);
  const groups = new Set(g.nodes.filter((n) => pick.has(n.id)).map((n) => groupOf(n)?.id));
  return { ...g, nodes: g.nodes.map((n) => (groups.has(groupOf(n)?.id) && groupOf(n) ? withGroup(n) : n)) };
}
export function renameGroup(g: FlowGraph, gid: string, label: string): FlowGraph {
  return { ...g, nodes: g.nodes.map((n) => (groupOf(n)?.id === gid ? withGroup(n, { id: gid, label }) : n)) };
}

/** Approximate node card size (for group frames and tidy-up; actual size is measured by React Flow) */
export function nodeBox(n: StudioFlowNode) {
  return { x: n.position.x, y: n.position.y, w: n.measured?.width ?? 260, h: n.measured?.height ?? 160 };
}
export interface GroupFrame {
  id: string;
  label: string;
  members: string[];
  x: number;
  y: number;
  w: number;
  h: number;
}
export function groupFrames(nodes: StudioFlowNode[]): GroupFrame[] {
  const map = new Map<string, GroupFrame>();
  for (const n of nodes) {
    const tag = groupOf(n);
    if (!tag) continue;
    const b = nodeBox(n);
    const f = map.get(tag.id);
    if (!f) map.set(tag.id, { id: tag.id, label: tag.label, members: [n.id], x: b.x, y: b.y, w: b.w, h: b.h });
    else {
      const x2 = Math.max(f.x + f.w, b.x + b.w),
        y2 = Math.max(f.y + f.h, b.y + b.h);
      f.x = Math.min(f.x, b.x);
      f.y = Math.min(f.y, b.y);
      f.w = x2 - f.x;
      f.h = y2 - f.y;
      f.members.push(n.id);
    }
  }
  const PAD = 24,
    HEAD = 34;
  return [...map.values()].map((f) => ({ ...f, x: f.x - PAD, y: f.y - PAD - HEAD, w: f.w + PAD * 2, h: f.h + PAD * 2 + HEAD }));
}

/** Run selection: selected nodes + all upstream dependencies (edges and @ references) */
export function upstreamOf(g: FlowGraph, ids: string[]): Set<string> {
  const deps = dependencyEdges(fromFlow(g.nodes, g.edges));
  const need = new Set(ids);
  for (let grew = true; grew;) {
    grew = false;
    for (const e of deps)
      if (need.has(e.target) && !need.has(e.source)) {
        need.add(e.source);
        grew = true;
      }
  }
  return need;
}

/** Node type for a generic node's default mode */
export const genericDefault = (kind: GenericKind) => GENERIC_MAP[kind].modes[0];

/** A node's first input port compatible with portType */
export function compatibleInput(type: string, from: PortType): string | undefined {
  return NODE_TYPE_MAP[type]?.inputs.find((p) => p.type !== 'any' && portsCompatible(from, p.type))?.id;
}
export const isGenericType = (type: string) => !!genericOf(type);

/** Drag data: { type, params? } (the legacy format is a plain type string; both are accepted) */
export function readNodeDrag(raw: string): { type: string; params?: Record<string, unknown> } | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw);
    if (j && typeof j.type === 'string') return j;
  } catch {}
  return { type: raw };
}
