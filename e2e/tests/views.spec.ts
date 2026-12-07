import { expect, test } from '@playwright/test';
import { createCanvasWorkflow, createProject, unique, useProject } from './helpers.ts';

test('a workflow never opened before goes to its guided view without showing the canvas first', async ({ page }) => {
  const projectId = await createProject(page.request, unique('E2E views'));
  const workflowId = await createCanvasWorkflow(page.request, projectId, 'E2E views', 'a green kite', 'Kite');
  await useProject(page, projectId);
  // Count every moment a mode switch set to "Workflow" (the canvas's own) is on the page. While the canvas redirects,
  // that switch would stay on screen until the guided view's code loads, and a click on "Workflow" there does nothing
  await page.addInitScript(() => {
    const w = window as unknown as { __canvasSwitch: number };
    w.__canvasSwitch = 0;
    new MutationObserver(() => {
      if (document.querySelector('.kf-mode-switch .ant-segmented-item-selected')?.textContent?.includes('Workflow')) w.__canvasSwitch++;
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });

  await page.goto(`/workflows/${workflowId}`);
  await expect(page).toHaveURL(new RegExp(`/workflows/${workflowId}/guide$`));
  const guided = page.locator('.kf-mode-switch .ant-segmented-item-selected');
  await expect(guided).toHaveText(/Guided/);
  expect(await page.evaluate(() => (window as unknown as { __canvasSwitch: number }).__canvasSwitch)).toBe(0);

  // One click on "Workflow" opens the canvas
  await page.locator('.kf-mode-switch').getByText('Workflow', { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/workflows/${workflowId}$`));
  await expect(page.getByRole('application')).toBeVisible();
});
