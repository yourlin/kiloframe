/**
 * muser project download / upload for a procedural-music work: the download is the version's song.muser.json as a
 * /media URL; an upload is checked with projectProblems (third-party plugins never allowed in cloud mode) and becomes
 * the next version through the same run as the desk (createTask is stubbed: nothing renders here). Owner and admins only.
 * Cloud mode: muser-cloud.test.ts.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-muserfile-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
delete process.env.KILOFRAME_MODE;
delete process.env.MUSE_MODE;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
// Registering the motion routes starts the font and muser downloads in the background: keep them offline
globalThis.fetch = (async () => {
  throw new Error('offline in tests');
}) as typeof fetch;
const { run, now, get } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { createSession } = await import('../src/auth.ts');
const { ASSETS_DIR } = await import('../src/config.ts');
const { registerRoutes } = await import('../src/routes.ts');
const { registerMotionRoutes } = await import('../src/motion/routes.ts');
const { moodProject, projectSeconds } = await import('../src/motion/music.ts');
const muser = await import('../src/motion/muser.ts');
type CreateTask = typeof import('../src/tasks.ts').createTask;

const user = (id: string, role = 'user') =>
  run(
    'INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
    id,
    id,
    'x',
    role,
    now(),
    now(),
  );
user('owner');
user('other');
user('boss', 'admin');
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'owner', 'P', ?, ?)", now(), now());

const graph = {
  nodes: [
    { id: 'music', type: 'music.procedural', position: { x: 0, y: 0 }, data: { params: { mood: 'calm', seconds: 30 } } },
    { id: 'save', type: 'output.save', position: { x: 340, y: 0 }, data: { params: { name: 'Song' } } },
  ],
  edges: [{ id: 'e1', source: 'music', sourceHandle: 'audio', target: 'save', targetHandle: 'media' }],
};
run(
  "INSERT INTO workflows (id, project_id, name, graph_json, created_at, updated_at) VALUES ('w1', 'p1', 'Song', ?, ?, ?)",
  JSON.stringify(graph),
  now(),
  now(),
);
const outDir = path.join(ASSETS_DIR, 'p1', 't1', 'music', 'r1');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'music.mp3'), 'mp3');
const original = moodProject({ seconds: 30, mood: 'calm', seed: 1 }).project;
fs.writeFileSync(path.join(outDir, 'music.muser.json'), JSON.stringify(original, null, 1));
run(
  "INSERT INTO assets (id, project_id, task_id, node_id, kind, name, file_path, mime, size, meta_json, created_at) VALUES ('a1', 'p1', 't1', 'music', 'audio', 'Song', ?, 'audio/mpeg', 3, '{}', ?)",
  path.join(outDir, 'music.mp3'),
  now(),
);
const task = (id: string, g: unknown, states: unknown) =>
  run(
    "INSERT INTO tasks (id, project_id, workflow_id, title, source, status, graph_json, node_states_json, created_at) VALUES (?, 'p1', 'w1', 'Song', 'workflow', 'succeeded', ?, ?, ?)",
    id,
    JSON.stringify(g),
    JSON.stringify(states),
    now(),
  );
task('t1', graph, { music: { status: 'succeeded', outputs: { audio: { assetId: 'a1' } } } });
task('t2', { nodes: [graph.nodes[1]], edges: [] }, {});

const created: Parameters<CreateTask>[0][] = [];
const stubCreate: CreateTask = async (opts) => {
  created.push(opts);
  return `next-${created.length}`;
};
const app = Fastify();
await app.register(cookie);
await registerRoutes(app);
registerMotionRoutes(app, { createTask: stubCreate });
test.after(() => app.close());
const as = async (who: string) => ({ cookie: `kf_sid=${await createSession(who)}` });
const upload = async (text: string, who = 'owner', id = 't1') =>
  app.inject({ method: 'POST', url: `/api/motion/muser/${id}`, headers: await as(who), payload: { text } });
const song = (instrument: string) => ({ ...original, tracks: [{ ...original.tracks[0], instrument }, ...original.tracks.slice(1)] });

test('download: the version’s project as song.muser.json, for the owner and admins only', async () => {
  const r = await app.inject({ url: '/api/motion/muser/t1', headers: await as('owner') });
  assert.equal(r.statusCode, 200, r.body);
  assert.deepEqual(r.json(), { name: 'song.muser.json', url: '/media/p/p1/t1/music/r1/music.muser.json?download=song.muser.json' });
  const file = await app.inject({ url: r.json().url, headers: await as('owner') });
  assert.equal(file.statusCode, 200);
  assert.deepEqual(JSON.parse(file.body), original);
  assert.match(String(file.headers['content-disposition']), /song\.muser\.json/);
  assert.equal((await app.inject({ url: r.json().url, headers: await as('boss') })).statusCode, 200);
  assert.equal((await app.inject({ url: r.json().url, headers: await as('other') })).statusCode, 404);
  assert.equal((await app.inject({ url: '/api/motion/muser/t1', headers: await as('other') })).statusCode, 404);
  assert.equal((await app.inject({ url: '/api/motion/muser/t2', headers: await as('owner') })).statusCode, 400, 'not a music work');
});

test('upload: a valid project becomes the next version (same run as the desk, length as make_music)', async () => {
  created.length = 0;
  const edited = { ...original, tempo: 90 };
  const r = await upload(JSON.stringify(edited));
  assert.equal(r.statusCode, 200, r.body);
  assert.deepEqual(r.json(), { ok: true, taskId: 'next-1' });
  assert.equal(created.length, 1);
  const c = created[0];
  assert.equal(c.projectId, 'p1');
  assert.equal(c.workflowId, 'w1');
  assert.equal(c.userId, 'owner');
  const node = c.graph.nodes.find((n) => n.id === 'music')!;
  assert.deepEqual(JSON.parse(String(node.data.params!.arrangement)), edited);
  assert.equal(projectSeconds(edited), null);
  assert.equal(node.data.params!.seconds, 30, 'length unknown: the version keeps its length');
  assert.equal(node.data.params!.mood, 'calm', 'other params kept');
  // the workflow now holds the uploaded arrangement
  const wf = JSON.parse(get<{ graph_json: string }>("SELECT graph_json FROM workflows WHERE id = 'w1'")!.graph_json);
  assert.deepEqual(JSON.parse(wf.nodes.find((n: { id: string }) => n.id === 'music').data.params.arrangement), edited);
  // a length that can be read from the project: as long as it plays (+2 s tail), as make_music
  const timed = { schema_version: 1, tempo: 120, sections: { a: { bars: 8 } }, form: ['a', 'a'], tracks: [] };
  assert.equal((await upload(JSON.stringify(timed))).statusCode, 200);
  assert.equal(created.at(-1)!.graph.nodes.find((n) => n.id === 'music')!.data.params!.seconds, 34);
  created.length = 1;
  // admins may too; other users get nothing and start nothing
  assert.equal((await upload(JSON.stringify(edited), 'boss')).statusCode, 200);
  assert.equal((await upload(JSON.stringify(edited), 'other')).statusCode, 404);
  assert.equal(created.length, 2);
});

test('upload: refused with the problems listed (plugins, SFZ / file references, bad JSON), nothing started', async () => {
  created.length = 0;
  const bad = async (text: string, re: RegExp) => {
    const r = await upload(text);
    assert.equal(r.statusCode, 400, r.body);
    assert.equal(r.json().error, 'invalid_project');
    assert.match(r.json().problems.join('\n'), re);
  };
  await bad(JSON.stringify(song('plugin:/Library/Audio/Plug-Ins/VST3/Synth.vst3')), /plugins are off/);
  await bad(JSON.stringify(song('sfz:/Users/me/piano.sfz')), /reads files/);
  await bad(JSON.stringify({ ...original, tracks: [{ ...original.tracks[0], '@state': '/etc/passwd' }] }), /file references/);
  await bad('{ "tracks": [', /not valid JSON/);
  await bad('[1, 2]', /must be a JSON object/);
  await bad('   ', /empty/);
  const r = await upload(JSON.stringify(song('sfz:/x.sfz')));
  assert.match(r.json().hint, /built-in/);
  assert.equal(created.length, 0);
});

test('local: an enabled, scanned plugin is allowed in an upload', async () => {
  const dir = fs.mkdtempSync(path.join(TEST_DATA, 'plugins-'));
  const plug = path.join(dir, 'Synth.clap');
  fs.mkdirSync(plug);
  await muser.savePluginSettings({ enabled: true, dirs: [dir], acknowledge: true });
  fs.mkdirSync(muser.MUSER_ROOT, { recursive: true });
  fs.writeFileSync(
    path.join(muser.MUSER_ROOT, 'plugins.json'),
    JSON.stringify({
      scannedAt: now(),
      unsupported: 0,
      plugins: [{ path: plug, format: 'clap', name: 'S', vendor: 'V', kind: 'instrument', ok: true }],
    }),
  );
  assert.equal((await upload(JSON.stringify(song(`plugin:${plug}`)))).statusCode, 200);
  assert.equal((await app.inject({ url: '/api/motion/desk/t1', headers: await as('owner') })).json().cloud, false);
});
