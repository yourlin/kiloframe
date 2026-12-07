// The step Lambda of the cloud task runner: runs one node of a task (the state machine's Step state) or finishes a
// task (TaskSucceeded / TaskFailed). State and costs go through the repository, so every step reads what the steps
// before it wrote: upstream outputs are the `outputs` of the upstream nodes' states in the task row.
//
// A node that does not fit one step (Lambda's 15 minutes) stops and is continued by the state machine:
//   SageMaker async nodes (cloudNode)   detach after submitting; the completion notification (or the sweep) runs them again
//   external services (params.source)   submit, then one poll per step with a Wait in between (ParkedError poll)
//   input.* with fromTaskId             one look per step with a Wait in between until the other task is done
//   human.review, quality.check -> human  park until a decision (Review state, token in the repository: ./review.ts)
//   quality.check re-roll               the reset nodes run again in the Reroll loop, then the check again. A check
//                                       inside that loop re-rolls by resetting its own upstream and deferring
//                                       (the loop does not nest): the outer check then sends the nodes left pending
//                                       through the loop again, until all of them succeeded (as the local scheduler
//                                       re-runs whatever is pending)
//   motion.scene                        a render that is not cached runs in the Render state (render Lambda / Fargate)
//   agent.*                             one agent turn, capped below the step's limit (tasks.ts AGENT_STEP_MAX_MS)
// Nodes that need ffmpeg (MEDIA_NODES) are forwarded to the media step Lambda: the same handler in the media image.
import { SendTaskFailureCommand, SendTaskSuccessCommand } from '@aws-sdk/client-sfn';
import { dependencyEdges, type NodeRunState, type WorkflowGraph } from '@kiloframe/shared';
import { json, now, repo } from '../repo/index.ts';
import { getSettings } from '../settings.ts';
import { loadTaskLang, tl } from '../lang.ts';
import { InvokeCommand } from '@aws-sdk/client-lambda';
import { CancelledError, DetachedError, ParkedError, type Park } from '../providers/types.ts';
import { cancelCloudJob, inferenceIdOf } from '../providers/sagemaker.ts';
import { semaphore as defaultSemaphore, type Semaphore } from '../semaphore.ts';
import {
  emitTask,
  executeNode,
  log,
  nodeJobId,
  notifyOutcome,
  planReroll,
  rerollMessage,
  resetForReroll,
  taskProgress,
  type NodeRun,
} from '../tasks.ts';
import { topoLayers } from './compile.ts';
import { NODE_CANCELLED, NODE_FAILED, type PreviousAnswer, type StepAnswer, type StepEvent } from './definition.ts';
import { parkReview } from './review.ts';

/** The Step Functions calls the task runner makes: the SDK client, or a fake in tests */
export interface SfnClientLike {
  send(cmd: object): Promise<unknown>;
}
/** The Lambda calls the step makes (forwarding to the media step): the SDK client, or a fake in tests */
export interface LambdaClientLike {
  send(cmd: InvokeCommand): Promise<unknown>;
}

/**
 * Node types whose executor runs ffmpeg / ffprobe, which the tasks image does not have: their steps run in the media
 * step Lambda (the media image: the same server code plus ffmpeg)
 */
export const MEDIA_NODES = new Set([
  'video.frame',
  'video.trim',
  'video.extend',
  'edit.compose',
  'image.grid_split',
  'image.outpaint',
  'audio.polly',
  'motion.scene',
  'music.procedural',
]);

/** Semaphore key of the task slots (Settings → maxConcurrentTasks); a running task holds one by its id */
export const TASK_SLOTS = 'tasks';
export const taskSlots = () => Math.max(1, getSettings().maxConcurrentTasks);
/** A slot's lease: renewed by every step of the task and by the scheduled tick (./runner.ts renewSlots) */
export const TASK_SLOT_TTL_MS = 30 * 60_000;

export interface StepDeps {
  sfn: SfnClientLike;
  semaphore?: Semaphore;
  /** Start queued tasks while slots are free (./runner.ts pump); called when a task gives its slot back */
  pump?: () => Promise<void>;
  /** Forward MEDIA_NODES to this function (the media step Lambda); unset in the media step itself */
  mediaStep?: { functionName: string; lambda: LambdaClientLike };
}

