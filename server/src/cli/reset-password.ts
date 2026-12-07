/**
 * Reset an account password locally (when the admin password is forgotten).
 *   pnpm reset-password            # reset admin
 *   pnpm reset-password alice      # reset a given user
 * Generates a random temporary password and prints it to the terminal; the next sign-in must change it,
 * and all existing sessions of that account are invalidated.
 * Only someone with access to the local data directory (SQLite) can run this; that is its security boundary.
 */
import { randomBytes } from 'node:crypto';
import { get, run, now, all } from '../db.ts';
import { hashPassword, destroyUserSessions } from '../auth.ts';
import { DB_PATH } from '../config.ts';

const username = (process.argv[2] ?? 'admin').trim();
const user = get<{ id: string; username: string; role: string; disabled: number }>(
  'SELECT id, username, role, disabled FROM users WHERE username = ? COLLATE NOCASE',
  username,
);
if (!user) {
  const names = all<{ username: string }>('SELECT username FROM users ORDER BY created_at').map((u) => u.username);
  console.error(`User "${username}" not found. Existing users: ${names.join(', ') || '(none)'}`);
  process.exit(1);
}
// Random temporary password without easily confused characters
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const temp = [...randomBytes(14)].map((b) => alphabet[b % alphabet.length]).join('');
run(
  'UPDATE users SET password_hash = ?, must_change_password = 1, disabled = 0, updated_at = ? WHERE id = ?',
  await hashPassword(temp),
  now(),
  user.id,
);
destroyUserSessions(user.id);
console.log(`\nPassword reset for "${user.username}" (${user.role}). Database: ${DB_PATH}`);
console.log(`Temporary password: ${temp}`);
console.log('Sign in with it; you will be asked to set a new password right away. All existing sessions of this account were signed out.');
console.log('If the sign-in page says "too many attempts", wait 10 minutes or restart the Studio server.\n');
