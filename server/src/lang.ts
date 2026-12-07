/**
 * User-facing text produced while a task runs (node status, progress hints) follows the UI language
 * of the account that owns the task: task -> project -> project owner's language preference.
 * English by default. Looked up once and cached (a task's language never changes): the lookup reads the repository,
 * so it is async (loadTaskLang); everything that runs for a task loads it before its first message, and the sync
 * taskLang / tl read the cache.
 */
import { repo } from './repo/index.ts';
import { userPrefs } from './auth.ts';

export type Lang = 'zh' | 'en';

const cache = new Map<string, Lang>();

/** Look up and cache a task's language (task -> project -> owner). taskOrJobId may also be a cloud jobId `${taskId}.${nodeId}` */
export async function loadTaskLang(taskOrJobId: string): Promise<Lang> {
  const id = taskOrJobId.split('.')[0];
  const hit = cache.get(id);
  if (hit) return hit;
  const t = await repo.tasks.get(id);
  const p = t && (await repo.projects.get(t.project_id));
  const u = p && (await repo.users.get(p.owner_id));
  const lang = userPrefs(u ?? {}).language ?? 'en';
  if (u) cache.set(id, lang);
  return lang;
}

/**
 * The cached language of a task (English until loadTaskLang has run for it; a miss starts that load so later
 * messages follow the owner). taskOrJobId may also be a cloud jobId of the form `${taskId}.${nodeId}`.
 */
export function taskLang(taskOrJobId: string): Lang {
  const hit = cache.get(taskOrJobId.split('.')[0]);
  if (hit) return hit;
  void loadTaskLang(taskOrJobId).catch(() => {});
  return 'en';
}

/** Pick by task language. */
export const tl = (taskOrJobId: string, zh: string, en: string) => (taskLang(taskOrJobId) === 'zh' ? zh : en);

/** Language of a user (request handlers); English when unset or no user. */
export function userLang(user: { prefs_json?: string | null } | null | undefined): Lang {
  return user ? (userPrefs(user).language ?? 'en') : 'en';
}

/** Pick by user language. */
export const ul = (user: { prefs_json?: string | null } | null | undefined, zh: string, en: string) => (userLang(user) === 'zh' ? zh : en);

/** Pick by an explicit language. */
export const ll = (lang: Lang | undefined, zh: string, en: string) => (lang === 'zh' ? zh : en);

/** Language of a user looked up by id (when only the id is at hand); English when unknown. */
export async function userIdLang(userId: string | null | undefined): Promise<Lang> {
  if (!userId) return 'en';
  return userLang(await repo.users.get(userId));
}