/** How long a task token waits in the repository for its notification (past the Step's own timeout) */
const CALLBACK_TTL_MS = 24 * 3600_000;
/** How often a running step looks whether its task was cancelled (StopExecution does not reach a running Lambda) */
const CANCEL_POLL_MS = 5000;

export class TaskGoneError extends Error {}

/**
 * Run one node of a task from what the repository holds and write its state back: the single step both runners share
 * (the local scheduler calls executeNode on its in-memory run, this calls it on the task row). With `detach`, a node
 * that submits a SageMaker async job returns 'waiting' right after; running it again later re-attaches through the
 * saved resume state and collects the result. Throws when the node did not succeed (its state says why).
 */
export type NodeStepResult =
  | { status: 'succeeded' | 'waiting'; state: NodeRunState }
  | { status: 'parked'; state: NodeRunState; park: Park }
  | { status: 'reroll'; state: NodeRunState; layers: string[][] }
  /** Inside a re-roll: the node did not run (a dependency is pending again) or reset its upstream; it stays pending */
  | { status: 'deferred'; state: NodeRunState };

/** The given nodes in topological layers (their dependency order in the task's graph) */
const layersOf = (graph: WorkflowGraph, ids: string[]) =>
  topoLayers({ nodes: graph.nodes.filter((n) => ids.includes(n.id)), edges: graph.edges }) ?? [ids];

export async function runNodeStep(
  taskId: string,
  nodeId: string,
  opts: { detach: boolean; previous?: PreviousAnswer; nested?: boolean },
): Promise<NodeStepResult> {
  const t = await repo.tasks.get(taskId);
  if (!t) throw new TaskGoneError(`task ${taskId} not found`);
  if (t.status !== 'running') throw new CancelledError();
  await loadTaskLang(taskId);
  const graph = json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] });
  if (!graph.nodes.some((n) => n.id === nodeId)) throw new Error(`node ${nodeId} is not in task ${taskId}`);
  const states = json<Record<string, NodeRunState>>(t.node_states_json, {});
  // Answered already (a retry of the step, or the notification raced the step that collected the result)
  if (states[nodeId]?.status === 'succeeded') return { status: 'succeeded', state: states[nodeId] };

  // Re-rolls inside a re-roll, iteratively: a check in the Reroll loop that re-rolls resets its upstream to pending.
  // The nodes after it in the loop then wait (deferred), and the outer check, back from the loop, sends whatever of its
  // upstream is pending through the loop again before it checks
  const deps = dependencyEdges(graph);
  const notDone = (id: string) => states[id]?.status !== 'succeeded';
  if (opts.nested) {
    if (deps.some((e) => e.target === nodeId && notDone(e.source)))
      return { status: 'deferred', state: states[nodeId] ?? { status: 'pending' } };
  } else if (opts.previous?.status === 'reroll') {
    const upstream = new Set<string>();
    const stack = [nodeId];
    while (stack.length) {
      const id = stack.pop()!;
      for (const e of deps)
        if (e.target === id && !upstream.has(e.source)) {
          upstream.add(e.source);
          stack.push(e.source);
        }
    }
    const pending = [...upstream].filter(notDone);
    if (pending.length) return { status: 'reroll', state: states[nodeId], layers: layersOf(graph, pending) };
  }

  // Writes of this node's state, in call order; progress updates are throttled with a trailing write
  let writes: Promise<unknown> = Promise.resolve();
  const write = () => {
    const snapshot = JSON.parse(JSON.stringify(states[nodeId])) as NodeRunState;
    writes = writes
      .then(() => repo.tasks.setNodeState(taskId, nodeId, snapshot, { whileRunning: true }))
      .then((merged) => merged && repo.tasks.update(taskId, { progress: taskProgress(graph, merged) }))
      .catch((e) => console.error(`[sfn] ${taskId}/${nodeId}: state not written: ${(e as Error).message}`));
  };
  let last = 0;
  let trailing: NodeJS.Timeout | null = null;
  const changed = (force: boolean) => {
    if (trailing) clearTimeout(trailing);
    trailing = null;
    if (force || Date.now() - last > 1000) {
      last = Date.now();
      write();
    } else trailing = setTimeout(() => changed(true), 1100);
  };

  const ac = new AbortController();
  const watch = setInterval(() => {
    void repo.tasks
      .get(taskId)
      .then((cur) => {
        if (cur?.status !== 'running') ac.abort();
      })
      .catch(() => {});
  }, CANCEL_POLL_MS);
  const run: NodeRun = {
    taskId,
    projectId: t.project_id,
    title: t.title,
    providers: json<Record<string, string>>(t.provider, {}),
    graph,
    states,
    signal: ac.signal,
    detach: opts.detach,
    started: (id) => void repo.tasks.update(taskId, { current_node: id }).catch(() => {}),
    changed: (_id, force) => changed(force),
    previous: opts.previous,
    // Inside a re-roll the reset nodes are left pending (deferred) for the outer check to run again (see above)
    retryUpstream: (qcId, err) => {
      const plan = planReroll(graph, qcId);
      if (!plan) return false;
      resetForReroll(taskId, states, qcId, plan.reset, err.attempt);
      const graph_json = JSON.stringify(graph);
      const others = [...plan.reset].filter((id) => id !== qcId);
      writes = writes
        .then(async () => {
          await repo.tasks.update(taskId, { graph_json });
          for (const id of others) await repo.tasks.setNodeState(taskId, id, states[id], { whileRunning: true });
        })
        .catch((e) => console.error(`[sfn] ${taskId}/${qcId}: re-roll not written: ${(e as Error).message}`));
      void log(taskId, rerollMessage(taskId, err.attempt, plan.gens), 'warn', qcId);
      rerolled = layersOf(graph, others);
      return true;
    },
  };
  let rerolled: string[][] | null = null;
  try {
    await executeNode(run, nodeId);
    if (rerolled && opts.nested) return { status: 'deferred', state: states[nodeId] };
    if (rerolled) return { status: 'reroll', state: states[nodeId], layers: rerolled };
    return { status: 'succeeded', state: states[nodeId] };
  } catch (e) {
    if (e instanceof ParkedError) return { status: 'parked', state: states[nodeId], park: e.park };
    if (e instanceof DetachedError) return { status: 'waiting', state: states[nodeId] };
    throw e;
  } finally {
    clearInterval(watch);
    if (trailing) clearTimeout(trailing);
    write(); // the final state (failed / cancelled is set after the last change)
    await writes;
  }
}

