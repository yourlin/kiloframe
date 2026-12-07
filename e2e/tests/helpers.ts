import fs from 'node:fs';
import path from 'node:path';
import { expect, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';

/** The admin password the first-login setup sets (the default `password` must be changed on first login) */
export const ADMIN = { username: 'admin', password: 'e2e-Admin-pass-1' };

export const fixturesDir = () => path.join(process.env.KILOFRAME_E2E_ROOT!, 'fixtures');
export const fixture = (name: string) => path.join(fixturesDir(), name);

export const transportOf = (info: TestInfo) => info.project.metadata.transport as 'sse' | 'poll';

/** A name no other test (or retry) uses */
export const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function ok<T>(r: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T> {
  expect(r.ok(), `${r.url()} → ${r.status()} ${await r.text()}`).toBeTruthy();
  return (await r.json()) as T;
}

export async function createProject(request: APIRequestContext, name: string): Promise<string> {
  const r = await ok<{ project: { id: string } }>(await request.post('/api/projects', { data: { name } }));
  return r.project.id;
}

/** Make `projectId` the current project of every page opened from now on (the studio keeps it in localStorage) */
export async function useProject(page: Page, projectId: string) {
  await page.addInitScript((id) => localStorage.setItem('kiloframe.project', id), projectId);
}

export interface Asset {
  id: string;
  name: string;
  kind: string;
  url: string | null;
  downloadUrl: string | null;
  thumbUrl: string | null;
}

export async function uploadAsset(request: APIRequestContext, projectId: string, file: string): Promise<Asset> {
  const body = { name: path.basename(file), mimeType: mimeOf(file), buffer: fs.readFileSync(file) };
  const { assetId } = await ok<{ assetId: string }>(
    await request.post(`/api/projects/${projectId}/assets/upload`, { multipart: { file: body } }),
  );
  return assetById(request, projectId, assetId);
}

export async function assetById(request: APIRequestContext, projectId: string, id: string): Promise<Asset> {
  const { assets } = await ok<{ assets: Asset[] }>(await request.get(`/api/projects/${projectId}/assets`));
  const a = assets.find((x) => x.id === id);
  expect(a, `asset ${id} in project ${projectId}`).toBeTruthy();
  return a!;
}

const mimeOf = (f: string) => ({ '.png': 'image/png', '.mp4': 'video/mp4' })[path.extname(f)] ?? 'application/octet-stream';

/** How long one step of the mock provider takes (default 110 ms: a mock image takes ~5 s) */
export async function setMockStepMs(request: APIRequestContext, stepMs: number) {
  await ok(await request.put('/api/settings', { data: { mock: { stepMs } } }));
}

/** A workflow on the canvas: text → image (mock text-to-image) → save to Library */
export async function createCanvasWorkflow(request: APIRequestContext, projectId: string, name: string, prompt: string, output: string) {
  const node = (id: string, type: string, x: number, params: Record<string, unknown>) => ({
    id,
    type,
    position: { x, y: 0 },
    data: { params },
  });
  const graph = {
    nodes: [
      node('txt', 'input.text', 0, { text: prompt }),
      node('img', 'image.generate', 380, {}),
      node('save', 'output.save', 760, { name: output }),
    ],
    edges: [
      { id: 'e1', source: 'txt', sourceHandle: 'text', target: 'img', targetHandle: 'prompt' },
      { id: 'e2', source: 'img', sourceHandle: 'image', target: 'save', targetHandle: 'media' },
    ],
  };
  const r = await ok<{ workflow: { id: string } }>(await request.post(`/api/projects/${projectId}/workflows`, { data: { name, graph } }));
  return r.workflow.id;
}

/** Open a workflow in the canvas view (the editor opens on the guided view) */
export async function openCanvas(page: Page, workflowId: string) {
  await page.goto(`/workflows/${workflowId}`);
  // A workflow never opened before redirects to its guided view; switch from there (clicking earlier races the redirect)
  await expect(page).toHaveURL(new RegExp(`/workflows/${workflowId}/guide$`));
  // On the CI runner a click right after the guided view renders is sometimes ignored (seen on GitHub Actions, never
  // locally): click again until the canvas opens
  await expect(async () => {
    if (/\/guide$/.test(page.url())) await page.locator('.kf-mode-switch').getByText('Workflow', { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/workflows/${workflowId}$`), { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByRole('application')).toBeVisible();
}

/**
 * Which event transports a page used: SSE (an EventSource on /api/events) and/or short polling (/api/events/poll).
 * Start it before the first navigation.
 */
export function recordEventTransport(page: Page) {
  const seen = { sse: 0, poll: 0 };
  page.on('request', (r) => {
    const p = new URL(r.url()).pathname;
    if (p === '/api/events') seen.sse++;
    else if (p === '/api/events/poll') seen.poll++;
  });
  return seen;
}

/** The image has loaded and decoded (a broken or empty thumbnail has naturalWidth 0) */
export async function expectImageLoaded(img: ReturnType<Page['locator']>) {
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
}

/** Sign in on the login page, then go through the forced password change */
export async function signInFirstTime(page: Page, username: string, initial: string, next: string) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Username' }).fill(username);
  await page.getByRole('textbox', { name: 'Password' }).fill(initial);
  await page.getByRole('button', { name: 'Sign in' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change password' });
  await expect(dialog.getByText('Please change the default password first')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Current password' }).fill(initial);
  await dialog.getByRole('textbox', { name: 'New password' }).fill(next);
  await dialog.getByRole('textbox', { name: 'Confirm password' }).fill(next);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
}
