// Counting semaphores behind one interface: at most `limit` holders per key (an endpoint queue, a vendor's
// concurrency cap). Local mode keeps the counts in memory (one process); cloud mode keeps them in DynamoDB so several
// instances share one limit.
import { randomInt, randomUUID } from 'node:crypto';
import { DeleteItemCommand, DynamoDBClient, PutItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { CancelledError, sleep as abortableSleep } from './providers/types.ts';
import { MODE, cloudSetting } from './mode.ts';

export interface Semaphore {
  /**
   * Wait for one of `limit` places on `key`; resolves with the function that gives it back (calling it twice is a
   * no-op). Rejects with CancelledError when `signal` aborts while waiting.
   */
  acquire(key: string, limit: number, signal: AbortSignal): Promise<() => void>;
  /** Take a place only if one is free now (no waiting): the function that gives it back, or null */
  tryAcquire(key: string, limit: number): Promise<(() => void) | null>;
}

/** Local: in-memory counts; waiters are served first come, first served */
export class MemorySemaphore implements Semaphore {
  private readonly active = new Map<string, number>();
  private readonly limits = new Map<string, number>();
  private readonly queues = new Map<string, (() => void)[]>();

  async acquire(key: string, limit: number, signal: AbortSignal): Promise<() => void> {
    this.limits.set(key, Math.max(1, limit));
    const q = this.queues.get(key) ?? [];
    this.queues.set(key, q);
    if (!q.length && (this.active.get(key) ?? 0) < this.limits.get(key)!) {
      this.active.set(key, (this.active.get(key) ?? 0) + 1);
      return this.releaser(key);
    }
    if (signal.aborted) throw new CancelledError();
    await new Promise<void>((resolve, reject) => {
      const go = () => {
        signal.removeEventListener('abort', ab);
        resolve();
      };
      const ab = () => {
        const i = q.indexOf(go);
        if (i >= 0) q.splice(i, 1);
        reject(new CancelledError());
      };
      q.push(go);
      signal.addEventListener('abort', ab, { once: true });
      this.pump(key); // a raised limit may have room for this waiter
    });
    return this.releaser(key);
  }

  async tryAcquire(key: string, limit: number): Promise<(() => void) | null> {
    this.limits.set(key, Math.max(1, limit));
    if ((this.queues.get(key)?.length ?? 0) || (this.active.get(key) ?? 0) >= this.limits.get(key)!) return null;
    this.active.set(key, (this.active.get(key) ?? 0) + 1);
    return this.releaser(key);
  }

  /** Hand free places to waiters in order; the place is counted before the waiter wakes, so no one can jump in */
  private pump(key: string) {
    const q = this.queues.get(key) ?? [];
    while (q.length && (this.active.get(key) ?? 0) < (this.limits.get(key) ?? 1)) {
      this.active.set(key, (this.active.get(key) ?? 0) + 1);
      q.shift()!();
    }
  }

  private releaser(key: string) {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      this.active.set(key, Math.max(0, (this.active.get(key) ?? 1) - 1));
      this.pump(key);
    };
  }
}

/** The part of the DynamoDB client this semaphore uses (a fake one in tests) */
export interface DynamoClient {
  send(cmd: PutItemCommand | UpdateItemCommand | DeleteItemCommand): Promise<unknown>;
}

export interface DynamoSemaphoreOptions {
  table: string;
  client?: DynamoClient;
  /** How long a place is held without a renewal; a crashed instance's place frees itself after this. Default 60 s */
  leaseMs?: number;
  /** Backoff between rounds when every place is taken: doubles from min to max, with jitter. Default 500 ms .. 5 s */
  minBackoffMs?: number;
  maxBackoffMs?: number;
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/**
 * Cloud: one item per place, PK = SEM#<key>, SK = SLOT#<n> for n in 0..limit-1, holding `holder` (a random id per
 * acquire) and `expiresAt` (epoch seconds; also the table's TTL attribute). A place is taken with a conditional
 * PutItem that succeeds only when the item is absent or expired, so the limit holds across instances with no counter
 * to repair. The holder renews `expiresAt` every lease/3 while it runs; release deletes the item if it still holds it.
 * Waiting is polling with backoff: fair between instances only roughly, not FIFO.
 */
export class DynamoSemaphore implements Semaphore {
  private readonly table: string;
  private readonly client: DynamoClient;
  private readonly leaseMs: number;
  private readonly minBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number, signal: AbortSignal) => Promise<void>;

