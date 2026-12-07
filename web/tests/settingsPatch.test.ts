import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsPatch } from '../src/lib/settingsPatch.ts';

const values = {
  aws: { region: 'region-a', profile: 'local', bucket: 'input-output', roleArn: 'role-a', maxConcurrentInvocations: 4 },
  notifications: { enabled: true, queueUrl: 'queue-a', successTopicArn: 'success-a', errorTopicArn: 'error-a', browser: false },
  modules: {
    image: {
      provider: 'sagemaker',
      endpointName: 'image-a',
      prefix: 'images',
      expectedSeconds: 60,
      variantId: 'deployed-version',
      instanceType: 'deployed-instance',
    },
  },
  maxConcurrentTasks: 3,
  hfToken: 'model-access',
  hfTokenFileDetected: true,
  deploy: { images: { cached: 'runtime' } },
  defaultAgentId: 'assistant',
  autoApproveStudioTools: false,
  agentTimeoutSeconds: 300,
  agents: [
    {
      id: 'assistant',
      command: 'local',
      envList: [
        { key: 'TEST_SETTING', value: 'value' },
        { key: '', value: 'ignored' },
      ],
    },
  ],
};
test('AWS resource saves do not contain model or execution configuration', () => {
  const patch = settingsPatch('cloud', values);
  assert.deepEqual(patch.aws, { region: 'region-a', profile: 'local', bucket: 'input-output', roleArn: 'role-a' });
  assert.equal('modules' in patch, false);
  assert.equal('hfToken' in patch, false);
  assert.equal('maxConcurrentTasks' in patch, false);
  assert.equal('maxConcurrentInvocations' in patch.aws, false);
  assert.equal('browser' in patch.notifications, false);
});
test('model saves cannot overwrite shared account, credentials, notifications or deployment metadata', () => {
  const patch = settingsPatch('models', values);
  assert.deepEqual(patch.aws, { maxConcurrentInvocations: 4 });
  assert.equal('notifications' in patch, false);
  assert.equal('agents' in patch, false);
  assert.equal('deploy' in patch, false);
  assert.equal('hfTokenFileDetected' in patch, false);
  assert.deepEqual(patch.modules.image, { provider: 'sagemaker', endpointName: 'image-a', prefix: 'images', expectedSeconds: 60 });
  assert.equal(patch.hfToken, 'model-access');
  assert.equal(patch.maxConcurrentTasks, 3);
});
test('notification saves affect only notifications', () => {
  assert.deepEqual(settingsPatch('notify', values), { notifications: values.notifications });
});
test('agent form conversion is isolated and retains its environment semantics', () => {
  const patch = settingsPatch('agents', values);
  assert.deepEqual(patch.agents, [{ id: 'assistant', command: 'local', args: [], env: { TEST_SETTING: 'value' } }]);
  assert.equal('aws' in patch, false);
  assert.equal('modules' in patch, false);
  assert.equal(patch.autoApproveStudioTools, false);
});
test('intentional empty values are preserved, while omitted settings stay omitted', () => {
  const before = structuredClone(values);
  const patch = settingsPatch('models', { modules: { image: { endpointName: '', provider: 'mock' } }, hfToken: '' });
  assert.deepEqual(patch.modules.image, { endpointName: '', provider: 'mock' });
  assert.equal(patch.hfToken, '');
  assert.equal('maxConcurrentTasks' in patch, false);
  settingsPatch('models', values);
  settingsPatch('cloud', values);
  settingsPatch('agents', values);
  assert.deepEqual(values, before);
});
