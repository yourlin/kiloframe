/**
 * Storyboard (U15 / U16) data model: identifies shots, the final film and project asset categories from the workflow graph + node states across runs.
 * Pure functions, no React; canvas files need no changes.
 */
import { NODE_TYPE_MAP, reseedGraph, type NodeRunState, type WorkflowEdge, type WorkflowGraph, type WorkflowNode } from '@kiloframe/shared';
import type { Asset, Task } from '../../lib/api';

const CLIP_RE = /^clip_(\d+)$/;
const MAX_CLIPS = 8;

/** Each node's latest successful output and latest status (merged across runs: re-rolling a shot reruns only some nodes) */
export interface MergedState {
  done?: NodeRunState & { taskId: string };
  latest?: NodeRunState & { taskId: string };
}
export function mergeStates(tasks: Task[]): Map<string, MergedState> {
  const m = new Map<string, MergedState>();
  const sorted = [...tasks].sort((a, b) => b.createdAt - a.createdAt);
  for (const t of sorted)
    for (const [nodeId, s] of Object.entries(t.nodeStates ?? {})) {
      const cur = m.get(nodeId) ?? {};
      if (!cur.latest && s.status !== 'pending') cur.latest = { ...s, taskId: t.id };
      if (!cur.done && s.status === 'succeeded' && s.outputs) cur.done = { ...s, taskId: t.id };
      m.set(nodeId, cur);
    }
  return m;
}

const assetIdOf = (v: unknown): string | null =>
  v && typeof v === 'object' && typeof (v as { assetId?: unknown }).assetId === 'string' ? (v as { assetId: string }).assetId : null;

export interface Shot {
  /** Port index on the compose node (1..8); 0 when there is no compose node */
  index: number;
  /** The edge into the compose node (rewritten when reordering) */
  edge?: WorkflowEdge;
  /** Node feeding the final film (may be an upscaled / lip-synced video) */
  clipNode: WorkflowNode;
  /** Node that generates the video (found by tracing video ports upstream) */
  genNode: WorkflowNode;
  frameNode?: WorkflowNode;
  frameAssetId: string | null;
  videoAssetId: string | null;
  prompt: string;
  line: string;
  seconds: number | null;
  label: string;
  status?: NodeRunState['status'];
  progress?: number;
  /** Code animation scene (motion.scene): rendered locally, no first frame / prompt */
  motion?: { style: string; engine: string };
}

export interface StoryboardModel {
  composes: WorkflowNode[];
  compose?: WorkflowNode;
  filmAssetId: string | null;
  shots: Shot[];
}

const inEdges = (g: WorkflowGraph, id: string) => g.edges.filter((e) => e.target === id);
const node = (g: WorkflowGraph, id: string) => g.nodes.find((n) => n.id === id);

/** Walk up video-type input ports to the node that actually generates the video (video.generate etc.) */
function traceGen(g: WorkflowGraph, start: WorkflowNode): WorkflowNode {
  let cur = start;
  for (let i = 0; i < 6; i++) {
    if (cur.type === 'video.generate' || cur.type === 'motion.scene') return cur;
    const spec = NODE_TYPE_MAP[cur.type];
    const up = inEdges(g, cur.id).find((e) => spec?.inputs.find((p) => p.id === e.targetHandle)?.type === 'video');
    const next = up && node(g, up.source);
    if (!next) return cur;
    cur = next;
  }
  return cur;
}

/** Current text value of a node input: upstream run output > text input node param > this node's param */
function textInput(g: WorkflowGraph, states: Map<string, MergedState>, n: WorkflowNode, port: string, paramId: string): string {
  const e = inEdges(g, n.id).find((x) => x.targetHandle === port);
  if (e) {
    const out = states.get(e.source)?.done?.outputs?.[e.sourceHandle];
    if (typeof out === 'string' && out.trim()) return out;
    const src = node(g, e.source);
    if (src?.type === 'input.text' && typeof src.data.params.text === 'string') return src.data.params.text;
  }
  const v = n.data.params[paramId];
  return typeof v === 'string' ? v : '';
}

/** Current media asset id of a node input */
function mediaInput(g: WorkflowGraph, states: Map<string, MergedState>, n: WorkflowNode, port: string) {
  const e = inEdges(g, n.id).find((x) => x.targetHandle === port);
  if (!e) return { node: undefined, assetId: null };
  const src = node(g, e.source);
  const fromRun = assetIdOf(states.get(e.source)?.done?.outputs?.[e.sourceHandle]);
  const fromParam = typeof src?.data.params.assetId === 'string' ? src.data.params.assetId : null;
  return { node: src, assetId: fromRun ?? fromParam };
}

