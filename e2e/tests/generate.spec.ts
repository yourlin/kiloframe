import { expect, test } from '@playwright/test';
import {
  createCanvasWorkflow,
  createProject,
  expectImageLoaded,
  openCanvas,
  recordEventTransport,
  setMockStepMs,
  transportOf,
  unique,
  useProject,
} from './helpers.ts';

// Text-to-image on the mock provider (placeholder PNG, no SageMaker). Progress and the result reach the page through
// events: these run on both studios (SSE and short polling).

test('@events canvas: run a mock text-to-image workflow to the result', async ({ page }, info) => {
  const projectId = await createProject(page.request, unique('E2E canvas'));
  const workflowId = await createCanvasWorkflow(page.request, projectId, 'E2E text to image', 'a red apple on a table', 'Apple');
  await useProject(page, projectId);
  const transport = recordEventTransport(page);

  await openCanvas(page, workflowId);
  await page.getByRole('button', { name: 'Run' }).click();
  await expect(page.getByText('Run progress')).toBeVisible();

  const imageNode = page.getByRole('group').filter({ hasText: 'Generate / edit' });
  await expect(imageNode.getByText('Done')).toBeVisible();
  const saveNode = page.getByRole('group').filter({ hasText: 'Save to Library' });
  await expect(saveNode.getByText('Done')).toBeVisible();
  await expectImageLoaded(saveNode.getByRole('img', { name: 'Apple' }));
  // The node knows its output only by asset id: the task JSON brings its /media URL along (mediaUrls)
  await expect(saveNode.getByRole('img', { name: 'Apple' })).toHaveAttribute('src', /^\/media\/p\//);

  // The run's page shows the work, made from the prompt on the canvas
  await page.getByRole('button', { name: 'View task' }).click();
  await expect(page).toHaveURL(/\/works\/[\w-]+$/);
  await expect(page.locator('.kf-task-pill')).toContainText('Done');
  await expectImageLoaded(page.getByRole('main').getByRole('img', { name: 'Apple' }));
  const taskId = page.url().split('/').pop()!;
  const { assets } = await (await page.request.get(`/api/tasks/${taskId}/assets`)).json();
  expect(assets[0]).toMatchObject({ kind: 'image', meta: { mock: true, request: { prompt: 'a red apple on a table' } } });

  // ...and it is in the Library
  await page.goto('/library');
  await expectImageLoaded(page.locator('.lib-card').filter({ hasText: 'Apple' }).getByRole('img', { name: 'Apple' }));

  expectTransport(transport, transportOf(info));
});

test('@events cancel a running task, then retry it to the end', async ({ page }, info) => {
  const projectId = await createProject(page.request, unique('E2E cancel'));
  const workflowId = await createCanvasWorkflow(page.request, projectId, 'E2E cancel and retry', 'a blue door', 'Door');
  await useProject(page, projectId);
  const transport = recordEventTransport(page);

  // Slow the mock down (~40 s an image) so the task is still running when it is stopped
  await setMockStepMs(page.request, 1000);
  try {
    await openCanvas(page, workflowId);
    await page.getByRole('button', { name: 'Run' }).click();
    await page.getByRole('button', { name: 'View task' }).click();
    await expect(page).toHaveURL(/\/works\/[\w-]+$/);
    const steps = page.getByRole('complementary').getByRole('listitem');
    await expect(steps.filter({ hasText: 'Generate Image' }).getByRole('progressbar')).toBeVisible();
    // The brief is the text the image was made from (the image node's own prompt is overridden by the wire), the
    // heading is named by the title, and no step claims the agent wrote the text the user put on the canvas
    await expect(page.locator('.kf-task-brief')).toContainText('a blue door');
    await expect(steps.filter({ hasText: 'Text' }).first()).toBeVisible();
    await expect(page.getByText('Written by the agent')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'E2E cancel and retry' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit title' })).toBeVisible();

    await page.getByRole('button', { name: 'Stop' }).click();
    await page.getByRole('tooltip').getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('.kf-task-pill')).toContainText('Cancelled');
    await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0);
    const taskId = page.url().split('/').pop()!;
    expect((await (await page.request.get(`/api/tasks/${taskId}`)).json()).task.status).toBe('cancelled');
  } finally {
    await setMockStepMs(page.request, 110);
  }

  await page.getByRole('button', { name: 'Retry' }).first().click();
  await expect(page.locator('.kf-task-pill')).toContainText('Done');
  await expectImageLoaded(page.getByRole('main').getByRole('img', { name: 'Door' }));
  await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);

  expectTransport(transport, transportOf(info));
});

/** The page got its updates over the transport this studio is set to, and only that one */
function expectTransport(seen: { sse: number; poll: number }, transport: 'sse' | 'poll') {
  if (transport === 'sse') {
    expect(seen.sse, 'EventSource requests').toBeGreaterThan(0);
    expect(seen.poll, 'poll requests').toBe(0);
  } else {
    expect(seen.poll, 'poll requests').toBeGreaterThan(1);
    expect(seen.sse, 'EventSource requests').toBe(0);
  }
}
