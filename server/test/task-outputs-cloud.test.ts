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

test('a 3D asset a scene uses: every object of its folder is downloaded, nothing outside it', async () => {
  const { readableStoredAsset } = await import('../src/task-outputs.ts');
  const { sceneModels } = await import('../src/motion/model3d-agent.ts');
  const dir = `p/${projectId}/model3d/m3d-1`;
  const files: Record<string, string> = {
    'turntable.mp4': 'mp4-bytes',
    'model.js': 'export default function build() {}',
    'model3d.json': JSON.stringify({ name: 'Robot', look: 'product' }),
    'views/0.png': 'png0',
    'views/90.png': 'png90',
    'model.glb': 'glb',
  };
  for (const [name, body] of Object.entries(files)) s3.putRaw(`media/${dir}/${name}`, body);
  // Next to the folder, sharing its name as a prefix: not part of the asset
  s3.putRaw(`media/p/${projectId}/model3d/m3d-10/model.js`, 'other');
  s3.putRaw(`media/p/${projectId}/model3d/other.txt`, 'other');
  const asset = {
    id: uid(),
    project_id: projectId,
    task_id: null,
    node_id: null,
    kind: 'video',
    name: 'Robot',
    file_path: path.join(ASSETS_DIR, projectId, 'model3d', 'm3d-1', 'turntable.mp4'),
    mime: 'video/mp4',
    size: 9,
    text_content: null,
    meta_json: JSON.stringify({ module: 'video', model3d: { name: 'Robot', look: 'product' } }),
    favorite: 0,
    created_at: now(),
  };
  await repo.assets.create(asset);
  const before = s3.calls.length;
  const file = await readableStoredAsset(await repo.assets.get(asset.id));
  assert.equal(file, asset.file_path);
  const calls = s3.calls.slice(before);
  assert.deepEqual(
    calls.filter((c) => c.op === 'ListObjectsV2').map((c) => c.key),
    [undefined],
    'one listing (by prefix, no key)',
  );
  const fetched = calls.filter((c) => c.op === 'GetObject').map((c) => c.key);
  assert.deepEqual(
    fetched.sort(),
    Object.keys(files)
      .map((n) => `media/${dir}/${n}`)
      .sort(),
  );
  for (const [name, body] of Object.entries(files))
    assert.equal(fs.readFileSync(path.join(ASSETS_DIR, projectId, 'model3d', 'm3d-1', name), 'utf8'), body);
  assert.equal(fs.existsSync(path.join(ASSETS_DIR, projectId, 'model3d', 'm3d-10')), false);
  // What a scene reads from the folder
  const models = await sceneModels(`m01 ${asset.id}`, { assetPath: async (id) => readableStoredAsset(await repo.assets.get(id)) });
  assert.deepEqual(
    models.map((m) => [m.id, m.name, m.code]),
    [['m01', 'Robot', files['model.js']]],
  );
  // Any other asset: only its own file, no listing
  const plain = { ...asset, id: uid(), file_path: path.join(ASSETS_DIR, projectId, 'model3d', 'm3d-10', 'model.js'), meta_json: '{}' };
  await repo.assets.create(plain);
  const mark = s3.calls.length;
  assert.equal(await readableStoredAsset(plain), plain.file_path);
  assert.equal(
    s3.calls.slice(mark).some((c) => c.op === 'ListObjectsV2'),
    false,
  );
});

test('SageMaker inputs (first / last frame, references) in the main bucket: copied to conditions/ server-side only', async () => {
  const { buildPayload } = await import('../src/providers/sagemaker.ts');
  const stored = (name: string, body: string) => {
    s3.putRaw(`media/p/${projectId}/tin/src/1/${name}`, body);
    return path.join(ASSETS_DIR, projectId, 'tin', 'src', '1', name);
  };
  const first = stored('first.png', 'first-frame');
  const last = stored('last.png', 'last-frame');
  const ref = stored('ref.mp4', 'ref-video');
  // One of them downloaded before (this store's cached copy): copied all the same
  await blobs.localPath(blobs.keyOf(ref)!);
  const before = s3.calls.length;
  const payload: any = await buildPayload(
    {
      module: 'video',
      jobId: 'job-v1',
      outDir: '',
      request: { task: 'fl2va', prompt: 'x', target: { short_edge: 768, aspect_ratio: '16:9', duration_seconds: 8 }, seed: 0 },
      conditions: [
        { type: 'image', role: 'keyframe', frame_index: 0, localPath: first },
        { type: 'image', role: 'keyframe', frame_index: 191, localPath: last },
        { type: 'video', role: 'reference', localPath: ref },
      ],
    } as any,
    'test-bucket',
    'video/async',
  );
  assert.deepEqual(
    s3.calls.slice(before).map((c) => `${c.op} ${c.key}`),
    [
      'CopyObject video/async/conditions/job-v1/0-image.png',
      'CopyObject video/async/conditions/job-v1/1-image.png',
      'CopyObject video/async/conditions/job-v1/2-video.mp4',
    ],
    'no Get / Put: nothing passes through this process',
  );
  assert.deepEqual(
    payload.request.conditions.map((c: any) => c.uri),
    ['0-image.png', '1-image.png', '2-video.mp4'].map((n) => `s3://test-bucket/video/async/conditions/job-v1/${n}`),
  );
  assert.equal(s3.objects.get('video/async/conditions/job-v1/1-image.png')!.body.toString(), 'last-frame');
  assert.equal(fs.existsSync(first), false, 'not downloaded');
  // What cannot be copied is uploaded instead: another bucket; a file a node wrote at a stored path (not the store's copy)
  const store = blobs as any as { exportObject(k: string, b: string, d: string): Promise<boolean> };
  assert.equal(await store.exportObject(blobs.keyOf(first)!, 'other-bucket', 'x/first.png'), false);
  const tail = path.join(ASSETS_DIR, projectId, 'tin', 'ext', '1', 'tail.png');
  fs.mkdirSync(path.dirname(tail), { recursive: true });
  fs.writeFileSync(tail, 'tail');
  s3.putRaw(`media/p/${projectId}/tin/ext/1/tail.png`, 'an older tail');
  assert.equal(await store.exportObject(blobs.keyOf(tail)!, 'test-bucket', 'x/tail.png'), false);
  assert.equal(await store.exportObject(`p/${projectId}/tin/none.png`, 'test-bucket', 'x/none.png'), false, 'no such object');
  assert.equal(s3.objects.has('x/tail.png'), false);
});

test('settings: SageMaker uses the main bucket; a stored or sent bucket is ignored and the page shows it read-only', async () => {
  assert.equal(getSettings().aws.bucket, 'test-bucket');
  await updateSettings({ aws: { ...getSettings().aws, bucket: 'my-old-bucket' } });
  assert.equal(getSettings().aws.bucket, 'test-bucket');
  const stored = json<{ bucket?: string }>((await repo.settings.list()).find((x) => x.key === 'aws')?.value, {});
  assert.notEqual(stored.bucket, 'my-old-bucket');
  assert.equal((publicSettings() as any).bucketManaged, true);
});
