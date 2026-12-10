/**
 * Cloud mode (KILOFRAME_MODE=cloud) model deployments: the one-click jobs that run the sagemaker/ Python scripts
 * (prepare, deploy, delete, weight staging) are refused with 409, and adopting an existing Endpoint (deployed from a
 * local studio) is done inside the request from DescribeEndpoint / DescribeEndpointConfig: it writes the module's
 * Endpoint entry with the prefix of its S3OutputPath and returns a finished job. The settings say the infrastructure
 * comes from the stack. SageMakerClient.send is stubbed; no AWS call.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-deploy-cloud-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
process.env.KILOFRAME_MODE = 'cloud';
process.env.KILOFRAME_TABLE = 'test-table';
process.env.KILOFRAME_BUCKET = 'test-bucket';
process.env.KILOFRAME_EVENT_TRANSPORT = 'sse';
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
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));

const { FakeDynamo } = await import('./fake-dynamo.ts');
const { setRepo, repo } = await import('../src/repo/index.ts');
const { DynamoRepo, MemorySpillStore } = await import('../src/repo/dynamo.ts');
setRepo(new DynamoRepo({ table: 'kf', client: new FakeDynamo() as any, spill: new MemorySpillStore() }));
await repo.init();
const { SageMakerClient } = await import('@aws-sdk/client-sagemaker');
const calls: string[] = [];
let status = 'InService';
// Set: the Endpoint config has instance pools (fallback types) and no InstanceType
let pools: { InstanceType: string; Priority: number }[] | null = null;
SageMakerClient.prototype.send = (async (cmd: any) => {
  const name = cmd.constructor.name as string;
  calls.push(name);
  if (name === 'DescribeEndpointCommand')
    return { EndpointName: cmd.input.EndpointName, EndpointStatus: status, EndpointConfigName: 'cfg-1', ProductionVariants: [] };
  if (name === 'DescribeEndpointConfigCommand')
    return {
      ProductionVariants: [
        pools ? { InstancePools: pools, ModelName: 'model-1' } : { InstanceType: 'ml.g7.2xlarge', ModelName: 'model-1' },
      ],
      AsyncInferenceConfig: { OutputConfig: { S3OutputPath: 's3://other-bucket/image/async/output' } },
    };
  if (name === 'DescribeModelCommand')
    return {
      PrimaryContainer: {
        Image: '111111111111.dkr.ecr.xx-test-1.amazonaws.com/kiloframe-image:src-1',
        Environment: { IMAGE_DEFAULT_MODEL: 'Tongyi-MAI/Z-Image-Turbo', IMAGE_QUANT: 'fp8', HF_TOKEN: 'hf_secret' },
      },
    };
  if (name === 'ListEndpointsCommand')
    return {
      Endpoints: [
        { EndpointName: 'kiloframe-image-20261130-143124', EndpointStatus: 'InService', CreationTime: new Date(1) },
        { EndpointName: 'kiloframe-image-20261201-000000', EndpointStatus: 'InService', CreationTime: new Date(2) },
        { EndpointName: 'kiloframe-image-20261202-000000', EndpointStatus: 'Failed', CreationTime: new Date(3) },
      ],
    };
  throw new Error(`unexpected ${name}`);
}) as any;
const { startAdopt, startPrepare, startDeploy, startDelete, startStage, startPurge, endpointStatus, inferEndpoint } =
  await import('../src/deploy.ts');
const { getSettings, publicSettings } = await import('../src/settings.ts');

test('cloud: the jobs that need the Python scripts are refused with 409', () => {
  const refused = (fn: () => unknown) => assert.throws(fn, (e: any) => e.statusCode === 409 && /local studio/.test(e.message), String(fn));
  refused(() => startPrepare());
  refused(() => startDeploy('image', { variantId: 'x', instanceType: 'ml.g7.2xlarge', autoscaleToZero: true }));
  refused(() => startDelete('image', undefined));
  refused(() => startStage('any'));
  refused(() => startPurge('any'));
  assert.deepEqual(calls, []);
});

test('cloud: adopting an existing Endpoint writes its entry from DescribeEndpoint(Config), inside the request', async () => {
  const name = 'kiloframe-image-20261130-143124';
  const job = (await startAdopt('image', { endpointName: name, autoscaleToZero: true })) as any;
  assert.equal(job.status, 'succeeded');
  assert.deepEqual(calls, ['DescribeEndpointCommand', 'DescribeEndpointConfigCommand', 'DescribeModelCommand']);
  const mod = getSettings().modules.image as any;
  assert.equal(mod.endpointName, name);
  const entry = mod.endpoints.find((e: any) => e.endpointName === name);
  assert.equal(entry.prefix, 'image');
  assert.equal(entry.instanceType, 'ml.g7.2xlarge');
  // Profile, version and capabilities from the container; nothing else of its environment (a token) is stored
  assert.equal(entry.profile, 'image');
  assert.equal(entry.variantId, 'zimage-fp8');
  assert.ok(entry.capabilities.includes('generate'));
  assert.ok(!JSON.stringify(getSettings()).includes('hf_secret'));
  // The other InService Endpoint of the module is still offered; the adopted and the failed ones are not
  const st = (await endpointStatus()) as any;
  assert.deepEqual(
    st.image.candidates.map((c: any) => c.name),
    ['kiloframe-image-20261201-000000'],
  );
  // An Endpoint that is not ready is not adopted
  status = 'Creating';
  await assert.rejects(
    () => startAdopt('image', { endpointName: name, autoscaleToZero: true }) as Promise<unknown>,
    (e: any) => e.statusCode === 409,
  );
  status = 'InService';
});

test('inferEndpoint: video runners and quantisations, music versions, models from a local config', () => {
  const plus = 'acct.dkr.ecr.r.amazonaws.com/kiloframe-video-plus:src-1';
  const wanQ8 = inferEndpoint('video', plus, { MUSE_VIDEO_MODEL: 'wan22', WAN_GGUF_QUANT: 'Q8_0' });
  assert.deepEqual([wanQ8.profile, wanQ8.variantId], ['video-wan', 'wan22-a14b-q8']);
  assert.ok(wanQ8.capabilities.includes('wan') && wanQ8.capabilities.includes('lipsync'));
  // A Wan build from the local config: same profile and capabilities, no built-in version
  const wanQ4 = inferEndpoint('video', plus, { MUSE_VIDEO_MODEL: 'wan22', WAN_GGUF_QUANT: 'Q4_K_M' });
  assert.deepEqual([wanQ4.profile, wanQ4.variantId], ['video-wan', '']);
  // H3 (an extension) on the video-plus image: generic generation plus the image's extras, never 'wan'
  const h3 = inferEndpoint('video', plus, { MUSE_VIDEO_MODEL: 'h3', H3_GGUF_QUANT: 'Q8_0' });
  assert.equal(h3.profile, 'video-h3');
  assert.ok(h3.capabilities.includes('generate') && h3.capabilities.includes('upscale') && !h3.capabilities.includes('wan'));
  const avatar = inferEndpoint('video', 'acct.dkr.ecr.r.amazonaws.com/kiloframe-avatar:src-1', {});
  assert.equal(avatar.profile, 'video-avatar');
  const music = inferEndpoint('music', 'kiloframe-music:x', {
    ACESTEP_DIT_MODEL: 'acestep-v15-xl-sft',
    ACESTEP_LM_MODEL: 'acestep-5Hz-lm-4B',
  });
  assert.deepEqual([music.profile, music.variantId], ['music', 'ace-step-15-xl-sft']);
});

test('cloud idle sweep: an Endpoint a running node still waits on (stored token + route) is busy', async () => {
  const { endpointsWithWaitingJobs } = await import('../src/resources.ts');
  const at = Date.now();
  const task = (id: string, endpointName: string, status: string) =>
    repo.tasks.create({
      id,
      project_id: 'p1',
      workflow_id: null,
      chat_id: null,
      title: id,
      status: 'running',
      progress: 0,
      graph_json: '{"nodes":[],"edges":[]}',
      node_states_json: JSON.stringify({ gen: { status, route: { module: 'video', endpointName } } }),
      provider: null,
      created_by: null,
      created_at: at,
      batch_id: null,
      source: 'workflow',
      module: 'video',
    } as any);
  await task('t-wait', 'kiloframe-video-20261130-144404', 'running');
  await task('t-done', 'kiloframe-video-20261130-151548', 'succeeded');
  for (const id of ['t-wait', 't-done'])
    await repo.taskCallbacks.put({
      inference_id: `${id}.gen`,
      task_id: id,
      node_id: 'gen',
      token: 'tok',
      created_at: at - 1000,
      expires_at: at + 3600_000,
    });
  const busy = await endpointsWithWaitingJobs();
  assert.deepEqual([...busy], ['kiloframe-video-20261130-144404']);
});

test('an Endpoint with instance pools is priced at its priority-1 type (adopt, and entries stored without a type)', async () => {
  const { estimateCost } = await import('../src/cost.ts');
  const { backfillInstanceTypes } = await import('../src/resources.ts');
  const { updateSettings, moduleEndpoints, endpointsPatch } = await import('../src/settings.ts');
  const name = 'kiloframe-image-20261201-000000';
  pools = [
    { InstanceType: 'ml.g6e.2xlarge', Priority: 2 },
    { InstanceType: 'ml.g7e.2xlarge', Priority: 1 },
  ];
  try {
    await startAdopt('image', { endpointName: name, autoscaleToZero: true });
    const entry = () => moduleEndpoints('image', getSettings()).find((e) => e.endpointName === name)!;
    assert.equal(entry().instanceType, 'ml.g7e.2xlarge');
    // An entry adopted before the fix has no type: free in the estimate, until the sweep's backfill reads it
    const cur = getSettings();
    const blank = moduleEndpoints('image', cur).map((e) => ({ ...e, instanceType: '' }));
    await updateSettings({ modules: { ...cur.modules, image: endpointsPatch('image', blank, cur) } } as any);
    assert.equal(estimateCost('image').pricePerHour, 0);
    calls.length = 0;
    await backfillInstanceTypes();
    // Both entries were blank and (in this stub) both configs have pools; the module's mirror field follows the first
    assert.deepEqual(
      moduleEndpoints('image', getSettings()).map((x) => x.instanceType),
      ['ml.g7e.2xlarge', 'ml.g7e.2xlarge'],
    );
    assert.equal(getSettings().modules.image.instanceType, 'ml.g7e.2xlarge');
    const e = estimateCost('image');
    assert.ok(e.pricePerHour > 0 && e.usd > 0, JSON.stringify(e));
    // Once every entry has its type, the backfill calls nothing
    calls.length = 0;
    await backfillInstanceTypes();
    assert.deepEqual(calls, []);
  } finally {
    pools = null;
  }
});

test('cloud: the settings say the bucket and the infrastructure come from the stack', () => {
  const s = publicSettings() as any;
  assert.equal(s.bucketManaged, true);
  assert.equal(s.infraManaged, true);
});
