// CloudFront signed cookies for /media/* (cloud): the server sets them for the open project (and the user's own files)
// on POST /api/media/cookies and says when they expire; they are asked for again a few minutes before that, and when
// the tab comes back after a while. On this machine the server answers { expiresAt: null } and nothing is scheduled.
import { api } from './api';

const RENEW_EARLY_MS = 10 * 60_000;
let current: { projectId: string | null; expiresAt: number } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: { projectId: string | null; p: Promise<void> } | null = null;
/** The server sets no cookies (this machine): nothing to ask for again */
let none = false;

async function fetchCookies(projectId: string | null) {
  const r = await api<{ expiresAt: number | null }>('/api/media/cookies', { body: projectId ? { projectId } : {} });
  if (timer) clearTimeout(timer);
  timer = null;
  if (!r.expiresAt) {
    none = true;
    return;
  }
  current = { projectId, expiresAt: r.expiresAt };
  timer = setTimeout(() => void ensureMediaCookies(projectId, true), Math.max(30_000, r.expiresAt - Date.now() - RENEW_EARLY_MS));
}

/** Make sure the cookies of `projectId` are set and fresh (a no-op while they are) */
export function ensureMediaCookies(projectId: string | null, force = false): Promise<void> {
  const fresh = current && current.projectId === projectId && current.expiresAt - Date.now() > RENEW_EARLY_MS;
  if (none || (fresh && !force)) return Promise.resolve();
  if (inflight?.projectId === projectId) return inflight.p;
  const p = fetchCookies(projectId)
    .catch(() => {
      current = null; // retried on the next call (project switch, tab focus)
    })
    .finally(() => {
      if (inflight?.p === p) inflight = null;
    });
  inflight = { projectId, p };
  return p;
}

if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    // Timers are throttled in background tabs: renew on return if they ran late
    if (document.visibilityState === 'visible' && current) void ensureMediaCookies(current.projectId);
  });
