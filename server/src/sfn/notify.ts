// The notify Lambda of the cloud task runner: SageMaker async completion (SNS -> SQS -> here) -> the Step waiting on
// that inference is answered {status: notified} and runs its node again to collect the result. Failures are answered
// the same way: the node's own step reads the failure (and can still salvage a job that ran past SageMaker's 1-hour
// limit), so the node records the real reason.
import { now, repo } from '../repo/index.ts';
import { parseNotification } from '../providers/notifications.ts';
import { answerToken, type SfnClientLike } from './step.ts';

/** An SQS event record (only what is read here) */
export interface SqsRecord {
  messageId?: string;
  body?: string;
}

/**
 * One SQS batch. Messages that are not completion notifications, or whose inference no Step waits on (a local studio's
 * job, a duplicate delivery, a node that was answered already), are dropped. A message whose answer failed comes back
 * in batchItemFailures, its token stored again, so SQS delivers it again.
 */
export async function handleInferenceNotifications(
  records: SqsRecord[],
  sfn: SfnClientLike,
): Promise<{ batchItemFailures: { itemIdentifier: string }[] }> {
  const batchItemFailures: { itemIdentifier: string }[] = [];
  for (const r of records) {
    const note = parseNotification(r.body ?? '');
    if (!note) continue;
    const cb = await repo.taskCallbacks.take(note.inferenceId, now());
    if (!cb) continue;
    try {
      await answerToken(sfn, cb.token, { output: { status: 'notified', invocationStatus: note.invocationStatus } });
    } catch (e) {
      console.error(`[sfn] notification ${note.inferenceId}: ${(e as Error).message}`);
      await repo.taskCallbacks.put(cb);
      if (r.messageId) batchItemFailures.push({ itemIdentifier: r.messageId });
    }
  }
  return { batchItemFailures };
}
