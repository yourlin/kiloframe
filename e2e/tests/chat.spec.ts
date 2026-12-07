import path from 'node:path';
import { expect, test } from '@playwright/test';
import { createProject, recordEventTransport, transportOf, unique, useProject } from './helpers.ts';

// The chat with a scripted ACP agent (server/test/fixtures/fake-acp-agent.mjs: echoes the prompt, no model, no
// network) in place of Claude Code: the studio spawns it over stdio exactly as it spawns a real agent.
const FAKE_AGENT = path.resolve(import.meta.dirname, '..', '..', 'server', 'test', 'fixtures', 'fake-acp-agent.mjs');

test('@events chat with a fake ACP agent: the reply streams into the page', async ({ page }, info) => {
  const { settings } = await (await page.request.get('/api/settings')).json();
  const fake = { id: 'e2e-fake', name: 'Fake agent (e2e)', command: process.execPath, args: [FAKE_AGENT], env: {}, enabled: true };
  const agents = [...settings.agents.filter((a: { id: string }) => a.id !== fake.id), fake];
  expect((await page.request.put('/api/settings', { data: { agents } })).ok()).toBeTruthy();

  const projectId = await createProject(page.request, unique('E2E chat'));
  const { chat } = await (await page.request.post(`/api/projects/${projectId}/chats`, { data: { agentId: fake.id } })).json();
  await useProject(page, projectId);
  const transport = recordEventTransport(page);

  await page.goto(`/chat/${chat.id}`);
  const box = page.getByRole('textbox').last();
  await box.fill('hello from the e2e');
  await box.press('Enter');
  // The fake agent echoes the whole prompt it got: the studio's instructions, then the user's words
  const reply = page.getByText(/^echo: /);
  await expect(reply).toBeVisible();
  await expect(page.getByText('User message: hello from the e2e')).toBeVisible();

  expect(transportOf(info) === 'sse' ? transport.sse : transport.poll).toBeGreaterThan(0);
});
