/**
 * Cloud media (KILOFRAME_MODE=cloud) against an in-memory S3 and a test key pair: registering direct uploads (who may
 * register what, which files), the S3-event ingest with the local ffmpeg (asset made, MP4 faststart, Content-Type,
 * thumbnail, bad files deleted), finishing poster / cover uploads, the /media cookie route, and the API -> media
 * Lambda call shape. Data stays in SQLite; nothing calls AWS.
 *   pnpm --filter server test
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import { FakeS3 } from './fake-s3.ts';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-uploads-cloud-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
process.env.KILOFRAME_MODE = 'cloud';
process.env.KILOFRAME_TABLE = 'test-table'; // never reached: the repository below is SQLite
process.env.KILOFRAME_BUCKET = 'test-bucket';
// Cloud sign-in settings the routes need at registration (nothing here signs in through Cognito; no call is made)
Object.assign(process.env, {
  KILOFRAME_COGNITO_USER_POOL_ID: 'xx-test-1_Pool',
  KILOFRAME_COGNITO_CLIENT_ID: 'client',
  KILOFRAME_COGNITO_DOMAIN: 'https://kf-test.auth.xx-test-1.amazoncognito.com',
  KILOFRAME_COGNITO_REDIRECT_URI: 'https://studio.example.com/api/auth/callback',
  KILOFRAME_COGNITO_LOGOUT_URI: 'https://studio.example.com/',
  KILOFRAME_COGNITO_CLIENT_SECRET_ARN: 'arn:aws:secretsmanager:xx-test-1:111111111111:secret:client',
});
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
globalThis.fetch = (async () => {
  throw new Error('offline in tests');
}) as typeof fetch;

const { run, now } = await import('../src/db.ts');
const { setRepo, repo } = await import('../src/repo/index.ts');
setRepo(new (await import('../src/repo/sqlite.ts')).SqliteRepo());
await repo.init();
const s3 = new FakeS3('test-bucket');
const { localBlobs, setBlobStore, blobs } = await import('../src/blob.ts');
const { S3BlobStore } = await import('../src/blob-s3.ts');
setBlobStore(new S3BlobStore({ bucket: s3.bucket, client: s3, cache: localBlobs }));
const { MediaSigner, setMediaSigner } = await import('../src/media-cookies.ts');
const { EnvSecretStore } = await import('../src/secrets.ts');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
setMediaSigner(
  new MediaSigner({
    keyPairId: 'KTEST',
    secretName: 'MEDIA_KEY',
    secrets: new EnvSecretStore({ MEDIA_KEY: privateKey.export({ type: 'pkcs1', format: 'pem' }).toString() }),
  }),
);
const { createSession } = await import('../src/auth.ts');
const { registerRoutes } = await import('../src/routes.ts');
const { registerUploadRoutes } = await import('../src/uploads.ts');
const { registerWorkflowCoverRoutes } = await import('../src/workflow-covers.ts');
const { ingestUpload } = await import('../src/ingest.ts');
const { LambdaMediaOps } = await import('../src/media-ops.ts');
const { ops } = await import('../src/media-lambda.ts');

for (const [id, role] of [
  ['owner', 'user'],
  ['other', 'user'],
  ['boss', 'admin'],
])
  run(
    'INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
    id,
    id,
    'x',
    role,
    now(),
    now(),
  );
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'owner', 'P', ?, ?)", now(), now());
run(
  "INSERT INTO workflows (id, project_id, name, graph_json, created_at, updated_at) VALUES ('w1', 'p1', 'W', '{\"nodes\":[],\"edges\":[]}', ?, ?)",
  now(),
  now(),
);
run(
  "INSERT INTO tasks (id, project_id, title, source, status, graph_json, created_at) VALUES ('t1', 'p1', 'T', 'workflow', 'succeeded', '{}', ?)",
  now(),
);
run(
  "INSERT INTO assets (id, project_id, kind, name, file_path, mime, size, meta_json, created_at) VALUES ('img1', 'p1', 'image', 'I', ?, 'image/png', 1, '{}', ?)",
  path.join(TEST_DATA, 'assets', 'p1', 'x.png'),
  now(),
);

const app = Fastify();
await app.register(cookie);
await app.register(multipart);
await registerRoutes(app);
registerWorkflowCoverRoutes(app);
registerUploadRoutes(app);
test.after(() => app.close());
const sessions = Object.fromEntries(await Promise.all(['owner', 'other', 'boss'].map(async (u) => [u, await createSession(u)])));
const as = (who: string) => ({ cookie: `kf_sid=${sessions[who]}` });
const register = (who: string, payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: '/api/uploads', headers: as(who), payload });

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  assert.equal(r.status, 0, String(r.stderr));
};
const sample = (name: string, ...args: string[]) => {
  const f = path.join(TEST_DATA, name);
  ffmpeg(...args, f);
  return fs.readFileSync(f);
};
const mp4 = sample('in.mp4', '-f', 'lavfi', '-i', 'testsrc=size=64x48:rate=10', '-t', '1', '-pix_fmt', 'yuv420p', '-c:v', 'libx264');
const png = sample('in.png', '-f', 'lavfi', '-i', 'color=red:s=64x48', '-frames:v', '1');

/** Register as `who` and PUT `body` to the upload's key, as the browser would through CloudFront */
async function upload(who: string, payload: Record<string, unknown>, body: Buffer) {
  const r = await register(who, { size: body.length, ...payload });
  assert.equal(r.statusCode, 200, r.body);
  const { uploadId, key, url } = r.json();
  s3.putRaw(`media/${key}`, body, 'text/html'); // whatever the browser claims
  return { uploadId: uploadId as string, key: key as string, url: url as string };
}