const isStaleToken = (e: unknown) => ['TaskTimedOut', 'InvalidToken', 'TaskDoesNotExist'].includes((e as { name?: string }).name ?? '');

/** Answer a Step's token; a token nobody waits on any more (answered by the other side, timed out, stopped) is fine */
export async function answerToken(sfn: SfnClientLike, token: string, a: { output: StepAnswer } | { error: string; cause: string }) {
  try {
    await sfn.send(
      'output' in a
        ? new SendTaskSuccessCommand({ taskToken: token, output: JSON.stringify(a.output) })
        : new SendTaskFailureCommand({ taskToken: token, error: a.error, cause: a.cause.slice(0, 32_000) }),
    );
  } catch (e) {
    if (!isStaleToken(e)) throw e;
  }
}

/** The step Lambda's handler */
export async function handleStep(event: StepEvent, deps: StepDeps): Promise<{ status: string }> {
  const sem = deps.semaphore ?? defaultSemaphore;
  if (event.action === 'finish') {
    await finishTask(event.taskId, event.outcome, event.error);
    await giveBackSlot(event.taskId, sem, deps.pump);
    return { status: 'finished' };
  }
  if (event.action === 'park') return parkReview(event, deps.sfn);
  const { taskId, nodeId, token } = event;
  if (deps.mediaStep && MEDIA_NODES.has((await nodeType(taskId, nodeId)) ?? '')) {
    // The media step Lambda answers the token; an asynchronous invoke, so this step ends now
    await deps.mediaStep.lambda.send(
      new InvokeCommand({
        FunctionName: deps.mediaStep.functionName,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify(event)),
      }),
    );
    return { status: 'forwarded' };
  }
  // Every step of a running task renews its slot (taken again after a review, when one is free)
  void sem.hold(TASK_SLOTS, taskSlots(), taskId, TASK_SLOT_TTL_MS).catch(() => {});
  const inferenceId = inferenceIdOf(nodeJobId(taskId, nodeId));
  // Stored before the node runs, so a completion notification can never arrive before its token is known
  const at = now();
  await repo.taskCallbacks.put({
    inference_id: inferenceId,
    task_id: taskId,
    node_id: nodeId,
    token,
    created_at: at,
    expires_at: at + CALLBACK_TTL_MS,
  });
  let answer: Parameters<typeof answerToken>[2];
  try {
    const r = await runNodeStep(taskId, nodeId, { detach: true, previous: event.previous, nested: event.nested });
    // Waiting: the notify Lambda answers the token when SageMaker reports the job done
    if (r.status === 'waiting') return { status: 'waiting' };
    if (r.status === 'parked') {
      const p = r.park;
      if (p.kind === 'review') await giveBackSlot(taskId, sem, deps.pump); // as locally: a review takes no slot
      answer = {
        output:
          p.kind === 'render'
            ? { status: 'render', renders: p.renders.map((x) => ({ ...x, eventJson: JSON.stringify(x.event) })) }
            : { status: p.kind === 'review' ? 'review' : 'wait', seconds: Math.max(1, Math.ceil(p.seconds)) },
      };
    } else if (r.status === 'reroll') answer = { output: { status: 'reroll', layers: r.layers } };
    else if (r.status === 'deferred') answer = { output: { status: 'deferred' } };
    else answer = { output: { status: 'succeeded' } };
  } catch (e) {
    answer = { error: e instanceof CancelledError ? NODE_CANCELLED : NODE_FAILED, cause: (e as Error).message || String(e) };
  }
  // Take the token back first: a late notification for this inference then finds nothing to answer
  await repo.taskCallbacks.take(inferenceId, now());
  await answerToken(deps.sfn, token, answer);
  return { status: 'answered' };
}

