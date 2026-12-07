/**
 * Cloud mode (KILOFRAME_MODE=cloud, read at startup) offers only Claude Code, the agent of the AgentCore container: the
 * agent lists of /api/system and Settings, the agent a chat shows and runs on, detection and "Test". The stored settings
 * keep other agents and another default, as a studio moved from this machine would have them. No AWS, no agent runs.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-cloudagents-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
process.env.KILOFRAME_MODE = 'cloud';
process.env.KILOFRAME_TABLE = 'test-table'; // never called: the data of this test stays in SQLite
// Cloud mode signs in through Cognito and needs its settings to register the routes (never called here)
Object.assign(process.env, {
  KILOFRAME_COGNITO_CLIENT_SECRET_ARN: 'arn:aws:secretsmanager:xx-test-1:000000000000:secret:test',
  KILOFRAME_COGNITO_USER_POOL_ID: 'xx-test-1_test',
  KILOFRAME_COGNITO_CLIENT_ID: 'test-client',
  KILOFRAME_COGNITO_DOMAIN: 'https://test.auth.example',
  KILOFRAME_COGNITO_REDIRECT_URI: 'https://studio.example/api/auth/callback',
  KILOFRAME_COGNITO_LOGOUT_URI: 'https://studio.example/',
});
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run, now } = await import('../src/db.ts');
const { setRepo, repo } = await import('../src/repo/index.ts');
setRepo(new (await import('../src/repo/sqlite.ts')).SqliteRepo());
await repo.init();
const { updateSettings, DEFAULT_AGENTS } = await import('../src/settings.ts');
const { createSession } = await import('../src/auth.ts');
const { registerRoutes } = await import('../src/routes.ts');
const { resolveAgent } = await import('../src/acp/manager.ts');
const { detectAgents } = await import('../src/acp/detect.ts');
const { availableAgents, effectiveAgent } = await import('../src/acp/agents.ts');

run(
  "INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES ('admin', 'admin', 'x', 'admin', 0, ?, ?)",
  now(),
  now(),
);
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'admin', 'P', ?, ?)", now(), now());
await updateSettings({ defaultAgentId: 'codex', agents: DEFAULT_AGENTS.map((a) => ({ ...a, enabled: a.id !== 'claude' })) });

const app = Fastify();
await app.register(cookie);
await registerRoutes(app);
test.after(() => app.close());
const headers = { cookie: `kf_sid=${await createSession('admin')}` };
const get = async (url: string) => (await app.inject({ method: 'GET', url, headers })).json();

test('/api/system and Settings list only Claude, as the default', async () => {
  const sys = await get('/api/system');
  assert.deepEqual(
    sys.agents.map((a: any) => a.id),
    ['claude'],
  );
  assert.equal(sys.defaultAgentId, 'claude');
  const { settings } = await get('/api/settings');
  assert.deepEqual(
    settings.agents.map((a: any) => [a.id, a.enabled]),
    [['claude', true]],
  );
  assert.equal(settings.defaultAgentId, 'claude');
});

test('a chat that picked another agent shows and runs Claude; new chats get Claude', async () => {
  run(
    "INSERT INTO chats (id, project_id, user_id, title, agent_id, created_at, updated_at) VALUES ('c1', 'p1', 'admin', 'Old', 'codex', ?, ?)",
    now(),
    now(),
  );
  const { chats } = await get('/api/projects/p1/chats');
  assert.equal(chats.find((c: any) => c.id === 'c1').agentId, 'claude');
  assert.equal(resolveAgent('codex').id, 'claude');
  assert.equal(resolveAgent('kiro').id, 'claude');
  assert.equal(resolveAgent().id, 'claude');
  const created = await app.inject({ method: 'POST', url: '/api/projects/p1/chats', headers, payload: {} });
  assert.equal((await repo.chats.get(created.json().chat.id))!.agent_id, 'claude');
});

test('detection does not look for CLIs here; Test refuses agents the container does not run', async () => {
  assert.deepEqual(await detectAgents(), { claude: { installed: true } });
  const r = await app.inject({ method: 'POST', url: '/api/settings/test-agent', headers, payload: { agentId: 'codex' } });
  assert.deepEqual(r.json(), { ok: false, error: 'agent not found' });
});

test('on this machine every enabled agent stays available and a chat keeps its own', () => {
  const s = { agents: DEFAULT_AGENTS, defaultAgentId: 'codex' } as any;
  assert.deepEqual(
    availableAgents(s, {}).map((a) => a.id),
    ['claude', 'codex', 'gemini', 'kiro'],
  );
  assert.equal(effectiveAgent('kiro', s, {})!.id, 'kiro');
  assert.equal(effectiveAgent(null, s, {})!.id, 'codex');
  assert.equal(effectiveAgent('kiro', s, { KILOFRAME_MODE: 'cloud' })!.id, 'claude');
});
