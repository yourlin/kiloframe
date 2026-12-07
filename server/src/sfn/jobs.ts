// The cloud task runner's periodic jobs, run by the scheduled Lambda (EventBridge Scheduler -> runScheduled):
//   sfn.inferenceSweep   answer SageMaker tokens whose job ended without a notification (./sweep.ts)
//   tasks.slots          renew running tasks' slots, start queued tasks into free ones (./runner.ts)
//   resources.idleSweep  scale idle endpoints to zero from their CloudWatch backlog (../resources.ts)
import { scheduler } from '../scheduler.ts';
import { startIdleSweep } from '../resources.ts';
import type { SfnTaskRunner } from './runner.ts';
import type { SfnClientLike } from './step.ts';
import { sweepInferenceCallbacks } from './sweep.ts';

export function registerCloudJobs(o: { sfn: SfnClientLike; runner: SfnTaskRunner }) {
  scheduler.register('sfn.inferenceSweep', 5 * 60_000, () => sweepInferenceCallbacks({ sfn: o.sfn }));
  scheduler.register('tasks.slots', 60_000, () => o.runner.renewSlots());
  startIdleSweep((m) => console.log(`[resources] ${m}`));
}

/** One scheduled invocation: the job the schedule names, or every registered job (one schedule for all) */
export async function runScheduledJobs(event: { job?: string } | undefined) {
  const names = event?.job ? [event.job] : scheduler.jobs().map((j) => j.name);
  const failed: string[] = [];
  for (const name of names)
    await scheduler.run(name).catch((e) => {
      console.error(`[scheduled] ${name}: ${(e as Error).message}`);
      failed.push(name);
    });
  // Failing the invocation marks the run failed (and alarms can see it); the other jobs still ran
  if (failed.length) throw new Error(`scheduled jobs failed: ${failed.join(', ')}`);
  return { ran: names };
}
