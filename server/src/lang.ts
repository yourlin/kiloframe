/**
 * User-facing text produced while a task runs (node status, progress hints) follows the UI language
 * of the account that owns the task: task -> project -> project owner's language preference.
 * English by default. Looked up once and cached (a task's language never changes).
 */
import { get } from './db.ts';
import { userPrefs } from './auth.ts';

export type Lang = 'zh' | 'en';

const cache = new Map<string, Lang>();

/** taskOrJobId may also be a cloud jobId of the form `${taskId}.${nodeId}`. */
export function taskLang(taskOrJobId: string): Lang {
  const id = taskOrJobId.split('.')[0];
  const hit = cache.get(id);
  if (hit) return hit;
  const row = get<{ prefs_json: string | null }>(
    'SELECT u.prefs_json FROM tasks t JOIN projects p ON p.id = t.project_id JOIN users u ON u.id = p.owner_id WHERE t.id = ?',
    id,
  );
  const lang = userPrefs(row ?? {}).language ?? 'en';
  if (row) cache.set(id, lang);
  return lang;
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
export function userIdLang(userId: string | null | undefined): Lang {
  if (!userId) return 'en';
  return userLang(get<{ prefs_json: string | null }>('SELECT prefs_json FROM users WHERE id = ?', userId));
}
