// The cloud task runner: one Step Functions execution per run of a task (./definition.ts). Start = StartExecution,
// cancel = StopExecution, retry = a new execution without the nodes that already succeeded. Executions outlive the
// API process, so there is nothing to recover at startup.
import { SFNClient, StartExecutionCommand, StopExecutionCommand } from '@aws-sdk/client-sfn';
import type { NodeRunState, WorkflowGraph } from '@kiloframe/shared';
import { json, now, repo } from '../repo/index.ts';
import { loadTaskLang, tl } from '../lang.ts';
import { cancelCloudJob } from '../providers/sagemaker.ts';
import { emitTask, log, notifyOutcome, requeueForRetry, type TaskRow, type TaskRunner } from '../tasks.ts';
import { compileExecution } from './compile.ts';
import type { SfnClientLike } from './step.ts';

/**
 * Execution name of a run: the task id and the run's start (started_at, set when the run starts and reset by a retry),
 * so cancel finds the execution from the task row alone and every retry gets a new name.
 */
export const executionName = (t: Pick<TaskRow, 'id' | 'started_at'>) => `${t.id}-${t.started_at}`;
export const executionArn = (stateMachineArn: string, name: string) =>
  `${stateMachineArn.replace(':stateMachine:', ':execution:')}:${name}`;

export function createSfnTaskRunner(o: { stateMachineArn: string; client?: SfnClientLike }): TaskRunner {
  const sfn = o.client ?? new SFNClient({});

  const fail = async (t: TaskRow, msg: string) => {
    if (!(await repo.tasks.transition(t.id, ['running'], { status: 'failed', error: msg, finished_at: now() }))) return;
    await log(t.id, tl(t.id, `任务失败：${msg}`, `Task failed: ${msg}`), 'error');
    await emitTask(t.id);
    await notifyOutcome(t, 'failed', msg);
  };

  const start = async (taskId: string) => {
    // Running from here: the execution's steps only run nodes of a running task
    if (!(await repo.tasks.transition(taskId, ['queued'], { status: 'running' }, { startedAtIfUnset: now() }))) return;
    const t = (await repo.tasks.get(taskId))!;
    await loadTaskLang(taskId);
    const graph = json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] });
    try {
      const input = compileExecution(taskId, graph, json<Record<string, NodeRunState>>(t.node_states_json, {}));
      await sfn.send(
        new StartExecutionCommand({ stateMachineArn: o.stateMachineArn, name: executionName(t), input: JSON.stringify(input) }),
      );
      void log(taskId, tl(taskId, `任务开始（${graph.nodes.length} 个节点）`, `Task started (${graph.nodes.length} nodes)`));
      await emitTask(taskId);
    } catch (e) {
      await fail(t, (e as Error).message);
    }
  };

  return {
    start,
    async cancel(id) {
      const t = await repo.tasks.get(id);
      if (!t) return false;
      if (t.status === 'queued' && (await repo.tasks.transition(id, ['queued'], { status: 'cancelled', finished_at: now() }))) {
        await emitTask(id);
        return true;
      }
      // Cancelled first, so a step still running sees it and stops (and a finish step leaves the task alone)
      if (t.status !== 'running' || !(await repo.tasks.transition(id, ['running'], { status: 'cancelled', finished_at: now() })))
        return true;
      try {
        await sfn.send(new StopExecutionCommand({ executionArn: executionArn(o.stateMachineArn, executionName(t)), cause: 'cancelled' }));
      } catch (e) {
        if ((e as { name?: string }).name !== 'ExecutionDoesNotExist')
          console.error(`[sfn] ${id}: StopExecution failed: ${(e as Error).message}`);
      }
      // As the local runner leaves them: the running nodes cancelled (their SageMaker jobs told to stop), the rest skipped.
      // Read again: steps write node states until the task left running (setNodeState whileRunning)
      await loadTaskLang(id);
      const cur = (await repo.tasks.get(id)) ?? t;
      for (const [nodeId, s] of Object.entries(json<Record<string, NodeRunState>>(cur.node_states_json, {}))) {
        if (s.status !== 'pending' && s.status !== 'running') continue;
        if (s.status === 'running') await cancelCloudJob(s.resume);
        await repo.tasks.setNodeState(id, nodeId, { ...s, status: s.status === 'running' ? 'cancelled' : 'skipped', finishedAt: now() });
      }
      await log(id, tl(id, '任务已取消', 'Task cancelled'), 'warn');
      await emitTask(id);
      return true;
    },
    async retry(id) {
      if (!(await requeueForRetry(id))) return false;
      await start(id);
      return true;
    },
    async recover() {},
  };
}