/** Storyboard script node output: { shots: [{ line, seconds, ... }] }; lines are matched by the "Shot N" label */
function storyboardLines(g: WorkflowGraph, states: Map<string, MergedState>): string[] {
  for (const n of g.nodes.filter((x) => x.type === 'agent.storyboard')) {
    const raw = states.get(n.id)?.done?.outputs?.shots;
    if (typeof raw !== 'string') continue;
    try {
      const sb = JSON.parse(raw) as { shots?: { line?: string }[] };
      if (Array.isArray(sb.shots)) return sb.shots.map((s) => String(s.line ?? '').trim());
    } catch {
      /* ignore malformed storyboards */
    }
  }
  return [];
}

const shotNo = (label?: string) => {
  const m = label?.match(/(?:镜头|Shot)\s*(\d+)/i);
  return m ? Number(m[1]) : null;
};

/** Whether the film subtitles are one line per shot (not SRT) */
export const plainLines = (s: string) => (/-->/.test(s) ? null : s.split('\n').map((l) => l.trim()));

export function buildStoryboard(g: WorkflowGraph, states: Map<string, MergedState>, composeId?: string | null): StoryboardModel {
  const composes = g.nodes.filter((n) => n.type === 'edit.compose');
  const clipCount = (c: WorkflowNode) => inEdges(g, c.id).filter((e) => CLIP_RE.test(e.targetHandle)).length;
  const compose = composes.find((c) => c.id === composeId) ?? [...composes].sort((a, b) => clipCount(b) - clipCount(a))[0];
  const sbLines = storyboardLines(g, states);

  const mkShot = (index: number, clipNode: WorkflowNode, clipHandle: string, edge?: WorkflowEdge): Shot => {
    const genNode = traceGen(g, clipNode);
    const frame = mediaInput(g, states, genNode, 'first_frame');
    const videoAsset = assetIdOf(states.get(clipNode.id)?.done?.outputs?.[clipHandle]);
    const st = states.get(clipNode.id)?.latest ?? states.get(genNode.id)?.latest;
    const gs = states.get(genNode.id)?.latest;
    const label = genNode.data.label || clipNode.data.label || genNode.id;
    const n = shotNo(genNode.data.label) ?? shotNo(clipNode.data.label);
    const isMotion = genNode.type === 'motion.scene';
    const dur = Number(isMotion ? genNode.data.params.seconds : genNode.data.params.duration_seconds);
    return {
      index,
      edge,
      clipNode,
      genNode,
      frameNode: frame.node,
      frameAssetId: frame.assetId,
      videoAssetId: videoAsset,
      prompt: textInput(g, states, genNode, 'prompt', 'prompt'),
      line: n && sbLines[n - 1] ? sbLines[n - 1] : '',
      seconds: Number.isFinite(dur) && dur > 0 ? dur : null,
      label,
      status: gs?.status === 'running' ? gs.status : st?.status,
      progress: gs?.progress ?? st?.progress,
      motion: isMotion
        ? { style: String(genNode.data.params.style ?? ''), engine: String(genNode.data.params.engine ?? 'remotion') }
        : undefined,
    };
  };

  let shots: Shot[];
  if (compose) {
    shots = inEdges(g, compose.id)
      .map((e) => ({ e, k: Number(e.targetHandle.match(CLIP_RE)?.[1] ?? 0) }))
      .filter((x) => x.k > 0)
      .sort((a, b) => a.k - b.k)
      .flatMap(({ e, k }) => {
        const src = node(g, e.source);
        return src ? [mkShot(k, src, e.sourceHandle, e)] : [];
      });
    // If the storyboard script has no lines, align shots with the compose node's one-line-per-shot subtitles
    const lines = plainLines(String(compose.data.params.subtitles ?? ''))?.filter(Boolean) ?? [];
    if (lines.length === shots.length) shots.forEach((s, i) => (s.line ||= lines[i]));
  } else {
    // No compose node: order all first frame → video branches top to bottom on the canvas
    shots = g.nodes
      .filter((n) => n.type === 'video.generate' && inEdges(g, n.id).some((e) => e.targetHandle === 'first_frame'))
      .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
      .map((n) => mkShot(0, n, 'video'));
  }
  return {
    composes,
    compose,
    filmAssetId: compose ? assetIdOf(states.get(compose.id)?.done?.outputs?.video) : null,
    shots,
  };
}

