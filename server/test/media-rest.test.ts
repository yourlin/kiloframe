/**
 * Files that used to come out of API routes now have /media URLs from the blob store: asset thumbnails, character
 * images (u/<userId>/...), uploaded workflow covers, 3D asset files, style previews and deploy logs (admin/...).
 * Each: the owner (or admin) reads it, other users get 404, anonymous 401, and keys cannot leave their prefix.
 * Older data keeps working: legacy character files and deploy logs are moved, older covers and thumbnails fall back.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-media-rest-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));

// A failed deploy job and its log in the place logs were kept before they were blobs (moved when deploy.ts loads)
const JOB = '0b0b0b0b-1111-2222-3333-444444444444';
fs.mkdirSync(path.join(TEST_DATA, 'deploy-logs'), { recursive: true });
fs.writeFileSync(path.join(TEST_DATA, 'deploy-logs', `${JOB}.log`), 'line 1\nline 2\n');
fs.writeFileSync(
  path.join(TEST_DATA, 'deploy-jobs.json'),
  JSON.stringify([{ id: JOB, kind: 'deploy', module: 'image', status: 'failed', steps: [], logs: ['x'], startedAt: Date.now() }]),
);

const { run, now, get } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { createSession } = await import('../src/auth.ts');
const { ASSETS_DIR, DATA_DIR } = await import('../src/config.ts');
const { blobs, parseKey } = await import('../src/blob.ts');
const { createAsset } = await import('../src/tasks.ts');
const { migrateCharacterFiles } = await import('../src/characters.ts');
const { registerRoutes } = await import('../src/routes.ts');
const { registerExtraRoutes } = await import('../src/routes-extra.ts');
const { registerWorkflowCoverRoutes } = await import('../src/workflow-covers.ts');
const { stylePreviewUrl } = await import('../src/motion/routes.ts');
const { stillMediaUrl } = await import('../src/motion/agent.ts');
const { assetText, TEXT_SUMMARY_CHARS } = await import('../src/asset-text.ts');
const { repo } = await import('../src/repo/index.ts');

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

const app = Fastify();
await app.register(cookie);
await app.register(multipart);
await registerRoutes(app);
await registerExtraRoutes(app);
registerWorkflowCoverRoutes(app);
test.after(() => app.close());
const as = async (who: string) => ({ cookie: `kf_sid=${await createSession(who)}` });
const getAs = async (url: string, who?: string) => app.inject({ method: 'GET', url, headers: who ? await as(who) : {} });
/** Owner and admin read the URL, another user gets 404, an anonymous request 401 */
async function onlyOwnerAndAdmin(url: string, owner = 'owner') {
  for (const who of [owner, 'boss']) assert.equal((await getAs(url, who)).statusCode, 200, `${who} ${url}`);
  assert.equal((await getAs(url, owner === 'other' ? 'owner' : 'other')).statusCode, 404, url);
  assert.equal((await getAs(url)).statusCode, 401, url);
}
const ffmpeg = (...args: string[]) => assert.equal(spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]).status, 0);
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(ok(), 'timed out');
};

test('keys: u/<userId>/ and admin/ map to their own folders; admin/ keys have no owner', async () => {
  assert.deepEqual(parseKey('u/owner/characters/c/x.png'), { scope: 'u', owner: 'owner', rest: 'characters/c/x.png' });
  assert.deepEqual(parseKey('admin/deploy-logs/x.log'), { scope: 'admin', owner: '', rest: 'deploy-logs/x.log' });
  for (const bad of ['u/owner', 'u/../x', 'admin', 'admin/../p/p1/x', 'x/y/z']) assert.equal(parseKey(bad), null, bad);
  const f = await blobs.localPath('u/owner/covers/a.png');
  assert.equal(f, path.join(DATA_DIR, 'users', 'owner', 'covers', 'a.png'));
  assert.equal(blobs.keyOf(f), 'u/owner/covers/a.png');
  assert.equal(blobs.keyOf(path.join(DATA_DIR, 'admin', 'deploy-logs', 'a.log')), 'admin/deploy-logs/a.log');
  assert.equal(blobs.keyOf(path.join(DATA_DIR, 'users', 'loose.png')), null);
});

