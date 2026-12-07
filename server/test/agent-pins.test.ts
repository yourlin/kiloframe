/**
 * ACP adapters launched through npx are pinned; saved presets with the old unpinned args are upgraded, edited ones are kept.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-agent-pins-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { getSettings, loadSettings, DEFAULT_AGENTS, AGENT_PACKAGES } = await import('../src/settings.ts');

test('npx presets carry an exact version', async () => {
  for (const a of DEFAULT_AGENTS.filter((x) => x.command === 'npx')) {
    const pkg = a.args.find((x) => x.startsWith('@'))!;
    assert.match(pkg, /@\d+\.\d+\.\d+$/, `${a.id} is pinned`);
  }
});

test('the AgentCore container installs the same pinned Claude Code adapter', async () => {
  const dockerfile = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'agentcore', 'Dockerfile'), 'utf8');
  assert.match(dockerfile, new RegExp(`^ARG CLAUDE_AGENT_ACP=${AGENT_PACKAGES.claude.replace(/[.@/]/g, '\\$&')}$`, 'm'));
});

test('saved unpinned presets are upgraded; user-edited args stay', async () => {
  const saved = [
    {
      id: 'claude',
      name: 'Claude Code (ACP)',
      command: 'npx',
      args: ['-y', '@agentclientprotocol/claude-agent-acp'],
      env: {},
      enabled: true,
    },
    { id: 'codex', name: 'Codex (ACP)', command: 'npx', args: ['-y', '@agentclientprotocol/codex-acp@9.9.9'], env: {}, enabled: true },
  ];
  run('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)', 'agents', JSON.stringify(saved), Date.now());
  await loadSettings(); // the rows were written behind the server's back: read them again
  const agents = getSettings().agents;
  assert.deepEqual(agents.find((a) => a.id === 'claude')!.args, ['-y', AGENT_PACKAGES.claude]);
  assert.deepEqual(agents.find((a) => a.id === 'codex')!.args, ['-y', '@agentclientprotocol/codex-acp@9.9.9']);
});

test('manually entered AWS keys must carry a session token', async () => {
  const { longLivedKeysIn } = await import('../src/settings.ts');
  assert.equal(longLivedKeysIn({ aws: { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 's' } }), true);
  assert.equal(longLivedKeysIn({ aws: { accessKeyId: 'ASIAEXAMPLE', secretAccessKey: 's', sessionToken: 't' } }), false);
  assert.equal(longLivedKeysIn({ aws: { region: 'us-west-2' } }), false);
});

test('agent processes do not inherit a running Claude Code session', async () => {
  const { agentBaseEnv } = await import('../src/acp/manager.ts');
  const env = agentBaseEnv({
    CLAUDECODE: '1',
    CLAUDE_CODE_SESSION_ID: 'x',
    CLAUDE_CODE_USE_BEDROCK: '1',
    PATH: '/bin',
    CLAUDE_CODE_ENTRYPOINT: 'cli',
  });
  assert.deepEqual(env, { CLAUDE_CODE_USE_BEDROCK: '1', PATH: '/bin' });
});
