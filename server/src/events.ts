// Studio events behind one interface. Browsers get them over SSE (GET /api/events, this machine) or by short polling
// (GET /api/events/poll, the cloud: a Lambda cannot hold a stream). Polling reads from an EventStore: an in-memory ring
// buffer here; in the cloud a shared store (DynamoDB) so every Lambda sees every event.
//
// Visibility is the same on both paths: an event with a userId is seen by that user and by admins; one without is
// seen by everyone signed in.
import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { EVENT_TRANSPORT } from './mode.ts';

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
  append(e: StudioEvent): void;
  /** Events after `since` (all of them, unfiltered). No `since` = start here: no events, the current cursor */
  read(since: string | undefined): Promise<PollResult>;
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

  async read(since: string | undefined): Promise<PollResult> {
    this.prune();
    const cursor = `${this.epoch}.${this.seq}`;
    if (!since) return { events: [], cursor, reset: false };
    const m = /^([0-9a-f]+)\.(\d+)$/.exec(since);
    const n = m ? Number(m[2]) : NaN;
    // the first kept event must be the one right after `since`, or some were dropped in between
    const first = this.buf.length ? this.buf[0].seq : this.seq + 1;
    if (!m || m[1] !== this.epoch || n > this.seq || n < first - 1) return { events: [], cursor, reset: true };
    return { events: this.buf.filter((x) => x.seq > n).map((x) => x.e), cursor, reset: false };
  }
}

// TODO(cloud): DynamoEventStore -- events in the single table (pk EVENTS, sk = time-ordered id, TTL a few minutes), the
// cursor is the last sk read; a cursor older than the TTL reads as reset. Lands with the Repository/DynamoDB stage.

export interface EventBus {
  /** Deliver to every SSE subscriber that may see it and keep it for pollers */
  emit(e: StudioEvent): void;
  /** In-process subscriber (SSE connection, tests); returns an unsubscribe function */
  subscribe(send: (e: StudioEvent) => void, viewer: Viewer): () => void;
  /** Events after `since` that `viewer` may see */
  poll(viewer: Viewer, since: string | undefined): Promise<PollResult>;
}

export class LocalEventBus implements EventBus {
  private readonly listeners = new Set<{ viewer: Viewer; send: (e: StudioEvent) => void }>();

  /**
   * `buffer`: keep events for /api/events/poll. Off when browsers use SSE (the local default): chat drafts push a
   * full snapshot about every 80 ms, which would otherwise sit in memory for nobody.
   */
  constructor(
    readonly store: EventStore = new MemoryEventStore(),
    private readonly buffer = true,
  ) {}

  emit(e: StudioEvent) {
    if (this.buffer)
      try {
        this.store.append(e);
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

  async poll(viewer: Viewer, since: string | undefined): Promise<PollResult> {
    const r = await this.store.read(since);
    return { ...r, events: r.events.filter((e) => canSee(e, viewer)) };
  }
}

export const bus: EventBus = new LocalEventBus(new MemoryEventStore(), EVENT_TRANSPORT === 'poll');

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

/** In-process subscription (for tests); returns an unsubscribe function. */
export function subscribe(send: (e: StudioEvent) => void, opts: { userId?: string; isAdmin?: boolean } = {}) {
  return bus.subscribe(send, { userId: opts.userId ?? '', isAdmin: opts.isAdmin ?? true });
}
