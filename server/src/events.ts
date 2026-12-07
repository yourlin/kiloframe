// Studio events behind one interface. Browsers get them over SSE (GET /api/events, this machine) or by short polling
// (GET /api/events/poll, the cloud: a Lambda cannot hold a stream). Polling reads from an EventStore: an in-memory ring
// buffer here; in the cloud a shared store (DynamoDB) so every Lambda sees every event.
//
// Visibility is the same on both paths: an event with a userId is seen by that user and by admins; one without is
// seen by everyone signed in.
import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { EVENT_TRANSPORT, MODE, cloudSetting } from './mode.ts';
import { Table, pad, type DynamoClient, type Item } from './repo/dynamo-base.ts';

export interface StudioEvent {
  type: string;
  projectId?: string;
  userId?: string;
  data: unknown;
}

export interface Viewer {
  userId: string;
  isAdmin: boolean;
}

export const canSee = (e: StudioEvent, v: Viewer) => !e.userId || e.userId === v.userId || v.isAdmin;

export interface PollResult {
  events: StudioEvent[];
  /** Pass back as `since` on the next poll */
  cursor: string;
  /** The cursor was too old or from another store (e.g. the server restarted): events were missed, reload the data */
  reset: boolean;
}

export interface EventStore {
  append(e: StudioEvent): void | Promise<void>;
  /** Events after `since` that `viewer` may see. No `since` = start here: no events, the current cursor */
  read(viewer: Viewer, since: string | undefined): Promise<PollResult>;
  /** Write out what is still buffered or in flight (cloud: before a response goes out, a Lambda may freeze after it) */
  flush?(): Promise<void>;
}

/**
 * Events that are full snapshots of one thing, where only the newest matters: a chat reply being streamed (the whole
 * draft, about every 80 ms) and a task's progress (all node states). Same key = the later one replaces the earlier.
 */
export function coalesceKey(e: StudioEvent): string | undefined {
  const d = e.data as { id?: unknown; taskId?: unknown; meta?: { streaming?: unknown } } | null;
  if (e.type === 'chat.message' && d?.meta?.streaming === true && typeof d.id === 'string') return `chat.message:${d.id}`;
  if (e.type === 'task.progress' && typeof d?.taskId === 'string') return `task.progress:${d.taskId}`;
  return undefined;
}

/** Within one batch of events, drop snapshots a later event of the same key replaces (order otherwise kept) */
export function dropSuperseded(events: StudioEvent[]): StudioEvent[] {
  const last = new Map<string, number>();
  events.forEach((e, i) => {
    // The final reply (not streaming) replaces its drafts too
    const id = e.type === 'chat.message' ? (e.data as { id?: unknown } | null)?.id : undefined;
    const k = coalesceKey(e) ?? (typeof id === 'string' ? `chat.message:${id}` : undefined);
    if (k) last.set(k, i);
  });
  return events.filter((e, i) => {
    const k = coalesceKey(e);
    return !k || last.get(k) === i;
  });
}

/**
 * This machine: the last `maxEvents` events, none older than `maxAgeMs`. A cursor is `<epoch>.<seq>`; the epoch is
 * per process, so a cursor from before a restart reads as a reset instead of silently skipping events.
 */
export class MemoryEventStore implements EventStore {
  private readonly epoch = randomBytes(4).toString('hex');
  private seq = 0;
  private buf: { seq: number; at: number; e: StudioEvent }[] = [];

  constructor(
    private readonly maxEvents = 1000,
    private readonly maxAgeMs = 10 * 60_000,
    private readonly clock: () => number = Date.now,
  ) {}

  private prune() {
    const oldest = this.clock() - this.maxAgeMs;
    let drop = Math.max(0, this.buf.length - this.maxEvents);
    while (drop < this.buf.length && this.buf[drop].at < oldest) drop++;
    if (drop) this.buf = this.buf.slice(drop);
  }

  append(e: StudioEvent) {
    this.buf.push({ seq: ++this.seq, at: this.clock(), e });
    this.prune();
  }

