import { randomUUID } from 'node:crypto';

export const now = () => Date.now();
export const uid = () => randomUUID();

export const json = <T>(s: string | null | undefined, fallback: T): T => {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

/** The row when it belongs to the project, else undefined (`WHERE id = ? AND project_id = ?`) */
export const inProject = <T extends { project_id: string }>(row: T | undefined, projectId: string): T | undefined =>
  row && row.project_id === projectId ? row : undefined;

/** `name`, or when another of `taken` has it the first free `name（2）`, `name（3）`... cut to `max` characters */
export function uniqueName(taken: ReadonlySet<string>, name: string, max: number) {
  if (!taken.has(name)) return name;
  for (let i = 2; i < 1000; i++) {
    const n = `${name.slice(0, max - 6)}（${i}）`;
    if (!taken.has(n)) return n;
  }
  return `${name.slice(0, max - 10)}（${Date.now() % 100000}）`;
}

/** Spans older than this are forgotten: no step waits a day on one job */
export const COST_SPAN_KEEP_MS = 24 * 3600_000;
/**
 * Charge [from, to] against the spans already charged on one endpoint: the milliseconds no earlier span covers, and
 * the spans to keep (the new one added, those that ended more than a day before `at` dropped)
 */
export function claimSpan(spans: [number, number][], from: number, to: number, at: number) {
  const kept = spans.filter(([, b]) => b > at - COST_SPAN_KEEP_MS);
  let free = 0;
  let cur = from;
  for (const [a, b] of [...kept].sort((x, y) => x[0] - y[0])) {
    if (b <= cur) continue;
    if (a >= to) break;
    if (a > cur) free += a - cur;
    cur = Math.max(cur, b);
    if (cur >= to) break;
  }
  if (cur < to) free += to - cur;
  kept.push([from, to]);
  return { free, spans: kept };
}
