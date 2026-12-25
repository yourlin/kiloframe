import { reusable } from './reuse.ts';
import { pollySpeak } from './providers/polly.ts';
import fs from 'node:fs';
import path from 'node:path';
import {
  type WorkflowGraph,
  type NodeRunState,
  type TaskStatus,
  type MusicRequest,
  type MediaRef,
  type LipsyncRequest,
  type TtsRequest,
  type AsrRequest,
  type CutoutRequest,
  type SeparateRequest,
  type AvatarRequest,
  type Capability,
  TTS_VOICES,
  IMAGE_ASPECTS,
  VIDEO_ASPECTS,
  nearestAspect,
  type ModuleKind,
  NODE_TYPE_MAP,
  NODE_CAPS,
  reseedGraph,
  upscaleSizeOf,
  upscaleMaxEdge,
  topoSort,
  dependencyEdges,
  REF_RE,
  validateGraph,
  IMAGE_MODELS,
  imageSize,
} from '@kiloframe/shared';
import { repo, now, uid, json, inProject } from './repo/index.ts';
import { emit } from './events.ts';
import { storeAssetText } from './asset-text.ts';
import { MODE, optionalCloudSetting } from './mode.ts';
import { getSettings, moduleEndpoints } from './settings.ts';
import { ASSETS_DIR } from './config.ts';
import { mimeOf, readablePath } from './blob.ts';
import { statStored, thumbOnSave } from './media.ts';
import { readableStored, readableStoredAsset, storeOutput, storeTree } from './task-outputs.ts';
import { mediaUrlsIn } from './media-urls.ts';
import { providerFor, acquireSlot } from './providers/index.ts';
import { acquireEndpoint, routeFor } from './resources.ts';
import { recordTaskCost } from './cost.ts';
import { addCharacterImage, characterRow, characterText, mainImage, setVoiceText, type CharImageRole } from './characters.ts';
import {
  composeVideo,
  concatVideos,
  extractFrame,
  padToAspect,
  parseCues,
  probeVideo,
  splitGrid,
  trimVideo,
  type FrameAt,
} from './videotools.ts';
import {
  CancelledError,
  DetachedError,
  ParkedError,
  RerouteError,
  ResubmitError,
  type LocalCondition,
  type ProviderJob,
  type ProviderResult,
} from './providers/types.ts';
import { agentComplete } from './acp/oneshot.ts';
import type { PreviousAnswer } from './sfn/definition.ts';
import { ll, tl, userIdLang, taskLang, loadTaskLang } from './lang.ts';
import { qualityNode, reviewNode, setOnWaitingChange, waitingTasks, RetryUpstreamError, type HumanCtx } from './human.ts';
import {
  lyricsPrompt,
  stylePrompt,
  abcEditPrompt,
  imagePrompt,
  videoDirectorPrompt,
  stripFences,
  storyboardPrompt,
  parseStoryboard,
  storyboardTable,
} from './acp/prompts.ts';

export interface TaskRow {
  id: string;
  batch_id?: string | null;
  label?: string | null;
  project_id: string;
  workflow_id: string | null;
  chat_id: string | null;
  title: string;
  source: string;
  module: string | null;
  status: TaskStatus;
  progress: number;
  current_node: string | null;
  graph_json: string;
  node_states_json: string;
  error: string | null;
  provider: string | null;
  created_by: string | null;
  created_at: number;
  started_at: number | null;
  prior_run_ms?: number;
  finished_at: number | null;
  cost_usd?: number;
}

export function taskView(t: TaskRow) {
  return {
    id: t.id,
    projectId: t.project_id,
    workflowId: t.workflow_id,
    chatId: t.chat_id,
    title: t.title,
    costUsd: Math.round((t.cost_usd ?? 0) * 100) / 100,
    source: t.source,
    module: t.module,
    status: t.status,
    progress: t.progress,
    currentNode: t.current_node,
    graph: json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] }),
    nodeStates: json<Record<string, NodeRunState>>(t.node_states_json, {}),
    error: t.error,
    providers: json<Record<string, string>>(t.provider, {}),
    createdBy: t.created_by,
    createdAt: t.created_at,
    startedAt: t.started_at,
    finishedAt: t.finished_at,
    /** Actual run time (ms): sum of all run segments, excluding time waiting to retry after failure / cancel; the frontend adds the current segment for running tasks */
    runMs: (t.prior_run_ms ?? 0) + (t.started_at && t.finished_at ? t.finished_at - t.started_at : 0),
    batchId: t.batch_id ?? null,
    label: t.label ?? null,
  };
}

/** A task's JSON with the media URLs of the assets it names (its outputs, its input nodes' assets) */
export async function taskJson(t: TaskRow) {
  const v = taskView(t);
  return { ...v, mediaUrls: await mediaUrlsIn(t.project_id, { graph: v.graph, nodeStates: v.nodeStates }) };
}

// A project's owner and a task's project never change: cached, since every progress push and log line names them
const owners = new Map<string, string | undefined>();
const ownerOf = async (projectId: string) => {
  if (!owners.has(projectId)) {
    const owner = (await repo.projects.get(projectId))?.owner_id;
    if (!owner) return undefined;
    owners.set(projectId, owner);
  }
  return owners.get(projectId);
};
const taskProjects = new Map<string, string>();
const projectOfTask = async (taskId: string) => {
  let pid = taskProjects.get(taskId);
  if (!pid) {
    pid = (await repo.tasks.get(taskId))?.project_id;
    if (pid) taskProjects.set(taskId, pid);
  }
  return pid;
};

/** Push the task's current row to its project's viewers */
export async function emitTask(id: string) {
  const t = await repo.tasks.get(id);
  if (t) emit({ type: 'task', projectId: t.project_id, userId: await ownerOf(t.project_id), data: await taskJson(t) });
}

/** Write a task log line (in call order) and push it; never rejects, so callers may leave it running */
export function log(taskId: string, message: string, level: 'info' | 'warn' | 'error' = 'info', nodeId?: string): Promise<void> {
  const ts = now();
  const line = { ts, level, nodeId: nodeId ?? null, message: message.slice(0, 8000) };
  return (async () => {
    await repo.taskLogs.add(taskId, line);
    const pid = await projectOfTask(taskId);
    if (pid) emit({ type: 'task.log', projectId: pid, userId: await ownerOf(pid), data: { taskId, ts, level, nodeId, message } });
  })().catch((e) => console.error(`[tasks] log for ${taskId} not written: ${(e as Error).message}`));
}

/** In-app notification (bell) + browser notification (the frontend pops it on the SSE 'notify' event). */
export async function notify(
  userId: string,
  n: { projectId?: string; taskId?: string; level: 'success' | 'error' | 'info'; title: string; body?: string },
) {
  const id = uid();
  await repo.notifications.create({
    id,
    user_id: userId,
    project_id: n.projectId ?? null,
    task_id: n.taskId ?? null,
    level: n.level,
    title: n.title.slice(0, 200),
    body: (n.body ?? '').slice(0, 1000),
    read: 0,
    created_at: now(),
  });
  emit({ type: 'notify', userId, projectId: n.projectId, data: { id, ...n, createdAt: now() } });
}

/** Infer the task's module (when it contains only one kind of generation node) */
function inferModule(graph: WorkflowGraph): ModuleKind | null {
  const mods = new Set(
    graph.nodes.map((n) => NODE_TYPE_MAP[n.type]?.category).filter((c): c is ModuleKind => c === 'music' || c === 'image' || c === 'video'),
  );
  return mods.size === 1 ? [...mods][0] : null;
}

export async function createTask(opts: {
  projectId: string;
  graph: WorkflowGraph;
  title: string;
  source: string;
  userId: string;
  workflowId?: string | null;
  chatId?: string | null;
  batchId?: string | null;
  /** Keep the results of unchanged paid steps from earlier runs of the workflow (agent re-runs); `regenerate` = make these again anyway */
  reuse?: { regenerate?: string[] };
}): Promise<string> {
  const lang = await userIdLang(opts.userId);
  const issues = validateGraph(opts.graph, lang);
  if (issues.length) throw Object.assign(new Error(issues.map((i) => i.message).join(ll(lang, '；', '; '))), { statusCode: 400, issues });
  const id = uid();
  const states: Record<string, NodeRunState> = Object.fromEntries(opts.graph.nodes.map((n) => [n.id, { status: 'pending' }]));
  if (opts.reuse && opts.workflowId)
    Object.assign(states, (await reusable(opts.projectId, opts.workflowId, opts.graph, opts.reuse.regenerate)).states);
  const s = getSettings();
  const providers = { image: s.modules.image.provider, video: s.modules.video.provider, music: s.modules.music.provider };
  await repo.tasks.create({
    id,
    project_id: opts.projectId,
    workflow_id: opts.workflowId ?? null,
    chat_id: opts.chatId ?? null,
    title: opts.title.slice(0, 200),
    source: opts.source,
    module: inferModule(opts.graph) ?? 'workflow',
    status: 'queued',
    progress: 0,
    graph_json: JSON.stringify(opts.graph),
    node_states_json: JSON.stringify(states),
    provider: JSON.stringify(providers),
    created_by: opts.userId,
    created_at: now(),
    batch_id: opts.batchId ?? null,
  });
  await emitTask(id);
  await (await taskRunner()).start(id);
  return id;
}

// ---------------- Task runner ----------------
/**
 * Runs the tasks createTask queued. On this machine (the default) the in-process scheduler below: up to
 * maxConcurrentTasks run at once, each node an executor call in this process. In the cloud (KILOFRAME_MODE=cloud with
 * KILOFRAME_STATE_MACHINE) one Step Functions execution per run, each node a step Lambda (./sfn/runner.ts). Both run
 * a node through the same executeNode.
 */
export interface TaskRunner {
  /** A queued task was written: run it */
  start(taskId: string): Promise<void>;
  /** Stop a queued or running task; false when there is no such task */
  cancel(taskId: string): Promise<boolean>;
  /** Run a finished task again, keeping the nodes that succeeded; false when it is active (or gone) */
  retry(taskId: string): Promise<boolean>;
  /** Startup: pick up the tasks a previous process left running */
  recover(): Promise<void>;
}

/** Step Functions state machine of the cloud task runner (cloud mode only) */
export const stateMachineArn = (env: NodeJS.ProcessEnv = process.env) => optionalCloudSetting('STATE_MACHINE', env);

let runner: Promise<TaskRunner> | null = null;
export function taskRunner(): Promise<TaskRunner> {
  runner ??= (async () => {
    const arn = stateMachineArn();
    if (!arn) return localTaskRunner;
    // Loaded only in the cloud: the local studio never pulls in the Step Functions client
    const { createSfnTaskRunner } = await import('./sfn/runner.ts');
    return createSfnTaskRunner({ stateMachineArn: arn });
  })();
  return runner;
}
/** For tests: run tasks with this runner (undefined: pick by mode again) */
export function setTaskRunner(r: TaskRunner | undefined) {
  runner = r ? Promise.resolve(r) : null;
}

export const cancelTask = async (id: string) => (await taskRunner()).cancel(id);
export const retryTask = async (id: string) => (await taskRunner()).retry(id);
/** On startup: re-queue running tasks; cloud nodes re-attach via their saved InferenceId and are not resubmitted. */
export const recoverTasks = async () => (await taskRunner()).recover();

// ---------------- Scheduling (this machine) ----------------
const controllers = new Map<string, AbortController>();
// Only the local runner schedules: with the cloud runner the API process must not claim and run tasks itself
setOnWaitingChange(() => {
  if (!stateMachineArn()) schedule();
});

// One scheduling pass at a time: a pass reads the free slots and claims queued tasks, and claiming is a storage round
// trip now. A call during a pass makes the pass go round once more instead of starting a second one that would see
// the same free slots.
let scheduling = false;
let scheduleAgain = false;
/** Cancels that arrived while a claim was in flight (the task may be ours before its controller exists) */
const cancelRequested = new Set<string>();

export function schedule(): void {
  if (scheduling) {
    scheduleAgain = true;
    return;
  }
  scheduling = true;
  void (async () => {
    try {
      do {
        scheduleAgain = false;
        const max = Math.max(1, getSettings().maxConcurrentTasks);
        // Tasks waiting for human review don't take a concurrency slot; otherwise one unattended review would block everything after it
        while (controllers.size - [...waitingTasks].filter((id) => controllers.has(id)).length < max) {
          // Atomic: the oldest queued task becomes running here, so no other pass (or instance) takes it too
          const next = await repo.tasks.claimNextQueued(now());
          if (!next) break;
          const ac = new AbortController();
          controllers.set(next.id, ac);
          if (cancelRequested.delete(next.id)) ac.abort();
          executeTask(next.id, ac.signal)
            .catch((e) => console.error(`[tasks] ${next.id}: ${(e as Error).message}`))
            .finally(() => {
              controllers.delete(next.id);
              schedule();
            });
        }
      } while (scheduleAgain);
    } catch (e) {
      console.error(`[tasks] scheduling failed: ${(e as Error).message}`);
    } finally {
      cancelRequested.clear();
      scheduling = false;
    }
  })();
}

async function localCancel(id: string) {
  const t = await repo.tasks.get(id);
  if (!t) return false;
  // Only from queued: when the scheduler claimed it meanwhile, it is cancelled as a running task below
  if (t.status === 'queued' && (await repo.tasks.transition(id, ['queued'], { status: 'cancelled', finished_at: now() }))) {
    await emitTask(id);
    return true;
  }
  const c = controllers.get(id);
  if (c) c.abort();
  else if (scheduling) cancelRequested.add(id);
  return true;
}

/**
 * Back to queued for a retry: the nodes that succeeded keep their results, the others run again. False when the task
 * is active (or gone). The runner then starts it as a new task.
 */