test('thumbnails: made when an asset is saved, asset JSON carries the /media URL', async () => {
  const dir = path.join(ASSETS_DIR, 'p1', 'up');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'red.png');
  ffmpeg('-f', 'lavfi', '-i', 'color=red:s=64x48', '-frames:v', '1', file);
  const id = await createAsset({ projectId: 'p1', kind: 'image', name: 'Red', filePath: file, mime: 'image/png' });
  await until(
    () =>
      fs.existsSync(`${file}.thumb.jpg`) && JSON.parse(get<{ m: string }>('SELECT meta_json AS m FROM assets WHERE id = ?', id)!.m).thumb,
  );
  const list = await getAs('/api/projects/p1/assets', 'owner');
  const a = list.json().assets.find((x: { id: string }) => x.id === id);
  assert.equal(a.thumbUrl, '/media/p/p1/up/red.png.thumb.jpg');
  const r = await getAs(a.thumbUrl, 'owner');
  assert.equal(r.headers['content-type'], 'image/jpeg');
  await onlyOwnerAndAdmin(a.thumbUrl);
  assert.equal((await getAs('/media/p/p1/up/..%2F..%2F..%2Fkiloframe.sqlite', 'owner')).statusCode, 404);
});

test('thumbnails: older assets fall back to the thumbnail route, which makes the thumbnail once', async () => {
  const dir = path.join(ASSETS_DIR, 'p1', 'old');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'blue.png');
  ffmpeg('-f', 'lavfi', '-i', 'color=blue:s=64x48', '-frames:v', '1', file);
  run(
    "INSERT INTO assets (id, project_id, kind, name, file_path, mime, size, meta_json, created_at) VALUES ('old1', 'p1', 'image', 'Old', ?, 'image/png', 1, '{}', ?)",
    file,
    now(),
  );
  const before = (await getAs('/api/projects/p1/assets', 'owner')).json().assets.find((x: { id: string }) => x.id === 'old1');
  assert.equal(before.thumbUrl, '/api/assets/old1/thumb');
  assert.equal((await getAs('/api/assets/old1/thumb', 'other')).statusCode, 404);
  const r = await getAs('/api/assets/old1/thumb', 'owner');
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['content-type'], 'image/jpeg');
  const after = (await getAs('/api/projects/p1/assets', 'owner')).json().assets.find((x: { id: string }) => x.id === 'old1');
  assert.equal(after.thumbUrl, '/media/p/p1/old/blue.png.thumb.jpg');
  // Kinds without a thumbnail have none
  run(
    "INSERT INTO assets (id, project_id, kind, name, file_path, mime, size, meta_json, created_at) VALUES ('aud1', 'p1', 'audio', 'A', ?, 'audio/wav', 1, '{}', ?)",
    path.join(dir, 'a.wav'),
    now(),
  );
  const audio = (await getAs('/api/projects/p1/assets', 'owner')).json().assets.find((x: { id: string }) => x.id === 'aud1');
  assert.equal(audio.thumbUrl, null);
});

test('a new video poster changes the thumbnail URL (?v=posterV)', async () => {
  const dir = path.join(ASSETS_DIR, 'p1', 'vid');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'clip.mp4');
  ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=64x48:rate=10', '-t', '1', '-pix_fmt', 'yuv420p', file);
  const id = await createAsset({ projectId: 'p1', kind: 'video', name: 'Clip', filePath: file, mime: 'video/mp4' });
  await until(() => fs.existsSync(`${file}.thumb.jpg`));
  const r = await app.inject({ method: 'POST', url: `/api/assets/${id}/poster`, headers: await as('owner'), payload: { time: 0.5 } });
  assert.equal(r.statusCode, 200, r.body);
  const { posterV, thumbUrl } = r.json();
  assert.equal(thumbUrl, `/media/p/p1/vid/clip.mp4.thumb.jpg?v=${posterV}`);
  const a = (await getAs('/api/projects/p1/assets', 'owner')).json().assets.find((x: { id: string }) => x.id === id);
  assert.equal(a.thumbUrl, thumbUrl);
  assert.equal((await getAs(thumbUrl, 'owner')).statusCode, 200);
});

