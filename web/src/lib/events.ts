import { useEffect } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { Task } from './api';

type Handler = (data: any) => void;
const handlers = new Map<string, Set<Handler>>();
let source: EventSource | null = null;

/** Single SSE connection: the server pushes task progress, chat streams, notifications and other events. */
export function connectEvents(qc: QueryClient) {
  if (source) return;
  source = new EventSource('/api/events');
  const types = [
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
  for (const type of types) {
    source.addEventListener(type, (ev) => {
      const { data } = JSON.parse((ev as MessageEvent).data);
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
    });
  }
}
export function disconnectEvents() {
  source?.close();
  source = null;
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
