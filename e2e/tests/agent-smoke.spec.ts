import { expect, test } from '@playwright/test';
import { createCanvasWorkflow, createProject, unique, useProject } from './helpers.ts';

// Optional smoke test of a REAL agent (the studio's default ACP agent, Claude Code unless changed in Settings).
// Skipped unless KILOFRAME_E2E_REAL_AGENT=1; never run in CI. Two short turns; the only tool it asks for is
// list_workflows, which reads this project and costs nothing. The model tokens are billed to the agent's own account:
// with KILOFRAME_E2E_REAL_AGENT=1 start-studio.mjs keeps this machine's AWS / agent credentials for that reason.
// Every other test talks to the scripted agent in chat.spec.ts.

test.skip(process.env.KILOFRAME_E2E_REAL_AGENT !== '1', 'set KILOFRAME_E2E_REAL_AGENT=1 to talk to a real agent');

test('real agent: two short turns, one free tool call', async ({ page }, info) => {
  test.skip(info.project.metadata.transport !== 'sse', 'one studio is enough');
  test.setTimeout(300_000);
  const projectId = await createProject(page.request, unique('E2E agent'));
  const flow = unique('Smoke flow');
  await createCanvasWorkflow(page.request, projectId, flow, 'a cup of tea', 'Tea');
  const { chat } = await (await page.request.post(`/api/projects/${projectId}/chats`, { data: {} })).json();
  await useProject(page, projectId);
  await page.goto(`/chat/${chat.id}`);

  const box = page.getByRole('textbox').last();
  await box.fill('Call the list_workflows tool once, then reply with only the name of the workflow it returns. Call no other tool.');
  await box.press('Enter');
  await expect(page.getByText(flow).last()).toBeVisible({ timeout: 180_000 });

  await box.fill('Reply with exactly the word PONG. Call no tools.');
  await box.press('Enter');
  await expect(page.getByText('PONG', { exact: true }).last()).toBeVisible({ timeout: 180_000 });
});