test('3D assets: the model files have /media URLs', async () => {
  const dir = path.join(ASSETS_DIR, 'p1', 't3', 'n3');
  fs.mkdirSync(path.join(dir, 'views'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'turntable.mp4'), 'mp4');
  fs.writeFileSync(path.join(dir, 'model.glb'), 'glTF');
  fs.writeFileSync(path.join(dir, 'actions.mp4'), 'act');
  fs.writeFileSync(path.join(dir, 'views', '35.png'), 'png');
  const meta = { model3d: { name: 'Robot', views: ['35', '../x'], glb: true, actionsVideo: true } };
  run(
    "INSERT INTO assets (id, project_id, kind, name, file_path, mime, size, meta_json, created_at) VALUES ('m3', 'p1', 'video', 'Robot', ?, 'video/mp4', 3, ?, ?)",
    path.join(dir, 'turntable.mp4'),
    JSON.stringify(meta),
    now(),
  );
  const a = (await getAs('/api/projects/p1/assets', 'owner')).json().assets.find((x: { id: string }) => x.id === 'm3');
  assert.deepEqual(a.model3dUrls, {
    views: { 35: '/media/p/p1/t3/n3/views/35.png' },
    glb: '/media/p/p1/t3/n3/model.glb',
    glbDownload: '/media/p/p1/t3/n3/model.glb?download=model.glb',
    actions: '/media/p/p1/t3/n3/actions.mp4',
  });
  const glb = await getAs(a.model3dUrls.glbDownload, 'owner');
  assert.equal(glb.headers['content-type'], 'model/gltf-binary');
  assert.equal(glb.headers['content-disposition'], "attachment; filename*=UTF-8''model.glb");
  for (const u of [a.model3dUrls.glb, a.model3dUrls.actions, a.model3dUrls.views['35']]) await onlyOwnerAndAdmin(u);
});

test('characters: legacy files move into the owner space; images have /media URLs only the owner and admins read', async () => {
  const legacy = path.join(DATA_DIR, 'characters', 'c1');
  fs.mkdirSync(legacy, { recursive: true });
  fs.writeFileSync(path.join(legacy, 'i1.png'), 'img');
  fs.writeFileSync(path.join(legacy, 'voice-1.wav'), 'wav');
  run(
    "INSERT INTO characters (id, user_id, name, images_json, voice_sample, created_at, updated_at) VALUES ('c1', 'owner', 'Ann', ?, ?, ?, ?)",
    JSON.stringify([{ id: 'i1', role: 'main', file: path.join(legacy, 'i1.png') }]),
    path.join(legacy, 'voice-1.wav'),
    now(),
    now(),
  );
  await migrateCharacterFiles();
  await migrateCharacterFiles(); // idempotent
  const moved = path.join(DATA_DIR, 'users', 'owner', 'characters', 'c1');
  assert.ok(fs.existsSync(path.join(moved, 'i1.png')));
  assert.ok(!fs.existsSync(path.join(DATA_DIR, 'characters')));
  const row = get<{ images_json: string; voice_sample: string }>("SELECT images_json, voice_sample FROM characters WHERE id = 'c1'")!;
  assert.equal(JSON.parse(row.images_json)[0].file, path.join(moved, 'i1.png'));
  assert.equal(row.voice_sample, path.join(moved, 'voice-1.wav'));

  const list = (await getAs('/api/characters', 'owner')).json().characters;
  const img = list.find((c: { id: string }) => c.id === 'c1').images[0];
  assert.equal(img.url, '/media/u/owner/characters/c1/i1.png');
  assert.equal(img.file, undefined, 'the local path stays on the server');
  const r = await getAs(img.url, 'owner');
  assert.equal(r.body, 'img');
  assert.equal(r.headers['content-type'], 'image/png');
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  await onlyOwnerAndAdmin(img.url);
  // Naming someone else's character under one's own user id, or climbing out of one's prefix, finds nothing
  for (const bad of [
    '/media/u/other/characters/c1/i1.png',
    '/media/u/other/..%2Fowner/characters/c1/i1.png',
    '/media/u/owner/characters/c1/..%2F..%2F..%2F..%2Fkiloframe.sqlite',
  ])
    assert.equal((await getAs(bad, 'other')).statusCode, 404, bad);
  assert.equal((await getAs('/api/characters/c1/images/i1', 'owner')).statusCode, 404, 'old route removed');

  // A new image from the library lands in the owner's space too
  const dir = path.join(ASSETS_DIR, 'p1', 'ci');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'face.png'), 'face');
  run(
    "INSERT INTO assets (id, project_id, kind, name, file_path, mime, size, meta_json, created_at) VALUES ('face', 'p1', 'image', 'F', ?, 'image/png', 4, '{}', ?)",
    path.join(dir, 'face.png'),
    now(),
  );
  const add = await app.inject({
    method: 'POST',
    url: '/api/characters/c1/images',
    headers: await as('owner'),
    payload: { assetId: 'face', role: 'other' },
  });
  assert.equal(add.statusCode, 200, add.body);
  const added = add.json().character.images.find((x: { id: string }) => x.id !== 'i1');
  assert.match(added.url, /^\/media\/u\/owner\/characters\/c1\/[0-9a-f-]+\.png$/);
  assert.equal((await getAs(added.url, 'owner')).body, 'face');
});

