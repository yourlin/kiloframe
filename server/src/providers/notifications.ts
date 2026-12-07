import { ReceiveMessageCommand, DeleteMessageBatchCommand, SQSClient } from '@aws-sdk/client-sqs';
import { MODE } from '../mode.ts';
import { getSetting } from '../settings.ts';
import { awsClientConfig } from './aws.ts';

/**
 * SageMaker Async completion notifications: Endpoint -> SNS(success/error) -> SQS <- local long polling.
 * Outbound requests only; Studio exposes no ports. Messages are dispatched by inferenceId (= task jobId).
 * In the cloud the queue triggers the notify Lambda instead, which answers the waiting Step Functions task
 * (../sfn/notify.ts).
 */
export interface AsyncNotification {
  inferenceId: string;
  invocationStatus: 'Completed' | 'Failed' | string;
  outputLocation?: string;
  failureReason?: string;
  raw: unknown;
}

type Waiter = (n: AsyncNotification) => void;
const waiters = new Map<string, Set<Waiter>>();
const recent = new Map<string, { n: AsyncNotification; at: number }>();
let running = false;
let lastError: string | null = null;
let lastPollAt = 0;
let received = 0;

export function notificationStatus() {
  const s = getSetting('notifications');
  return { enabled: s.enabled && !!s.queueUrl, running, lastError, lastPollAt, received, waiting: waiters.size };
}

/** Wait for an inference's completion notification; never resolves when notifications are off (S3 polling is the fallback). */
export function waitForNotification(inferenceId: string, signal: AbortSignal): Promise<AsyncNotification> {
  const hit = recent.get(inferenceId);
  if (hit) return Promise.resolve(hit.n);
  return new Promise((resolve) => {
    const set = waiters.get(inferenceId) ?? new Set();
    const w: Waiter = (n) => {
      set.delete(w);
      if (!set.size) waiters.delete(inferenceId);
      resolve(n);
    };
    set.add(w);
    waiters.set(inferenceId, set);
    signal.addEventListener(
      'abort',
      () => {
        set.delete(w);
        if (!set.size) waiters.delete(inferenceId);
      },
      { once: true },
    );
  });
}

/** One SNS message body (raw delivery or the SNS envelope); null when it is not a SageMaker async notification */
export function parseNotification(body: string): AsyncNotification | null {
  try {
    let msg = JSON.parse(body);
    if (msg.Type === 'Notification' && typeof msg.Message === 'string') msg = JSON.parse(msg.Message); // non-raw delivery
    if (!msg.inferenceId) return null;
    return {
      inferenceId: msg.inferenceId,
      invocationStatus: msg.invocationStatus,
      outputLocation: msg.responseParameters?.outputLocation,
      failureReason: msg.failureReason,
      raw: msg,
    };
  } catch {
    return null;
  }
}

/**
 * Dispatch one batch of SQS messages (SQS event records carry `body`). Returns how many were completion notifications;
 * anything else is dropped, so the caller deletes the whole batch (the local loop does, an SQS-triggered Lambda does on
 * success).
 */
export function handleNotificationBatch(messages: { body?: string }[]): number {
  let n = 0;
  for (const m of messages) {
    const note = parseNotification(m.body ?? '');
    if (!note) continue;
    n++;
    received++;
    recent.set(note.inferenceId, { n: note, at: Date.now() });
    for (const w of [...(waiters.get(note.inferenceId) ?? [])]) w(note);
  }
  for (const [k, v] of recent) if (Date.now() - v.at > 3600_000) recent.delete(k);
  return n;
}

/** Local mode only: long-poll the queue. In the cloud SQS invokes the notify Lambda (../sfn/notify.ts) */
export function startNotificationLoop() {
  if (running || MODE === 'cloud') return;
  running = true;
  (async () => {
    while (true) {
      const s = getSetting('notifications');
      if (!s.enabled || !s.queueUrl) {
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }
      try {
        const sqs = new SQSClient(awsClientConfig());
        const res = await sqs.send(
          new ReceiveMessageCommand({ QueueUrl: s.queueUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 20, VisibilityTimeout: 60 }),
        );
        lastPollAt = Date.now();
        lastError = null;
        const msgs = res.Messages ?? [];
        handleNotificationBatch(msgs.map((m) => ({ body: m.Body })));
        const del = msgs.flatMap((m, i) => (m.ReceiptHandle ? [{ Id: String(i), ReceiptHandle: m.ReceiptHandle }] : []));
        if (del.length) await sqs.send(new DeleteMessageBatchCommand({ QueueUrl: s.queueUrl, Entries: del }));
      } catch (e) {
        lastError = (e as Error).message;
        await new Promise((r) => setTimeout(r, 10_000));
      }
    }
  })();
}
