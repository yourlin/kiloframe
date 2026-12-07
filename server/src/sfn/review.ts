// Human review in the cloud task runner. A review node parks (human.ts parkedWait); the state machine's Review state
// invokes the step Lambda with {action: park}, which keeps that token in the repository under the node's review key.
// A decision submitted on any instance is written into the node's state and answers the token, so the node runs again
// and applies it. Either side may come first: the decision is in the state before the token is looked for, and the
// park step looks at the state after storing the token.
import { SFNClient } from '@aws-sdk/client-sfn';
import type { NodeRunState } from '@kiloframe/shared';
import { json, now, repo } from '../repo/index.ts';
import type { ReviewDecision } from '../human.ts';
import { nodeJobId } from '../tasks.ts';
import { REVIEW_MAX_SECONDS } from './definition.ts';
import { answerToken, type SfnClientLike } from './step.ts';

/** Key of a review's token in taskCallbacks (never a SageMaker InferenceId: those have no colon) */
export const reviewKey = (taskId: string, nodeId: string) => `review:${nodeJobId(taskId, nodeId)}`;
export const isReviewKey = (key: string) => key.startsWith('review:');

let client: SfnClientLike | null = null;
/** For tests: the Step Functions client decisions answer through */
export function setReviewSfnClient(c: SfnClientLike | null) {
  client = c;
}

const nodeState = async (taskId: string, nodeId: string) => {
  const t = await repo.tasks.get(taskId);
  return t ? { running: t.status === 'running', st: json<Record<string, NodeRunState>>(t.node_states_json, {})[nodeId] } : null;
};
const isWaiting = (st: NodeRunState | undefined): st is NodeRunState => st?.status === 'running' && st.review?.status === 'waiting';
const waitingState = async (taskId: string, nodeId: string) => {
  const n = await nodeState(taskId, nodeId);
  return n?.running && isWaiting(n.st) ? n.st : null;
};
/** Someone decided already: a decision is waiting to be applied, or the review was approved / rejected with it */
const isDecided = (st: NodeRunState | undefined) =>
  !!st && ((isWaiting(st) && !!st.reviewDecision) || st.review?.status === 'approved' || st.review?.status === 'rejected');

/**
 * A decision on a waiting review: false when the node is not waiting, 'decided' when another decision was submitted
 * first (the write is conditional on the node still having none, so of two at the same moment only the first lands)
 */
export async function submitCloudReview(taskId: string, nodeId: string, d: ReviewDecision): Promise<boolean | 'decided'> {
  const n = await nodeState(taskId, nodeId);
  if (isDecided(n?.st)) return 'decided';
  const st = n?.running && isWaiting(n.st) ? n.st : null;
  if (!st) return false;
  const next = { ...st, reviewDecision: { ...d, value: st.review!.allowEdit ? d.value : undefined } };
  const undecided = (cur: NodeRunState | undefined) =>
    isWaiting(cur) && cur.review!.requestedAt === st.review!.requestedAt && !cur.reviewDecision;
  if (!(await repo.tasks.setNodeState(taskId, nodeId, next, { whileRunning: true, onlyIf: undecided })))
    return isDecided((await nodeState(taskId, nodeId))?.st) ? 'decided' : false;
  const cb = await repo.taskCallbacks.take(reviewKey(taskId, nodeId), now());
  if (cb) await answerToken((client ??= new SFNClient({})), cb.token, { output: { status: 'notified' } });
  return true;
}

/** The Review state's step: keep the token until a decision answers it (or answer now when one came first) */
export async function parkReview(e: { taskId: string; nodeId: string; token: string }, sfn: SfnClientLike) {
  const key = reviewKey(e.taskId, e.nodeId);
  const at = now();
  await repo.taskCallbacks.put({
    inference_id: key,
    task_id: e.taskId,
    node_id: e.nodeId,
    token: e.token,
    created_at: at,
    expires_at: at + (REVIEW_MAX_SECONDS + 24 * 3600) * 1000,
  });
  const st = await waitingState(e.taskId, e.nodeId);
  // Decided before the token was stored, or nothing to wait for any more (the next step says why)
  if (!st || st.reviewDecision) {
    const cb = await repo.taskCallbacks.take(key, now());
    if (cb) await answerToken(sfn, cb.token, { output: { status: 'notified' } });
  }
  return { status: 'parked' };
}