test('workflow covers: uploads are blobs under u/<owner>/covers; older uploads keep their route', async () => {
  run(
    "INSERT INTO workflows (id, project_id, name, graph_json, created_at, updated_at) VALUES ('w1', 'p1', 'W', '{\"nodes\":[],\"edges\":[]}', ?, ?)",
    now(),
    now(),
  );
  const image = fs.readFileSync(new URL('../../web/public/workflow-covers/product.jpg', import.meta.url));
  const boundary = 'kf-cover';
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="c.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
    image,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const r = await app.inject({
    method: 'PUT',
    url: '/api/workflow-covers/workflow/w1',
    headers: { ...(await as('owner')), 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload,
  });
  assert.equal(r.statusCode, 200, r.body);
  const url: string = r.json().coverUrl;
  assert.match(url, /^\/media\/u\/owner\/covers\/[0-9a-f-]+\.jpg$/);
  const id = /covers\/([0-9a-f-]+)\.jpg$/.exec(url)![1];
  const row = get<{ blob_key: string; data: Uint8Array }>('SELECT blob_key, data FROM workflow_cover_uploads WHERE id = ?', id)!;
  assert.equal(row.blob_key, url.slice('/media/'.length));
  assert.equal(row.data.length, 0, 'the image is not kept in the database');
  assert.deepEqual((await getAs(url, 'owner')).rawPayload, image);
  await onlyOwnerAndAdmin(url);
  assert.equal((await getAs(`/api/workflow-cover-images/${id}`, 'owner')).statusCode, 404, 'blob uploads are not served by the old route');
  // The cover URL can be set again; one naming the upload under another user's key is refused
  const put = async (coverUrl: string) =>
    app.inject({ method: 'PUT', url: '/api/workflow-covers/workflow/w1', headers: await as('owner'), payload: { coverUrl } });
  assert.equal((await put(url)).statusCode, 200);
  assert.equal((await put(url.replace('/u/owner/', '/u/other/'))).statusCode, 400);
  assert.equal((await put('/media/u/owner/covers/nope.jpg')).statusCode, 400);

  // An upload from before (image in the row) is still served and accepted
  run(
    "INSERT INTO workflow_cover_uploads (id, user_id, mime, data, created_at) VALUES ('old-cover', 'owner', 'image/jpeg', ?, ?)",
    image,
    now(),
  );
  const old = await getAs('/api/workflow-cover-images/old-cover', 'owner');
  assert.equal(old.statusCode, 200);
  assert.deepEqual(old.rawPayload, image);
  assert.equal((await getAs('/api/workflow-cover-images/old-cover', 'other')).statusCode, 404);
  assert.equal((await getAs('/api/workflow-cover-images/old-cover')).statusCode, 401);
  assert.equal((await put('/api/workflow-cover-images/old-cover')).statusCode, 200);
});

test('style previews: linked from the shared render cache into the user space, never served from the cache', async () => {
  const cache = path.join(DATA_DIR, 'motion-cache');
  fs.mkdirSync(cache, { recursive: true });
  const hash = 'a'.repeat(64);
  fs.writeFileSync(path.join(cache, `${hash}.mp4`), 'demo');
  const url = await stylePreviewUrl('owner', path.join(cache, `${hash}.mp4`));
  assert.equal(url, `/media/u/owner/style-previews/${hash}.mp4`);
  assert.equal((await getAs(url, 'owner')).body, 'demo');
  assert.equal((await getAs(url, 'owner')).headers['content-type'], 'video/mp4');
  await onlyOwnerAndAdmin(url);
  assert.equal(await stylePreviewUrl('other', path.join(cache, `${hash}.mp4`)), `/media/u/other/style-previews/${hash}.mp4`);
  // Nothing maps onto the shared cache
  assert.equal(blobs.keyOf(path.join(cache, `${hash}.mp4`)), null);
});

test('motion preview stills: linked into the project media, only its owner and admins read them', async () => {
  const dir = path.join(DATA_DIR, 'tmp', 'motion-stills', 'b'.repeat(16));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'still-0.png');
  fs.writeFileSync(file, 'png');
  const url = (await stillMediaUrl('p1', file))!;
  assert.equal(url, `/media/p/p1/motion-stills/${'b'.repeat(16)}/still-0.png`);
  assert.equal((await getAs(url, 'owner')).body, 'png');
  await onlyOwnerAndAdmin(url);
  assert.equal(await stillMediaUrl('p1', path.join(dir, 'notes.txt')), null, 'only still-N.png');
  assert.equal(await stillMediaUrl('p1', path.join(dir, 'still-9.png')), null, 'only existing files');
});

