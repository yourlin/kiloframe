import type { FastifyReply, FastifyRequest } from 'fastify';

export interface StudioEvent {
  type: string;
  projectId?: string;
  userId?: string;
  data: unknown;
}

type Listener = { userId: string; isAdmin: boolean; send: (e: StudioEvent) => void };
const listeners = new Set<Listener>();

/** Broadcast to every connected browser that may see the event (owner or admin). */
export function emit(e: StudioEvent) {
  for (const l of listeners) {
    if (e.userId && e.userId !== l.userId && !l.isAdmin) continue;
    try {
      l.send(e);
    } catch {
      /* client gone */
    }
  }
}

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
  const l: Listener = {
    userId: req.user!.id,
    isAdmin: req.user!.role === 'admin',
    send: (e) => res.write(`event: ${e.type}\ndata: ${JSON.stringify({ ...e })}\n\n`),
  };
  listeners.add(l);
  const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
  req.raw.on('close', () => {
    clearInterval(ping);
    listeners.delete(l);
  });
}

/** In-process subscription (for tests); returns an unsubscribe function. */
export function subscribe(send: (e: StudioEvent) => void, opts: { userId?: string; isAdmin?: boolean } = {}) {
  const l: Listener = { userId: opts.userId ?? '', isAdmin: opts.isAdmin ?? true, send };
  listeners.add(l);
  return () => listeners.delete(l);
}
