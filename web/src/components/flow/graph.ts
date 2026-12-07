import { uiLang } from '../../lib/i18n';
import type { Edge, Node } from '@xyflow/react';
import { PALETTE } from '../../theme';
import {
  NODE_TYPE_MAP,
  defaultParams,
  estimateNodeHeight,
  layoutGraph,
  type NodeRunState,
  type PortType,
  type WorkflowGraph,
} from '@kiloframe/shared';

export interface StudioNodeData extends Record<string, unknown> {
  type: string;
  params: Record<string, unknown>;
  label?: string;
  run?: NodeRunState;
  invalid?: boolean;
  /** Display-only, not saved: newly created empty node (shows "Try:"), floating panel visibility, connected input ports */
  fresh?: boolean;
  panel?: boolean;
  connected?: string[];
}
export type StudioFlowNode = Node<StudioNodeData, 'studio'>;

export const CATEGORY_COLOR: Record<string, string> = {
  image: PALETTE.image,
  video: PALETTE.video,
  music: PALETTE.music,
  motion: '#8FC3C0',
  agent: PALETTE.gold,
  input: '#BBC5BD',
  text: '#B7B2A5',
  human: '#C5A6CB',
  output: '#BBC5BD',
};
export const PORT_COLOR: Record<PortType, string> = {
  text: '#A8AEA7',
  style: PALETTE.music,
  lyrics: '#ECA88D',
  abc: PALETTE.gold,
  int: '#BBC5BD',
  audio: PALETTE.music,
  image: PALETTE.image,
  video: PALETTE.video,
  media: PALETTE.gold,
  any: '#C5A6CB',
};

export function toFlow(g: WorkflowGraph): { nodes: StudioFlowNode[]; edges: Edge[] } {
  return {
    nodes: g.nodes.map((n) => ({
      id: n.id,
      type: 'studio',
      position: n.position,
      data: { type: n.type, params: { ...defaultParams(n.type, uiLang()), ...(n.data?.params ?? {}) }, label: n.data?.label },
    })),
    edges: g.edges.map((e) =>
      styledEdge({ id: e.id, source: e.source, sourceHandle: e.sourceHandle, target: e.target, targetHandle: e.targetHandle }, g),
    ),
  };
}

export function fromFlow(nodes: StudioFlowNode[], edges: Edge[]): WorkflowGraph {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.data.type,
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      data: { params: n.data.params, ...(n.data.label ? { label: n.data.label } : {}) },
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      sourceHandle: e.sourceHandle ?? '',
      target: e.target,
      targetHandle: e.targetHandle ?? '',
    })),
  };
}

export function sourcePortType(nodeType: string | undefined, handle: string | null | undefined): PortType | undefined {
  return nodeType ? NODE_TYPE_MAP[nodeType]?.outputs.find((p) => p.id === handle)?.type : undefined;
}

export function styledEdge(e: Edge, ctx: WorkflowGraph | { nodes: { id: string; type?: string; data?: any }[] }): Edge {
  const src = ctx.nodes.find((n) => n.id === e.source) as any;
  const type = sourcePortType(src?.data?.type ?? src?.type, e.sourceHandle);
  const color = type ? PORT_COLOR[type] : '#857D70';
  return { ...e, style: { stroke: color, strokeWidth: 2 }, data: { portType: type } };
}

export function newNodeId(type: string, existing: { id: string }[]) {
  const base = type.split('.')[1] ?? 'node';
  let i = 1;
  while (existing.some((n) => n.id === `${base}_${i}`)) i++;
  return `${base}_${i}`;
}

/** Tidy up: same layered layout as the server (shared/layoutGraph), using real node heights (previews vary the height) */
export function autoLayout(nodes: StudioFlowNode[], edges: Edge[]): StudioFlowNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const laid = layoutGraph(
    {
      nodes: nodes.map((n) => ({ id: n.id, type: n.data.type, position: n.position, data: { params: {} } })),
      edges: edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? '',
        targetHandle: e.targetHandle ?? '',
      })),
    },
    (n) => byId.get(n.id)?.measured?.height ?? estimateNodeHeight(n),
  );
  const pos = new Map(laid.nodes.map((n) => [n.id, n.position]));
  return nodes.map((n) => ({ ...n, position: pos.get(n.id) ?? n.position }));
}