test('long text assets: the list has a 200-character summary and the media URL of the whole text; short and older ones stay inline', async () => {
  const long = '字'.repeat(3000) + 'END'; // over 4 KB in UTF-8
  const id = await createAsset({ projectId: 'p1', kind: 'text', name: 'Script', text: long, meta: { source: 'test' } });
  const short = await createAsset({ projectId: 'p1', kind: 'text', name: 'Short', text: 'a short one' });
  const row = (await repo.assets.get(id))!;
  assert.equal([...row.text_content!].length, TEXT_SUMMARY_CHARS);
  assert.equal(await assetText(row), long, 'server code reads the whole text');
  assert.equal(JSON.parse(row.meta_json).source, 'test', 'the caller meta is kept');
  const list = (await getAs('/api/projects/p1/assets?kind=text', 'owner')).json().assets as {
    id: string;
    text: string;
    textUrl: string | null;
  }[];
  const a = list.find((x) => x.id === id)!;
  assert.equal(a.text, row.text_content);
  assert.equal(a.textUrl, `/media/p/p1/texts/${id}/text.txt`);
  assert.equal((await getAs(a.textUrl!, 'owner')).body, long);
  await onlyOwnerAndAdmin(a.textUrl!);
  const s = list.find((x) => x.id === short)!;
  assert.deepEqual([s.text, s.textUrl], ['a short one', null]);
  // A row from before: its text inline, whatever the size
  run(
    "INSERT INTO assets (id, project_id, kind, name, size, text_content, meta_json, favorite, created_at) VALUES ('old-text', 'p1', 'text', 'Old', 1, ?, '{}', 0, ?)",
    long,
    now(),
  );
  const old = (await getAs('/api/projects/p1/assets?kind=text', 'owner')).json().assets.find((x: { id: string }) => x.id === 'old-text');
  assert.deepEqual([old.text, old.textUrl], [long, null]);
  // Deleting the asset removes its text blob
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/assets/${id}`, headers: await as('owner') })).statusCode, 200);
  assert.equal(await blobs.exists(`p/p1/texts/${id}/text.txt`), false);
});

test('deploy logs: admin-only blobs; a failed job carries logUrl; logs from before were moved', async () => {
  assert.ok(!fs.existsSync(path.join(DATA_DIR, 'deploy-logs')));
  const jobs = (await getAs('/api/deploy/jobs', 'boss')).json().jobs;
  const job = jobs.find((j: { id: string }) => j.id === JOB);
  assert.equal(job.logUrl, `/media/admin/deploy-logs/${JOB}.log?download=kiloframe-deploy-${JOB}.log`);
  const r = await getAs(job.logUrl, 'boss');
  assert.equal(r.statusCode, 200);
  assert.equal(r.body, 'line 1\nline 2\n');
  assert.equal(r.headers['content-disposition'], `attachment; filename*=UTF-8''kiloframe-deploy-${JOB}.log`);
  for (const who of ['owner', 'other']) assert.equal((await getAs(job.logUrl, who)).statusCode, 404, who);
  assert.equal((await getAs(job.logUrl)).statusCode, 401);
  assert.equal((await getAs('/media/admin/deploy-logs/..%2F..%2Fkiloframe.sqlite', 'boss')).statusCode, 404);
  assert.equal((await getAs(`/api/deploy/jobs/${JOB}/log`, 'boss')).statusCode, 404, 'old route removed');
});
