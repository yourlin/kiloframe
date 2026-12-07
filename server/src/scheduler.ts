// Periodic jobs behind one interface, so the same studio runs on this machine (timers in this process) and, later, in
// the cloud (EventBridge Scheduler invokes a Lambda that calls runScheduled(name)). Jobs register once at module load
// or startup; they never start timers themselves.
import { MODE } from './config.ts';

export type ScheduledJob = () => unknown;

export interface Scheduler {
  /** Run `fn` every `intervalMs`. A second registration under the same name is ignored (callers guard restarts) */
  register(name: string, intervalMs: number, fn: ScheduledJob): void;
  /** Run one registered job now; rejects for an unknown name */
  run(name: string): Promise<void>;
  /** Registered jobs and their intervals (what the cloud schedule has to cover) */
  jobs(): { name: string; intervalMs: number }[];
}

abstract class Registry implements Scheduler {
  protected readonly entries = new Map<string, { intervalMs: number; fn: ScheduledJob }>();

  register(name: string, intervalMs: number, fn: ScheduledJob): void {
    if (this.entries.has(name)) return;
    this.entries.set(name, { intervalMs, fn });
    this.started(name, intervalMs, fn);
  }

  protected abstract started(name: string, intervalMs: number, fn: ScheduledJob): void;

  async run(name: string): Promise<void> {
    const e = this.entries.get(name);
    if (!e) throw new Error(`no scheduled job named ${name}`);
    await e.fn();
  }

  jobs() {
    return [...this.entries].map(([name, e]) => ({ name, intervalMs: e.intervalMs }));
  }
}

/** This machine: one unref'd setInterval per job, so timers never keep the process alive. Errors are dropped, as before */
export class LocalScheduler extends Registry {
  private readonly timers = new Map<string, NodeJS.Timeout>();

  protected started(name: string, intervalMs: number, fn: ScheduledJob) {
    const timer = setInterval(() => {
      try {
        void Promise.resolve(fn()).catch(() => {});
      } catch {
        /* a job's error never stops the timer */
      }
    }, intervalMs);
    timer.unref();
    this.timers.set(name, timer);
  }

  /** Stop every timer (tests) */
  stop() {
    for (const t of this.timers.values()) clearInterval(t);
    this.timers.clear();
  }
}

/** Cloud: only records the jobs. EventBridge Scheduler (one schedule per job) triggers a Lambda calling runScheduled */
export class CloudScheduler extends Registry {
  protected started() {}
}

export const scheduler: Scheduler = MODE === 'cloud' ? new CloudScheduler() : new LocalScheduler();

/** Entry point for the scheduled Lambda: run one job by name and wait for it (errors propagate, so the run is marked failed) */
export const runScheduled = (name: string) => scheduler.run(name);