export async function requeueForRetry(id: string) {
  const t = await repo.tasks.get(id);
  if (!t || t.status === 'running' || t.status === 'queued') return false;
  const states = json<Record<string, NodeRunState>>(t.node_states_json, {});
  for (const [k, s] of Object.entries(states)) {
    if (s.status === 'succeeded') continue;
    // Cloud nodes that failed because the local network dropped or AWS credentials expired: the cloud job is most likely still running or done ->
    // keep the resume info and keep tracking the original request instead of resubmitting (no double billing)
    const offline =
      s.status === 'failed' &&
      s.resume &&
      /EADDRNOTAVAIL|ENOTFOUND|EAI_AGAIN|ECONN|ETIMEDOUT|ENETUNREACH|socket hang up|network|credentials|凭证失效/i.test(
        String(s.error ?? ''),
      );
    states[k] = offline ? { status: 'pending', resume: s.resume } : { status: 'pending' };
  }
  const lastRun = t.started_at && t.finished_at ? t.finished_at - t.started_at : 0;
  // Only from the status read above: a second retry at the same time finds it queued and does nothing
  const ok = await repo.tasks.transition(id, [t.status], {
    status: 'queued',
    error: null,
    finished_at: null,
    started_at: null,
    prior_run_ms: (t.prior_run_ms ?? 0) + lastRun,
    node_states_json: JSON.stringify(states),
  });
  if (!ok) return false;
  await emitTask(id);
  return true;
}

async function localRecover() {
  for (const t of await repo.tasks.listByStatus('running')) {
    await loadTaskLang(t.id);
    const states = json<Record<string, NodeRunState>>(t.node_states_json, {});
    for (const s of Object.values(states))
      if (s.status === 'running') {
        s.status = 'pending';
        s.message = tl(t.id, '服务重启后恢复', 'Resumed after server restart');
      }
    await repo.tasks.transition(t.id, ['running'], { status: 'queued', node_states_json: JSON.stringify(states) });
  }
  schedule();
}

/** This machine: the in-process scheduler, behaviour unchanged */
export const localTaskRunner: TaskRunner = {
  start: async () => schedule(),
  cancel: localCancel,
  retry: async (id) => {
    if (!(await requeueForRetry(id))) return false;
    schedule();
    return true;
  },
  recover: localRecover,
};

// ---------------- Execution ----------------
const NODE_WEIGHT: Record<string, number> = {
  video: 12,
  music: 10,
  image: 5,
  motion: 4,
  agent: 3,
  input: 0.2,
  text: 0.2,
  human: 0.3,
  output: 0.3,
};

interface ExecCtx {
  taskId: string;
  projectId: string;
  nodeId: string;
  title: string;
  providers: Record<string, string>;
  params: Record<string, unknown>;
  inputs: Record<string, unknown>;
  state: NodeRunState;
  signal: AbortSignal;
  /** Cloud task steps: SageMaker async jobs return once submitted (DetachedError); a later step completes them */
  detach?: boolean;
  /** Cloud task steps: the state machine's answer before this run of the node (review time-out, render results) */
  previous?: PreviousAnswer;
  update(patch: Partial<NodeRunState>): void;
  log(m: string, level?: 'info' | 'warn' | 'error'): void;
}

/** Share of the task done: node weights by category, finished and skipped nodes count in full */
export function taskProgress(graph: WorkflowGraph, states: Record<string, NodeRunState>) {
  const weight = (type: string) => NODE_WEIGHT[NODE_TYPE_MAP[type]?.category ?? 'input'] ?? 1;
  const totalW = graph.nodes.reduce((a, n) => a + weight(n.type), 0) || 1;
  const done = graph.nodes.reduce(
    (a, n) => a + weight(n.type) * (['succeeded', 'skipped'].includes(states[n.id]?.status) ? 1 : (states[n.id]?.progress ?? 0)),
    0,
  );
  return Math.min(1, done / totalW);
}

/** What one node needs from the run around it: the local scheduler's in-memory run, or the task row a cloud step read */
export interface NodeRun {
  taskId: string;
  projectId: string;
  title: string;
  providers: Record<string, string>;
  graph: WorkflowGraph;
  /** Every node's state; upstream outputs are read from here, this node's state is updated in place */
  states: Record<string, NodeRunState>;
  signal: AbortSignal;
  /** The node is about to run */
  started(nodeId: string): void;
  /** The node's state changed; `force` at its start and end, otherwise the run may throttle the write */
  changed(nodeId: string, force: boolean): void;
  /** Cloud task steps: stop after submitting a SageMaker async job (the node stays running, DetachedError is thrown) */
  detach?: boolean;
  /** Cloud task steps: the state machine's answer before this run of the node */
  previous?: PreviousAnswer;
  /** Quality check asked for a re-roll; true when the run reset the nodes to run again (the node then just returns) */
  retryUpstream?(nodeId: string, e: RetryUpstreamError): boolean;
}

/**
 * Run one node of a task: gather its inputs from the upstream outputs in `run.states`, call its executor, and record
 * the result in its state (succeeded + outputs, failed + error, cancelled). Throws when the node did not succeed.
 * The local scheduler and the cloud step Lambda both run nodes through here.
 */
export async function executeNode(run: NodeRun, nodeId: string): Promise<void> {
  const { graph, states, taskId } = run;
  const node = graph.nodes.find((n) => n.id === nodeId)!;
  const st = (states[nodeId] ??= { status: 'pending' });
  const inputs: Record<string, unknown> = {};
  for (const e of graph.edges.filter((e) => e.target === nodeId)) inputs[e.targetHandle] = states[e.source]?.outputs?.[e.sourceHandle];
  const { params: resolvedParams, mediaRefs } = resolveRefs(node.data.params ?? {}, states);
  if (mediaRefs.length) inputs.__refs = mediaRefs;
  // A cloud step completing a detached job keeps the node's original start
  const startedAt = run.detach && st.status === 'running' && st.startedAt ? st.startedAt : now();
  Object.assign(st, { status: 'running', startedAt, progress: 0, error: undefined });
  run.started(nodeId);
  run.changed(nodeId, true);
  const exec = Object.hasOwn(EXECUTORS, node.type) ? EXECUTORS[node.type] : undefined;
  try {
    if (!exec) throw new Error(tl(taskId, `没有 ${node.type} 的执行器`, `No executor for ${node.type}`));
    const outputs = await exec({
      taskId,
      projectId: run.projectId,
      nodeId,
      title: run.title,
      providers: run.providers,
      params: resolvedParams,
      inputs,
      state: st,
      signal: run.signal,
      detach: run.detach,
      previous: run.previous,
      update: (patch) => {
        Object.assign(st, patch);
        run.changed(nodeId, false);
      },
      log: (m, level) => void log(taskId, m, level, nodeId),
    });
    Object.assign(st, { status: 'succeeded', progress: 1, outputs, finishedAt: now() });
    run.changed(nodeId, true);
  } catch (e) {
    if (e instanceof DetachedError) {
      run.changed(nodeId, true);
      throw e;
    }
    if (e instanceof CancelledError || run.signal.aborted) {
      Object.assign(st, { status: 'cancelled', finishedAt: now() });
      throw new CancelledError();
    }
    if (e instanceof RetryUpstreamError && run.retryUpstream?.(nodeId, e)) return;
    Object.assign(st, { status: 'failed', error: (e as Error).message, finishedAt: now() });
    throw e;
  }
}

/**
 * Resolve @{nodeId} in params: text outputs are substituted inline; image / video / audio outputs become placeholders
 * such as "reference image N" and are handed to the node as references (video generation uses them as multimodal references).
 */
export function resolveRefs(params: Record<string, unknown>, states: Record<string, NodeRunState>) {
  const mediaRefs: MediaRef[] = [];
  const out: Record<string, unknown> = {};
  const labelOf = (m: MediaRef) => {
    const i = mediaRefs.findIndex((x) => x.assetId === m.assetId);
    const n = i < 0 ? mediaRefs.push(m) : i + 1;
    const same = mediaRefs.slice(0, n).filter((x) => x.kind === m.kind).length;
    return m.kind === 'image'
      ? `[reference image ${same}]`
      : m.kind === 'video'
        ? `[reference video ${same}]`
        : `[reference audio ${same}]`;
  };
  for (const [k, v] of Object.entries(params)) {
    if (typeof v !== 'string' || !v.includes('@{')) {
      out[k] = v;
      continue;
    }
    out[k] = v.replace(REF_RE, (tok, id: string) => {
      const o = states[id]?.outputs;
      if (!o) return tok;
      const vals = Object.values(o);
      const text = vals.find((x) => typeof x === 'string');
      if (text !== undefined) return String(text);
      const media = vals.find((x): x is MediaRef => !!x && typeof x === 'object' && 'assetId' in (x as object));
      return media ? labelOf(media) : tok;
    });
  }
  return { params: out, mediaRefs };
}

/**
 * QC failed -> auto re-roll: the upstream generation nodes (image / video / music) of the check, their seed sources,
 * and the nodes between them and the check run again, the generation nodes with new seeds (written into `graph`).
 * The nodes to reset (the check among them), or null when there is no upstream generation node to re-roll. Both
 * runners re-roll through here: the local scheduler re-runs the reset nodes, a cloud step hands them to the state
 * machine's Reroll loop.
 */
export function planReroll(graph: WorkflowGraph, qcId: string): { gens: string[]; reset: Set<string> } | null {
  const deps = dependencyEdges(graph);
  const parents = (id: string) => deps.filter((e) => e.target === id).map((e) => e.source);
  const anc = new Set<string>();
  const stack = parents(qcId);
  while (stack.length) {
    const id = stack.pop()!;
    if (anc.has(id)) continue;
    anc.add(id);
    stack.push(...parents(id));
  }
  const catOf = (id: string) => NODE_TYPE_MAP[graph.nodes.find((n) => n.id === id)!.type]?.category;
  const gens = [...anc].filter((id) => ['image', 'video', 'music'].includes(catOf(id) ?? ''));
  if (!gens.length) return null;
  // Downstream of the generation nodes (up to the QC node) must re-run too
  const reset = new Set<string>([qcId, ...gens]);
  const children = (id: string) => deps.filter((e) => e.source === id).map((e) => e.target);
  const walk = [...gens];
  while (walk.length) {
    const id = walk.pop()!;
    for (const c of children(id))
      if (anc.has(c) && !reset.has(c)) {
        reset.add(c);
        walk.push(c);
      }
  }
  // Seed source: if a generation node's seed comes from a "seed" node, renew it as well
  for (const g of gens) for (const e of graph.edges.filter((x) => x.target === g && x.targetHandle === 'seed')) reset.add(e.source);
  const reseeded = reseedGraph(graph, reset);
  for (const n of graph.nodes) if (reset.has(n.id)) n.data.params = reseeded.nodes.find((x) => x.id === n.id)!.data.params;
  return { gens, reset };
}

/** The reset nodes back to pending; the check keeps its re-roll count */
export function resetForReroll(taskId: string, states: Record<string, NodeRunState>, qcId: string, reset: Set<string>, attempt: number) {
  for (const id of reset)
    states[id] =
      id === qcId
        ? { status: 'pending', attempts: attempt, message: tl(taskId, `第 ${attempt} 次重抽`, `Re-roll ${attempt}`) }
        : { status: 'pending' };
}
export const rerollMessage = (taskId: string, attempt: number, gens: string[]) =>
  tl(
    taskId,
    `质检未通过，自动重抽第 ${attempt} 次（重新生成：${gens.join('、')}）`,
    `QC failed, auto re-roll ${attempt} (regenerating: ${gens.join(', ')})`,
  );

