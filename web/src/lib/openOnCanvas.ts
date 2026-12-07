import { api } from './api';
import { setWorkflowView } from './viewPref';

/** The workflow to show a task on the canvas: its own, or one made from its graph (tasks the agent started from chat) */
export async function taskCanvas(task: { id: string; workflowId: string | null }): Promise<string> {
  const id = task.workflowId ?? (await api<{ workflowId: string }>(`/api/tasks/${task.id}/workflow`, { method: 'POST' })).workflowId;
  setWorkflowView(id, 'canvas');
  // Came from a work page: the canvas's "guided" switch leads back to the work (its newest version), not the storyboard
  try {
    sessionStorage.setItem(`kf.returnToWork.${id}`, '1');
  } catch {
    /* storage unavailable */
  }
  return `/workflows/${id}`;
}

/** Whether the canvas of this workflow was opened from a work page (and should switch back to it) */
export function returnsToWork(workflowId: string) {
  try {
    return sessionStorage.getItem(`kf.returnToWork.${workflowId}`) === '1';
  } catch {
    return false;
  }
}