/**
 * Drag to reorder: rewrites the compose node's clip_1..clip_n edges in the new shot order;
 * if the subtitles are one line per shot and the line count matches, the lines are reordered too.
 */
export function reorderClips(g: WorkflowGraph, compose: WorkflowNode, order: Shot[]): WorkflowGraph {
  const old = inEdges(g, compose.id).filter((e) => CLIP_RE.test(e.targetHandle));
  const keep = g.edges.filter((e) => !old.includes(e));
  const next = order.slice(0, MAX_CLIPS).map((s, i) => {
    const e = s.edge!;
    const th = `clip_${i + 1}`;
    return { ...e, id: `${e.source}.${e.sourceHandle}-${e.target}.${th}`, targetHandle: th };
  });
  const subs = String(compose.data.params.subtitles ?? '');
  const lines = plainLines(subs)?.filter(Boolean) ?? [];
  let params = compose.data.params;
  // When the original port indices are exactly 1..n, subtitle line k belongs to the original clip_k
  const contiguous =
    order.every((s) => s.index >= 1 && s.index <= order.length) && new Set(order.map((s) => s.index)).size === order.length;
  if (lines.length === order.length && contiguous) params = { ...params, subtitles: order.map((s) => lines[s.index - 1]).join('\n') };
  return {
    nodes: g.nodes.map((n) => (n.id === compose.id ? { ...n, data: { ...n.data, params } } : n)),
    edges: [...keep, ...next],
  };
}

/** Nodes to rerun when re-rolling one shot: from the node feeding the film up to the video generator (including upscale / lip-sync in between) */
export function shotRerunIds(g: WorkflowGraph, shots: Shot[]): Set<string> {
  const ids = new Set<string>();
  for (const s of shots) {
    let cur: WorkflowNode | undefined = s.clipNode;
    for (let i = 0; cur && i < 6; i++) {
      ids.add(cur.id);
      if (cur.id === s.genNode.id) break;
      const c: WorkflowNode = cur;
      const spec = NODE_TYPE_MAP[c.type];
      const up = inEdges(g, c.id).find((e) => spec?.inputs.find((p) => p.id === e.targetHandle)?.type === 'video');
      cur = up ? node(g, up.source) : undefined;
    }
  }
  return ids;
}

/**
 * Partial rerun: runs only the nodes in rerun (those in reseed get a new random seed);
 * upstream inputs that already have results (first frame, prompt, references, clips) are frozen as input nodes, not regenerated;
 * upstream nodes without results are included along with their own upstream. Node ids are unchanged so the storyboard maps new results back to their shots.
 */
export function partialGraph(g: WorkflowGraph, states: Map<string, MergedState>, rerun: Set<string>, reseed: Set<string>): WorkflowGraph {
  const nodes: WorkflowNode[] = [];
  const edges: WorkflowEdge[] = [];
  const included = new Set<string>();
  const include = (id: string) => {
    if (included.has(id)) return;
    const n = node(g, id);
    if (!n) return;
    included.add(id);
    nodes.push(structuredClone(n));
    for (const e of inEdges(g, id)) {
      if (rerun.has(e.source) || included.has(e.source)) {
        edges.push(e);
        include(e.source);
        continue;
      }
      const src = node(g, e.source)!;
      const portType = NODE_TYPE_MAP[src?.type]?.outputs.find((p) => p.id === e.sourceHandle)?.type;
      const out = states.get(e.source)?.done?.outputs?.[e.sourceHandle];
      const frozenId = `${e.source}__${e.sourceHandle}__frozen`;
      if (portType === 'int') continue; // Seed: use a new seed when re-rolling
      const media = assetIdOf(out);
      if (media && (portType === 'image' || portType === 'video' || portType === 'audio')) {
        if (!included.has(frozenId)) {
          included.add(frozenId);
          nodes.push({ id: frozenId, type: `input.${portType}`, position: src.position, data: { params: { assetId: media } } });
        }
        edges.push({ ...e, id: `${frozenId}.${portType}-${e.target}.${e.targetHandle}`, source: frozenId, sourceHandle: portType });
      } else if (typeof out === 'string' && ['text', 'style', 'lyrics', 'abc'].includes(String(portType))) {
        if (!included.has(frozenId)) {
          included.add(frozenId);
          nodes.push({ id: frozenId, type: 'input.text', position: src.position, data: { params: { text: out } } });
        }
        edges.push({ ...e, id: `${frozenId}.text-${e.target}.${e.targetHandle}`, source: frozenId, sourceHandle: 'text' });
      } else {
        edges.push(e);
        include(e.source);
      }
    }
  };
  for (const id of rerun) include(id);
  return reseedGraph({ nodes, edges }, reseed);
}