  constructor(opts: DynamoSemaphoreOptions) {
    this.table = opts.table;
    this.client = opts.client ?? new DynamoDBClient({});
    this.leaseMs = opts.leaseMs ?? 60_000;
    this.minBackoffMs = opts.minBackoffMs ?? 500;
    this.maxBackoffMs = opts.maxBackoffMs ?? 5000;
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? abortableSleep;
  }

  private expiry = () => String(Math.ceil((this.now() + this.leaseMs) / 1000));

  async acquire(key: string, limit: number, signal: AbortSignal): Promise<() => void> {
    for (let round = 0; ; round++) {
      if (signal.aborted) throw new CancelledError();
      const got = await this.tryAcquire(key, limit);
      if (got) return got;
      const backoff = Math.min(this.maxBackoffMs, this.minBackoffMs * 2 ** round);
      await this.sleep(backoff / 2 + Math.random() * (backoff / 2), signal);
    }
  }

  /** One pass over the places: the first free (or expired) one is taken */
  async tryAcquire(key: string, limit: number): Promise<(() => void) | null> {
    const n = Math.max(1, limit);
    const holder = randomUUID();
    const pk = { S: `SEM#${key}` };
    const first = randomInt(n); // spread instances over the places instead of all racing for SLOT#0
    for (let i = 0; i < n; i++) {
      const sk = { S: `SLOT#${(first + i) % n}` };
      try {
        await this.client.send(
          new PutItemCommand({
            TableName: this.table,
            Item: { PK: pk, SK: sk, holder: { S: holder }, expiresAt: { N: this.expiry() } },
            ConditionExpression: 'attribute_not_exists(PK) OR expiresAt < :now',
            ExpressionAttributeValues: { ':now': { N: String(Math.floor(this.now() / 1000)) } },
          }),
        );
        return this.held(pk, sk, holder);
      } catch (e) {
        if ((e as { name?: string }).name !== 'ConditionalCheckFailedException') throw e;
      }
    }
    return null;
  }

  private held(pk: { S: string }, sk: { S: string }, holder: string) {
    const mine = { ConditionExpression: 'holder = :me', ExpressionAttributeValues: { ':me': { S: holder } } };
    // A lost renewal is not fatal: the place stays ours until the lease runs out, and the next renewal may succeed
    const renew = setInterval(
      () => {
        this.client
          .send(
            new UpdateItemCommand({
              TableName: this.table,
              Key: { PK: pk, SK: sk },
              UpdateExpression: 'SET expiresAt = :exp',
              ...mine,
              ExpressionAttributeValues: { ...mine.ExpressionAttributeValues, ':exp': { N: this.expiry() } },
            }),
          )
          .catch(() => {});
      },
      Math.max(1, Math.floor(this.leaseMs / 3)),
    );
    renew.unref();
    let done = false;
    return () => {
      if (done) return;
      done = true;
      clearInterval(renew);
      // Not ours any more (expired and taken) is fine; any other failure leaves the item to expire by its lease
      this.client.send(new DeleteItemCommand({ TableName: this.table, Key: { PK: pk, SK: sk }, ...mine })).catch(() => {});
    };
  }
}

export let semaphore: Semaphore = MODE === 'cloud' ? new DynamoSemaphore({ table: cloudSetting('TABLE') }) : new MemorySemaphore();

/** For cloud-mode tests: the semaphore on a fake DynamoDB client */
export function setSemaphore(s: Semaphore) {
  semaphore = s;
}
