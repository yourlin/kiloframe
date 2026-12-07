import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import '../../i18n/manage';

dayjs.extend(relativeTime);

export const fromNow = (ts: number) => dayjs(ts).fromNow();

export function fmtDuration(ms: number | null | undefined) {
  if (!ms || ms < 0) return '—';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function greetingKey(h = new Date().getHours()) {
  return h < 11 ? 'morning' : h < 13 ? 'noon' : h < 18 ? 'afternoon' : 'evening';
}

export const MODULE_KEYS = ['image', 'video', 'music'] as const;