async function executeTask(taskId: string, signal: AbortSignal) {
  const t = (await repo.tasks.get(taskId))!;
  await loadTaskLang(taskId);
  const owner = await ownerOf(t.project_id);
  // This run's writes to its task row, one after another in call order: the progress writes are throttled and not
  // awaited, so without the queue a slow earlier write could land after a later one and roll the node states back
  let writes: Promise<void> = Promise.resolve();
  const write = (fn: () => Promise<void>) => {
    writes = writes.then(fn).catch((e) => console.error(`[tasks] ${taskId}: write failed: ${(e as Error).message}`));
    return writes;
  };
  const graph = json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] });
  const states = json<Record<string, NodeRunState>>(t.node_states_json, {});
  const providers = json<Record<string, string>>(t.provider, {});
  const order = topoSort(graph) ?? [];
  let lastPersist = 0,
    lastEmit = 0;
  // Throttle DB writes / pushes, but with a trailing flush: otherwise the last of a burst of updates (e.g. "queued in the cloud")
  // is dropped and the UI stays on a stale state during a cold start with no new progress
  let trailing: NodeJS.Timeout | null = null;
  const persist = (force = false) => {
    if (trailing) {
      clearTimeout(trailing);
      trailing = null;
    }
    const progress = taskProgress(graph, states);
    const ts = now();
    let skipped = false;
    if (force || ts - lastPersist > 1000) {
      lastPersist = ts;
      const node_states_json = JSON.stringify(states);
      void write(() => repo.tasks.update(taskId, { node_states_json, progress }));
    } else skipped = true;
    if (force || ts - lastEmit > 300) {
      lastEmit = ts;
      emit({
        type: 'task.progress',
        projectId: t.project_id,
        userId: owner,
        data: { taskId, progress, nodeStates: states },
      });
    } else skipped = true;
    // An update skipped by the throttle must be written later, or the last state (e.g. "waiting for review") is lost
    if (skipped) trailing = setTimeout(() => persist(true), 1100);
  };
  void log(taskId, tl(taskId, `任务开始（${order.length} 个节点）`, `Task started (${order.length} nodes)`));
  await emitTask(taskId);
  let outcome: 'succeeded' | 'failed' | 'cancelled' = 'succeeded';
  let errMsg: string | null = null;
  try {
    // Nodes whose dependencies are met run in parallel (e.g. the "song" and "cover" branches are submitted to the cloud together);
    // if any node fails the other branches are aborted.
    const runAc = new AbortController();
    const onAbort = () => runAc.abort();
    signal.addEventListener('abort', onAbort, { once: true });
    const deps = dependencyEdges(graph);
    const depsOf = (id: string) => deps.filter((e) => e.target === id).map((e) => e.source);
    const run: NodeRun = {
      taskId,
      projectId: t.project_id,
      title: t.title,
      providers,
      graph,
      states,
      signal: runAc.signal,
      started: (nodeId) => void write(() => repo.tasks.update(taskId, { current_node: nodeId })),
      changed: (_nodeId, force) => persist(force),
      retryUpstream: (nodeId, e) => redrawUpstream(nodeId, e),
    };
    const runNode = (nodeId: string) => executeNode(run, nodeId);
    /**
     * QC failed -> auto re-roll: reset the upstream generation nodes (image / video / music), their seed sources, and the nodes
     * between them and the QC node to pending with new seeds; the scheduling loop re-runs them. Returns false if there is no
     * upstream generation node to re-roll.
     */
    const redrawUpstream = (qcId: string, err: RetryUpstreamError) => {
      const plan = planReroll(graph, qcId);
      if (!plan) return false;
      const { gens, reset } = plan;
      const graph_json = JSON.stringify(graph);
      void write(() => repo.tasks.update(taskId, { graph_json }));
      resetForReroll(taskId, states, qcId, reset, err.attempt);
      void log(taskId, rerollMessage(taskId, err.attempt, gens), 'warn', qcId);
      persist(true);
      return true;
    };
    const inflight = new Map<string, Promise<void>>();
    let failure: unknown = null;
    try {
      while (!failure) {
        if (signal.aborted) throw new CancelledError();
        const ready = order.filter(
          (id) => states[id]?.status !== 'succeeded' && !inflight.has(id) && depsOf(id).every((d) => states[d]?.status === 'succeeded'),
        );
        for (const id of ready) {
          inflight.set(
            id,
            runNode(id)
              .catch((e) => {
                // The first real error takes precedence over CancelledErrors caused by the abort
                if (!failure || (failure instanceof CancelledError && !(e instanceof CancelledError))) failure = e;
                runAc.abort();
              })
              .finally(() => inflight.delete(id)),
          );
        }
        if (!inflight.size) break;
        await Promise.race(inflight.values());
      }
      await Promise.allSettled(inflight.values());
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
    if (failure) throw failure;
    persist(true);
    const finishedAt = now();
    await write(async () => {
      await repo.tasks.transition(taskId, ['running'], { status: 'succeeded', progress: 1, current_node: null, finished_at: finishedAt });
    });
    void log(taskId, tl(taskId, '任务完成', 'Task completed'));
  } catch (e) {
    for (const s of Object.values(states)) if (s.status === 'pending' || s.status === 'running') s.status = 'skipped';
    persist(true);
    outcome = e instanceof CancelledError || signal.aborted ? 'cancelled' : 'failed';
    errMsg = outcome === 'failed' ? (e as Error).message : null;
    const finishedAt = now();
    const failed = { status: outcome, error: errMsg, finished_at: finishedAt } as const;
    await write(async () => {
      await repo.tasks.transition(taskId, ['running'], failed);
    });
    void log(
      taskId,
      outcome === 'cancelled' ? tl(taskId, '任务已取消', 'Task cancelled') : tl(taskId, `任务失败：${errMsg}`, `Task failed: ${errMsg}`),
      outcome === 'cancelled' ? 'warn' : 'error',
    );
  }
  await writes;
  await emitTask(taskId);
  await notifyOutcome(t, outcome, errMsg);
}

/** Tell the task's creator how it ended (bell + browser notification); nothing for a cancelled task */
export async function notifyOutcome(t: TaskRow, outcome: 'succeeded' | 'failed' | 'cancelled', errMsg: string | null) {
  const taskId = t.id;
  if (outcome !== 'cancelled' && t.created_by) {
    const assets = await repo.assets.countByTask(taskId);
    await notify(
      t.created_by,
      outcome === 'succeeded'
        ? {
            projectId: t.project_id,
            taskId,
            level: 'success',
            title: tl(taskId, `「${t.title}」已完成`, `"${t.title}" completed`),
            body: assets
              ? tl(taskId, `生成了 ${assets} 个作品，已保存到作品库`, `${assets} result(s) generated and saved to the library`)
              : tl(taskId, '任务已完成', 'Task completed'),
          }
        : {
            projectId: t.project_id,
            taskId,
            level: 'error',
            title: tl(taskId, `「${t.title}」失败`, `"${t.title}" failed`),
            body: errMsg ?? '',
          },
    );
  }
}

// ---------------- Assets ----------------
export { mimeOf };

export async function createAsset(a: {
  projectId: string;
  taskId?: string;
  nodeId?: string;
  kind: string;
  name: string;
  filePath?: string;
  mime?: string;
  text?: string;
  meta?: unknown;
  /** The file is in the store already (upload ingest): not uploaded again */
  stored?: boolean;
}): Promise<string> {
  const id = uid();
  // In the store before the row points at it (cloud: uploaded to media/p/<projectId>/...)
  let size = a.text ? Buffer.byteLength(a.text) : 0;
  if (a.filePath) size = a.stored ? fs.statSync(a.filePath).size : await storeOutput(a.filePath);
  // Long text goes to a blob of the project; the row keeps a summary (asset-text.ts)
  const text = a.text != null ? await storeAssetText(a.projectId, id, a.text) : null;
  await repo.assets.create({
    id,
    project_id: a.projectId,
    task_id: a.taskId ?? null,
    node_id: a.nodeId ?? null,
    kind: a.kind,
    name: a.name.slice(0, 200),
    file_path: a.filePath ?? null,
    mime: a.mime ?? null,
    size,
    text_content: text ? text.text_content : null,
    meta_json: JSON.stringify(text && Object.keys(text.meta).length ? { ...(a.meta as object), ...text.meta } : (a.meta ?? {})),
    favorite: 0,
    created_at: now(),
  });
  // The thumbnail is made before the asset is announced, so its JSON already has the /media thumbnail URL (and a cloud
  // step does not return, freezing its Lambda, with the thumbnail half made)
  if (a.filePath) await thumbOnSave(id).catch(() => {});
  emit({ type: 'asset', projectId: a.projectId, userId: await ownerOf(a.projectId), data: { id } });
  return id;
}

async function assetFile(
  projectId: string,
  ref: unknown,
  kind: 'image' | 'video' | 'audio',
  opts?: { withFolder?: boolean; stored?: boolean },
): Promise<{ path: string; id: string } | null> {
  const id = typeof ref === 'string' ? ref : (ref as MediaRef | undefined)?.assetId;
  if (!id) return null;
  const a = inProject(await repo.assets.get(id), projectId);
  // A local file to read (cloud: the S3 store's downloaded copy; `withFolder`: a 3D asset's whole folder). `stored`
  // (cloud): the stored path, not downloaded: a cloud input the SageMaker provider copies server-side (cloudNode
  // downloads it for any other provider)
  const file =
    opts?.stored && MODE === 'cloud'
      ? a?.file_path && (await statStored(a.file_path))
        ? a.file_path
        : null
      : opts?.withFolder
        ? await readableStoredAsset(a)
        : await readableStored(a?.file_path);
  if (!a || !file) throw new Error(await pl(projectId, `找不到素材 ${id}`, `Asset ${id} not found`));
  if (a.kind !== kind)
    throw new Error(await pl(projectId, `素材 ${id} 类型为 ${a.kind}，需要 ${kind}`, `Asset ${id} is ${a.kind}, expected ${kind}`));
  return { path: file, id };
}

/** Pick by the language of the project owner (when only a project id is at hand). */
const pl = async (projectId: string, zh: string, en: string) => ll(await userIdLang(await ownerOf(projectId)), zh, en);

const str = (v: unknown, d = '') => (typeof v === 'string' ? v : v == null ? d : String(v));
const num = (v: unknown, d: number) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
const textOf = (inputs: Record<string, unknown>, key: string, params: Record<string, unknown>) =>
  inputs[key] !== undefined ? str(inputs[key]) : str(params[key]);
const seedOf = (ctx: ExecCtx, d: number) => {
  const v = ctx.inputs.seed !== undefined ? Number(ctx.inputs.seed) : Number(ctx.params.seed ?? d);
  return Number.isFinite(v) ? Math.trunc(Math.abs(v)) : d;
};

type Executor = (ctx: ExecCtx) => Promise<Record<string, unknown>>;

/**
 * Longest agent turn inside one cloud task step (15-minute Lambda, two minutes kept for start-up and the result), in
 * all: the agent's own time-out only counts silence between updates. One turn is one prompt; the agent nodes ask for
 * a short text (lyrics, a prompt, a storyboard), which takes seconds to a few minutes.
 */
export const agentStepLimit = { ms: 13 * 60_000 };

/** A signal that also aborts after the cloud step limit (none on this machine); `capped()`: that limit is what stopped it */
export function stepCapped(signal: AbortSignal, detach: boolean | undefined) {
  if (!detach) return { signal, capped: () => false };
  const cap = AbortSignal.timeout(agentStepLimit.ms);
  return { signal: AbortSignal.any([signal, cap]), capped: () => cap.aborted && !signal.aborted };
}

async function agentNode(ctx: ExecCtx, promptIn: string | Promise<string>) {
  const prompt = await promptIn;
  ctx.update({ stage: 'agent', message: tl(ctx.taskId, '等待本地 Agent…', 'Waiting for the local agent…'), progress: 0.05 });
  let chars = 0;
  // A cloud task step ends at Lambda's 15 minutes: the turn must end before that, with time to store the result
  const step = stepCapped(ctx.signal, ctx.detach);
  const text = await agentComplete(prompt, {
    projectId: ctx.projectId,
    signal: step.signal,
    onText: (t) => {
      if (t.length - chars > 40) {
        chars = t.length;
        ctx.update({
          message: tl(ctx.taskId, `已写 ${t.length} 字`, `${t.length} characters written`),
          progress: Math.min(0.95, 0.1 + t.length / 2500),
        });
      }
    },
  }).catch((e) => {
    if (!step.capped()) throw e;
    const min = Math.round(agentStepLimit.ms / 60_000);
    throw new Error(
      tl(ctx.taskId, `Agent 没有在 ${min} 分钟内写完（云端单步上限）`, `The agent did not finish within ${min} min (the cloud step limit)`),
      { cause: e },
    );
  });
  if (!text) throw new Error(tl(ctx.taskId, 'Agent 返回为空', 'The agent returned nothing'));
  ctx.log(tl(ctx.taskId, `Agent 输出 ${text.length} 字`, `Agent output ${text.length} characters`));
  return stripFences(text);
}

/** Shared cloud generation node: take a slot -> provider.run -> store the results */
type JobInput = ProviderJob extends infer J ? (J extends ProviderJob ? Omit<J, 'jobId' | 'outDir' | 'resume'> : never) : never;
/** Type of a node within a task (used by multi-endpoint routing) */
const nodeTypeOf = async (taskId: string, nodeId: string) => {
  const g = json<WorkflowGraph>((await repo.tasks.get(taskId))?.graph_json ?? '{}', {
    nodes: [],
    edges: [],
  });
  return { graph: g, type: g.nodes.find((n) => n.id === nodeId)?.type ?? '' };
};

// External generation services (./saas, not part of the public sample): optional, non-literal specifier
const SAAS_MODULE = './saas/index.ts';
interface SaasModule {
  runSaas(
    ctx: {
      taskId: string;
      projectId: string;
      nodeId: string;
      outDir: string;
      state: NodeRunState;
      signal: AbortSignal;
      detach?: boolean;
      update(p: Partial<NodeRunState>): void;
      saveResume(r: Record<string, unknown> | undefined): void;
      log(m: string, level?: 'info' | 'warn' | 'error'): void;
      tl(zh: string, en: string): string;
    },
    model: string,
    job: ProviderJob,
  ): Promise<ProviderResult>;
}
let saasMod: Promise<SaasModule> | null = null;
const loadSaas = (): Promise<SaasModule> =>
  (saasMod ??= import(SAAS_MODULE).catch((e) => {
    saasMod = null;
    throw e;
  }));

/** Job id of a node's cloud job (the SageMaker InferenceId is cut from it) */
export const nodeJobId = (taskId: string, nodeId: string) => `${taskId}.${nodeId}`;

/**
 * Cloud: the job's input files as local files (the stored ones downloaded), for a provider that reads them here (mock,
 * an external service). The SageMaker provider gets the stored paths and copies them server-side. Local: unchanged.
 */
async function readableInputs(job: JobInput): Promise<JobInput> {
  if (MODE !== 'cloud') return job;
  const j = { ...job } as JobInput & { source?: string; audio?: string; ref?: string; editImage?: string; conditions?: LocalCondition[] };
  for (const k of ['source', 'audio', 'ref', 'editImage'] as const) if (j[k]) j[k] = await readablePath(j[k]);
  if (j.conditions) j.conditions = await Promise.all(j.conditions.map(async (c) => ({ ...c, localPath: await readablePath(c.localPath) })));
  return j;
}

