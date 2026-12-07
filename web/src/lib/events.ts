import { useEffect } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { api, rememberMediaUrls, type SystemInfo, type Task } from './api';

type Handler = (data: any) => void;
const handlers = new Map<string, Set<Handler>>();
let source: EventSource | null = null;
let connected = false;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let onVisibility: (() => void) | null = null;
/** Bumped on disconnect, so a poll or system lookup still in flight does nothing afterwards */
let generation = 0;

const POLL_MS = 2500;
const HIDDEN_POLL_MS = 10_000;
const TYPES = [
  'task',
  'task.progress',
  'task.log',
  'asset',
  'workflow',
  'settings',
  'notify',
  'chat.message',
  'chat.status',
  'chat.permission',
  'deploy',
  'templates',
];

function dispatch(qc: QueryClient, type: string, data: any) {
  rememberMediaUrls(data); // a task's outputs come with their /media URLs

  if (type === 'templates') {
    qc.invalidateQueries({ queryKey: ['templates'] });
    return;
  }
  if (type === 'task') {
    qc.setQueryData(['task', data.id], data);
    qc.invalidateQueries({ queryKey: ['tasks'] });
    qc.invalidateQueries({ queryKey: ['capacity'] }); // Instance count may change after a task is submitted / finishes (scale to 0 ↔ cold start)
  } else if (type === 'task.progress') {
    qc.setQueryData<Task>(['task', data.taskId], (t) =>
      t ? { ...t, progress: data.progress, nodeStates: data.nodeStates, status: t.status === 'queued' ? 'running' : t.status } : t,
    );
    // Most task lists cache { tasks }, some (storyboard) cache the bare array
    const patch = (list: Task[]) =>
      list.map((t) => (t.id === data.taskId ? { ...t, progress: data.progress, nodeStates: data.nodeStates } : t));
    qc.setQueriesData<{ tasks: Task[] } | Task[]>({ queryKey: ['tasks'] }, (d) =>
      Array.isArray(d) ? patch(d) : d?.tasks ? { ...d, tasks: patch(d.tasks) } : d,
    );
  } else if (type === 'asset') qc.invalidateQueries({ queryKey: ['assets'] });
  else if (type === 'notify') qc.invalidateQueries({ queryKey: ['notifications'] });
  else if (type === 'settings') {
    // A background job (one-click prepare / deploy) changed settings: refresh the settings page and system info
    qc.invalidateQueries({ queryKey: ['system'] });
    qc.invalidateQueries({ queryKey: ['settings'] });
  }
  for (const h of handlers.get(type) ?? []) h(data);
}

function connectSse(qc: QueryClient) {
  source = new EventSource('/api/events');
  for (const type of TYPES) {
    source.addEventListener(type, (ev) => dispatch(qc, type, JSON.parse((ev as MessageEvent).data).data));
  }
}

/** Short polling: every 2.5 s, every 10 s while the page is hidden. A reset (events were missed) reloads all queries */
function connectPoll(qc: QueryClient, gen: number) {
  let cursor: string | undefined;
  const tick = async () => {
    pollTimer = null;
    try {
      const r = await api<{ events: { type: string; data: unknown }[]; cursor: string; reset: boolean }>(
        `/api/events/poll${cursor ? `?since=${encodeURIComponent(cursor)}` : ''}`,
      );
      if (gen !== generation) return;
      if (r.reset) void qc.invalidateQueries();
      else for (const e of r.events) if (TYPES.includes(e.type)) dispatch(qc, e.type, e.data);
      cursor = r.cursor;
    } catch {
      /* offline / signed out: try again next round */
    }
    if (gen === generation && !pollTimer) pollTimer = setTimeout(tick, document.hidden ? HIDDEN_POLL_MS : POLL_MS);
  };
  // Coming back to the page: poll now instead of waiting out the slow interval
  onVisibility = () => {
    if (document.hidden || !pollTimer) return;
    clearTimeout(pollTimer);
    pollTimer = null;
    void tick();
  };
  document.addEventListener('visibilitychange', onVisibility);
  void tick();
}

/** One event channel: the server pushes task progress, chat streams, notifications and other events (SSE or polling, per server). */
export function connectEvents(qc: QueryClient) {
  if (connected) return;
  connected = true;
  const gen = generation;
  void qc
    .fetchQuery({ queryKey: ['system'], queryFn: () => api<SystemInfo>('/api/system'), staleTime: 30_000 })
    .then((s) => s.eventTransport)
    .catch(() => undefined)
    .then((transport) => {
      if (gen !== generation) return;
      if (transport === 'poll') connectPoll(qc, gen);
      else connectSse(qc);
    });
}
export function disconnectEvents() {
  generation++;
  connected = false;
  source?.close();
  source = null;
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
  if (onVisibility) document.removeEventListener('visibilitychange', onVisibility);
  onVisibility = null;
}

export function useStudioEvent(type: string, handler: Handler, deps: unknown[] = []) {
  useEffect(() => {
    const set = handlers.get(type) ?? new Set();
    handlers.set(type, set);
    set.add(handler);
    return () => {
      set.delete(handler);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
