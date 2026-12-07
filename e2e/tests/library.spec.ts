import { expect, test, type Page } from '@playwright/test';
import { createProject, expectImageLoaded, fixture, unique, useProject } from './helpers.ts';

async function uploadThroughPage(page: Page, file: string) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload' }).first().click();
  await (await chooser).setFiles(file);
  await expect(page.getByText('Uploaded').last()).toBeVisible();
}

test('upload an image and a video: thumbnails, playback over a Range request, download names', async ({ page }) => {
  const projectId = await createProject(page.request, unique('E2E library'));
  await useProject(page, projectId);
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Assets', level: 1 })).toBeVisible();

  await uploadThroughPage(page, fixture('e2e-photo.png'));
  await uploadThroughPage(page, fixture('e2e-clip.mp4'));
  await expect(page.getByText('2 items')).toBeVisible();

  const cards = page.locator('.lib-card');
  const photo = cards.filter({ hasText: 'e2e-photo' });
  const clip = cards.filter({ hasText: 'e2e-clip' });

  // Thumbnails: served from /media/ and decoded (the video's is its first frame, made by ffmpeg)
  const photoThumb = photo.getByRole('img', { name: 'e2e-photo' });
  await expectImageLoaded(photoThumb);
  await expect(photoThumb).toHaveAttribute('src', /^\/media\/p\//);
  const clipThumb = clip.getByRole('img', { name: 'e2e-clip' });
  await expectImageLoaded(clipThumb);
  // The poster is made after the upload: until the list is fetched again the card uses the API's thumbnail route
  await expect(clipThumb).toHaveAttribute('src', /^\/(media\/p\/|api\/assets\/[\w-]+\/thumb)/);

  // Downloads keep the uploaded file name
  for (const [card, file] of [
    [photo, 'e2e-photo.png'],
    [clip, 'e2e-clip.mp4'],
  ] as const) {
    const download = page.waitForEvent('download');
    // antd renders a button with href as a link
    await card.getByRole('link', { name: 'download' }).click();
    expect((await download).suggestedFilename()).toBe(file);
  }

  // The viewer plays the video from /media/: the browser asks for a byte range and gets 206 Partial Content
  const partial = page.waitForResponse((r) => new URL(r.url()).pathname.startsWith('/media/') && r.status() === 206);
  await clip.locator('.lib-thumb').click();
  const viewer = page.getByRole('dialog', { name: 'e2e-clip' });
  const video = viewer.locator('video');
  await expect(video).toHaveAttribute('src', /^\/media\/p\/.+\.mp4$/);
  const res = await partial;
  expect(res.headers()['content-range']).toMatch(/^bytes \d+-\d+\/\d+$/);
  expect(res.headers()['content-type']).toBe('video/mp4');
  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    return v.play();
  });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.2);
  expect(await video.evaluate((v: HTMLVideoElement) => v.error)).toBeNull();
  // An explicit range from the middle of the file
  const src = await video.getAttribute('src');
  const ranged = await page.request.get(src!, { headers: { Range: 'bytes=100-199' } });
  expect(ranged.status()).toBe(206);
  expect((await ranged.body()).length).toBe(100);
});