async function cloudNode(ctx: ExecCtx, moduleIn: ModuleKind, job: JobInput): Promise<ProviderResult> {
  // The node is set to another source (an external service): no endpoint, no routing
  const source = str(ctx.params.source);
  if (source || providerFor(moduleIn, ctx.providers[moduleIn]).kind !== 'sagemaker') job = await readableInputs(job);
  if (source) {
    const saas = await loadSaas().catch((e) => {
      throw new Error(
        tl(
          ctx.taskId,
          `这个节点选了外部服务，但外部服务模块不可用：${e.message}`,
          `This node uses an external service, which is not available: ${e.message}`,
        ),
        { cause: e },
      );
    });
    ctx.state.runDir ??= String(Date.now());
    return saas.runSaas(
      {
        taskId: ctx.taskId,
        projectId: ctx.projectId,
        nodeId: ctx.nodeId,
        outDir: path.join(ASSETS_DIR, ctx.projectId, ctx.taskId, ctx.nodeId, String(ctx.state.runDir)),
        state: ctx.state,
        signal: ctx.signal,
        detach: ctx.detach,
        update: (p) => ctx.update(p),
        saveResume: (r) => {
          ctx.state.resume = r;
          ctx.update({});
        },
        log: (m, level) => ctx.log(m, level),
        tl: (zh, en) => tl(ctx.taskId, zh, en),
      },
      source,
      { ...job, jobId: nodeJobId(ctx.taskId, ctx.nodeId), outDir: '' } as ProviderJob,
    );
  }
  // Multi-endpoint: a node may have several candidate modules (e.g. video upscale prefers "Video · generate + upscale" and
  // falls back to the image endpoint); switch to the module chosen by the task's routing
  let module = moduleIn;
  if (!ctx.state.route && ctx.providers[moduleIn] === 'sagemaker') {
    const { graph, type } = await nodeTypeOf(ctx.taskId, ctx.nodeId);
    const r = (await routeFor(ctx.taskId, graph)).routes[ctx.nodeId];
    if (r && r.module !== moduleIn && NODE_CAPS[type]?.some((o) => o.module === r.module) && ctx.providers[r.module] === 'sagemaker')
      module = r.module;
  } else if (ctx.state.route) module = ctx.state.route.module;
  if (module !== moduleIn) job = { ...job, module } as JobInput;
  const provider = providerFor(module, ctx.providers[module]);
  ctx.update({
    stage: 'queued',
    message:
      provider.kind === 'mock'
        ? tl(ctx.taskId, '演示模式（mock）', 'Demo mode (mock)')
        : tl(ctx.taskId, '等待提交到云端', 'Waiting to submit to the cloud'),
    progress: 0,
  });
  const release = await acquireSlot(module, provider, ctx.signal);
  const scaledDownLog = (m: string) => log(ctx.taskId, m, /失败|fail/i.test(m) ? 'warn' : 'info');
  let releaseEndpoint: (() => void) | null = null;
  let costFrom: { at: number; endpointName: string } | null = null;
  let detached = false;
  try {
    // One directory per run: auto re-roll / retry runs the same node several times and must not overwrite files.
    // Re-attaching after a server restart reuses the previous directory.
    ctx.state.runDir ??= String(Date.now());
    const outDir = path.join(ASSETS_DIR, ctx.projectId, ctx.taskId, ctx.nodeId, String(ctx.state.runDir));
    let endpointName: string | undefined;
    if (provider.kind === 'sagemaker') {
      // Multi-endpoint: route by the whole task's capability needs (stored in the node state, reused after restart)
      if (!ctx.state.route) {
        const { graph } = await nodeTypeOf(ctx.taskId, ctx.nodeId);
        const plan = await routeFor(ctx.taskId, graph);
        const r = plan.routes[ctx.nodeId];
        if (r && r.module === module) ctx.state.route = { module: r.module, endpointName: r.endpointName, cap: r.cap };
        for (const n of plan.notes) if (n.startsWith(ctx.nodeId) || !/^[\w-]+[：:]/.test(n)) ctx.log(n, 'warn');
      }
      endpointName = ctx.state.route?.endpointName;
      if (endpointName) {
        if (!ctx.state.resume) ctx.log(tl(ctx.taskId, `分配到 Endpoint ${endpointName}`, `Assigned to endpoint ${endpointName}`));
        // Resource gate: queue when a new instance is needed but the module concurrency / instance quota is exceeded
        // (already-submitted jobs take their slot directly without waiting)
        releaseEndpoint = await acquireEndpoint(
          endpointName,
          ctx.signal,
          (reason) =>
            ctx.state.resume
              ? undefined
              : ctx.update({ stage: 'waiting_resource', message: tl(ctx.taskId, `资源队列：${reason}`, `Resource queue: ${reason}`) }),
          scaledDownLog,
          taskLang(ctx.taskId),
        );
      }
    }
    // Cost accounting starts once the endpoint is acquired (time spent queueing for resources is not counted); a cloud
    // step completing a detached job charges from when the step that submitted it acquired the endpoint
    if (endpointName) costFrom = { at: ctx.state.billedFrom ?? Date.now(), endpointName };
    for (let attempt = 0; ; attempt++) {
      try {
        return await provider.run(
          { ...job, jobId: nodeJobId(ctx.taskId, ctx.nodeId), outDir, resume: ctx.state.resume, endpointName } as ProviderJob,
          {
            onProgress: (g) =>
              ctx.update({ detail: g, stage: g.stage, message: g.message ?? g.stage_label, progress: Math.min(0.99, g.progress ?? 0) }),
            onResumeState: (s) => {
              ctx.state.resume = s;
              ctx.update({});
            },
            log: (m, level) => ctx.log(m, level),
            detachAfterSubmit: ctx.detach,
          },
          ctx.signal,
        );
      } catch (e) {
        if (e instanceof DetachedError) {
          detached = true;
          throw e;
        }
        // Insufficient capacity -> retry on another endpoint with the same capabilities but a different instance type (at most 2 times)
        if (e instanceof ResubmitError && attempt < 2) {
          ctx.log(e.message, 'warn');
          ctx.state.resume = undefined;
          ctx.state.runDir = String(Date.now());
          continue;
        }
        if (!(e instanceof RerouteError) || attempt >= 2) throw e;
        ctx.log(
          tl(
            ctx.taskId,
            `${endpointName} 扩容失败（容量不足），改用 ${e.endpointName} 重试`,
            `${endpointName} failed to scale up (insufficient capacity), retrying on ${e.endpointName}`,
          ),
          'warn',
        );
        releaseEndpoint?.();
        if (costFrom) await chargeCost(ctx, module, costFrom);
        endpointName = e.endpointName;
        ctx.state.route = { ...ctx.state.route, module, endpointName };
        ctx.state.resume = undefined;
        ctx.state.runDir = String(Date.now());
        releaseEndpoint = await acquireEndpoint(
          endpointName,
          ctx.signal,
          (reason) =>
            ctx.update({ stage: 'waiting_resource', message: tl(ctx.taskId, `资源队列：${reason}`, `Resource queue: ${reason}`) }),
          scaledDownLog,
          taskLang(ctx.taskId),
        );
        costFrom = { at: Date.now(), endpointName };
      }
    }
  } finally {
    // Detached: the instance keeps working for this node; the step that completes it charges the whole span
    if (costFrom && detached) ctx.state.billedFrom = costFrom.at;
    else if (costFrom) {
      await chargeCost(ctx, module, costFrom);
      delete ctx.state.billedFrom;
    }
    releaseEndpoint?.();
    release();
  }
}

async function musicNode(ctx: ExecCtx, mode: 'generate' | 'plan') {
  const p = ctx.params;
  const abcIn = ctx.inputs.abc !== undefined ? str(ctx.inputs.abc) : null;
  const req: MusicRequest = {
    mode,
    style: str(ctx.inputs.style).trim(),
    lyrics: str(ctx.inputs.lyrics),
    cot: str(p.cot, 'full') as MusicRequest['cot'],
    seed: seedOf(ctx, 831001),
    duration_seconds: Number(p.duration_seconds) > 0 ? Math.min(600, Math.max(10, Number(p.duration_seconds))) : null,
    abc: abcIn?.trim() ? abcIn : null,
    cfg_scale: p.cfg_scale === null || p.cfg_scale === undefined || p.cfg_scale === '' ? null : Number(p.cfg_scale),
    abc_sampling: (p.abc_sampling as object) ?? null,
    semantic_sampling: (p.semantic_sampling as object) ?? null,
    output_format: str(p.output_format, 'flac') as MusicRequest['output_format'],
  };
  if (!req.style) throw new Error(tl(ctx.taskId, '风格为空', 'Style is empty'));
  if (!req.lyrics.trim()) throw new Error(tl(ctx.taskId, '歌词为空', 'Lyrics are empty'));
  if (req.abc && req.cot === 'off') {
    req.cot = 'full';
    ctx.log(tl(ctx.taskId, 'cot=off 不能使用乐谱，已切换为 full', 'cot=off cannot use a score; switched to full'), 'warn');
  }
  const res = await cloudNode(ctx, 'music', { module: 'music', request: req });
  // Parameters the runtime ignored because it doesn't support them (e.g. ACE-Step has no score planning): record them in the task log
  for (const w of (res.meta?.warnings as string[] | undefined) ?? []) ctx.log(w, 'warn');
  if (mode === 'plan') return { abc: res.abc ?? '' };
  const f = res.files[0];
  if (!f) throw new Error(tl(ctx.taskId, '云端未返回音频', 'The cloud returned no audio'));
  const name = `${ctx.title} · seed ${req.seed}`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'audio',
    name,
    filePath: f.path,
    mime: mimeOf(f.format),
    meta: {
      module: 'music',
      request: req,
      abc: res.abc,
      seconds: f.seconds,
      sampleRate: f.sampleRate,
      format: f.format,
      s3Uri: f.s3Uri,
      ...res.meta,
    },
  });
  return { audio: { assetId, kind: 'audio', name, seconds: f.seconds, format: f.format } satisfies MediaRef, abc: res.abc ?? '' };
}

/** Upscale: upstream image / video -> Real-ESRGAN on the image endpoint -> new asset */
async function upscaleNode(ctx: ExecCtx, kind: 'image' | 'video') {
  const src = await assetFile(ctx.projectId, ctx.inputs[kind], kind);
  if (!src)
    throw new Error(
      kind === 'image'
        ? tl(ctx.taskId, '没有连接要放大的图片', 'No image connected to upscale')
        : tl(ctx.taskId, '没有连接要放大的视频', 'No video connected to upscale'),
    );
  // Backward compatible with the old `scale` param; new `size` = 'x2' | 'x4' | target long-edge pixels
  const size = upscaleSizeOf(ctx.params.size ?? (ctx.params.scale ? `x${ctx.params.scale}` : 'x2'));
  const model = str(ctx.params.model) || undefined;
  // SeedVR2 has tighter caps (image 4096, video 2560 / 1920): clamp a larger preset (e.g. 4K) instead of failing the job
  const cap = upscaleMaxEdge(kind, model);
  if (size.target && size.target > cap) size.target = cap;
  const scaleLabel = size.target
    ? kind === 'video'
      ? tl(
          ctx.taskId,
          `长边 ${size.target}（≈${size.target >= 3840 ? '4K' : size.target >= 2560 ? '2K' : '1080p'}）`,
          `long edge ${size.target} (≈${size.target >= 3840 ? '4K' : size.target >= 2560 ? '2K' : '1080p'})`,
        )
      : tl(ctx.taskId, `长边 ${size.target}px`, `long edge ${size.target}px`)
    : `×${size.scale}`;
  const srcMeta = json<Record<string, any>>((await repo.assets.get(src.id))?.meta_json ?? '{}', {});
  const res = await cloudNode(ctx, 'image', { module: 'image', request: { task: 'upscale', kind, model, ...size }, source: src.path });
  const f = res.files[0];
  if (!f) throw new Error(tl(ctx.taskId, '云端未返回超分结果', 'The cloud returned no upscale result'));
  const name = `${ctx.title} · ${f.width}×${f.height}`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind,
    name,
    filePath: f.path,
    mime: mimeOf(f.format),
    meta: {
      module: kind,
      upscale: { ...size, model, from: src.id, fromSize: srcMeta.width ? `${srcMeta.width}×${srcMeta.height}` : undefined },
      request: srcMeta.request,
      width: f.width,
      height: f.height,
      seconds: f.seconds,
      fps: f.fps,
      format: f.format,
      s3Uri: f.s3Uri,
      ...res.meta,
    },
  });
  ctx.log(
    tl(
      ctx.taskId,
      `超分完成：${scaleLabel}${model ? `（${model}）` : ''} → ${f.width}×${f.height}`,
      `Upscale done: ${scaleLabel}${model ? ` (${model})` : ''} → ${f.width}×${f.height}`,
    ),
  );
  return { [kind]: { assetId, kind, name, width: f.width, height: f.height, format: f.format } satisfies MediaRef };
}

async function lipsyncNode(ctx: ExecCtx) {
  const src = await assetFile(ctx.projectId, ctx.inputs.video, 'video');
  if (!src) throw new Error(tl(ctx.taskId, '没有连接要对口型的视频', 'No video connected for lip sync'));
  const voice = await assetFile(ctx.projectId, ctx.inputs.audio, 'audio');
  if (!voice) throw new Error(tl(ctx.taskId, '没有连接语音 / 歌声音频', 'No speech / singing audio connected'));
  const p = ctx.params;
  const request: LipsyncRequest = {
    task: 'lipsync',
    fit: p.fit === 'audio' ? 'audio' : 'video',
    audio_offset: Math.max(0, num(p.audio_offset, 0)),
    steps: Math.round(num(p.steps, 20)),
    guidance: num(p.guidance, 1.5),
    seed: Math.round(num(p.seed, 1247)),
  };
  const srcMeta = json<Record<string, any>>((await repo.assets.get(src.id))?.meta_json ?? '{}', {});
  const res = await cloudNode(ctx, 'video', { module: 'video', request, source: src.path, audio: voice.path });
  const f = res.files[0];
  if (!f) throw new Error(tl(ctx.taskId, '云端未返回对口型结果', 'The cloud returned no lip-sync result'));
  const name = `${ctx.title} · ${tl(ctx.taskId, '对口型', 'Lip sync')}`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'video',
    name,
    filePath: f.path,
    mime: mimeOf(f.format),
    meta: {
      module: 'video',
      lipsync: { ...request, from: src.id, audio: voice.id },
      request: srcMeta.request,
      width: f.width,
      height: f.height,
      seconds: f.seconds,
      fps: f.fps,
      format: f.format,
      s3Uri: f.s3Uri,
      ...res.meta,
    },
  });
  ctx.log(
    tl(
      ctx.taskId,
      `对口型完成：${f.width}×${f.height} · ${Number(f.seconds ?? 0).toFixed(1)}s`,
      `Lip sync done: ${f.width}×${f.height} · ${Number(f.seconds ?? 0).toFixed(1)}s`,
    ),
  );
  return { video: { assetId, kind: 'video', name, width: f.width, height: f.height, format: f.format } satisfies MediaRef };
}

/**
 * Instance time already charged per endpoint, kept in the repository (cloud task steps run in separate Lambdas).
 * Steps waiting on the same endpoint at the same time share its instance, so each one is charged only for the part of
 * its wait no other step has paid for yet: four AI shots queued on one endpoint for an hour cost one instance-hour,
 * not four.
 */
