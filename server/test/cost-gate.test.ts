/** Cost gate: when the agent sends no permission request (local Claude Code in auto / bypass mode), Studio asks for confirmation itself */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-gate-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run, now } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { subscribe } = await import('../src/events.ts');
const { requireCostApproval, resolvePermission, requestBudget, chatStatus, approvedLyrics } = await import('../src/acp/chat.ts');

run(
  'INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
  'u1',
  'gate',
  'x',
  'user',
  now(),
  now(),
);
run(
  'INSERT INTO projects (id, owner_id, name, description, cover_color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  'p1',
  'u1',
  'P',
  '',
  '#000',
  now(),
  now(),
);
run(
  'INSERT INTO chats (id, project_id, user_id, workflow_id, title, agent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  'c1',
  'p1',
  'u1',
  null,
  'Chat',
  'claude',
  now(),
  now(),
);

function nextPermission() {
  return new Promise<{ requestId: string; toolCall: { title: string } }>((resolve) => {
    const off = subscribe((e) => {
      if (e.type !== 'chat.permission') return;
      off();
      resolve(e.data as { requestId: string; toolCall: { title: string } });
    });
  });
}

test('costly tools: not run without approval; allowed once the user approves', async () => {
  let p = nextPermission();
  let pending = requireCostApproval('c1', 'run_workflow', { workflow_id: 'w1' });
  let req = await p;
  assert.equal(req.toolCall.title, 'run_workflow');
  assert.equal(await resolvePermission('c1', req.requestId, 'reject'), true);
  assert.equal(await pending, false);

  p = nextPermission();
  pending = requireCostApproval('c1', 'create_video', { prompt: 'x' });
  req = await p;
  await resolvePermission('c1', req.requestId, 'allow');
  assert.equal(await pending, true);
});

test('another chat cannot approve on behalf of this chat', async () => {
  const p = nextPermission();
  const pending = requireCostApproval('c1', 'create_image', {});
  const req = await p;
  assert.equal(await resolvePermission('other-chat', req.requestId, 'allow'), false);
  await resolvePermission('c1', req.requestId, null);
  assert.equal(await pending, false);
});

test('external agent tokens: paid tools are refused unless the token allows them', async () => {
  const Fastify = (await import('fastify')).default;
  const cookie = (await import('@fastify/cookie')).default;
  const { registerRoutes } = await import('../src/routes.ts');
  const { createAgentToken } = await import('../src/agentTokens.ts');
  const app = Fastify();
  await app.register(cookie);
  await registerRoutes(app);
  const call = (token: string) =>
    app.inject({
      method: 'POST',
      url: '/api/agent-tools/create_image',
      headers: { authorization: `Bearer ${token}` },
      payload: { prompt: 'x' },
    });
  const plain = await createAgentToken('u1', 'p1', 'agent');
  const refused = await call(plain.token);
  assert.equal(refused.statusCode, 403);
  assert.equal(refused.json().error, 'not_allowed');
  const trusted = await createAgentToken('u1', 'p1', 'trusted', true);
  const allowed = await call(trusted.token);
  assert.notEqual(allowed.json().error, 'not_allowed');
  await app.close();
});

function nextEvent() {
  return new Promise<Record<string, any>>((resolve) => {
    const off = subscribe((e) => {
      if (e.type !== 'chat.permission') return;
      off();
      resolve(e.data as Record<string, any>);
    });
  });
}

test('plan budget: one dialog for every paid step; later calls inside it run without asking; edits and feedback reach the agent', async () => {
  // Chat feedback: not approved, the agent gets what to change
  let ev = nextEvent();
  let r = requestBudget('c1', [
    { tool: 'compose_song', label: 'Theme song', args: { title: 'Lens', style: 'rap', lyrics: '[Verse]\nline one' } },
  ]);
  let d = await ev;
  assert.ok(d.plan && d.plan.items.length === 1);
  // still waiting: a reloaded page sees it again
  assert.equal((await chatStatus('c1')).pending.length, 1);
  await resolvePermission('c1', d.requestId, 'reject', { feedback: 'shorter, one take' });
  let out = (await r) as Record<string, any>;
  assert.equal(out.approved, false);
  assert.equal(out.feedback, 'shorter, one take');
  assert.equal((await chatStatus('c1')).pending.length, 0);

  // Approved with an edit (image x3 -> removed): grant covers the song, then a call over it asks again
  ev = nextEvent();
  r = requestBudget('c1', [
    { tool: 'compose_song', label: 'Theme song', args: { title: 'Lens', style: 'rap', lyrics: '[Verse]\nline one' } },
    { tool: 'create_image', label: 'Cover', count: 3 },
  ]);
  d = await ev;
  await resolvePermission('c1', d.requestId, 'allow', { edits: [{ index: 1, count: 0 }] });
  out = (await r) as Record<string, any>;
  assert.equal(out.approved, true);
  assert.equal(out.edited, true);
  assert.deepEqual(
    out.plan.map((x: { label: string }) => x.label),
    ['Theme song'],
  );
  // inside the grant: no dialog
  assert.equal(await requireCostApproval('c1', 'compose_song', {}), true);

  // Edit on the canvas: the agent is told to wait
  ev = nextEvent();
  r = requestBudget('c1', [{ tool: 'run_workflow', label: 'Run the canvas', args: { workflow_id: 'none' } }]);
  d = await ev;
  await resolvePermission('c1', d.requestId, 'reject', { canvas: true });
  out = (await r) as Record<string, any>;
  assert.equal(out.changing_on_canvas, true);
});

test('songs: lyrics come first; the user reads / rewrites them in the dialog and compose_song sings the approved ones', async () => {
  // A song without lyrics is sent back to the agent, no dialog
  const no = (await requestBudget('c1', [{ tool: 'compose_song', label: 'Song' }])) as Record<string, any>;
  assert.equal(no.approved, false);
  assert.match(no.message, /lyrics/);

  const ev = nextEvent();
  const r = requestBudget('c1', [
    { tool: 'compose_song', label: 'Song', args: { title: 'Lens', style: 'rap, piano', lyrics: '[Verse]\nold line' } },
  ]);
  const d = await ev;
  assert.equal(d.plan!.items[0].song.lyrics, '[Verse]\nold line');
  assert.equal(d.plan!.items[0].song.title, 'Lens');
  await resolvePermission('c1', d.requestId, 'allow', { lyrics: [{ index: 0, lyrics: '[Verse]\nnew line' }] });
  const out = (await r) as Record<string, any>;
  assert.equal(out.approved, true);
  assert.equal(out.lyrics_rewritten[0].lyrics, '[Verse]\nnew line');
  // the agent passes the old lyrics anyway: the approved ones are sung
  assert.deepEqual(await approvedLyrics('c1', '[Verse]\nold line'), { lyrics: '[Verse]\nnew line', replaced: true });
  assert.deepEqual(await approvedLyrics('c1', '[Verse]  \n new line'), { lyrics: '[Verse]\nnew line' });
});
