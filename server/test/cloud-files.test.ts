/**
 * Cloud mode (KILOFRAME_MODE=cloud, read at startup) for the muser project and JianYing draft files: third-party
 * plugins are never allowed in an uploaded project even when the stored setting says on, the desk is not offered
 * (download / upload instead), and a JianYing export is always a package. Nothing here calls AWS or renders.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-cloudfiles-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
process.env.KILOFRAME_MODE = 'cloud';
process.env.KILOFRAME_TABLE = 'test-table'; // the cloud semaphore's table name (no call is made)
process.env.KILOFRAME_BUCKET = 'test-bucket'; // the S3 BlobStore's bucket (a fake S3 below)
// Cloud sign-in settings the routes need at registration (nothing here signs in through Cognito; no call is made)
Object.assign(process.env, {
  KILOFRAME_COGNITO_USER_POOL_ID: 'xx-test-1_Pool',
  KILOFRAME_COGNITO_CLIENT_ID: 'client',
  KILOFRAME_COGNITO_DOMAIN: 'https://kf-test.auth.xx-test-1.amazoncognito.com',
  KILOFRAME_COGNITO_REDIRECT_URI: 'https://studio.example.com/api/auth/callback',
  KILOFRAME_COGNITO_LOGOUT_URI: 'https://studio.example.com/',
  KILOFRAME_COGNITO_CLIENT_SECRET_ARN: 'arn:aws:secretsmanager:xx-test-1:111111111111:secret:client',
});
// A JianYing drafts folder that exists: still not used in the cloud
const drafts = path.join(TEST_DATA, 'jianying-drafts');
fs.mkdirSync(drafts);
process.env.KILOFRAME_JIANYING_DRAFTS_DIR = drafts;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
globalThis.fetch = (async () => {
  throw new Error('offline in tests');
}) as typeof fetch;
const { run, now } = await import('../src/db.ts');
// The data of this test stays in SQLite (no DynamoDB here); cloud mode is about the files
const { setRepo, repo } = await import('../src/repo/index.ts');
setRepo(new (await import('../src/repo/sqlite.ts')).SqliteRepo());
await repo.init();
const { createSession } = await import('../src/auth.ts');
const { ASSETS_DIR } = await import('../src/config.ts');
const { registerRoutes } = await import('../src/routes.ts');
const { registerMotionRoutes } = await import('../src/motion/routes.ts');
const { moodProject } = await import('../src/motion/music.ts');
const muser = await import('../src/motion/muser.ts');
const { jianyingDraftsDir } = await import('../src/jianying.ts');
// The work's files are objects of a fake S3 (the routes read them through the store, as in the cloud)
const { FakeS3 } = await import('./fake-s3.ts');
const { S3BlobStore } = await import('../src/blob-s3.ts');
const { localBlobs, setBlobStore } = await import('../src/blob.ts');
const s3 = new FakeS3('test-bucket');
setBlobStore(new S3BlobStore({ bucket: s3.bucket, client: s3, cache: localBlobs }));
type CreateTask = typeof import('../src/tasks.ts').createTask;

run(
  "INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES ('owner', 'owner', 'x', 'user', 0, ?, ?)",
  now(),
  now(),
);
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'owner', 'P', ?, ?)", now(), now());
const graph = {
  nodes: [{ id: 'music', type: 'music.procedural', position: { x: 0, y: 0 }, data: { params: { mood: 'calm', seconds: 30 } } }],
  edges: [],
};
const outDir = path.join(ASSETS_DIR, 'p1', 't1', 'music', 'r1');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'music.mp3'), 'mp3');
const original = moodProject({ seconds: 30, mood: 'calm', seed: 1 }).project;
fs.writeFileSync(path.join(outDir, 'music.muser.json'), JSON.stringify(original));
s3.putRaw('media/p/p1/t1/music/r1/music.mp3', 'mp3');
s3.putRaw('media/p/p1/t1/music/r1/music.muser.json', JSON.stringify(original));
run(
  "INSERT INTO assets (id, project_id, task_id, node_id, kind, name, file_path, mime, size, meta_json, created_at) VALUES ('a1', 'p1', 't1', 'music', 'audio', 'Song', ?, 'audio/mpeg', 3, '{}', ?)",
  path.join(outDir, 'music.mp3'),
  now(),
);
run(
  "INSERT INTO tasks (id, project_id, title, source, status, graph_json, node_states_json, created_at) VALUES ('t1', 'p1', 'Song', 'workflow', 'succeeded', ?, ?, ?)",
  JSON.stringify(graph),
  JSON.stringify({ music: { outputs: { audio: { assetId: 'a1' } } } }),
  now(),
);

// Plugins stored as on (as a local install would have them), with one scanned plugin
const dir = fs.mkdtempSync(path.join(TEST_DATA, 'plugins-'));
const plug = path.join(dir, 'Synth.clap');
fs.mkdirSync(plug);
run(
  "INSERT INTO settings (key, value, updated_at) VALUES ('motionAudioPlugins', ?, ?)",
  JSON.stringify({ enabled: true, dirs: [dir], acknowledgedAt: now() }),
  now(),
);
fs.mkdirSync(muser.MUSER_ROOT, { recursive: true });
fs.writeFileSync(
  path.join(muser.MUSER_ROOT, 'plugins.json'),
  JSON.stringify({
    scannedAt: now(),
    unsupported: 0,
    plugins: [{ path: plug, format: 'clap', name: 'S', vendor: 'V', kind: 'instrument', ok: true }],
  }),
);

const created: unknown[] = [];
const stubCreate: CreateTask = async (opts) => (created.push(opts), `next-${created.length}`);
const app = Fastify();
await app.register(cookie);
await registerRoutes(app, { jianying: { available: () => true } });
registerMotionRoutes(app, { createTask: stubCreate });
test.after(() => app.close());
const h = { cookie: `kf_sid=${await createSession('owner')}` };
const upload = (project: unknown) =>
  app.inject({ method: 'POST', url: '/api/motion/muser/t1', headers: h, payload: { text: JSON.stringify(project) } });

test('plugins: off whatever is stored, and cannot be turned on', async () => {
  assert.equal(muser.pluginSettings().enabled, false);
  await assert.rejects(async () => await muser.savePluginSettings({ enabled: true, acknowledge: true }), /not available in the cloud/);
});

test('upload: a plugin instrument is refused with the problem and a hint; built-in sounds make the next version', async () => {
  const withPlugin = { ...original, tracks: [{ ...original.tracks[0], instrument: `plugin:${plug}` }, ...original.tracks.slice(1)] };
  const r = await upload(withPlugin);
  assert.equal(r.statusCode, 400, r.body);
  assert.match(r.json().problems.join(), /plugins are off/);
  assert.match(r.json().hint, /built-in/);
  assert.equal(created.length, 0);
  const ok = await upload(original);
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(created.length, 1);
});

test('desk: not offered; the project downloads instead', async () => {
  assert.equal((await app.inject({ url: '/api/motion/desk/t1', headers: h })).json().cloud, true);
  const desk = await app.inject({ method: 'POST', url: '/api/motion/desk/t1', headers: h });
  assert.equal(desk.statusCode, 400);
  assert.equal(desk.json().error, 'desk_unavailable');
  const dl = await app.inject({ url: '/api/motion/muser/t1', headers: h });
  assert.equal(dl.statusCode, 200);
  assert.match(dl.json().url, /^\/media\/p\/p1\//);
});

test('JianYing: the server disk is not the user’s, so an export is always a package', async () => {
  assert.equal(jianyingDraftsDir(), null);
  assert.deepEqual((await app.inject({ url: '/api/jianying', headers: h })).json(), { available: true, local: false, package: true });
});