export async function unchargedSeconds(endpointName: string, from: number, to: number) {
  return (await repo.costSpans.claim(endpointName, from, to, Date.now())) / 1000;
}

async function chargeCost(ctx: ExecCtx, module: ModuleKind, from: { at: number; endpointName: string }) {
  const e = moduleEndpoints(module).find((x) => x.endpointName === from.endpointName);
  if (!e) return;
  const seconds = await unchargedSeconds(from.endpointName, from.at, Date.now());
  try {
    // Kept on the node too, so the performance view can say which step cost what
    const usd = await recordTaskCost(ctx.taskId, e.instanceType, seconds);
    ctx.state.costUsd = (ctx.state.costUsd ?? 0) + usd;
  } catch (err) {
    ctx.log(`cost not recorded: ${(err as Error).message}`, 'warn');
  }
}

/** Output directory of a local node (same as cloud nodes: one directory per run, so re-rolls / retries don't overwrite each other) */
function localOutDir(ctx: ExecCtx) {
  ctx.state.runDir ??= String(Date.now());
  const dir = path.join(ASSETS_DIR, ctx.projectId, ctx.taskId, ctx.nodeId, String(ctx.state.runDir));
  // Created here, so a node can write into it before its renderer runs (the muser project file does)
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function frameNode(ctx: ExecCtx) {
  const src = await assetFile(ctx.projectId, ctx.inputs.video, 'video');
  if (!src) throw new Error(tl(ctx.taskId, '没有连接视频', 'No video connected'));
  const at: FrameAt = ctx.params.at === 'first' ? 'first' : ctx.params.at === 'time' ? Math.max(0, num(ctx.params.time, 0)) : 'last';
  ctx.update({ stage: 'running', message: tl(ctx.taskId, '截取画面', 'Grabbing frame'), progress: 0.3 });
  const out = path.join(localOutDir(ctx), 'frame.png');
  const f = await extractFrame(src.path, at, out);
  const label =
    at === 'first'
      ? tl(ctx.taskId, '首帧', 'first frame')
      : at === 'last'
        ? tl(ctx.taskId, '尾帧', 'last frame')
        : `${Number(at).toFixed(1)}s`;
  const name = `${ctx.title} · ${label}`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'image',
    name,
    filePath: out,
    mime: 'image/png',
    meta: { module: 'image', frame: { from: src.id, at: f.at }, width: f.width, height: f.height, format: 'png' },
  });
  ctx.log(tl(ctx.taskId, `截取${label}：${f.width}×${f.height}`, `Grabbed ${label}: ${f.width}×${f.height}`));
  return { image: { assetId, kind: 'image', name, width: f.width, height: f.height, format: 'png' } satisfies MediaRef };
}

async function trimNode(ctx: ExecCtx) {
  const src = await assetFile(ctx.projectId, ctx.inputs.video, 'video');
  if (!src) throw new Error(tl(ctx.taskId, '没有连接视频', 'No video connected'));
  const start = Math.max(0, num(ctx.params.start, 0));
  const dur = Math.max(0, num(ctx.params.duration, 0));
  ctx.update({ stage: 'running', message: tl(ctx.taskId, '截取片段', 'Trimming clip'), progress: 0.3 });
  const out = path.join(localOutDir(ctx), 'clip.mp4');
  const v = await trimVideo(src.path, start, dur || undefined, out);
  const name = `${ctx.title} · ${v.start.toFixed(1)}s+${v.seconds.toFixed(1)}s`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'video',
    name,
    filePath: out,
    mime: 'video/mp4',
    meta: {
      module: 'video',
      trim: { from: src.id, start: v.start, duration: v.seconds },
      width: v.width,
      height: v.height,
      seconds: v.seconds,
      fps: v.fps,
      format: 'mp4',
    },
  });
  ctx.log(
    tl(
      ctx.taskId,
      `截取片段：${v.start.toFixed(1)}s 起 ${v.seconds.toFixed(1)}s`,
      `Trimmed clip: ${v.seconds.toFixed(1)}s from ${v.start.toFixed(1)}s`,
    ),
  );
  return {
    video: { assetId, kind: 'video', name, width: v.width, height: v.height, seconds: v.seconds, format: 'mp4' } satisfies MediaRef,
  };
}

// Code-generated animation lives in ./motion (left out of the public sample: Remotion is source-available, not OSI
// open source). Loaded on first use through a non-literal specifier so the sample still builds without it.
const MOTION_MODULE = './motion/index.ts';
let motionMod: Promise<any> | null = null;
async function motionNode(ctx: ExecCtx, entry: 'motionSceneNode' | 'bgmNode' = 'motionSceneNode') {
  motionMod ??= import(MOTION_MODULE).catch((e) => {
    motionMod = null;
    throw new Error(tl(ctx.taskId, `代码动画模块不可用：${e.message}`, `Code animation is not available: ${e.message}`), { cause: e });
  });
  const m = await motionMod;
  // Whether this node feeds a film as its music bed (then its length must match the film)
  const g = json<WorkflowGraph>((await repo.tasks.get(ctx.taskId))?.graph_json, {
    nodes: [],
    edges: [],
  });
  const bed = g.edges.some((e) => e.source === ctx.nodeId && e.targetHandle === 'bgm');
  const run = entry === 'bgmNode' ? m.bgmNode : m.motionSceneNode;
  return run({
    ...ctx,
    standalone: !bed,
    tl: (zh: string, en: string) => tl(ctx.taskId, zh, en),
    outDir: () => localOutDir(ctx),
    // Scenes read a 3D asset's model code and meta from its folder
    assetFile: (ref: unknown, kind: 'image' | 'video' | 'audio') => assetFile(ctx.projectId, ref, kind, { withFolder: true }),
    createAsset: async (a: { kind: string; name: string; filePath: string; mime: string; meta: unknown }) => {
      // The files next to it go too (cloud): the muser project of a procedural song (motion/routes.ts reads it)
      await storeTree(path.dirname(a.filePath), [a.filePath]);
      return createAsset({ projectId: ctx.projectId, taskId: ctx.taskId, nodeId: ctx.nodeId, ...a });
    },
    // Cloud task steps: through RenderRunner, a render that is not cached handed to the state machine's Render state
    render: ctx.detach ? (job: unknown, opts: Record<string, unknown>) => parkedRender(ctx, job, opts) : undefined,
  });
}

const MOTION_RUNNER_MODULE = './motion/runner.ts';
/** A scene render in a cloud task step: cached -> the file; otherwise parked (ParkedError render); after the Render state, its result */
async function parkedRender(ctx: ExecCtx, job: unknown, opts: Record<string, unknown>) {
  const { renderRunner } = await import(MOTION_RUNNER_MODULE);
  const runner = await renderRunner();
  const r = await runner.renderScene(job, { ...opts, park: { results: ctx.previous?.results } });
  if (r.out.file) return { file: r.out.file as string, cached: r.cached as boolean, seconds: r.seconds as number };
  const file = path.join(localOutDir(ctx), 'render.mp4');
  await runner.download(r.out.key, file);
  return { file, cached: r.cached as boolean, seconds: r.seconds as number };
}

const taskOwner = async (taskId: string) => (await repo.tasks.get(taskId))?.created_by ?? '';

/** Character -> appearance text + main reference image (copied into this project as an asset so it can feed first frame / reference inputs) */
async function characterNode(ctx: ExecCtx) {
  const id = str(ctx.params.characterId);
  if (!id) throw new Error(tl(ctx.taskId, '请选择一个角色', 'Please choose a character'));
  const r = await characterRow(await taskOwner(ctx.taskId), id);
  const out: Record<string, unknown> = { text: characterText(r, taskLang(ctx.taskId)) };
  const img = mainImage(r);
  const imgFile = await readableStored(img?.file);
  if (img && imgFile) {
    const dest = path.join(localOutDir(ctx), `character${path.extname(img.file)}`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(imgFile, dest);
    const name = `${r.name} · ${tl(ctx.taskId, '参考图', 'Reference')}`;
    const assetId = await createAsset({
      projectId: ctx.projectId,
      taskId: ctx.taskId,
      nodeId: ctx.nodeId,
      kind: 'image',
      name,
      filePath: dest,
      mime: mimeOf(path.extname(dest).slice(1) || 'png'),
      meta: { module: 'image', character: r.id, width: img.width, height: img.height },
    });
    out.image = { assetId, kind: 'image', name, width: img.width, height: img.height } satisfies MediaRef;
  }
  return out;
}

async function attachNode(ctx: ExecCtx) {
  const src = await assetFile(ctx.projectId, ctx.inputs.image, 'image');
  if (!src) throw new Error(tl(ctx.taskId, '没有连接图片', 'No image connected'));
  const id = str(ctx.params.characterId);
  if (!id) throw new Error(tl(ctx.taskId, '请选择要存入的角色', 'Please choose the character to save to'));
  const role = (
    ['main', 'turnaround', 'expressions', 'other'].includes(str(ctx.params.role)) ? str(ctx.params.role) : 'other'
  ) as CharImageRole;
  const ref = ctx.inputs.image as MediaRef;
  const c = await addCharacterImage(await taskOwner(ctx.taskId), id, src.path, role, { width: ref.width, height: ref.height });
  ctx.log(tl(ctx.taskId, `已存入角色「${c.name}」（${role}）`, `Saved to character "${c.name}" (${role})`));
  return { image: ref };
}

async function composeNode(ctx: ExecCtx) {
  const p = ctx.params;
  const clips: { path: string; id: string }[] = [];
  for (let i = 1; i <= 8; i++) {
    const f = await assetFile(ctx.projectId, ctx.inputs[`clip_${i}`], 'video');
    if (f) clips.push(f);
  }
  if (!clips.length) throw new Error(tl(ctx.taskId, '没有连接任何视频片段', 'No video clips connected'));
  const bgm = await assetFile(ctx.projectId, ctx.inputs.bgm, 'audio');
  const mode = str(p.audio, 'duck');
  const lens = clips.map((c) => probeVideo(c.path).seconds);
  const total = lens.reduce((a, s) => a + s, 0);
  const subtitles = parseCues(textOf(ctx.inputs, 'subtitles', p), total);
  // Soft captions of code-animation scenes (kept out of the picture): placed where each clip starts in the film
  if (!subtitles.length) {
    const overlap = p.transition === 'fade' ? num(p.transition_seconds, 0.5) : 0;
    let at = 0;
    const metaOf = new Map((await Promise.all(clips.map((c) => repo.assets.get(c.id)))).map((x, i) => [clips[i].id, x?.meta_json]));
    clips.forEach((c, i) => {
      const meta = json<{ motion?: { soft?: boolean; cues?: { start: number; end: number; text: string }[] } }>(
        metaOf.get(c.id) ?? '{}',
        {},
      );
      for (const q of meta.motion?.soft ? (meta.motion.cues ?? []) : [])
        subtitles.push({ start: at + q.start, end: at + Math.min(q.end, lens[i]), text: q.text });
      at += lens[i] - overlap;
    });
    if (subtitles.length)
      ctx.log(tl(ctx.taskId, `外挂字幕：${subtitles.length} 条，来自各镜头`, `Soft subtitles: ${subtitles.length} from the scenes`));
  }
  ctx.update({
    stage: 'encoding',
    message: tl(
      ctx.taskId,
      `拼接 ${clips.length} 段${bgm ? ' + 配乐' : ''}${subtitles.length ? ' + 字幕' : ''}`,
      `Joining ${clips.length} clips${bgm ? ' + music' : ''}${subtitles.length ? ' + subtitles' : ''}`,
    ),
    progress: 0.2,
  });
  const out = path.join(localOutDir(ctx), 'film.mp4');
  const v = await composeVideo(
    clips.map((c) => c.path),
    out,
    {
      transition: p.transition === 'fade' ? 'fade' : 'cut',
      transitionSeconds: num(p.transition_seconds, 0.5),
      bgm: bgm?.path,
      bgmVolume: num(p.bgm_volume, 0.6),
      bgmOffset: Math.max(0, num(p.bgm_offset, 0)),
      keepAudio: mode !== 'mute',
      duck: mode === 'duck',
      fadeOut: num(p.fade_out, 1),
      subtitles,
      loudness: p.loudness === undefined || p.loudness === 'off' ? 0 : num(p.loudness, 0),
    },
  );
  const name = `${ctx.title} · ${tl(ctx.taskId, '成片', 'Final cut')} ${v.seconds.toFixed(1)}s`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'video',
    name,
    filePath: out,
    mime: 'video/mp4',
    meta: {
      module: 'video',
      compose: { clips: clips.map((c) => c.id), bgm: bgm?.id, transition: p.transition, audio: mode, subtitles: subtitles.length },
      width: v.width,
      height: v.height,
      seconds: v.seconds,
      fps: v.fps,
      format: 'mp4',
    },
  });
  if (v.srt)
    await createAsset({
      projectId: ctx.projectId,
      taskId: ctx.taskId,
      nodeId: ctx.nodeId,
      kind: 'text',
      name: `${name} · ${tl(ctx.taskId, '字幕', 'Subtitles')}.srt`,
      text: fs.readFileSync(v.srt, 'utf8'),
    });
  ctx.log(
    tl(
      ctx.taskId,
      `成片完成：${clips.length} 段 → ${v.seconds.toFixed(1)}s${subtitles.length ? `，${subtitles.length} 条字幕` : ''}`,
      `Final cut done: ${clips.length} clips → ${v.seconds.toFixed(1)}s${subtitles.length ? `, ${subtitles.length} subtitles` : ''}`,
    ),
  );
  return {
    video: { assetId, kind: 'video', name, width: v.width, height: v.height, seconds: v.seconds, format: 'mp4' } satisfies MediaRef,
  };
}