  async read(viewer: Viewer, since: string | undefined): Promise<PollResult> {
    this.prune();
    const cursor = `${this.epoch}.${this.seq}`;
    if (!since) return { events: [], cursor, reset: false };
    const m = /^([0-9a-f]+)\.(\d+)$/.exec(since);
    const n = m ? Number(m[2]) : NaN;
    // the first kept event must be the one right after `since`, or some were dropped in between
    const first = this.buf.length ? this.buf[0].seq : this.seq + 1;
    if (!m || m[1] !== this.epoch || n > this.seq || n < first - 1) return { events: [], cursor, reset: true };
    return { events: this.buf.filter((x) => x.seq > n && canSee(x.e, viewer)).map((x) => x.e), cursor, reset: false };
  }
}

export interface DynamoEventStoreOptions {
  table: string;
  client?: DynamoClient;
  /** How long events are kept (the item TTL, and how old a cursor may be before it reads as reset). Default 15 min */
  ttlMs?: number;
  /**
   * Events newer than this are left for the next poll: an event another instance stamped a moment ago may still be on
   * its way (write latency, small clock differences, index lag for admins), and a cursor never moves back. Default 2 s
   */
  settleMs?: number;
  /** At most one snapshot event (coalesceKey) per key per this window, the newest; 0 = write every one. Default 1 s */
  coalesceMs?: number;
  /** Per poll at most this many events and about this many bytes of them; the cursor stops where the page ends */
  maxEvents?: number;
  maxBytes?: number;
  clock?: () => number;
}

/** An event bigger than this is stored as a `resync` marker: the browser reloads its data instead */
const MAX_EVENT_BYTES = 256 * 1024;
/** e1.<sort key>: an event's (<ms>#<instance>#<seq>) or the end of a millisecond (<ms>#~) */
const CURSOR_RE = /^e1\.(\d{15})#(?:[0-9a-f]{8}#\d{6}|~)$/;

/**
 * Cloud: events in the single table, one item each.
 *   PK EVENTS#U#<userId> (an event for one user) or EVENTS#PUBLIC (for everyone)    SK <ms>#<instance>#<seq>
 *   GSI1PK EVENTS#ALL / GSI1SK = SK (what an admin reads)        expiresAt = TTL      e = the event as JSON
 * A user's poll reads their partition and the public one; an admin's reads the index. The cursor is a sort key
 * position (`e1.<sk>`); a poll returns the events after it up to `now - settleMs`, so any instance answers the same
 * cursor with the same events. A cursor older than the TTL, malformed or in the future reads as reset.
 *
 * Write volume: chat drafts push a full snapshot about every 80 ms and task progress on every change; those snapshot
 * events (coalesceKey) are written at most once per `coalesceMs` per key, the newest one (a trailing write when the
 * window ends, or at flush). The trade-off: a poller sees a streamed reply grow in steps of about a second instead
 * of 80 ms, and an intermediate snapshot nobody needs is never stored. The final message (not streaming) is always
 * written and drops a snapshot still waiting for its window.
 */
export class DynamoEventStore implements EventStore {
  private readonly t: Table;
  private readonly ttlMs: number;
  private readonly settleMs: number;
  private readonly coalesceMs: number;
  private readonly maxEvents: number;
  private readonly maxBytes: number;
  private readonly clock: () => number;
  private readonly instance = randomBytes(4).toString('hex');
  private seq = 0;
  private readonly inflight = new Set<Promise<void>>();
  private readonly throttle = new Map<string, { last: number; pending?: StudioEvent; timer?: NodeJS.Timeout }>();

  constructor(o: DynamoEventStoreOptions) {
    this.t = new Table(o.client ?? new DynamoDBClient({}), o.table);
    this.ttlMs = o.ttlMs ?? 15 * 60_000;
    this.settleMs = o.settleMs ?? 2000;
    this.coalesceMs = o.coalesceMs ?? 1000;
    this.maxEvents = o.maxEvents ?? 200;
    this.maxBytes = o.maxBytes ?? 600_000;
    this.clock = o.clock ?? Date.now;
  }

