import { expect, test } from '@playwright/test';
import { createProject, fixture, signInFirstTime, unique, uploadAsset } from './helpers.ts';

test("a second user cannot load the first user's /media files", async ({ page, browser, baseURL }) => {
  // Files of the admin: one in a project (p/<projectId>/...), one character image (u/<userId>/...)
  const projectId = await createProject(page.request, unique('E2E private'));
  const asset = await uploadAsset(page.request, projectId, fixture('e2e-photo.png'));
  const { character } = await (await page.request.post('/api/characters', { data: { name: unique('E2E private cast') } })).json();
  const withImage = await page.request.post(`/api/characters/${character.id}/images`, { data: { assetId: asset.id, role: 'main' } });
  expect(withImage.ok()).toBeTruthy();
  const castUrl = (await withImage.json()).character.images[0].url as string;
  const privateUrls = [asset.url!, asset.downloadUrl!, asset.thumbUrl!, castUrl];
  expect(asset.url).toMatch(/^\/media\/p\//);
  expect(castUrl).toMatch(/^\/media\/u\//);
  for (const u of privateUrls) expect((await page.request.get(u)).status(), u).toBe(200);

  // A second, ordinary user (made by the admin): first sign-in changes the password and picks Chinese
  const username = `bob${Date.now().toString(36)}`;
  const created = await page.request.post('/api/users', { data: { username, password: 'e2e-Bob-initial-1', role: 'user' } });
  expect(created.ok(), await created.text()).toBeTruthy();
  const bobContext = await browser.newContext({ baseURL, locale: 'en-US', storageState: { cookies: [], origins: [] } });
  try {
    const bob = await bobContext.newPage();
    await signInFirstTime(bob, username, 'e2e-Bob-initial-1', 'e2e-Bob-changed-1');
    await bob.getByRole('button', { name: /^简体中文/ }).click();
    await expect(bob.getByRole('link', { name: /素材$/ })).toBeVisible();

    for (const u of privateUrls) expect((await bob.request.get(u)).status(), u).toBe(404);
    expect((await bob.request.get(`/api/projects/${projectId}/assets`)).status()).toBe(404);
    expect((await bob.request.get(`/api/assets/${asset.id}/file`)).status()).toBe(404);

    // In the page too: the image does not load, and Bob's own library is empty
    await bob.goto('/library');
    await expect(bob.getByText('0 项')).toBeVisible();
    const loaded = await bob.evaluate(
      (src) =>
        new Promise<boolean>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(true);
          img.onerror = () => resolve(false);
          img.src = src;
        }),
      asset.url!,
    );
    expect(loaded).toBe(false);
  } finally {
    await bobContext.close();
  }
});