// ---------------- U16 project asset categories ----------------
export type ImageCat = 'character' | 'scene' | 'prop' | 'other';
export type VideoCat = 'clip' | 'film';

const CHARACTER_RE = /角色|人物|人设|主角|配角|三视图|转面|表情|立绘|头像|character|portrait|turnaround|persona/i;
const PROP_RE = /物品|道具|产品|商品|宝物|武器|prop|item|product|object/i;
const SCENE_RE = /场景|背景|环境|首帧|尾帧|镜头|分镜|空镜|scene|background|environment|landscape|frame|shot/i;

/** Image category: asset meta first (character library / explicit category), then name keywords */
export function imageCategory(a: Pick<Asset, 'name' | 'meta'>): ImageCat {
  const m = a.meta ?? {};
  const explicit = m.category ?? m.storyboardCategory;
  if (['character', 'scene', 'prop', 'other'].includes(explicit)) return explicit;
  if (m.character || m.characterId || m.role === 'main' || m.role === 'turnaround' || m.role === 'expressions') return 'character';
  const text = `${a.name} ${typeof m.request?.prompt === 'string' ? m.request.prompt.slice(0, 80) : ''}`;
  if (CHARACTER_RE.test(a.name)) return 'character';
  if (PROP_RE.test(a.name)) return 'prop';
  if (SCENE_RE.test(a.name) || m.frame) return 'scene';
  if (CHARACTER_RE.test(text)) return 'character';
  if (PROP_RE.test(text)) return 'prop';
  return 'other';
}

/** Video category: compose node output (meta.compose) or a name matching the film keyword = film; everything else is a clip */
export function videoCategory(a: Pick<Asset, 'name' | 'meta'>): VideoCat {
  return a.meta?.compose || /成片|film|final/i.test(a.name) ? 'film' : 'clip';
}

/** Nodes the storyboard view does not show: everything that does not feed the current film (branches, extra composes…) */
export function advancedNodeCount(g: WorkflowGraph, compose?: WorkflowNode): number {
  if (!compose) return 0;
  const seen = new Set([compose.id]);
  const stack = [compose.id];
  while (stack.length) {
    const id = stack.pop()!;
    for (const e of inEdges(g, id)) {
      if (seen.has(e.source)) continue;
      seen.add(e.source);
      stack.push(e.source);
    }
  }
  return g.nodes.length - seen.size;
}

/**
 * Swap a scene between code animation and an AI shot (P4): the replacement takes the scene's slot in the film; the node it
 * replaced stays in the graph, unconnected to the film, so swapping back restores it exactly (swap_of points at it).
 */
export function swapScene(g: WorkflowGraph, shot: Shot, prompt: string): { graph: WorkflowGraph; nodeId: string } {
  if (!shot.edge) throw new Error('no compose slot');
  const from = shot.genNode;
  const back = String(from.data.params.swap_of ?? '');
  const parked = back ? g.nodes.find((n) => n.id === back) : undefined;
  let target: WorkflowNode;
  let nodes = g.nodes;
  if (parked) target = parked;
  else if (from.type === 'motion.scene') {
    const seconds = Number(from.data.params.seconds) || 5;
    target = {
      id: `ai_${from.id}`.slice(0, 60),
      type: 'video.generate',
      position: { x: from.position.x, y: from.position.y + 120 },
      data: {
        label: from.data.label,
        params: {
          prompt,
          task: 't2va',
          duration_seconds: Math.max(4, Math.min(15, Math.round(seconds))),
          aspect_ratio: String(from.data.params.aspect ?? '16:9'),
          seed: 0,
          swap_of: from.id,
        },
      },
    };
    nodes = [...nodes, target];
  } else throw new Error('this shot was not made from a code animation scene');
  // The parked node remembers who replaced it, so the swap works in both directions
  nodes = nodes.map((n) => (n.id === target.id ? { ...n, data: { ...n.data, params: { ...n.data.params, swap_of: from.id } } } : n));
  const edges = g.edges.map((e) =>
    e.id === shot.edge!.id ? { ...e, id: `e_${target.id}_${e.targetHandle}`, source: target.id, sourceHandle: 'video' } : e,
  );
  return { graph: { ...g, nodes, edges }, nodeId: target.id };
}
