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

const chains = new Map<string, Promise<unknown>>();
/**
 * Run `fn` after every earlier call with the same key has finished (one process). For read-then-write steps that were
 * atomic while the database was synchronous and are not worth a storage-level atomic method (a version's number, a
 * template's unique name); across cloud instances such a step is only as safe as it was never meant to be contended.
 */
export function serialized<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const tail = next.catch(() => {});
  chains.set(key, tail);
  void tail.then(() => {
    if (chains.get(key) === tail) chains.delete(key);
  });
  return next;
}