async function gridSplitNode(ctx: ExecCtx) {
  const src = await assetFile(ctx.projectId, ctx.inputs.image, 'image');
  if (!src) throw new Error(tl(ctx.taskId, '没有连接宫格图', 'No grid image connected'));
  const m = /^(\d)x(\d)$/.exec(str(ctx.params.grid, '3x3'));
  const rows = Math.min(5, Math.max(1, Number(m?.[1] ?? 3))),
    cols = Math.min(5, Math.max(1, Number(m?.[2] ?? 3)));
  const inset = Math.min(0.05, Math.max(0, num(ctx.params.inset, 0.6) / 100));
  ctx.update({ stage: 'running', message: tl(ctx.taskId, `切分 ${rows}×${cols}`, `Splitting ${rows}×${cols}`), progress: 0.3 });
  const cells = await splitGrid(src.path, rows, cols, localOutDir(ctx), inset);
  const pick = Math.min(cells.length, Math.max(1, Math.round(num(ctx.params.pick, 1))));
  let chosen: MediaRef | null = null;
  for (const [i, c] of cells.entries()) {
    const name = `${ctx.title} · ${tl(ctx.taskId, `第 ${i + 1} 格`, `Cell ${i + 1}`)}`;
    const assetId = await createAsset({
      projectId: ctx.projectId,
      taskId: ctx.taskId,
      nodeId: ctx.nodeId,
      kind: 'image',
      name,
      filePath: c.path,
      mime: 'image/png',
      meta: { module: 'image', grid: { from: src.id, rows, cols, cell: i + 1 }, width: c.width, height: c.height, format: 'png' },
    });
    if (i + 1 === pick) chosen = { assetId, kind: 'image', name, width: c.width, height: c.height, format: 'png' };
  }
  ctx.log(
    tl(
      ctx.taskId,
      `宫格切分 ${rows}×${cols} → ${cells.length} 张，输出第 ${pick} 格`,
      `Grid split ${rows}×${cols} → ${cells.length} images, outputting cell ${pick}`,
    ),
  );
  return { image: chosen! };
}

/** Wan2.2 video generation (the `wan` capability of the "Video · Wan2.2" endpoint) */
async function wanNode(ctx: ExecCtx) {
  const p = ctx.params;
  const prompt = textOf(ctx.inputs, 'prompt', p).trim();
  if (!prompt) throw new Error(tl(ctx.taskId, '提示词为空', 'Prompt is empty'));
  const first = await assetFile(ctx.projectId, ctx.inputs.first_frame, 'image', { stored: true });
  const conds: LocalCondition[] = first ? [{ type: 'image', role: 'keyframe', frame_index: 0, localPath: first.path }] : [];
  const duration = Math.max(1, Math.min(5, num(p.duration_seconds, 5)));
  const request = {
    task: (first ? 'wan-i2v' : 'wan-t2v') as any,
    prompt,
    negative_prompt: str(p.negative_prompt).trim() || undefined,
    target: {
      short_edge: Number(p.short_edge) >= 720 ? 720 : 480,
      aspect_ratio: str(p.aspect_ratio, '16:9') === 'auto' ? '16:9' : str(p.aspect_ratio, '16:9'),
      duration_seconds: duration,
    },
    seed: seedOf(ctx, 0),
    steps: Math.round(num(p.steps, 20)),
  };
  ctx.log(
    tl(
      ctx.taskId,
      `Wan2.2 ${first ? '图生视频' : '文生视频'}，${request.target.short_edge}p · ${duration}s`,
      `Wan2.2 ${first ? 'image-to-video' : 'text-to-video'}, ${request.target.short_edge}p · ${duration}s`,
    ),
  );
  const res = await cloudNode(ctx, 'video', { module: 'video', request, conditions: conds } as any);
  const f = res.files[0];
  if (!f) throw new Error(tl(ctx.taskId, '云端未返回视频', 'The cloud returned no video'));
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'video',
    name: `${ctx.title} · Wan2.2`,
    filePath: f.path,
    mime: 'video/mp4',
    meta: {
      module: 'video',
      model: 'wan2.2-a14b',
      request,
      seconds: f.seconds,
      width: f.width,
      height: f.height,
      fps: f.fps,
      s3Uri: f.s3Uri,
      ...res.meta,
    },
  });
  return {
    video: {
      assetId,
      kind: 'video',
      name: `${ctx.title} · Wan2.2`,
      seconds: f.seconds,
      width: f.width,
      height: f.height,
      format: 'mp4',
    } satisfies MediaRef,
  };
}

/** Digital human: portrait + voice -> talking / singing video (the `avatar` capability of the "Video · digital human" endpoint) */
async function avatarNode(ctx: ExecCtx) {
  const img = await assetFile(ctx.projectId, ctx.inputs.image, 'image');
  if (!img) throw new Error(tl(ctx.taskId, '没有连接人像', 'No portrait connected'));
  const voice = await assetFile(ctx.projectId, ctx.inputs.audio, 'audio');
  if (!voice) throw new Error(tl(ctx.taskId, '没有连接语音 / 歌声', 'No speech / singing connected'));
  const request: AvatarRequest = {
    task: 'avatar',
    prompt: textOf(ctx.inputs, 'prompt', ctx.params).trim() || undefined,
    resolution: Number(ctx.params.resolution) >= 720 ? 720 : 480,
    steps: Math.round(num(ctx.params.steps, 20)),
    seed: Math.round(num(ctx.params.seed, 42)),
  };
  ctx.log(tl(ctx.taskId, `数字人（InfiniteTalk）${request.resolution}p`, `Digital human (InfiniteTalk) ${request.resolution}p`));
  const res = await cloudNode(ctx, 'video', { module: 'video', request, source: img.path, audio: voice.path } as any);
  const f = res.files[0];
  if (!f) throw new Error(tl(ctx.taskId, '云端未返回视频', 'The cloud returned no video'));
  const name = `${ctx.title} · ${tl(ctx.taskId, '数字人', 'Digital human')}`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'video',
    name,
    filePath: f.path,
    mime: 'video/mp4',
    meta: {
      module: 'video',
      model: 'infinitetalk',
      avatar: { ...request, image: img.id, audio: voice.id },
      seconds: f.seconds,
      width: f.width,
      height: f.height,
      fps: f.fps,
      ...res.meta,
    },
  });
  return {
    video: { assetId, kind: 'video', name, seconds: f.seconds, width: f.width, height: f.height, format: 'mp4' } satisfies MediaRef,
  };
}

/** Stem separation: each stem is saved as an audio asset and output on the port of the same name */
async function separateNode(ctx: ExecCtx) {
  const src = await assetFile(ctx.projectId, ctx.inputs.audio, 'audio');
  if (!src) throw new Error(tl(ctx.taskId, '没有连接歌曲', 'No song connected'));
  const mode = ctx.params.mode === '4stems' ? '4stems' : 'vocals';
  const res = await cloudNode(ctx, 'video', { module: 'video', request: { task: 'separate', mode } as SeparateRequest, source: src.path });
  const label: Record<string, string> =
    taskLang(ctx.taskId) === 'zh'
      ? { vocals: '人声', instrumental: '伴奏', drums: '鼓', bass: '贝斯', other: '其他' }
      : { vocals: 'Vocals', instrumental: 'Instrumental', drums: 'Drums', bass: 'Bass', other: 'Other' };
  const out: Record<string, MediaRef> = {};
  for (const f of res.files) {
    const n = f.name ?? 'audio';
    const name = `${ctx.title} · ${label[n] ?? n}`;
    const assetId = await createAsset({
      projectId: ctx.projectId,
      taskId: ctx.taskId,
      nodeId: ctx.nodeId,
      kind: 'audio',
      name,
      filePath: f.path,
      mime: mimeOf(f.format),
      meta: { module: 'music', stem: n, separate: { from: src.id, mode }, seconds: f.seconds, format: f.format, ...res.meta },
    });
    out[n] = { assetId, kind: 'audio', name, seconds: f.seconds, format: f.format };
  }
  if (!out.vocals) throw new Error(tl(ctx.taskId, '云端未返回人声分轨', 'The cloud returned no vocal stem'));
  ctx.log(
    `${tl(ctx.taskId, '分离完成：', 'Separation done: ')}${Object.keys(out)
      .map((k) => label[k] ?? k)
      .join(' / ')}`,
  );
  return out;
}

/** Voice-over: text -> speech (the `tts` capability of the video endpoint) */
async function ttsNode(ctx: ExecCtx) {
  const text = textOf(ctx.inputs, 'text', ctx.params).trim();
  if (!text) throw new Error(tl(ctx.taskId, '没有要配音的文字', 'No text to voice'));
  const cid = str(ctx.params.characterId);
  const owner = await taskOwner(ctx.taskId);
  const ch = cid ? await characterRow(owner, cid) : null;
  // Voice source: connected reference audio > character's voice sample > character's preset voice > node's preset voice
  const refAsset = await assetFile(ctx.projectId, ctx.inputs.ref, 'audio');
  const refPath = refAsset?.path ?? ((await readableStored(ch?.voice_sample)) || undefined);
  const refText = str(ctx.params.ref_text).trim() || (!refAsset && ch?.voice_text) || '';
  const voice = ch?.voice || str(ctx.params.voice, TTS_VOICES[0].value);
  const engine = refPath ? (ctx.params.clone_engine === 'qwen-clone' ? 'qwen-clone' : 'cosyvoice') : 'qwen';
  const request: TtsRequest = {
    task: 'tts',
    text: text.slice(0, 3000),
    voice,
    speed: num(ctx.params.speed, 1),
    instruct: str(ctx.params.instruct).slice(0, 200) || undefined,
    engine,
    refText: refPath ? refText : undefined,
  };
  if (refPath)
    ctx.log(
      tl(
        ctx.taskId,
        `声音克隆（${engine === 'cosyvoice' ? 'CosyVoice3' : 'Qwen3-TTS Base'}）：${refAsset ? '参考音频' : `角色「${ch?.name}」的声音样本`}${refText ? '' : '，原文自动识别'}`,
        `Voice clone (${engine === 'cosyvoice' ? 'CosyVoice3' : 'Qwen3-TTS Base'}): ${refAsset ? 'reference audio' : `voice sample of character "${ch?.name}"`}${refText ? '' : ', transcript auto-detected'}`,
      ),
    );
  const res = await cloudNode(ctx, 'video', { module: 'video', request, ref: refPath });
  if (typeof res.meta?.engineFallback === 'string')
    ctx.log(
      tl(
        ctx.taskId,
        `克隆引擎已退回 Qwen3-TTS-Base：${res.meta.engineFallback}`,
        `Clone engine fell back to Qwen3-TTS-Base: ${res.meta.engineFallback}`,
      ),
      'warn',
    );
  // The character sample's transcript was auto-detected: write it back to the character so it isn't re-detected next time
  if (ch && !refAsset && !ch.voice_text && typeof res.meta?.refText === 'string') await setVoiceText(owner, ch.id, res.meta.refText);
  const f = res.files.find((x) => x.kind === 'audio');
  if (!f) throw new Error(tl(ctx.taskId, '云端未返回语音', 'The cloud returned no speech'));
  const name = `${ctx.title} · ${tl(ctx.taskId, '配音', 'Voice-over')}`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'audio',
    name,
    filePath: f.path,
    mime: mimeOf(f.format),
    meta: {
      module: 'music',
      // Cloning has no preset voice: record the clone engine and reference source instead of the node's default preset
      tts: refPath
        ? {
            clone: typeof res.meta?.ttsEngine === 'string' ? res.meta.ttsEngine : engine,
            ref: refAsset ? 'audio' : `character:${ch?.name ?? ''}`,
            speed: request.speed,
            text: text.slice(0, 500),
          }
        : { voice, speed: request.speed, text: text.slice(0, 500) },
      seconds: f.seconds,
      format: f.format,
      ...res.meta,
    },
  });
  ctx.log(
    tl(
      ctx.taskId,
      `配音完成：${Number(f.seconds ?? 0).toFixed(1)}s · ${voice}`,
      `Voice-over done: ${Number(f.seconds ?? 0).toFixed(1)}s · ${voice}`,
    ),
  );
  return { audio: { assetId, kind: 'audio', name, seconds: f.seconds, format: f.format } satisfies MediaRef };
}

/** Amazon Polly text-to-speech: runs from Studio with the AWS credentials (no endpoint) */
async function pollyNode(ctx: ExecCtx) {
  const text = textOf(ctx.inputs, 'text', ctx.params).trim();
  if (!text) throw new Error(tl(ctx.taskId, '没有要配音的文字', 'No text to voice'));
  const out = path.join(localOutDir(ctx), 'voice.mp3');
  ctx.update({ stage: 'running', message: tl(ctx.taskId, 'Amazon Polly 合成中', 'Amazon Polly is speaking'), progress: 0.3 });
  const r = await pollySpeak(text.slice(0, 20_000), out, {
    voice: str(ctx.params.voice, 'Zhiyu'),
    engine: ctx.params.engine === 'generative' ? 'generative' : 'neural',
    speed: num(ctx.params.speed, 1),
  });
  const seconds = probeVideo(out).seconds;
  const name = `${ctx.title} · ${tl(ctx.taskId, '配音', 'Voice-over')}`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'audio',
    name,
    filePath: out,
    mime: 'audio/mpeg',
    meta: {
      module: 'music',
      tts: { provider: 'polly', voice: r.voice, engine: r.engine, speed: num(ctx.params.speed, 1), text: text.slice(0, 500) },
      polly: { chars: r.chars, requests: r.requests },
      seconds,
      format: 'mp3',
    },
  });
  ctx.log(
    tl(
      ctx.taskId,
      `配音完成（Amazon Polly ${r.voice} · ${r.engine}）：${seconds.toFixed(1)}s，${r.chars} 字符，${r.requests} 次请求`,
      `Voice-over done (Amazon Polly ${r.voice} · ${r.engine}): ${seconds.toFixed(1)}s, ${r.chars} characters, ${r.requests} requests`,
    ),
  );
  return { audio: { assetId, kind: 'audio', name, seconds, format: 'mp3' } satisfies MediaRef };
}