const nodeType = async (taskId: string, nodeId: string) =>
  json<WorkflowGraph>((await repo.tasks.get(taskId))?.graph_json, { nodes: [], edges: [] }).nodes.find((n) => n.id === nodeId)?.type;

/** The task's slot back (a finished task, a review), and queued tasks started into the free slots */
async function giveBackSlot(taskId: string, sem: Semaphore, pump?: () => Promise<void>) {
  await sem.drop(TASK_SLOTS, taskId).catch((e) => console.error(`[sfn] ${taskId}: slot not given back: ${(e as Error).message}`));
  await pump?.().catch((e) => console.error(`[sfn] starting queued tasks failed: ${(e as Error).message}`));
}

/**
 * The end of an execution: the task's final status, the nodes that never ran marked skipped (with their SageMaker
 * jobs told to stop when a failure ended the run), the log line, the push and the user's notification. A task no
 * longer running (cancelled by the runner) is left alone.
 */
export async function finishTask(taskId: string, outcome: 'succeeded' | 'failed', error?: { Error?: string; Cause?: string }) {
  const t = await repo.tasks.get(taskId);
  if (!t || t.status !== 'running') return;
  await loadTaskLang(taskId);
  const states = json<Record<string, NodeRunState>>(t.node_states_json, {});
  for (const [id, s] of Object.entries(states)) {
    if (s.status !== 'pending' && s.status !== 'running') continue;
    // A failed sibling stopped the layer: its submitted jobs would otherwise run (and bill) to the end
    if (s.status === 'running' && s.resume) await cancelCloudJob(s.resume);
    await repo.tasks.setNodeState(taskId, id, { ...s, status: 'skipped' });
  }
  const errMsg =
    outcome === 'failed'
      ? (error?.Error === NODE_FAILED || error?.Error === NODE_CANCELLED
          ? error.Cause
          : [error?.Error, error?.Cause].filter(Boolean).join(': ')) || 'failed'
      : null;
  const finishedAt = now();
  const ok = await repo.tasks.transition(
    taskId,
    ['running'],
    outcome === 'succeeded'
      ? { status: 'succeeded', progress: 1, current_node: null, finished_at: finishedAt }
      : { status: 'failed', error: errMsg, finished_at: finishedAt },
  );
  if (!ok) return;
  await log(
    taskId,
    outcome === 'succeeded' ? tl(taskId, '任务完成', 'Task completed') : tl(taskId, `任务失败：${errMsg}`, `Task failed: ${errMsg}`),
    outcome === 'succeeded' ? 'info' : 'error',
  );
  await emitTask(taskId);
  await notifyOutcome(t, outcome, errMsg);
}
