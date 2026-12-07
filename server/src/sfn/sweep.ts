// Fallback for SageMaker completion notifications: a Step whose node submitted an async job keeps its token in the
// repository until the notify Lambda answers it (./notify.ts). When the SNS topic is not set up on the endpoint (or a
// message was lost), nothing would answer it until the Step's 8-hour time-out. The scheduled tick runs this sweep: a
// token older than SWEEP_AFTER_MS whose job's output (or failure) object is already in S3 is answered as the
// notification would have been, and the node collects its result.
import type { NodeRunState } from '@kiloframe/shared';
import { json, now, repo } from '../repo/index.ts';
import { inferenceOutcome } from '../providers/sagemaker.ts';
import { optionalCloudSetting } from '../mode.ts';
import { isReviewKey } from './review.ts';
import { answerToken, type SfnClientLike } from './step.ts';

/** Tokens waiting longer than this are looked at (KILOFRAME_INFERENCE_SWEEP_MINUTES, default 15) */
export const sweepAfterMs = () => (Number(optionalCloudSetting('INFERENCE_SWEEP_MINUTES')) || 15) * 60_000;
/** Tokens looked at per run (oldest first); the rest wait for the next tick */
const BATCH = 200;

export async function sweepInferenceCallbacks(o: {
  sfn: SfnClientLike;
  olderThanMs?: number;
  /** For tests: what S3 says about a job (default: its output / failure object) */
  outcome?: (resume: Record<string, unknown> | undefined) => Promise<'Completed' | 'Failed' | null>;
}): Promise<{ answered: { inferenceId: string; invocationStatus: string }[] }> {
  const at = now();
  const outcome = o.outcome ?? inferenceOutcome;
  const answered: { inferenceId: string; invocationStatus: string }[] = [];
  for (const cb of await repo.taskCallbacks.listCreatedBefore(at - (o.olderThanMs ?? sweepAfterMs()), at, BATCH)) {
    if (isReviewKey(cb.inference_id)) continue;
    try {
      const t = await repo.tasks.get(cb.task_id);
      const st = json<Record<string, NodeRunState>>(t?.node_states_json, {})[cb.node_id];
      if (t?.status !== 'running' || st?.status !== 'running' || !st.resume) continue;
      const invocationStatus = await outcome(st.resume);
      if (!invocationStatus) continue; // still queued or running at SageMaker
      // Taken first: a notification arriving now finds nothing, so the token is answered once
      const mine = await repo.taskCallbacks.take(cb.inference_id, now());
      if (!mine) continue;
      await answerToken(o.sfn, mine.token, { output: { status: 'notified', invocationStatus } }).catch(async (e) => {
        await repo.taskCallbacks.put(mine); // the next tick tries again
        throw e;
      });
      answered.push({ inferenceId: cb.inference_id, invocationStatus });
      console.log(`[sfn] sweep: ${cb.inference_id} ${invocationStatus} without a notification; answered`);
    } catch (e) {
      console.error(`[sfn] sweep: ${cb.inference_id}: ${(e as Error).message}`);
    }
  }
  return { answered };
}