/** Speech recognition -> subtitles (the `asr` capability of the video endpoint) */
async function transcribeNode(ctx: ExecCtx) {
  const src = (await assetFile(ctx.projectId, ctx.inputs.video, 'video')) ?? (await assetFile(ctx.projectId, ctx.inputs.audio, 'audio'));
  if (!src) throw new Error(tl(ctx.taskId, '没有连接视频或音频', 'No video or audio connected'));
  const lang = str(ctx.params.language, 'auto');
  const request: AsrRequest = { task: 'asr', language: lang === 'auto' ? null : lang };
  const res = await cloudNode(ctx, 'video', { module: 'video', request, source: src.path });
  const tr = res.meta?.transcript as { text: string; srt: string; language?: string; segments?: unknown[] } | undefined;
  if (!tr) throw new Error(tl(ctx.taskId, '云端未返回识别结果', 'The cloud returned no transcription'));
  await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'text',
    name: `${ctx.title} · ${tl(ctx.taskId, '字幕', 'Subtitles')}.srt`,
    text: tr.srt,
  });
  ctx.log(
    tl(
      ctx.taskId,
      `识别完成：${tr.segments?.length ?? 0} 句（${tr.language ?? lang}）`,
      `Transcription done: ${tr.segments?.length ?? 0} segments (${tr.language ?? lang})`,
    ),
  );
  return { srt: tr.srt, text: tr.text };
}

/** Cutout: outputs a transparent PNG (the `cutout` capability of the image endpoint) */
async function cutoutNode(ctx: ExecCtx) {
  const src = await assetFile(ctx.projectId, ctx.inputs.image, 'image');
  if (!src) throw new Error(tl(ctx.taskId, '没有连接图片', 'No image connected'));
  const res = await cloudNode(ctx, 'image', {
    module: 'image',
    request: { task: 'cutout', mode: ctx.params.mode === 'portrait' ? 'portrait' : 'general' } as CutoutRequest,
    source: src.path,
  });
  const f = res.files[0];
  if (!f) throw new Error(tl(ctx.taskId, '云端未返回抠图结果', 'The cloud returned no cutout result'));
  const name = `${ctx.title} · ${tl(ctx.taskId, '抠图', 'Cutout')}`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'image',
    name,
    filePath: f.path,
    mime: 'image/png',
    meta: { module: 'image', cutout: { from: src.id }, width: f.width, height: f.height, format: 'png', ...res.meta },
  });
  return { image: { assetId, kind: 'image', name, width: f.width, height: f.height, format: 'png' } satisfies MediaRef };
}

/** Outpaint: center the source on a canvas of the target aspect locally (gray border) -> the image-edit model fills it in */
async function outpaintNode(ctx: ExecCtx) {
  const src = await assetFile(ctx.projectId, ctx.inputs.image, 'image');
  if (!src) throw new Error(tl(ctx.taskId, '没有连接图片', 'No image connected'));
  const preset = IMAGE_MODELS.find((m) => m.supportsEdit);
  if (!preset) throw new Error(tl(ctx.taskId, '没有支持图像编辑的模型', 'No model supports image editing'));
  const aspectKey = str(ctx.params.aspect, '9:16');
  const aspect = IMAGE_ASPECTS[aspectKey] ?? [9, 16];
  const padded = path.join(localOutDir(ctx), 'padded.png');
  const pad = await padToAspect(src.path, aspect, padded);
  if (!pad.grew)
    ctx.log(tl(ctx.taskId, '原图已经是目标画幅，只做重绘补全', 'The source already has the target aspect; only repainting'), 'warn');
  const [width, height] = imageSize(aspectKey, Math.min(Math.max(pad.width, pad.height), preset.maxEdge));
  const extra = str(ctx.params.prompt).trim();
  const request = {
    model_id: preset.id,
    ...(preset.pipeline || preset.modular
      ? { pipeline: { pipeline: preset.pipeline, modular: preset.modular, steps: preset.steps, max_side: preset.maxEdge } }
      : {}),
    prompt: `Fill the gray border area with content that blends naturally with the original image (consistent perspective, lighting, color and style); keep the original part completely unchanged${extra ? `. Content to fill in: ${extra}` : ''}`,
    negative_prompt: null,
    width,
    height,
    steps: preset.steps,
    guidance_scale: preset.guidance,
    seed: seedOf(ctx, 42),
    num_images: 1,
  };
  const res = await cloudNode(ctx, 'image', { module: 'image', request, editImage: padded });
  const f = res.files[0];
  if (!f) throw new Error(tl(ctx.taskId, '云端未返回扩图结果', 'The cloud returned no outpaint result'));
  const name = `${ctx.title} · ${tl(ctx.taskId, '扩图', 'Outpaint')} ${aspectKey}`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'image',
    name,
    filePath: f.path,
    mime: mimeOf(f.format),
    meta: {
      module: 'image',
      outpaint: { from: src.id, aspect: aspectKey },
      request,
      width: f.width,
      height: f.height,
      format: f.format,
      ...res.meta,
    },
  });
  return { image: { assetId, kind: 'image', name, width: f.width, height: f.height, format: f.format } satisfies MediaRef };
}

async function imageNode(ctx: ExecCtx) {
  const p = ctx.params;
  const preset = IMAGE_MODELS.find((m) => m.id === p.model_id) ?? IMAGE_MODELS[0];
  const prompt = textOf(ctx.inputs, 'prompt', p).trim();
  if (!prompt) throw new Error(tl(ctx.taskId, '提示词为空', 'Prompt is empty'));
  const [width, height] = imageSize(str(p.aspect, '1:1'), Math.min(Number(p.long_edge) || 1328, preset.maxEdge));
  const edit = await assetFile(ctx.projectId, ctx.inputs.image, 'image');
  const external = !!str(p.source);
  if (edit && !preset.supportsEdit && !external)
    ctx.log(
      tl(ctx.taskId, `${preset.name} 不支持图像编辑，将忽略输入图`, `${preset.name} doesn't support image editing; input image ignored`),
      'warn',
    );
  if (preset.negativePrompt === false && str(p.negative_prompt).trim())
    ctx.log(tl(ctx.taskId, `${preset.name} 不支持反向提示词，已忽略`, `${preset.name} takes no negative prompt; it is ignored`), 'warn');
  const request = {
    model_id: str(p.model_id, preset.id),
    ...(preset.pipeline || preset.modular
      ? { pipeline: { pipeline: preset.pipeline, modular: preset.modular, steps: preset.steps, max_side: preset.maxEdge } }
      : {}),
    prompt,
    negative_prompt: preset.negativePrompt === false ? null : str(p.negative_prompt) || null,
    width,
    height,
    steps: Number(p.steps) > 0 ? Number(p.steps) : preset.steps,
    guidance_scale:
      p.guidance_scale === null || p.guidance_scale === undefined || p.guidance_scale === '' ? preset.guidance : Number(p.guidance_scale),
    seed: seedOf(ctx, 42),
    num_images: Math.max(1, Math.min(4, Number(p.num_images) || 1)),
  };
  const res = await cloudNode(ctx, 'image', {
    module: 'image',
    request,
    editImage: edit && (preset.supportsEdit || external) ? edit.path : undefined,
  });
  if (!res.files.length) throw new Error(tl(ctx.taskId, '云端未返回图片', 'The cloud returned no image'));
  const refs: MediaRef[] = [];
  for (const [i, f] of res.files.entries()) {
    const name = `${ctx.title}${res.files.length > 1 ? ` #${i + 1}` : ''}`;
    const assetId = await createAsset({
      projectId: ctx.projectId,
      taskId: ctx.taskId,
      nodeId: ctx.nodeId,
      kind: 'image',
      name,
      filePath: f.path,
      mime: mimeOf(f.format),
      meta: {
        module: 'image',
        request: { ...request, edit_asset: edit?.id ?? null },
        s3Uri: f.s3Uri,
        width: f.width,
        height: f.height,
        format: f.format,
        ...res.meta,
      },
    });
    refs.push({ assetId, kind: 'image', name, width: f.width, height: f.height, format: f.format } satisfies MediaRef);
  }
  return { image: refs[0], images: refs };
}

/** Capability the generic video node was routed to: Wan endpoints provide 'wan', other video models 'generate' (undefined in demo mode) */
async function routedVideoCap(ctx: ExecCtx): Promise<Capability | undefined> {
  if (ctx.state.route?.cap) return ctx.state.route.cap;
  if (ctx.providers.video !== 'sagemaker') return undefined;
  const { graph } = await nodeTypeOf(ctx.taskId, ctx.nodeId);
  return (await routeFor(ctx.taskId, graph)).routes[ctx.nodeId]?.cap;
}

async function videoNode(ctx: ExecCtx) {
  const p = ctx.params;
  const prompt = textOf(ctx.inputs, 'prompt', p).trim();
  if (!prompt)
    throw new Error(
      tl(
        ctx.taskId,
        '提示词为空（建议连接「Agent 视频导演」节点）',
        'Prompt is empty (consider connecting an "Agent video director" node)',
      ),
    );
  // Routed to a Wan endpoint: first frame -> image-to-video, otherwise text-to-video; last frame / references aren't supported, warn and ignore
  if (!str(p.source) && (await routedVideoCap(ctx)) === 'wan') {
    const ignored = ['last_frame', 'ref_image', 'ref_video', 'ref_audio'].filter((k) => ctx.inputs[k]);
    if (ignored.length || (ctx.inputs.__refs as unknown[] | undefined)?.length)
      ctx.log(
        tl(
          ctx.taskId,
          '当前视频模型只支持首帧，尾帧 / 参考素材已忽略',
          'This video model only supports a first frame; last frame / references ignored',
        ),
        'warn',
      );
    if (num(p.duration_seconds, 5) > 5)
      ctx.log(
        tl(ctx.taskId, '当前视频模型单段最长 5 秒，已按 5 秒生成', 'This video model is limited to 5 s per clip; generating 5 s'),
        'warn',
      );
    return wanNode(ctx);
  }
  // Conditioning inputs go to the provider only: kept stored in the cloud (copied server-side to SageMaker)
  const stored = { stored: true };
  const conds: LocalCondition[] = [];
  const first = await assetFile(ctx.projectId, ctx.inputs.first_frame, 'image', stored);
  const last = await assetFile(ctx.projectId, ctx.inputs.last_frame, 'image', stored);
  const duration = Math.max(4, Math.min(15, Number(p.duration_seconds) || 8));
  if (first) conds.push({ type: 'image', role: 'keyframe', frame_index: 0, localPath: first.path });
  if (last) conds.push({ type: 'image', role: 'keyframe', frame_index: Math.round(duration * 24) - 1, localPath: last.path });
  const refImg = await assetFile(ctx.projectId, ctx.inputs.ref_image, 'image', stored);
  const refVid = await assetFile(ctx.projectId, ctx.inputs.ref_video, 'video', stored);
  const refAud = await assetFile(ctx.projectId, ctx.inputs.ref_audio, 'audio', stored);
  if (refImg) conds.push({ type: 'image', role: 'reference', localPath: refImg.path });
  if (refVid) conds.push({ type: 'video', role: 'reference', localPath: refVid.path });
  if (refAud) conds.push({ type: 'audio', role: 'reference', localPath: refAud.path });
  // Images / videos / audio @-referenced in the prompt: multimodal references (same order as "reference image N" in the prompt)
  for (const r of (ctx.inputs.__refs as MediaRef[] | undefined) ?? []) {
    const f = await assetFile(ctx.projectId, r, r.kind as 'image' | 'video' | 'audio', stored);
    if (f) conds.push({ type: r.kind as 'image' | 'video' | 'audio', role: 'reference', localPath: f.path });
  }
  let task = str(p.task, 'auto') as 'auto' | 't2va' | 'fl2va' | 'ref2va';
  if (task === 'auto') task = conds.some((c) => c.role === 'reference') ? 'ref2va' : conds.length ? 'fl2va' : 't2va';
  const request = {
    task,
    prompt,
    // auto: let the runtime use the model default (native max resolution)
    target: { short_edge: Number(p.short_edge) || 768, aspect_ratio: str(p.aspect_ratio, '16:9'), duration_seconds: duration },
    seed: seedOf(ctx, 0),
  };
  ctx.log(
    tl(
      ctx.taskId,
      `视频任务 ${task}，${conds.length} 个条件输入，${duration}s`,
      `Video job ${task}, ${conds.length} conditioning inputs, ${duration}s`,
    ),
  );
  const res = await cloudNode(ctx, 'video', { module: 'video', request, conditions: conds });
  const f = res.files[0];
  if (!f) throw new Error(tl(ctx.taskId, '云端未返回视频', 'The cloud returned no video'));
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'video',
    name: ctx.title,
    filePath: f.path,
    mime: 'video/mp4',
    meta: { module: 'video', request, seconds: f.seconds, width: f.width, height: f.height, fps: f.fps, s3Uri: f.s3Uri, ...res.meta },
  });
  return {
    video: {
      assetId,
      kind: 'video',
      name: ctx.title,
      seconds: f.seconds,
      width: f.width,
      height: f.height,
      format: 'mp4',
    } satisfies MediaRef,
  };
}

