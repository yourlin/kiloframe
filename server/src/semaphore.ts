// Counting semaphores behind one interface: at most `limit` holders per key (an endpoint queue, a vendor's
// concurrency cap). Local mode keeps the counts in memory (one process); cloud mode keeps them in DynamoDB so several
// instances share one limit.
import { randomInt, randomUUID } from 'node:crypto';
import { DeleteItemCommand, DynamoDBClient, GetItemCommand, PutItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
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
  /**
   * A place held by a name, not by this process: for work that outlives one process or invocation (a cloud task across
   * its step Lambdas, an external job across its polls). True when `holder` has a place on `key` now (taken now, or
   * held already); it is held until drop() or, for a holder that never drops it, until `ttlMs` after the last hold.
   */
  hold(key: string, limit: number, holder: string, ttlMs: number): Promise<boolean>;
  /** Give back the place `holder` holds on `key` (none: nothing happens) */
  drop(key: string, holder: string): Promise<void>;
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

  /** Named holders per key -> until when (epoch ms); hold() counts the places acquire() took as well (one key is used one way) */
  private readonly holders = new Map<string, Map<string, number>>();

  async hold(key: string, limit: number, holder: string, ttlMs: number) {
    const held = this.holders.get(key) ?? new Map<string, number>();
    this.holders.set(key, held);
    const at = Date.now();
    for (const [h, until] of held) if (until <= at) held.delete(h);
    if (!held.has(holder) && held.size + (this.active.get(key) ?? 0) >= Math.max(1, limit)) return false;
    held.set(holder, at + ttlMs);
    return true;
  }

  async drop(key: string, holder: string) {
    this.holders.get(key)?.delete(holder);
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
  send(cmd: PutItemCommand | UpdateItemCommand | DeleteItemCommand | GetItemCommand): Promise<unknown>;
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

  /**
   * Named holders: the place's item records the holder and the slot is also found by it (HOLD#<holder>, pointing at the
   * slot), so drop() needs no limit. A hold by the holder already in a slot renews its expiry.
   */
  async hold(key: string, limit: number, holder: string, ttlMs: number): Promise<boolean> {
    const n = Math.max(1, limit);
    const pk = { S: `SEM#${key}` };
    const nowSec = String(Math.floor(this.now() / 1000));
    const exp = String(Math.ceil((this.now() + ttlMs) / 1000));
    const first = randomInt(n);
    for (let i = 0; i < n; i++) {
      const slot = `SLOT#${(first + i) % n}`;
      try {
        await this.client.send(
          new PutItemCommand({
            TableName: this.table,
            Item: { PK: pk, SK: { S: slot }, holder: { S: holder }, expiresAt: { N: exp } },
            ConditionExpression: 'attribute_not_exists(PK) OR expiresAt < :now OR holder = :me',
            ExpressionAttributeValues: { ':now': { N: nowSec }, ':me': { S: holder } },
          }),
        );
      } catch (e) {
        if ((e as { name?: string }).name !== 'ConditionalCheckFailedException') throw e;
        continue;
      }
      // Another slot this holder took earlier (the limit went down, or a race with itself) is given back
      const prev = await this.slotOf(pk, holder);
      await this.client.send(
        new PutItemCommand({
          TableName: this.table,
          Item: { PK: pk, SK: { S: `HOLD#${holder}` }, slot: { S: slot }, expiresAt: { N: exp } },
        }),
      );
      if (prev && prev !== slot) await this.deleteIfMine(pk, prev, holder);
      return true;
    }
    return false;
  }

  async drop(key: string, holder: string): Promise<void> {
    const pk = { S: `SEM#${key}` };
    const slot = await this.slotOf(pk, holder);
    if (slot) await this.deleteIfMine(pk, slot, holder);
    await this.client.send(new DeleteItemCommand({ TableName: this.table, Key: { PK: pk, SK: { S: `HOLD#${holder}` } } }));
  }

  private async slotOf(pk: { S: string }, holder: string): Promise<string | undefined> {
    const r = (await this.client.send(
      new GetItemCommand({ TableName: this.table, Key: { PK: pk, SK: { S: `HOLD#${holder}` } }, ConsistentRead: true }),
    )) as { Item?: Record<string, { S?: string }> };
    return r.Item?.slot?.S;
  }

  private async deleteIfMine(pk: { S: string }, slot: string, holder: string) {
    await this.client
      .send(
        new DeleteItemCommand({
          TableName: this.table,
          Key: { PK: pk, SK: { S: slot } },
          ConditionExpression: 'holder = :me',
          ExpressionAttributeValues: { ':me': { S: holder } },
        }),
      )
      .catch((e) => {
        if ((e as { name?: string }).name !== 'ConditionalCheckFailedException') throw e;
      });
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
