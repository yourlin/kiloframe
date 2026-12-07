/**
 * Cloud mode (KILOFRAME_MODE=cloud) task outputs: a text-to-image step with the mock provider writes its image to the
 * S3 store (media/p/<projectId>/...) with its thumbnail, the asset JSON and the task JSON carry /media URLs, the file
 * and thumbnail routes are gone (410), a SageMaker result in the main bucket is copied into media/ server-side, and the
 * SageMaker bucket is always the main bucket. DynamoRepo on a fake DynamoDB, S3 store on a fake S3; no AWS call.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-outputs-cloud-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
process.env.KILOFRAME_MODE = 'cloud';
process.env.KILOFRAME_TABLE = 'test-table';
process.env.KILOFRAME_BUCKET = 'test-bucket';
delete process.env.KILOFRAME_MEDIA_FUNCTION; // thumbnails with this machine's ffmpeg (the media Lambda's code)
process.env.KILOFRAME_EVENT_TRANSPORT = 'sse'; // events stay in this process (no event table)
// Every AWS client here is a fake; one that is not would fail on a closed local port, never reach AWS
for (const k of ['AWS_PROFILE', 'AWS_SESSION_TOKEN']) delete process.env[k];
Object.assign(process.env, {
  AWS_ACCESS_KEY_ID: 'test',
  AWS_SECRET_ACCESS_KEY: 'test',
  AWS_REGION: 'xx-test-1',
  AWS_ENDPOINT_URL: 'http://127.0.0.1:9',
  AWS_CONFIG_FILE: '/dev/null',
  AWS_SHARED_CREDENTIALS_FILE: '/dev/null',
  AWS_EC2_METADATA_DISABLED: 'true',
});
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

const { FakeS3 } = await import('./fake-s3.ts');
const { FakeDynamo } = await import('./fake-dynamo.ts');
const { setRepo, repo, now, uid, json } = await import('../src/repo/index.ts');
const { DynamoRepo, MemorySpillStore } = await import('../src/repo/dynamo.ts');
setRepo(new DynamoRepo({ table: 'kf', client: new FakeDynamo() as any, spill: new MemorySpillStore() }));
await repo.init();
const { DynamoSemaphore, setSemaphore } = await import('../src/semaphore.ts');
setSemaphore(new DynamoSemaphore({ table: 'kf', client: new FakeDynamo() as any }));
const { S3BlobStore } = await import('../src/blob-s3.ts');
const { localBlobs, setBlobStore, blobs } = await import('../src/blob.ts');
const s3 = new FakeS3('test-bucket');
setBlobStore(new S3BlobStore({ bucket: s3.bucket, client: s3, cache: localBlobs }));
const { ASSETS_DIR } = await import('../src/config.ts');
const { runNodeStep } = await import('../src/sfn/step.ts');
const { importResult, storeOutput } = await import('../src/task-outputs.ts');
const { getSettings, updateSettings, publicSettings } = await import('../src/settings.ts');
const { createSession } = await import('../src/auth.ts');
const { registerRoutes } = await import('../src/routes.ts');
type NodeRunState = import('@kiloframe/shared').NodeRunState;

const userId = uid();
await repo.users.create({
  id: userId,
  username: 'owner',
  display_name: null,
  password_hash: 'x',
  role: 'user',
  must_change_password: 0,
  disabled: 0,
  created_at: now(),
  updated_at: now(),
});
const projectId = uid();
await repo.projects.create({
  id: projectId,
  owner_id: userId,
  name: 'p',
  description: '',
  cover_color: null,
  created_at: now(),
  updated_at: now(),
});

const app = Fastify();
await app.register(cookie);
await registerRoutes(app);
test.after(() => app.close());
const h = { cookie: `kf_sid=${await createSession(userId)}` };
const get = (url: string) => app.inject({ url, headers: h });

test('text to image, one cloud step with the mock provider: the image and its thumbnail are objects under media/p/', async () => {
  const taskId = uid();
  const graph = {
    nodes: [
      { id: 'txt', type: 'input.text', position: { x: 0, y: 0 }, data: { params: { text: 'a lighthouse' } } },
      {
        id: 'gen',
        type: 'image.generate',
        position: { x: 0, y: 0 },
        data: { params: { model_id: 'Tongyi-MAI/Z-Image-Turbo', aspect: '1:1', long_edge: '512', num_images: 1, seed: 7 } },
      },
    ],
    edges: [{ id: 'e', source: 'txt', sourceHandle: 'text', target: 'gen', targetHandle: 'prompt' }],
  };
  await repo.tasks.create({
    id: taskId,
    project_id: projectId,
    workflow_id: null,
    chat_id: null,
    title: 'Lighthouse',
    source: 'test',
    module: 'workflow',
    status: 'running',
    progress: 0,
    graph_json: JSON.stringify(graph),
    node_states_json: JSON.stringify({ txt: { status: 'succeeded', outputs: { text: 'a lighthouse' } }, gen: { status: 'pending' } }),
    provider: JSON.stringify({ image: 'mock' }),
    created_by: userId,
    created_at: now(),
    batch_id: null,
  });

  const r = await runNodeStep(taskId, 'gen', { detach: true });
  assert.equal(r.status, 'succeeded');
  const ref = (r.state.outputs as any).image;
  const a = (await repo.assets.get(ref.assetId))!;
  const key = blobs.keyOf(a.file_path!)!;
  assert.match(key, new RegExp(`^p/${projectId}/${taskId}/gen/\\d+/image_0\\.png$`));
  const obj = s3.objects.get(`media/${key}`);
  assert.ok(obj, 'the image is an object under media/');
  assert.equal(obj.contentType, 'image/png');
  assert.equal(a.size, obj.body.length);
  assert.ok(s3.objects.has(`media/${key}.thumb.jpg`), 'its thumbnail was made before the step answered');

  // The asset JSON: media URLs only
  const list = (await get(`/api/projects/${projectId}/assets`)).json().assets;
  const v = list.find((x: any) => x.id === a.id);
  assert.equal(v.url, `/media/${key}`);
  assert.equal(v.thumbUrl, `/media/${key}.thumb.jpg`);
  assert.match(v.downloadUrl, new RegExp(`^/media/${key}\\?response-content-disposition=`));

  // Task JSON names the output by id: its URLs come with it
  const t = (await get(`/api/tasks/${taskId}`)).json().task;
  assert.deepEqual(t.mediaUrls[a.id], { url: v.url, downloadUrl: v.downloadUrl, thumbUrl: v.thumbUrl });
  const tl = (await get(`/api/projects/${projectId}/tasks`)).json();
  assert.equal(tl.mediaUrls[a.id].thumbUrl, v.thumbUrl);

  // The next node reads it through the store: a fresh instance (empty cache) downloads it
  fs.rmSync(path.join(ASSETS_DIR, projectId), { recursive: true, force: true });
  const local = await blobs.localPath(key);
  assert.deepEqual(fs.readFileSync(local), obj.body);

  // No file routes in the cloud
  for (const url of [`/api/assets/${a.id}/file`, `/api/assets/${a.id}/file?download=1`, `/api/assets/${a.id}/thumb`]) {
    const g = await get(url);
    assert.equal(g.statusCode, 410, url);
    assert.equal(g.json().error, 'gone');
  }
  const states = json<Record<string, NodeRunState>>((await repo.tasks.get(taskId))!.node_states_json, {});
  assert.equal(states.gen.status, 'succeeded');
});

test('SageMaker result in the main bucket: copied into media/ server-side; another bucket is downloaded instead', async () => {
  s3.putRaw('image/async/outputs/job-1/image_0.png', Buffer.from('png-bytes'), 'binary/octet-stream');
  const dest = path.join(ASSETS_DIR, projectId, 't9', 'gen', '1', 'image_0.png');
  const before = s3.calls.length;
  assert.equal(await importResult('s3://test-bucket/image/async/outputs/job-1/image_0.png', dest), true);
  assert.deepEqual(
    s3.calls.slice(before).map((c) => c.op),
    ['CopyObject'],
    'no Get / Put: the bytes stay in S3',
  );
  const copy = s3.objects.get(`media/p/${projectId}/t9/gen/1/image_0.png`)!;
  assert.equal(copy.body.toString(), 'png-bytes');
  assert.equal(copy.contentType, 'image/png');
  assert.equal(fs.existsSync(dest), false, 'nothing on this disk');
  assert.equal(await storeOutput(dest), 'png-bytes'.length, 'the asset size comes from the object');
  assert.equal(await importResult('s3://other-bucket/image/async/outputs/job-1/image_0.png', dest), false);
  // Outside the store: not importable, and not storable as an output
  assert.equal(await importResult('s3://test-bucket/x.png', path.join(TEST_DATA, 'elsewhere.png')), false);
  fs.writeFileSync(path.join(TEST_DATA, 'elsewhere.png'), 'x');
  await assert.rejects(storeOutput(path.join(TEST_DATA, 'elsewhere.png')), /outside the blob store/);
});

test('settings: SageMaker uses the main bucket; a stored or sent bucket is ignored and the page shows it read-only', async () => {
  assert.equal(getSettings().aws.bucket, 'test-bucket');
  await updateSettings({ aws: { ...getSettings().aws, bucket: 'my-old-bucket' } });
  assert.equal(getSettings().aws.bucket, 'test-bucket');
  const stored = json<{ bucket?: string }>((await repo.settings.list()).find((x) => x.key === 'aws')?.value, {});
  assert.notEqual(stored.bucket, 'my-old-bucket');
  assert.equal((publicSettings() as any).bucketManaged, true);
});