/** Video extend: the previous clip's last frame is the first frame of the next -> joined with the previous clip (locally with ffmpeg) */
async function extendNode(ctx: ExecCtx) {
  const p = ctx.params;
  const prev = await assetFile(ctx.projectId, ctx.inputs.video, 'video');
  if (!prev) throw new Error(tl(ctx.taskId, '没有连接上一段视频', 'No previous video connected'));
  const prompt = textOf(ctx.inputs, 'prompt', p).trim();
  if (!prompt) throw new Error(tl(ctx.taskId, '请描述接下来发生什么（提示词为空）', 'Describe what happens next (prompt is empty)'));
  const info = probeVideo(prev.path);
  const dir = localOutDir(ctx);
  // Grab the last frame only once (reused on restart / retry) so the extension start point is stable
  const tail = path.join(dir, 'tail.png');
  if (!fs.existsSync(tail)) await extractFrame(prev.path, 'last', tail);
  // On a Wan endpoint: last frame -> image-to-video (max 5 s per clip, no end frame)
  const wan = (await routedVideoCap(ctx)) === 'wan';
  const duration = wan ? Math.max(1, Math.min(5, num(p.duration_seconds, 5))) : Math.max(4, Math.min(15, num(p.duration_seconds, 6)));
  const conds: LocalCondition[] = [{ type: 'image', role: 'keyframe', frame_index: 0, localPath: tail }];
  const end = await assetFile(ctx.projectId, ctx.inputs.last_frame, 'image', { stored: true });
  if (end && wan)
    ctx.log(tl(ctx.taskId, '当前视频模型不支持指定结束帧，已忽略', "This video model doesn't support an end frame; ignored"), 'warn');
  else if (end) conds.push({ type: 'image', role: 'keyframe', frame_index: Math.round(duration * 24) - 1, localPath: end.path });
  const aspect = nearestAspect(
    info.width,
    info.height,
    VIDEO_ASPECTS.filter((a) => a !== 'auto'),
  );
  const shortEdge = Math.min(info.width, info.height) || 544;
  const request = wan
    ? {
        task: 'wan-i2v' as any,
        prompt,
        target: { short_edge: shortEdge >= 720 ? 720 : 480, aspect_ratio: aspect, duration_seconds: duration },
        seed: seedOf(ctx, 0),
        steps: Math.round(num(p.steps, 20)),
      }
    : {
        task: 'fl2va' as const,
        prompt,
        target: { short_edge: shortEdge, aspect_ratio: aspect, duration_seconds: duration },
        seed: seedOf(ctx, 0),
      };
  ctx.log(
    tl(
      ctx.taskId,
      `续写：从上一段尾帧（${info.seconds.toFixed(1)}s 处）接着生成 ${duration}s，画幅 ${aspect}`,
      `Extend: generating ${duration}s from the previous clip's last frame (at ${info.seconds.toFixed(1)}s), aspect ${aspect}`,
    ),
  );
  const res = await cloudNode(ctx, 'video', { module: 'video', request, conditions: conds });
  const f = res.files[0];
  if (!f) throw new Error(tl(ctx.taskId, '云端未返回视频', 'The cloud returned no video'));
  const segName = `${ctx.title} · ${tl(ctx.taskId, '续写段', 'Extension')}`;
  const segId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'video',
    name: segName,
    filePath: f.path,
    mime: 'video/mp4',
    meta: {
      module: 'video',
      request,
      extend: { from: prev.id },
      seconds: f.seconds,
      width: f.width,
      height: f.height,
      fps: f.fps,
      s3Uri: f.s3Uri,
      ...res.meta,
    },
  });
  const segment = {
    assetId: segId,
    kind: 'video',
    name: segName,
    seconds: f.seconds,
    width: f.width,
    height: f.height,
    format: 'mp4',
  } satisfies MediaRef;
  if (p.join === false) return { video: segment, segment };
  ctx.update({ stage: 'encoding', message: tl(ctx.taskId, '拼接上一段与新的一段', 'Joining the previous and new clip'), progress: 0.99 });
  const out = path.join(dir, 'joined.mp4');
  // (cloud: the new segment was copied into the store server-side; readablePath downloads it)
  const j = await concatVideos([prev.path, await readablePath(f.path)], out, { skipFirstFrame: true });
  const name = `${ctx.title} · ${j.seconds.toFixed(1)}s`;
  const assetId = await createAsset({
    projectId: ctx.projectId,
    taskId: ctx.taskId,
    nodeId: ctx.nodeId,
    kind: 'video',
    name,
    filePath: out,
    mime: 'video/mp4',
    meta: {
      module: 'video',
      request,
      extend: { from: prev.id, segment: segId },
      seconds: j.seconds,
      width: j.width,
      height: j.height,
      fps: j.fps,
      format: 'mp4',
    },
  });
  ctx.log(
    tl(
      ctx.taskId,
      `拼接完成：${info.seconds.toFixed(1)}s + ${Number(f.seconds ?? 0).toFixed(1)}s → ${j.seconds.toFixed(1)}s`,
      `Join done: ${info.seconds.toFixed(1)}s + ${Number(f.seconds ?? 0).toFixed(1)}s → ${j.seconds.toFixed(1)}s`,
    ),
  );
  return {
    video: { assetId, kind: 'video', name, seconds: j.seconds, width: j.width, height: j.height, format: 'mp4' } satisfies MediaRef,
    segment,
  };
}

/** How long an input node waits for the task it takes its media from */
const FROM_TASK_WAIT_MS = 90 * 60_000;
/** Cloud task steps: how often the state machine looks again whether that task finished */
export const FROM_TASK_POLL_SECONDS = 30;

/**
 * Wait (up to 90 min) for another task of this project to finish and return its first asset of this kind. Cloud task
 * steps (`park`) look once and park the node for a state machine Wait instead; the deadline is kept in its state.
 */
async function waitTaskAsset(
  projectId: string,
  fromTaskId: string,
  kind: 'image' | 'video' | 'audio',
  signal: AbortSignal,
  log: ExecCtx['log'],
  taskId: string,
  park?: { state: NodeRunState; update(p: Partial<NodeRunState>): void },
): Promise<string> {
  const since = Number(park?.state.resume?.waitingSince) || 0;
  const until = (since || Date.now()) + FROM_TASK_WAIT_MS;
  let said = !!since;
  for (;;) {
    const t = inProject(await repo.tasks.get(fromTaskId), projectId);
    if (!t) throw new Error(tl(taskId, `找不到任务 ${fromTaskId}`, `Task ${fromTaskId} not found`));
    if (t.status === 'succeeded') {
      const a = (await repo.assets.listByTask(fromTaskId)).find((x) => x.kind === kind);
      if (!a) throw new Error(tl(taskId, `任务「${t.title}」没有产出${kind}`, `Task "${t.title}" produced no ${kind}`));
      return a.id;
    }
    if (['failed', 'cancelled', 'canceled'].includes(t.status))
      throw new Error(tl(taskId, `任务「${t.title}」没有成功（${t.status}）`, `Task "${t.title}" did not succeed (${t.status})`));
    if (!said) {
      log(tl(taskId, `等待「${t.title}」生成完成后再用它的输出…`, `Waiting for "${t.title}" to finish, then using its output…`));
      said = true;
    }
    if (Date.now() > until) throw new Error(tl(taskId, `等待「${t.title}」超时`, `Timed out waiting for "${t.title}"`));
    if (signal.aborted) throw new Error('cancelled');
    if (park) {
      if (!since) park.update({ resume: { waitingSince: Date.now() } });
      throw new ParkedError({ kind: 'poll', seconds: FROM_TASK_POLL_SECONDS });
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
}

const inputMedia =
  (kind: 'image' | 'video' | 'audio'): Executor =>
  async ({ params, projectId, signal, log, taskId, detach, state, update }) => {
    // Media still being made by another task (e.g. the song for a film): wait for it and take its output
    if (!params.assetId && typeof params.fromTaskId === 'string' && params.fromTaskId) {
      const park = detach ? { state, update } : undefined;
      params = { ...params, assetId: await waitTaskAsset(projectId, params.fromTaskId, kind, signal, log, taskId, park) };
      if (park) update({ resume: undefined });
    }
    const a = await assetFile(projectId, params.assetId, kind);
    if (!a)
      throw new Error(
        await pl(
          projectId,
          `请选择${kind === 'image' ? '图片' : kind === 'video' ? '视频' : '音频'}素材`,
          `Please choose ${kind === 'image' ? 'an image' : kind === 'video' ? 'a video' : 'an audio'} asset`,
        ),
      );
    const row = (await repo.assets.get(a.id))!;
    const m = json<any>(row.meta_json, {});
    return { [kind]: { assetId: a.id, kind, name: row.name, seconds: m.seconds, width: m.width, height: m.height } satisfies MediaRef };
  };

async function humanCtx(ctx: ExecCtx): Promise<HumanCtx> {
  const createdBy = (await repo.tasks.get(ctx.taskId))?.created_by;
  return {
    ...ctx,
    attempt: ctx.state.attempts ?? 0,
    createdBy,
    update: (patch) => ctx.update(patch as Partial<NodeRunState>),
    notify: (n) => {
      if (createdBy) void notify(createdBy, { ...n, projectId: ctx.projectId, taskId: ctx.taskId }).catch(() => {});
    },
  };
}

export const EXECUTORS: Record<string, Executor> = {
  'input.text': async ({ params }) => ({ text: str(params.text) }),
  'input.style': async ({ params }) => ({ style: str(params.style) }),
  'input.lyrics': async ({ params }) => ({ lyrics: str(params.lyrics) }),
  'input.abc': async ({ params }) => ({ abc: str(params.abc) }),
  'input.seed': async ({ params }) => ({
    seed: params.randomize ? Math.floor(Math.random() * 2 ** 31) : Math.trunc(Number(params.seed ?? 0)) || 0,
  }),
  'input.image': inputMedia('image'),
  'input.video': inputMedia('video'),
  'input.audio': inputMedia('audio'),
  'text.template': async ({ params, inputs }) => ({ text: str(params.template, '{a}').replace(/\{(a|b|c)\}/g, (_, k) => str(inputs[k])) }),
  'agent.lyrics': async (ctx) => ({
    lyrics: await agentNode(
      ctx,
      lyricsPrompt({
        theme: textOf(ctx.inputs, 'theme', ctx.params),
        language: str(ctx.params.language, 'zh'),
        structure: str(ctx.params.structure),
        extra: str(ctx.params.extra),
      }),
    ),
  }),
  'agent.style': async (ctx) => ({ style: (await agentNode(ctx, stylePrompt(textOf(ctx.inputs, 'brief', ctx.params)))).split('\n')[0] }),
  'agent.abc_edit': async (ctx) => ({
    abc: await agentNode(ctx, abcEditPrompt(str(ctx.inputs.abc), textOf(ctx.inputs, 'instruction', ctx.params))),
  }),
  'agent.image_prompt': async (ctx) => ({
    text: await agentNode(ctx, imagePrompt(textOf(ctx.inputs, 'brief', ctx.params), str(ctx.params.style))),
  }),
  'agent.video_director': async (ctx) => ({
    text: await agentNode(
      ctx,
      videoDirectorPrompt({
        brief: textOf(ctx.inputs, 'brief', ctx.params),
        duration: Math.max(4, Math.min(15, Number(ctx.params.duration) || 8)),
        mode: str(ctx.params.mode, 'auto'),
        lyrics: ctx.inputs.lyrics !== undefined ? str(ctx.inputs.lyrics) : undefined,
        hasFirstFrame: !!ctx.inputs.image,
        language: str(ctx.params.dialogue_language, 'Chinese'),
      }),
    ),
  }),
  'agent.storyboard': async (ctx) => {
    const shots = str(ctx.params.shots, 'auto');
    const raw = await agentNode(
      ctx,
      storyboardPrompt({
        brief: textOf(ctx.inputs, 'brief', ctx.params),
        character: ctx.inputs.character !== undefined ? str(ctx.inputs.character) : undefined,
        lyrics: ctx.inputs.lyrics !== undefined ? str(ctx.inputs.lyrics) : undefined,
        totalSeconds: Math.max(8, Math.min(120, num(ctx.params.total_seconds, 30))),
        shots: shots === 'auto' ? 'auto' : Math.max(1, Math.min(8, Number(shots) || 4)),
        aspect: str(ctx.params.aspect_ratio, '16:9'),
        style: str(ctx.params.style),
        lang: taskLang(ctx.taskId),
      }),
    );
    const sb = parseStoryboard(raw, taskLang(ctx.taskId));
    ctx.log(
      tl(
        ctx.taskId,
        `分镜：${sb.shots.length} 镜，共 ${sb.shots.reduce((a, s) => a + s.seconds, 0)}s`,
        `Storyboard: ${sb.shots.length} shots, ${sb.shots.reduce((a, s) => a + s.seconds, 0)}s total`,
      ),
    );
    return {
      script: storyboardTable(sb, taskLang(ctx.taskId)),
      shots: JSON.stringify({ ...sb, aspect: str(ctx.params.aspect_ratio, '16:9') }),
    };
  },
  'image.generate': imageNode,
  'video.generate': videoNode,
  'music.plan': (ctx) => musicNode(ctx, 'plan'),
  'music.generate': (ctx) => musicNode(ctx, 'generate'),
  'human.review': async (ctx) => reviewNode(await humanCtx(ctx)),
  'quality.check': async (ctx) => qualityNode(await humanCtx(ctx)),
  'image.upscale': (ctx) => upscaleNode(ctx, 'image'),
  'video.upscale': (ctx) => upscaleNode(ctx, 'video'),
  'video.lipsync': lipsyncNode,
  'video.frame': frameNode,
  'video.extend': extendNode,
  'video.trim': trimNode,
  'image.grid_split': gridSplitNode,
  'audio.tts': ttsNode,
  'audio.polly': pollyNode,
  'video.wan': wanNode,
  'video.avatar': avatarNode,
  'audio.separate': separateNode,
  'audio.transcribe': transcribeNode,
  'image.cutout': cutoutNode,
  'image.outpaint': outpaintNode,
  'edit.compose': composeNode,
  'motion.scene': motionNode,
  'music.procedural': (ctx) => motionNode(ctx, 'bgmNode'),
  'input.character': characterNode,
  'character.attach': attachNode,
  'output.save': async ({ inputs, params, taskId }) => {
    const m = inputs.media as MediaRef | undefined;
    if (!m?.assetId) throw new Error(tl(taskId, '没有连接作品', 'No result connected'));
    const name = str(params.name).trim();
    await repo.assets.update(m.assetId, { ...(name ? { name } : {}), favorite: 1 });
    return { media: { ...m, name: name || m.name } };
  },
  'output.text': async ({ inputs, params, projectId, taskId, nodeId, title }) => {
    const value = str(inputs.value);
    let assetId: string | undefined;
    if (params.save && value) {
      const kind = /^X:\s*\d/m.test(value) ? 'abc' : /\[(verse|chorus)\]/i.test(value) ? 'lyrics' : 'text';
      assetId = await createAsset({ projectId, taskId, nodeId, kind, name: `${title} · ${kind}`, text: value });
    }
    return { value, assetId };
  },
};
