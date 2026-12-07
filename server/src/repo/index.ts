// The studio's repository: SQLite on this machine (default), DynamoDB with KILOFRAME_MODE=cloud (table KILOFRAME_TABLE).
// Only the implementation of the current mode is loaded, so a cloud instance never opens a SQLite file; it is built on
// first use, so a module that never touches data needs no table setting.
import { MODE, cloudSetting } from '../mode.ts';
import type { Repo } from './repo.ts';

export type * from './repo.ts';
export type * from './types.ts';
export { MEDIA_KINDS, ACTIVE_STATUSES } from './repo.ts';
export { now, uid, json, inProject, uniqueName } from './util.ts';

const make: () => Repo =
  MODE === 'cloud'
    ? (
        (D) => () =>
          new D.DynamoRepo({ table: cloudSetting('TABLE') })
      )(await import('./dynamo.ts'))
    : (
        (S) => () =>
          new S.SqliteRepo()
      )(await import('./sqlite.ts'));

let current: Repo | undefined;
/** The repository of this mode (a stand-in that builds it on first use) */
export const repo: Repo = new Proxy({} as Repo, {
  get: (_t, key) => {
    const r = (current ??= make());
    const v = r[key as keyof Repo];
    return typeof v === 'function' ? v.bind(r) : v;
  },
});

/** For tests: replace the repository (e.g. a cloud-mode test that keeps its data in SQLite) */
export function setRepo(r: Repo) {
  current = r;
}
