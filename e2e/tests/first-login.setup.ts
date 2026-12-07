import { expect, test } from '@playwright/test';
import { ADMIN, signInFirstTime } from './helpers.ts';

// Runs once per studio, before its tests: a fresh install has only admin / password, which must be changed on first
// login, and then asks for the UI language. The signed-in session is saved for the other tests.
test('first login: change the default password, choose the language', async ({ page }, info) => {
  await signInFirstTime(page, ADMIN.username, 'password', ADMIN.password);

  const picker = page.getByRole('dialog', { name: '选择语言 · Choose your language' });
  await expect(picker).toBeVisible();
  await picker.getByRole('button', { name: /^English/ }).click();

  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav.getByRole('link', { name: 'Library' })).toBeVisible();
  // The language picker made the default project in that language
  await expect(nav.getByRole('button', { name: 'Project: My first project' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // The old password no longer works, the new one does
  const me = await page.request.get('/api/auth/me');
  expect((await me.json()).user).toMatchObject({ username: 'admin', mustChangePassword: false, prefs: { language: 'en' } });
  const old = await page.request.post('/api/auth/login', { data: { username: 'admin', password: 'password' } });
  expect(old.status()).toBe(401);

  await page.context().storageState({ path: info.project.metadata.authFile as string });
});
