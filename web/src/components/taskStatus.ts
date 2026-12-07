import { NODE_TYPE_MAP } from '@kiloframe/shared';
import type { Task } from '../lib/api';
import { pick } from '../lib/i18n';

export const STATUS_COLOR: Record<string, string> = {
  queued: 'default',
  running: 'processing',
  succeeded: 'success',
  failed: 'error',
  cancelled: 'warning',
};

/** Currently running node and stage (e.g. "Generate song · segment 2/4") */
export function currentStage(task: Task) {
  const id = task.currentNode ?? Object.entries(task.nodeStates).find(([, s]) => s.status === 'running')?.[0];
  if (!id) return null;
  const st = task.nodeStates[id];
  const node = task.graph.nodes.find((n) => n.id === id);
  const spec = node ? NODE_TYPE_MAP[node.type] : undefined;
  return { id, title: spec ? pick(spec.title) : id, message: st?.message ?? st?.stage ?? '', detail: st?.detail };
}
