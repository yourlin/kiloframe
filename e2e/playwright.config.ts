import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

// Browser e2e of the local studio (built web/dist + server from source). Two studios run side by side, each with its own
// temporary data directory and a non-default port: one pushes events over SSE (the local default), one with
// KILOFRAME_EVENT_TRANSPORT=poll. Every generation module stays on the offline mock provider: nothing calls SageMaker,
// AWS or a SaaS. Workers share no state beyond the studio they talk to.

const here = import.meta.dirname;
// Workers load this file again: keep the directory the main process made (inherited through the environment)
process.env.KILOFRAME_E2E_ROOT ??= fs.mkdtempSync(path.join(os.tmpdir(), 'kiloframe-e2e-'));
const root = process.env.KILOFRAME_E2E_ROOT;
const basePort = Number(process.env.KILOFRAME_E2E_PORT ?? 18787);
const ci = !!process.env.CI;

export const STUDIOS = [
  { name: 'sse', port: basePort, transport: 'sse' },
  { name: 'poll', port: basePort + 1, transport: 'poll' },
] as const;

const authFile = (name: string) => path.join(root, `auth-${name}.json`);

export default defineConfig({
  testDir: './tests',
  outputDir: path.join(here, 'test-results'),
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  // The studios are shared by the tests of a project and the mock provider runs 3 jobs at a time: run one test at a time
  workers: 1,
  fullyParallel: false,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  // Generous: a busy machine (or a cold CI runner) renders the mock outputs with ffmpeg slowly
  timeout: 120_000,
  expect: { timeout: 30_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(here, 'playwright-report') }]],
  use: {
    locale: 'en-US',
    viewport: { width: 1440, height: 900 },
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: STUDIOS.flatMap((s) => [
    {
      name: `setup-${s.name}`,
      testMatch: /first-login\.setup\.ts/,
      use: { baseURL: `http://127.0.0.1:${s.port}` },
      metadata: { authFile: authFile(s.name), transport: s.transport },
    },
    {
      name: s.name,
      dependencies: [`setup-${s.name}`],
      testMatch: /\.spec\.ts/,
      // The polling studio re-runs only the tests that depend on events reaching the page
      grep: s.transport === 'poll' ? /@events/ : undefined,
      use: { baseURL: `http://127.0.0.1:${s.port}`, storageState: authFile(s.name) },
      metadata: { authFile: authFile(s.name), transport: s.transport },
    },
  ]),
  webServer: STUDIOS.map((s) => ({
    command: `node ${JSON.stringify(path.join(here, 'start-studio.mjs'))}`,
    url: `http://127.0.0.1:${s.port}/`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore' as const,
    stderr: 'pipe' as const,
    env: {
      KILOFRAME_DATA_DIR: path.join(root, `data-${s.name}`),
      KILOFRAME_PORT: String(s.port),
      KILOFRAME_HOST: '127.0.0.1',
      KILOFRAME_EVENT_TRANSPORT: s.transport,
    },
  })),
});
