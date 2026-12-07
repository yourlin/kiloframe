/**
 * Steps that used to rely on being the only process: each now holds when another instance (or a concurrent request)
 * changes the same thing. Settings saved over a row another instance changed keep both changes; film changes queued
 * for a busy agent sit in the repository and are sent once by whoever ends the turn; template names, character
 * images and version numbers stay right for saves at once.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-multi-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { repo } = await import('../src/repo/index.ts');
await repo.init();
const { run, now } = await import('../src/db.ts');
const { createSession } = await import('../src/auth.ts');
const { loadSettings, getSettings, updateSettings } = await import('../src/settings.ts');
const { sendQueuedRevisions } = await import('../src/acp/chat.ts');
const { saveTemplate, syncTemplateFromWorkflow } = await import('../src/usertemplates.ts');
const { saveCharacter, addCharacterImage, removeCharacterImage } = await import('../src/characters.ts');
const { registerRoutes } = await import('../src/routes.ts');

run(
  "INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES ('owner', 'owner', 'x', 'user', 0, ?, ?)",
  now(),
  now(),
);
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'owner', 'P', ?, ?)", now(), now());
const app = Fastify();
await app.register(cookie);
await app.register(multipart);
await registerRoutes(app);
test.after(() => app.close());
const headers = { cookie: `kf_sid=${await createSession('owner')}` };
await loadSettings();

test('settings: a row another instance changed meanwhile is merged again, not overwritten', async () => {
  await updateSettings({ modules: { ...getSettings().modules } } as any); // stored once
  // Another instance stores a change to modules.video; this one still has the old row in memory
  const other = structuredClone(getSettings().modules);
  other.video.expectedSeconds = 111;
  await repo.settings.put('modules', JSON.stringify(other), now());
  const next = await updateSettings({ modules: { image: { expectedSeconds: 42 } } } as any);
  assert.equal(next.modules.image.expectedSeconds, 42);
  assert.equal(next.modules.video.expectedSeconds, 111, "the other instance's change stays");
  const stored = JSON.parse((await repo.settings.get('modules'))!);
  assert.deepEqual([stored.image.expectedSeconds, stored.video.expectedSeconds], [42, 111]);
  assert.equal(getSettings().modules.video.expectedSeconds, 111, 'memory follows');
});

test('settings: only changed rows are written', async () => {
  await updateSettings({ maxConcurrentTasks: 4 } as any);
  const before = await repo.settings.get('language');
  await repo.settings.put('language', JSON.stringify('zh'), now()); // changed elsewhere, not seen here yet
  await updateSettings({ maxConcurrentTasks: 5 } as any);
  assert.equal(await repo.settings.get('language'), JSON.stringify('zh'), 'an untouched row is not written back');
  assert.equal(JSON.parse((await repo.settings.get('maxConcurrentTasks'))!), 5);
  void before;
});

test('queued film changes: sent once, together, by whoever ends the turn', async () => {
  // No agent configured: the send fails at once instead of starting one (its user message is still saved)
  await updateSettings({ agents: [] } as any);
  await repo.chats.create({
    id: 'c1',
    project_id: 'p1',
    user_id: 'owner',
    workflow_id: null,
    title: 'Chat',
    agent_id: null,
    created_at: now(),
    updated_at: now(),
  });
  for (const [i, msg] of ['make it blue', 'and shorter'].entries())
    await repo.revisions.push({ id: `r${i}`, chat_id: 'c1', msg, text: msg, lang: 'en', created_at: now() + i }, 5);
  await Promise.all([sendQueuedRevisions('c1'), sendQueuedRevisions('c1')]);
  assert.deepEqual(await repo.revisions.list('c1'), []);
  await new Promise((r) => setTimeout(r, 600));
  const users = (await repo.messages.list('c1', { roles: ['user'] })).map((m) => m.content);
  assert.equal(users.length, 1, 'one message for both');
  assert.match(users[0], /sent 2 more/);
  assert.ok(users[0].includes('make it blue') && users[0].includes('and shorter'));
});

const graph = { nodes: [{ id: 'n', type: 'input.text', position: { x: 0, y: 0 }, data: { params: { text: 'x' } } }], edges: [] };

test('templates: saves at once get unique names; one canvas makes one template; sync keeps a taken name', async () => {
  const ids = await Promise.all([1, 2, 3].map(() => saveTemplate('owner', { name: 'Promo', graph: graph as any })));
  const names = (await repo.userTemplates.listByUser('owner')).filter((t) => ids.includes(t.id)).map((t) => t.name);
  assert.deepEqual(names.sort(), ['Promo', 'Promo（2）', 'Promo（3）']);
  const fromCanvas = await Promise.all(
    [1, 2].map(() => saveTemplate('owner', { name: 'Canvas', graph: graph as any, sourceWorkflowId: 'wf-9' })),
  );
  assert.equal(fromCanvas[0], fromCanvas[1], 'the second save updated the first');
  assert.equal(await syncTemplateFromWorkflow('owner', 'wf-9', 'Promo', graph as any), fromCanvas[0]);
  assert.equal((await repo.userTemplates.get(fromCanvas[0]))!.name, 'Canvas', 'a taken name keeps the old one');
});

test('character images: adds at once all stay; a removed image file goes', async () => {
  const c = await saveCharacter('owner', { name: 'Hero' });
  const src = path.join(TEST_DATA, 'src.png');
  fs.writeFileSync(src, 'img');
  const views = await Promise.all(['other', 'other', 'turnaround'].map((role) => addCharacterImage('owner', c.id, src, role as any)));
  const images = JSON.parse((await repo.characters.get(c.id))!.images_json) as { id: string; file: string }[];
  assert.equal(images.length, 3, 'no add lost to another');
  assert.ok(views.every((v) => v.images.length >= 1));
  const gone = images[0];
  await removeCharacterImage('owner', c.id, gone.id);
  assert.equal(fs.existsSync(gone.file), false);
  assert.equal(JSON.parse((await repo.characters.get(c.id))!.images_json).length, 2);
});

test('versions: saves at once get different default numbers', async () => {
  await repo.workflows.create({
    id: 'w1',
    project_id: 'p1',
    name: 'W',
    description: '',
    graph_json: JSON.stringify(graph),
    cover_url: null,
    created_by: 'owner',
    created_at: now(),
    updated_at: now(),
  });
  const res = await Promise.all(
    [1, 2, 3].map(() => app.inject({ method: 'POST', url: '/api/workflows/w1/versions', headers, payload: {} })),
  );
  assert.deepEqual(res.map((r) => r.json().name).sort(), ['Version 1', 'Version 2', 'Version 3']);
});
