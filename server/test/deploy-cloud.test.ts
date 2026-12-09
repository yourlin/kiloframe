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
SageMakerClient.prototype.send = (async (cmd: any) => {
  const name = cmd.constructor.name as string;
  calls.push(name);
  if (name === 'DescribeEndpointCommand')
    return { EndpointName: cmd.input.EndpointName, EndpointStatus: status, EndpointConfigName: 'cfg-1', ProductionVariants: [] };
  if (name === 'DescribeEndpointConfigCommand')
    return {
      ProductionVariants: [{ InstanceType: 'ml.g7.2xlarge' }],
      AsyncInferenceConfig: { OutputConfig: { S3OutputPath: 's3://other-bucket/image/async/output' } },
    };
  throw new Error(`unexpected ${name}`);
}) as any;
const { startAdopt, startPrepare, startDeploy, startDelete, startStage, startPurge } = await import('../src/deploy.ts');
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
  assert.deepEqual(calls, ['DescribeEndpointCommand', 'DescribeEndpointConfigCommand']);
  const mod = getSettings().modules.image as any;
  assert.equal(mod.endpointName, name);
  const entry = mod.endpoints.find((e: any) => e.endpointName === name);
  assert.equal(entry.prefix, 'image');
  assert.equal(entry.instanceType, 'ml.g7.2xlarge');
  // An Endpoint that is not ready is not adopted
  status = 'Creating';
  await assert.rejects(
    () => startAdopt('image', { endpointName: name, autoscaleToZero: true }) as Promise<unknown>,
    (e: any) => e.statusCode === 409,
  );
  status = 'InService';
});

test('cloud: the settings say the bucket and the infrastructure come from the stack', () => {
  const s = publicSettings() as any;
  assert.equal(s.bucketManaged, true);
  assert.equal(s.infraManaged, true);
});
