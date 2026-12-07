import { expect, test } from '@playwright/test';
import { fixture, unique, uploadAsset } from './helpers.ts';

test('create a project, switch to it, delete it with its files', async ({ page }) => {
  const name = unique('E2E project');
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
  await dialog.getByRole('textbox', { name: 'Description' }).fill('Made by the browser e2e');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();

  const card = page.locator('.project-card').filter({ hasText: name });
  await expect(card).toBeVisible();
  await expect(card.getByText('Made by the browser e2e')).toBeVisible();
  // A new project becomes the current one; switch away and back
  await expect(card.getByText('Active', { exact: true })).toBeVisible();
  const first = page.locator('.project-card').filter({ hasText: 'My first project' });
  await first.getByRole('button', { name: 'Switch to' }).click();
  await expect(first.getByText('Active', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Switch to' }).click();
  await expect(card.getByText('Active', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();

  // A file in the project, to check that deleting the project removes it from /media too
  const { projects } = await (await page.request.get('/api/projects')).json();
  const id = projects.find((p: { name: string }) => p.name === name).id as string;
  const asset = await uploadAsset(page.request, id, fixture('e2e-photo.png'));
  expect(asset.url).toMatch(new RegExp(`^/media/p/${id}/`));
  expect((await page.request.get(asset.url!)).status()).toBe(200);

  await card.getByRole('button', { name: 'delete' }).click();
  await page.getByRole('tooltip').getByRole('button', { name: 'OK' }).click();
  await expect(page.getByText('Deleted')).toBeVisible();
  await expect(card).toHaveCount(0);

  expect((await page.request.get(`/api/projects/${id}/assets`)).status()).toBe(404);
  expect((await page.request.get(asset.url!)).status()).toBe(404);
});
