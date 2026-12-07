// The step Lambda of the cloud task runner: runs one node of a task (the state machine's Step state) or finishes a
// task (TaskSucceeded / TaskFailed). State and costs go through the repository, so every step reads what the steps
// before it wrote: upstream outputs are the `outputs` of the upstream nodes' states in the task row.
//
// Every node type runs here. SageMaker async nodes (everything through cloudNode) detach after submitting, so they fit
// any job length. Nodes that do not fit one step yet (Lambda's 15 minutes, or no ffmpeg in the image):
//   human.review, quality.check  wait for a person / re-roll upstream nodes of earlier layers (no re-roll here: fails)
//   input.image/video/audio with fromTaskId  wait up to 90 minutes for another task
//   motion.scene, music.procedural  render through RenderRunner inside the step (a scene Map is the follow-up)
//   nodes with an external service (params.source)  the service's submit / poll loop runs inside the step
//   agent.*  one agent turn inside the step
//   ffmpeg in the node itself: video.frame, video.trim, video.extend, edit.compose, image.grid_split, image.outpaint,
//   audio.polly (probe)
import { SendTaskFailureCommand, SendTaskSuccessCommand } from '@aws-sdk/client-sfn';
import type { NodeRunState, WorkflowGraph } from '@kiloframe/shared';
import { json, now, repo } from '../repo/index.ts';
import { loadTaskLang, tl } from '../lang.ts';
import { CancelledError, DetachedError } from '../providers/types.ts';
import { cancelCloudJob, inferenceIdOf } from '../providers/sagemaker.ts';
import { emitTask, executeNode, log, nodeJobId, notifyOutcome, taskProgress, type NodeRun } from '../tasks.ts';
import { NODE_CANCELLED, NODE_FAILED, type StepAnswer, type StepEvent } from './definition.ts';

/** The Step Functions calls the task runner makes: the SDK client, or a fake in tests */
export interface SfnClientLike {
  send(cmd: object): Promise<unknown>;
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
export async function runNodeStep(
  taskId: string,
  nodeId: string,
  opts: { detach: boolean },
): Promise<{ status: 'succeeded' | 'waiting'; state: NodeRunState }> {
  const t = await repo.tasks.get(taskId);
  if (!t) throw new TaskGoneError(`task ${taskId} not found`);
  if (t.status !== 'running') throw new CancelledError();
  await loadTaskLang(taskId);
  const graph = json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] });
  if (!graph.nodes.some((n) => n.id === nodeId)) throw new Error(`node ${nodeId} is not in task ${taskId}`);
  const states = json<Record<string, NodeRunState>>(t.node_states_json, {});
  // Answered already (a retry of the step, or the notification raced the step that collected the result)
  if (states[nodeId]?.status === 'succeeded') return { status: 'succeeded', state: states[nodeId] };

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
    // shortcut: no quality-check re-roll in the cloud (it re-runs upstream nodes of earlier layers); the QC node fails
  };
  try {
    await executeNode(run, nodeId);
    return { status: 'succeeded', state: states[nodeId] };
  } catch (e) {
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
export async function handleStep(event: StepEvent, deps: { sfn: SfnClientLike }): Promise<{ status: string }> {
  if (event.action === 'finish') {
    await finishTask(event.taskId, event.outcome, event.error);
    return { status: 'finished' };
  }
  const { taskId, nodeId, token } = event;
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
    const r = await runNodeStep(taskId, nodeId, { detach: true });
    // Waiting: the notify Lambda answers the token when SageMaker reports the job done
    if (r.status === 'waiting') return { status: 'waiting' };
    answer = { output: { status: 'succeeded' } };
  } catch (e) {
    answer = { error: e instanceof CancelledError ? NODE_CANCELLED : NODE_FAILED, cause: (e as Error).message || String(e) };
  }
  // Take the token back first: a late notification for this inference then finds nothing to answer
  await repo.taskCallbacks.take(inferenceId, now());
  await answerToken(deps.sfn, token, answer);
  return { status: 'answered' };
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