  append(e: StudioEvent) {
    const now = this.clock();
    for (const [k, s] of this.throttle) if (!s.pending && now - s.last > 60_000) this.throttle.delete(k);
    const k = coalesceKey(e);
    if (!k || !this.coalesceMs) {
      // The final reply replaces the draft snapshot still waiting for its window
      const id = e.type === 'chat.message' ? (e.data as { id?: unknown } | null)?.id : undefined;
      if (typeof id === 'string') this.cancel(`chat.message:${id}`);
      return this.write(e);
    }
    const s = this.throttle.get(k);
    if (!s || now - s.last >= this.coalesceMs) {
      if (s?.timer) clearTimeout(s.timer);
      this.throttle.set(k, { last: now });
      return this.write(e);
    }
    s.pending = e;
    if (!s.timer) {
      s.timer = setTimeout(() => void this.release(k), Math.max(0, this.coalesceMs - (now - s.last)));
      s.timer.unref?.();
    }
  }

  private cancel(k: string) {
    const s = this.throttle.get(k);
    if (s?.timer) clearTimeout(s.timer);
    this.throttle.delete(k);
  }

  /** Write the snapshot waiting on key `k` now */
  private release(k: string) {
    const s = this.throttle.get(k);
    if (!s?.pending) return;
    const e = s.pending;
    if (s.timer) clearTimeout(s.timer);
    this.throttle.set(k, { last: this.clock() });
    return this.write(e);
  }

  private write(e: StudioEvent): Promise<void> {
    const at = this.clock();
    let body = JSON.stringify(e);
    if (Buffer.byteLength(body) > MAX_EVENT_BYTES)
      body = JSON.stringify({ type: 'resync', userId: e.userId, projectId: e.projectId, data: { type: e.type } } satisfies StudioEvent);
    const sk = `${pad(at)}#${this.instance}#${String(++this.seq % 1e6).padStart(6, '0')}`;
    const item: Item = {
      PK: { S: e.userId ? `EVENTS#U#${e.userId}` : 'EVENTS#PUBLIC' },
      SK: { S: sk },
      GSI1PK: { S: 'EVENTS#ALL' },
      GSI1SK: { S: sk },
      e: { S: body },
      expiresAt: { N: String(Math.ceil((at + this.ttlMs) / 1000)) },
    };
    const p = this.t.put(item).finally(() => this.inflight.delete(p));
    this.inflight.add(p);
    return p;
  }

  async flush() {
    for (const k of [...this.throttle.keys()]) void this.release(k);
    while (this.inflight.size) await Promise.allSettled([...this.inflight]);
  }

  async read(viewer: Viewer, since: string | undefined): Promise<PollResult> {
    const now = this.clock();
    const upper = `${pad(now - this.settleMs)}#~`;
    const fresh = { events: [], cursor: `e1.${upper}` };
    if (!since) return { ...fresh, reset: false };
    const m = CURSOR_RE.exec(since);
    const at = m ? Number(m[1]) : NaN;
    if (!m || at > now + 60_000 || at < now - this.ttlMs) return { ...fresh, reset: true };
    const from = since.slice(3);
    if (from >= upper) return { events: [], cursor: since, reset: false };
    const parts = viewer.isAdmin
      ? [{ index: 'GSI1' as const, pk: 'EVENTS#ALL' }]
      : [{ pk: `EVENTS#U#${viewer.userId}` }, { pk: 'EVENTS#PUBLIC' }];
    let cutoff = upper;
    const items: Item[] = [];
    for (const q of parts) {
      const got = (await this.t.query({ ...q, sk: { between: [from, upper] }, limit: this.maxEvents + 1 })).filter((it) => sk(it) !== from);
      // A partition that has more than one page: nothing past its page end may be returned yet, from any partition
      if (got.length > this.maxEvents) {
        got.length = this.maxEvents;
        if (sk(got.at(-1)!) < cutoff) cutoff = sk(got.at(-1)!);
      }
      items.push(...got);
    }
    items.sort((a, b) => (sk(a) < sk(b) ? -1 : sk(a) > sk(b) ? 1 : 0));
    const page: { sk: string; e: StudioEvent }[] = [];
    let bytes = 0;
    for (const it of items) {
      if (sk(it) > cutoff) break;
      const body = it.e?.S ?? '';
      if (page.length && (page.length >= this.maxEvents || bytes + body.length > this.maxBytes)) {
        cutoff = page.at(-1)!.sk;
        break;
      }
      bytes += body.length;
      try {
        page.push({ sk: sk(it), e: JSON.parse(body) as StudioEvent });
      } catch {
        /* not an event: skip */
      }
    }
    return { events: dropSuperseded(page.map((x) => x.e)).filter((e) => canSee(e, viewer)), cursor: `e1.${cutoff}`, reset: false };
  }
}
const sk = (it: Item) => it.SK?.S ?? it.GSI1SK?.S ?? '';