test('register: project access, extension allowlist, size limit; the answer is a signed PUT URL for one object', async () => {
  const r = await register('owner', { purpose: 'asset', projectId: 'p1', filename: 'C:\\clips\\My Clip.MP4', size: 1000 });
  assert.equal(r.statusCode, 200, r.body);
  const b = r.json();
  assert.match(b.uploadId, /^p\/p1\/uploads\/[0-9a-f-]{36}$/);
  assert.equal(b.key, `${b.uploadId}/file.mp4`);
  assert.equal(b.method, 'PUT');
  const u = new URL(b.url);
  assert.equal(u.origin + u.pathname, `https://localhost:80/media/${b.key}`);
  const canned = `{"Statement":[{"Resource":"${u.origin + u.pathname}","Condition":{"DateLessThan":{"AWS:EpochTime":${u.searchParams.get('Expires')}}}}]}`;
  const sig = Buffer.from(u.searchParams.get('Signature')!.replace(/-/g, '+').replace(/_/g, '=').replace(/~/g, '/'), 'base64');
  assert.ok(crypto.verify('sha256', Buffer.from(canned), publicKey, sig));
  const rec = JSON.parse(s3.objects.get(`media/${b.uploadId}/upload.json`)!.body.toString());
  assert.equal(rec.userId, 'owner');
  assert.equal(rec.name, 'My Clip.MP4');
  assert.equal(rec.ext, '.mp4');

  assert.equal((await register('boss', { purpose: 'asset', projectId: 'p1', filename: 'a.png', size: 1 })).statusCode, 200);
  assert.equal((await register('other', { purpose: 'asset', projectId: 'p1', filename: 'a.png', size: 1 })).statusCode, 404);
  const anon = await app.inject({
    method: 'POST',
    url: '/api/uploads',
    payload: { purpose: 'asset', projectId: 'p1', filename: 'a.png', size: 1 },
  });
  assert.equal(anon.statusCode, 401);
  for (const filename of ['a.svg', 'a.html', 'a.exe', 'noext', 'a.png.html'])
    assert.equal((await register('owner', { purpose: 'asset', projectId: 'p1', filename, size: 1 })).statusCode, 400, filename);
  assert.equal(
    (await register('owner', { purpose: 'asset', projectId: 'p1', filename: 'a.mp4', size: 300 * 1024 * 1024 + 1 })).statusCode,
    413,
  );
  assert.equal((await register('owner', { purpose: 'asset', projectId: 'p1', filename: 'a.mp4', size: 0 })).statusCode, 400);
  assert.equal((await register('owner', { purpose: 'nope', projectId: 'p1', filename: 'a.mp4', size: 1 })).statusCode, 400);
  // Posters: videos of a project one may open, images only, 20 MB
  assert.equal((await register('owner', { purpose: 'poster', assetId: 'img1', filename: 'p.png', size: 1 })).statusCode, 400);
  assert.equal((await register('owner', { purpose: 'poster', assetId: 'nope', filename: 'p.png', size: 1 })).statusCode, 404);
  // Covers go under the cover owner's user prefix; muser projects under the work's project
  const cover = await register('owner', { purpose: 'cover', coverKind: 'workflow', coverId: 'w1', filename: 'c.webp', size: 10 });
  assert.match(cover.json().uploadId, /^u\/owner\/uploads\//);
  assert.equal(
    (await register('other', { purpose: 'cover', coverKind: 'workflow', coverId: 'w1', filename: 'c.png', size: 1 })).statusCode,
    404,
  );
  assert.equal(
    (await register('owner', { purpose: 'cover', coverKind: 'workflow', coverId: 'w1', filename: 'c.png', size: 6 * 1024 * 1024 }))
      .statusCode,
    413,
  );
  assert.match(
    (await register('owner', { purpose: 'muser', taskId: 't1', filename: 'song.muser.json', size: 10 })).json().uploadId,
    /^p\/p1\//,
  );
  assert.equal((await register('other', { purpose: 'muser', taskId: 't1', filename: 'song.muser.json', size: 10 })).statusCode, 404);
  assert.equal((await register('owner', { purpose: 'muser', taskId: 't1', filename: 'song.mp3', size: 10 })).statusCode, 400);
});

let videoId = '';
test('ingest: an uploaded MP4 becomes an asset (faststart copy, Content-Type, thumbnail, media info); the status route says so', async () => {
  const up = await upload('owner', { purpose: 'asset', projectId: 'p1', filename: 'clip.mp4' }, mp4);
  const status = () => app.inject({ url: `/api/uploads/status?id=${encodeURIComponent(up.uploadId)}`, headers: as('owner') });
  assert.deepEqual((await status()).json(), { status: 'pending' });
  assert.equal(
    (await app.inject({ url: `/api/uploads/status?id=${encodeURIComponent(up.uploadId)}`, headers: as('other') })).statusCode,
    404,
  );
  assert.ok(mp4.indexOf('moov') > mp4.indexOf('mdat'), 'the sample has its index at the end');

  const r = await ingestUpload(`media/${up.key}`);
  assert.equal(r?.status, 'done', JSON.stringify(r));
  videoId = (r as { assetId: string }).assetId;
  assert.deepEqual((await status()).json(), { status: 'done', assetId: videoId, kind: 'video' });
  const stored = s3.objects.get(`media/${up.uploadId}/media.mp4`)!;
  assert.equal(stored.contentType, 'video/mp4');
  assert.ok(stored.body.indexOf('moov') < stored.body.indexOf('mdat'), 'faststart: index first');
  assert.equal(s3.objects.has(`media/${up.key}`), false, 'the PUT key is gone');
  assert.ok(s3.objects.has(`media/${up.uploadId}/media.mp4.thumb.jpg`), 'thumbnail stored next to it');
  const a = (await repo.assets.get(videoId))!;
  assert.equal(a.kind, 'video');
  assert.equal(a.name, 'clip');
  assert.equal(a.file_path, localBlobs.pathOf(`${up.uploadId}/media.mp4`));
  const meta = JSON.parse(a.meta_json);
  assert.equal(meta.uploaded, true);
  assert.equal(meta.thumb, true);
  assert.equal(meta.mediaInfo.video.codec, 'H.264');
  // The asset JSON points at CloudFront's /media/ paths
  const list = await app.inject({ url: '/api/projects/p1/assets', headers: as('owner') });
  const v = list.json().assets.find((x: { id: string }) => x.id === videoId);
  assert.equal(v.url, `/media/${up.uploadId}/media.mp4`);
  assert.equal(v.thumbUrl, `/media/${up.uploadId}/media.mp4.thumb.jpg`);
  // The same event again (EventBridge retries): nothing happens
  assert.equal(await ingestUpload(`media/${up.key}`), null);
});

test('ingest deletes what it may not keep: unregistered keys, files that are not what they claim, oversized uploads', async () => {
  const stray = 'media/p/p1/uploads/0b7e5c1e-8d1f-4c55-9a51-2f0c6d1e9a10/file.png';
  s3.putRaw(stray, png);
  assert.equal(await ingestUpload(stray), null);
  assert.equal(s3.objects.has(stray), false);

  const fake = await upload('owner', { purpose: 'asset', projectId: 'p1', filename: 'x.png' }, Buffer.from('<html>not a picture</html>'));
  const r = await ingestUpload(`media/${fake.key}`);
  assert.equal(r?.status, 'failed');
  assert.equal(s3.objects.has(`media/${fake.key}`), false);
  const st = await app.inject({ url: `/api/uploads/status?id=${encodeURIComponent(fake.uploadId)}`, headers: as('owner') });
  assert.equal(st.json().status, 'failed');

  // Registered small, PUT big: the signed URL cannot limit the size, the ingest does
  const big = await upload(
    'owner',
    { purpose: 'poster', assetId: videoId, filename: 'p.png', size: 10 },
    Buffer.alloc(20 * 1024 * 1024 + 1),
  );
  await ingestUpload(`media/${big.key}`);
  assert.equal(s3.objects.has(`media/${big.key}`), false);
  // Keys outside the upload layout are not the ingest's
  assert.equal(await ingestUpload('media/p/p1/t1/a.png'), null);
  assert.equal(await ingestUpload('repo/x'), null);
});

test('poster and cover uploads are finished by the route that uses them', async () => {
  const thumbKey = `media/${blobs.keyOf((await repo.assets.get(videoId))!.file_path!)}.thumb.jpg`;
  const before = s3.objects.get(thumbKey)!.etag;
  const poster = await upload('owner', { purpose: 'poster', assetId: videoId, filename: 'p.png' }, png);
  const wrong = await upload('owner', { purpose: 'asset', projectId: 'p1', filename: 'q.png' }, png);
  const post = (uploadId: string, who = 'owner') =>
    app.inject({ method: 'POST', url: `/api/assets/${videoId}/poster`, headers: as(who), payload: { uploadId } });
  assert.equal((await post(wrong.uploadId)).statusCode, 400, 'an asset upload is not a poster');
  assert.equal((await post(poster.uploadId, 'other')).statusCode, 404);
  const r = await post(poster.uploadId);
  assert.equal(r.statusCode, 200, r.body);
  assert.ok(r.json().posterV);
  assert.notEqual(s3.objects.get(thumbKey)!.etag, before, 'the cover was replaced');
  assert.equal(s3.objects.has(`media/${poster.key}`), false, 'the upload is consumed');
  assert.equal((await post(poster.uploadId)).statusCode, 409);

  const cover = await upload('owner', { purpose: 'cover', coverKind: 'workflow', coverId: 'w1', filename: 'c.png' }, png);
  const put = await app.inject({
    method: 'PUT',
    url: '/api/workflow-covers/workflow/w1',
    headers: as('owner'),
    payload: { uploadId: cover.uploadId },
  });
  assert.equal(put.statusCode, 200, put.body);
  const url = put.json().coverUrl as string;
  assert.match(url, /^\/media\/u\/owner\/covers\/[0-9a-f-]+\.png$/);
  assert.equal(s3.objects.get(url.slice(1))?.contentType, 'image/png');
  assert.equal(s3.objects.has(`media/${cover.key}`), false);
});

test('POST /api/media/cookies: the open project and the user prefix after the access check; GET /api/projects sets the user prefix', async () => {
  const r = await app.inject({ method: 'POST', url: '/api/media/cookies', headers: as('owner'), payload: { projectId: 'p1' } });
  assert.equal(r.statusCode, 200);
  assert.ok(r.json().expiresAt > Date.now());
  const paths = ([] as string[])
    .concat(r.headers['set-cookie'] as string[])
    .filter((c) => c.startsWith('CloudFront-Policy='))
    .map((c) => /Path=([^;]+)/.exec(c)![1]);
  assert.deepEqual(paths.sort(), ['/media/p/p1/', '/media/u/owner/']);
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/media/cookies', headers: as('other'), payload: { projectId: 'p1' } })).statusCode,
    404,
  );
  const admin = await app.inject({ method: 'POST', url: '/api/media/cookies', headers: as('boss'), payload: {} });
  const adminPaths = ([] as string[]).concat(admin.headers['set-cookie'] as string[]).filter((c) => c.startsWith('CloudFront-Policy='));
  assert.ok(adminPaths.some((c) => c.includes('Path=/media/admin/')));
  const list = await app.inject({ url: '/api/projects', headers: as('owner') });
  const listPaths = ([] as string[]).concat(list.headers['set-cookie'] as string[]).filter((c) => c.startsWith('CloudFront-Policy='));
  assert.deepEqual(
    listPaths.map((c) => /Path=([^;]+)/.exec(c)![1]),
    ['/media/u/owner/'],
  );
  assert.equal((await app.inject({ url: '/api/system', headers: as('owner') })).json().uploadMode, 'direct');
});

