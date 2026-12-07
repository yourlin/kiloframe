// How a workflow opens. Two modes: the guided view (default, Slate-style: a preview + the agent conversation; films made of
// code-animation scenes use the storyboard) and the workflow canvas. The last choice is remembered per workflow, and the
// most recent choice anywhere becomes the default for workflows never opened before.
import type { WorkflowGraph } from '@kiloframe/shared';

export type WorkflowView = 'guide' | 'canvas' | 'storyboard';
export type UiMode = 'wizard' | 'workflow';
const key = (id: string) => `kf.view.${id}`;
const MODE_KEY = 'kf.uiMode';

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* storage unavailable */
  }
};

export const uiMode = (): UiMode => (read(MODE_KEY) === 'workflow' ? 'workflow' : 'wizard');
export const setUiMode = (m: UiMode) => write(MODE_KEY, m);
export const modeOfView = (v: WorkflowView): UiMode => (v === 'canvas' ? 'workflow' : 'wizard');

export function setWorkflowView(id: string, v: WorkflowView) {
  write(key(id), v);
  setUiMode(modeOfView(v));
}

const isFilm = (g: WorkflowGraph) => g.nodes.some((n) => n.type === 'motion.scene') && g.nodes.some((n) => n.type === 'edit.compose');

/** The wizard-side view for this graph: films use the storyboard, everything else the guided view */
export const wizardView = (g: WorkflowGraph): WorkflowView => (isFilm(g) ? 'storyboard' : 'guide');

export function preferredView(id: string, g: WorkflowGraph): WorkflowView {
  const v = read(key(id));
  if (v === 'canvas' || v === 'guide' || v === 'storyboard') return v === 'storyboard' && !isFilm(g) ? 'guide' : v;
  return uiMode() === 'workflow' ? 'canvas' : wizardView(g);
}

export const viewPath = (id: string, v: WorkflowView) =>
  v === 'canvas' ? `/workflows/${id}` : v === 'storyboard' ? `/workflows/${id}/storyboard` : `/workflows/${id}/guide`;