export interface EventBus {
  /** Deliver to every SSE subscriber that may see it and keep it for pollers */
  emit(e: StudioEvent): void;
  /** In-process subscriber (SSE connection, tests); returns an unsubscribe function */
  subscribe(send: (e: StudioEvent) => void, viewer: Viewer): () => void;
  /** Events after `since` that `viewer` may see */
  poll(viewer: Viewer, since: string | undefined): Promise<PollResult>;
  /** Wait until the events emitted so far are stored (cloud: called before each response goes out) */
  flush(): Promise<void>;
}

export class LocalEventBus implements EventBus {
  private readonly listeners = new Set<{ viewer: Viewer; send: (e: StudioEvent) => void }>();

  /**
   * `buffer`: keep events for /api/events/poll. Off when browsers use SSE (the local default): chat drafts push a
   * full snapshot about every 80 ms, which would otherwise sit in memory for nobody. `store` may be a function that
   * makes it on first use (the cloud store needs settings a process that never polls may not have).
   */
  constructor(
    store: EventStore | (() => EventStore) = new MemoryEventStore(),
    private readonly buffer = true,
  ) {
    this.getStore = typeof store === 'function' ? store : () => store;
  }
  private readonly getStore: () => EventStore;
  private made?: EventStore;
  get store(): EventStore {
    return (this.made ??= this.getStore());
  }

  emit(e: StudioEvent) {
    if (this.buffer)
      try {
        Promise.resolve(this.store.append(e)).catch((err) => console.error(`[events] ${e.type} not stored: ${(err as Error).message}`));
      } catch {
        /* polling misses it; SSE still gets it */
      }
    for (const l of this.listeners) {
      if (!canSee(e, l.viewer)) continue;
      try {
        l.send(e);
      } catch {
        /* client gone */
      }
    }
  }

  subscribe(send: (e: StudioEvent) => void, viewer: Viewer) {
    const l = { viewer, send };
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  }

  poll(viewer: Viewer, since: string | undefined): Promise<PollResult> {
    return this.store.read(viewer, since);
  }

  async flush() {
    if (this.buffer && this.made) await this.made.flush?.();
  }
}

export const bus: EventBus = new LocalEventBus(
  MODE === 'cloud' ? () => new DynamoEventStore({ table: cloudSetting('TABLE') }) : new MemoryEventStore(),
  EVENT_TRANSPORT === 'poll',
);

/** Broadcast to every connected browser that may see the event (owner or admin). */
export function emit(e: StudioEvent) {
  bus.emit(e);
}

const viewerOf = (req: FastifyRequest): Viewer => ({ userId: req.user!.id, isAdmin: req.user!.role === 'admin' });

export function sseHandler(req: FastifyRequest, reply: FastifyReply) {
  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(': connected\n\n');
  const off = bus.subscribe((e) => res.write(`event: ${e.type}\ndata: ${JSON.stringify({ ...e })}\n\n`), viewerOf(req));
  const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
  req.raw.on('close', () => {
    clearInterval(ping);
    off();
  });
}

/** GET /api/events/poll?since=<cursor>: events this user may see since the cursor, the next cursor, and a reset flag */
export async function pollHandler(req: FastifyRequest, reply: FastifyReply) {
  const since = (req.query as { since?: unknown }).since;
  reply.header('Cache-Control', 'no-store');
  return bus.poll(viewerOf(req), typeof since === 'string' && since ? since : undefined);
}

/** In-process subscription (SSE connections and tests only: it sees this process's events); returns an unsubscribe function. */
export function subscribe(send: (e: StudioEvent) => void, opts: { userId?: string; isAdmin?: boolean } = {}) {
  return bus.subscribe(send, { userId: opts.userId ?? '', isAdmin: opts.isAdmin ?? true });
}