test('the API calls the media Lambda with the op as JSON and maps its errors back', async () => {
  const sent: unknown[] = [];
  const lambda = new LambdaMediaOps('kf-media-ops', {
    async send(cmd) {
      assert.equal(cmd.input.FunctionName, 'kf-media-ops');
      assert.equal(cmd.input.InvocationType, 'RequestResponse');
      const event = JSON.parse(Buffer.from(cmd.input.Payload as Uint8Array).toString());
      sent.push(event);
      return { Payload: Buffer.from(JSON.stringify(await ops(event))) };
    },
  });
  const info = await lambda.mediaInfo(videoId);
  assert.equal(info?.video?.codec, 'H.264');
  const frame = await lambda.frame(videoId, 'first', 'clip · first frame');
  assert.equal(frame.width, 64);
  const f = (await repo.assets.get(frame.assetId))!;
  assert.ok(s3.objects.has(`media/${blobs.keyOf(f.file_path!)}`), 'the frame is stored in S3');
  // view_asset: the cloud API has no ffmpeg, so the frames the agent sees are made in the media Lambda
  const shots = await lambda.view(videoId, 2);
  assert.equal(shots.length, 2);
  assert.ok(shots.every((s) => s.mime === 'image/jpeg' && Buffer.from(s.base64, 'base64').subarray(0, 2).toString('hex') === 'ffd8'));
  const still = await lambda.view(frame.assetId);
  assert.equal(still.length, 1);
  await assert.rejects(lambda.thumb('nope'), (e: any) => e.statusCode === 404);
  await assert.rejects(lambda.poster('img1', { time: 1 }), (e: any) => e.statusCode === 400);
  assert.deepEqual(sent[0], { op: 'media-info', assetId: videoId });
  const crash = new LambdaMediaOps('f', {
    send: async () => ({ FunctionError: 'Unhandled', Payload: Buffer.from('{"errorMessage":"boom"}') }),
  });
  await assert.rejects(crash.thumb('x'), /media function failed: boom/);
});
