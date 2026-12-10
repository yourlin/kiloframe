/**
 * CDK stacks: synthesized with made-up parameters, checked with aws-cdk-lib/assertions. No AWS calls, nothing deployed.
 *   pnpm --filter @kiloframe/cdk test
 */
import fs from 'node:fs';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { App, Lazy } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { loadConfig, type Lookup } from '../lib/config.ts';
import { buildStacks } from '../lib/stacks.ts';

const ACCOUNT = '111111111111';
const REGION = 'xx-test-1'; // not a real Region on purpose
const OPS_ROLE = `arn:aws:iam::${ACCOUNT}:role/ops`;
const PEM = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }).toString();

const params = (extra: Record<string, string> = {}): Lookup => {
  const p: Record<string, string> = {
    account: ACCOUNT,
    region: REGION,
    wafRegion: 'xx-test-2',
    availabilityZones: `${REGION}a,${REGION}b`,
    apiImageUri: `${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/kiloframe-api:test`,
    tasksImageUri: `${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/kiloframe-tasks:test`,
    mediaImageUri: `${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/kiloframe-media:test`,
    renderImageUri: `${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/kiloframe-render@sha256:${'a'.repeat(64)}`,
    agentImageUri: `${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/kiloframe-agent:test`,
    mediaPublicKeyPem: PEM,
    s3PrefixListId: 'pl-0123456789abcdef0',
    cloudFrontPrefixListId: 'pl-0fedcba9876543210',
    cognitoDomainPrefix: 'kiloframe-test',
    opsRoleArn: OPS_ROLE,
    ...extra,
  };
  return (k) => p[k];
};

function synth(extra: Record<string, string> = {}) {
  const app = new App();
  const { main, waf } = buildStacks(app, loadConfig(params(extra)));
  return { t: Template.fromStack(main), waf: waf && Template.fromStack(waf) };
}
const { t, waf } = synth();
const resources = (type: string) => t.findResources(type);
/** Logical ID of the one resource of `type` whose ID starts with `prefix`. */
const refOf = (prefix: string, type: string) => {
  const ids = Object.keys(resources(type)).filter((id) => id.startsWith(prefix));
  assert.equal(ids.length, 1, `one ${type} starting with ${prefix}: ${ids}`);
  return ids[0];
};
const subnetIds = (tier: string) => Object.keys(resources('AWS::EC2::Subnet')).filter((id) => id.includes(`${tier}Subnet`));
const statements = (doc: any): any[] => doc.Statement;

test('DynamoDB: single table with GSI1-3, TTL on expiresAt, on-demand, PITR', () => {
  t.hasResourceProperties('AWS::DynamoDB::GlobalTable', {
    KeySchema: [
      { AttributeName: 'PK', KeyType: 'HASH' },
      { AttributeName: 'SK', KeyType: 'RANGE' },
    ],
    BillingMode: 'PAY_PER_REQUEST',
    TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
    GlobalSecondaryIndexes: ['GSI1', 'GSI2', 'GSI3'].map((i) =>
      Match.objectLike({
        IndexName: i,
        KeySchema: [
          { AttributeName: `${i}PK`, KeyType: 'HASH' },
          { AttributeName: `${i}SK`, KeyType: 'RANGE' },
        ],
      }),
    ),
    Replicas: [Match.objectLike({ PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true } })],
  });
});

test('DynamoDB resource policy denies data access outside the VPC gateway endpoint, except the ops role', () => {
  const [table] = Object.values(resources('AWS::DynamoDB::GlobalTable')) as any[];
  const doc = table.Properties.Replicas[0].ResourcePolicy.PolicyDocument;
  const deny = statements(doc).find((s) => s.Effect === 'Deny');
  assert.ok(deny, 'a Deny statement');
  assert.deepEqual(deny.Principal, { AWS: '*' });
  assert.deepEqual(deny.Condition.StringNotEquals['aws:SourceVpce'], { Ref: refOf('NetworkVpcDynamoDb', 'AWS::EC2::VPCEndpoint') });
  assert.equal(deny.Condition.ArnNotEquals['aws:PrincipalArn'], OPS_ROLE);
  for (const a of ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query', 'dynamodb:Scan']) assert.ok(deny.Action.includes(a), a);
  assert.ok(!statements(doc).some((s) => s.Effect === 'Allow'), 'no Allow in the table policy');
});

test('DynamoDB policy has no ops exception unless opsRoleArn is given', () => {
  const { t: t2 } = synth({ opsRoleArn: '' });
  const [table] = Object.values(t2.findResources('AWS::DynamoDB::GlobalTable')) as any[];
  const deny = statements(table.Properties.Replicas[0].ResourcePolicy.PolicyDocument).find((s) => s.Effect === 'Deny');
  assert.equal(deny.Condition.ArnNotEquals, undefined);
});

test('main bucket policy: only this distribution (OAC) is allowed, everything else outside the S3 endpoint is denied', () => {
  const mainBucket = refOf('DataMainBucket', 'AWS::S3::Bucket');
  const policy = Object.values(resources('AWS::S3::BucketPolicy')).find((p: any) => p.Properties.Bucket.Ref === mainBucket) as any;
  const distArn = (s: any) => JSON.stringify(s).includes(refOf('EdgeDistribution', 'AWS::CloudFront::Distribution'));
  const sts = statements(policy.Properties.PolicyDocument);

  const allows = sts.filter((s) => s.Effect === 'Allow');
  assert.ok(allows.length > 0);
  for (const s of allows) {
    assert.deepEqual(s.Principal, { Service: 'cloudfront.amazonaws.com' }, 'Allow is for CloudFront only');
    assert.ok(distArn(s.Condition.StringEquals['AWS:SourceArn']), 'Allow is scoped to this distribution');
  }
  const deny = sts.find((s) => s.Sid === 'DenyOutsideVpcEndpointAndCloudFront');
  assert.deepEqual(deny.Principal, { AWS: '*' });
  assert.deepEqual(deny.Condition.StringNotEquals['aws:SourceVpce'], { Ref: refOf('NetworkVpcS3', 'AWS::EC2::VPCEndpoint') });
  assert.ok(distArn(deny.Condition.StringNotEqualsIfExists['aws:SourceArn']));
  assert.ok(deny.Action.includes('s3:GetObject*') && deny.Action.includes('s3:PutObject*'));
});

test('buckets block public access and encrypt; exports/ and the outbound bucket expire after a day', () => {
  for (const b of Object.values(resources('AWS::S3::Bucket')) as any[]) {
    assert.deepEqual(b.Properties.PublicAccessBlockConfiguration, {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    });
    assert.ok(b.Properties.BucketEncryption);
  }
  t.hasResourceProperties('AWS::S3::Bucket', {
    LifecycleConfiguration: { Rules: Match.arrayWith([Match.objectLike({ Prefix: 'exports/', ExpirationInDays: 1 })]) },
  });
  const outbound = Object.entries(resources('AWS::S3::Bucket')).find(([id]) => id.startsWith('DataOutboundBucket'))![1] as any;
  assert.equal(outbound.Properties.LifecycleConfiguration.Rules[0].ExpirationInDays, 1);
});

test('outbound bucket: only the writer role may put objects', () => {
  const outbound = refOf('DataOutboundBucket', 'AWS::S3::Bucket');
  const policy = Object.values(resources('AWS::S3::BucketPolicy')).find((p: any) => p.Properties.Bucket.Ref === outbound) as any;
  const deny = statements(policy.Properties.PolicyDocument).find((s) => s.Sid === 'DenyWriteExceptWriterRole');
  assert.ok(deny.Action.includes('s3:PutObject*'));
  assert.deepEqual(deny.Condition.ArnNotEquals['aws:PrincipalArn'], {
    'Fn::GetAtt': [refOf('ComputeApiServiceRole', 'AWS::IAM::Role'), 'Arn'],
  });
});

test('CloudFront: /media/* requires signed cookies (key group), sends nosniff + CSP sandbox; /api/* is uncached', () => {
  const [dist] = Object.values(resources('AWS::CloudFront::Distribution')) as any[];
  const cfg = dist.Properties.DistributionConfig;
  const media = cfg.CacheBehaviors.find((b: any) => b.PathPattern === '/media/*');
  const api = cfg.CacheBehaviors.find((b: any) => b.PathPattern === '/api/*');
  assert.deepEqual(media.TrustedKeyGroups, [{ Ref: refOf('EdgeMediaKeyGroup', 'AWS::CloudFront::KeyGroup') }]);
  assert.equal(cfg.DefaultCacheBehavior.TrustedKeyGroups, undefined);
  assert.equal(api.TrustedKeyGroups, undefined);
  assert.equal(api.CachePolicyId, '4135ea2d-6df8-44a3-9df3-4b5a84be39ad'); // managed CachingDisabled
  assert.equal(api.OriginRequestPolicyId, '216adef6-5c7f-47e4-b989-5492eafa07d3'); // managed AllViewer: the API checks the viewer's Host
  assert.ok(cfg.WebACLId, 'WAF attached');

  const apiOrigin = cfg.Origins.find((o: any) => o.Id === api.TargetOriginId);
  assert.ok(apiOrigin.VpcOriginConfig, '/api/* goes to a VPC origin');
  t.hasResourceProperties('AWS::CloudFront::VpcOrigin', {
    VpcOriginEndpointConfig: Match.objectLike({ Arn: { Ref: refOf('ComputeAlb', 'AWS::ElasticLoadBalancingV2::LoadBalancer') } }),
  });
  t.hasResourceProperties('AWS::ElasticLoadBalancingV2::LoadBalancer', { Scheme: 'internal' });

  t.hasResourceProperties('AWS::CloudFront::ResponseHeadersPolicy', {
    ResponseHeadersPolicyConfig: Match.objectLike({
      SecurityHeadersConfig: {
        ContentTypeOptions: { Override: true },
        ContentSecurityPolicy: { ContentSecurityPolicy: 'sandbox', Override: true },
      },
    }),
  });
  assert.deepEqual(media.ResponseHeadersPolicyId, { Ref: refOf('EdgeMediaHeaders', 'AWS::CloudFront::ResponseHeadersPolicy') });
  t.hasResourceProperties('AWS::CloudFront::PublicKey', { PublicKeyConfig: Match.objectLike({ EncodedKey: PEM }) });
});

test('/media/*: a guard lets only GET / HEAD and signed upload PUTs through; only the download name is forwarded', () => {
  const [dist] = Object.values(resources('AWS::CloudFront::Distribution')) as any[];
  const media = dist.Properties.DistributionConfig.CacheBehaviors.find((b: any) => b.PathPattern === '/media/*');
  const guardId = refOf('EdgeMediaGuard', 'AWS::CloudFront::Function');
  assert.deepEqual(media.FunctionAssociations, [{ EventType: 'viewer-request', FunctionARN: { 'Fn::GetAtt': [guardId, 'FunctionARN'] } }]);
  const code = (resources('AWS::CloudFront::Function')[guardId] as any).Properties.FunctionCode;
  const handler = new Function(`${code}; return handler;`)() as (e: any) => any;
  const signed = { Signature: { value: 's' }, Expires: { value: '1' }, 'Key-Pair-Id': { value: 'K' } };
  const run = (method: string, uri: string, querystring: Record<string, unknown> = {}) =>
    handler({ request: { method, uri, querystring } }).statusCode ?? 'pass';
  const upload = '/media/p/p1/uploads/0b7e5c1e-8d1f-4c55-9a51-2f0c6d1e9a10/file.mp4';
  assert.equal(run('GET', '/media/p/p1/a.mp4'), 'pass');
  assert.equal(run('HEAD', '/media/p/p1/a.mp4'), 'pass');
  assert.equal(run('PUT', upload, signed), 'pass');
  assert.equal(run('PUT', upload.replace('/p/p1/', '/u/u1/'), signed), 'pass');
  assert.equal(run('PUT', upload), 403, 'a read cookie alone cannot write');
  for (const uri of [
    '/media/p/p1/a.mp4',
    '/media/p/p1/uploads/x/file.mp4',
    upload.replace('file.mp4', 'upload.json'),
    '/media/admin/uploads/0b7e5c1e-8d1f-4c55-9a51-2f0c6d1e9a10/file.mp4',
  ])
    assert.equal(run('PUT', uri, signed), 403, uri);
  for (const m of ['DELETE', 'POST', 'PATCH', 'OPTIONS']) assert.equal(run(m, upload, signed), 403, m);

  const cache = t.toJSON().Resources[media.CachePolicyId.Ref];
  const q = cache.Properties.CachePolicyConfig.ParametersInCacheKeyAndForwardedToOrigin;
  assert.deepEqual(q.QueryStringsConfig, { QueryStringBehavior: 'whitelist', QueryStrings: ['response-content-disposition'] });
  assert.equal(q.CookiesConfig.CookieBehavior, 'none', 'signed cookies stay at the edge');
});

test('media Lambdas: one image, ingest and ops handlers, on the upload keys only, with least-privilege S3 access', () => {
  const fns = Object.entries(resources('AWS::Lambda::Function')) as [string, any][];
  const fn = (prefix: string) => fns.find(([id]) => id.startsWith(prefix))![1];
  const ingest = fn('ComputeIngest');
  const ops = fn('ComputeMediaOps');
  for (const [f, cmd] of [
    [ingest, 'server/lambda/media.ingest'],
    [ops, 'server/lambda/media.ops'],
  ] as const) {
    assert.equal(f.Properties.PackageType, 'Image');
    assert.deepEqual(f.Properties.ImageConfig.Command, [cmd]);
    assert.match(JSON.stringify(f.Properties.Code.ImageUri), /kiloframe-media:test/);
    assert.equal(f.Properties.Environment.Variables.KILOFRAME_MODE, 'cloud');
    assert.equal(f.Properties.Environment.Variables.KILOFRAME_DATA_DIR, '/tmp/kiloframe');
    assert.ok(f.Properties.EphemeralStorage.Size >= 2048);
  }
  assert.equal(ops.Properties.Timeout, 60);
  assert.ok(ingest.Properties.Timeout >= 600);

  // EventBridge: Object Created on the PUT keys of direct uploads, nothing else under media/
  t.hasResourceProperties('AWS::Events::Rule', {
    EventPattern: {
      source: ['aws.s3'],
      'detail-type': ['Object Created'],
      detail: {
        bucket: { name: [{ Ref: refOf('DataMainBucket', 'AWS::S3::Bucket') }] },
        object: { key: [{ wildcard: 'media/p/*/uploads/*/file.*' }, { wildcard: 'media/u/*/uploads/*/file.*' }] },
      },
    },
  });

  const policyOf = (roleRef: string) =>
    (Object.values(resources('AWS::IAM::Policy')) as any[])
      .filter((p) => p.Properties.Roles.some((r: any) => r.Ref === roleRef))
      .flatMap((p) => statements(p.Properties.PolicyDocument));
  const s3Resources = (sts: any[], action: string) =>
    sts.filter((s) => [s.Action].flat().includes(action)).flatMap((s) => [s.Resource].flat().map((r: any) => JSON.stringify(r)));
  const ingestSts = policyOf(refOf('ComputeIngestServiceRole', 'AWS::IAM::Role'));
  for (const res of s3Resources(ingestSts, 's3:PutObject')) assert.match(res, /\/(media\/[pu]\/\*\/uploads\/\*|repo\/\*)"/, res);
  for (const res of s3Resources(ingestSts, 's3:DeleteObject')) assert.match(res, /\/(media\/[pu]\/\*\/uploads\/\*|repo\/\*)"/, res);
  const opsSts = policyOf(refOf('ComputeMediaOpsServiceRole', 'AWS::IAM::Role'));
  assert.ok(s3Resources(opsSts, 's3:PutObject').some((r) => r.endsWith('/media/*"]]}')));
  for (const res of s3Resources(opsSts, 's3:DeleteObject')) assert.match(res, /\/(media\/[pu]\/\*\/uploads\/\*|repo\/\*)"/, res);
  for (const sts of [ingestSts, opsSts]) {
    assert.ok(
      sts.some((s) => s.Action === 's3:ListBucket'),
      'a missing key must read as 404',
    );
    assert.ok(!sts.some((s) => [s.Action].flat().some((a: string) => a === 's3:*' || a.startsWith('secretsmanager:'))));
  }

  // The API calls the ops function and signs with the key in the secret
  const v = apiFunction(t).Properties.Environment.Variables;
  assert.deepEqual(v.KILOFRAME_MEDIA_FUNCTION, { Ref: refOf('ComputeMediaOps', 'AWS::Lambda::Function') });
  assert.deepEqual(v.KILOFRAME_MEDIA_KEY_PAIR_ID, { Ref: refOf('EdgeMediaPublicKey', 'AWS::CloudFront::PublicKey') });
  assert.equal(v.KILOFRAME_MEDIA_PRIVATE_KEY_SECRET, 'kiloframe/media/cloudfront-private-key');
  assert.equal(v.KILOFRAME_MEDIA_COOKIE_HOURS, '4');
  const apiSts = policyOf(refOf('ComputeApiServiceRole', 'AWS::IAM::Role'));
  const invoke = apiSts.find((s) => [s.Action].flat().includes('lambda:InvokeFunction'));
  assert.ok(JSON.stringify(invoke.Resource).includes(refOf('ComputeMediaOps', 'AWS::Lambda::Function')));
  assert.ok(!JSON.stringify(invoke.Resource).includes(refOf('ComputeIngest', 'AWS::Lambda::Function')), 'the API never runs the ingest');
  const read = apiSts.find((s) => [s.Action].flat().includes('secretsmanager:GetSecretValue'));
  assert.deepEqual(read.Resource, { Ref: refOf('ComputeMediaSigningKey', 'AWS::SecretsManager::Secret') });
  t.hasResource('AWS::SecretsManager::Secret', {
    DeletionPolicy: 'Retain',
    Properties: Match.objectLike({ Name: 'kiloframe/media/cloudfront-private-key' }),
  });
});

const apiFunction = (tpl: Template) => {
  const [fn] = Object.entries(tpl.findResources('AWS::Lambda::Function')).filter(([id]) => id.startsWith('ComputeApi'));
  return fn[1] as any;
};

test('API Lambda: cloud mode settings, adapter port and readiness path, allowed hosts, 120 s timeout', () => {
  const api = apiFunction(t);
  const v = api.Properties.Environment.Variables;
  assert.equal(v.KILOFRAME_MODE, 'cloud');
  assert.deepEqual(v.KILOFRAME_TABLE, { Ref: refOf('DataTable', 'AWS::DynamoDB::GlobalTable') });
  assert.deepEqual(v.KILOFRAME_BUCKET, { Ref: refOf('DataMainBucket', 'AWS::S3::Bucket') });
  assert.deepEqual(v.KILOFRAME_OUTBOUND_BUCKET, { Ref: refOf('DataOutboundBucket', 'AWS::S3::Bucket') });
  assert.deepEqual(v.KILOFRAME_STATE_MACHINE, { Ref: refOf('ComputeWorkflow', 'AWS::StepFunctions::StateMachine') });
  assert.equal(v.KILOFRAME_DATA_DIR, '/tmp/kiloframe');
  assert.equal(v.AWS_LWA_PORT, '8080');
  assert.equal(v.AWS_LWA_READINESS_CHECK_PATH, '/api/health');
  assert.equal(v.KILOFRAME_PORT, undefined, 'the server listens on AWS_LWA_PORT in cloud mode');
  // the distribution's own domain (no custom domain here) and the internal ALB's name
  assert.deepEqual(v.KILOFRAME_ALLOWED_HOSTS, {
    'Fn::Join': [
      '',
      [
        { 'Fn::GetAtt': [refOf('EdgeDistribution', 'AWS::CloudFront::Distribution'), 'DomainName'] },
        ',',
        { 'Fn::GetAtt': [refOf('ComputeAlb', 'AWS::ElasticLoadBalancingV2::LoadBalancer'), 'DNSName'] },
      ],
    ],
  });
  assert.ok(api.Properties.Timeout >= 120, `timeout ${api.Properties.Timeout}`);

  // a token, so CDK's check that the certificate is in the CloudFront Region does not see the made-up Region
  const certificateArn = Lazy.string({ produce: () => `arn:aws:acm:xx-test-2:${ACCOUNT}:certificate/abc` });
  const { t: custom } = synth({ domainName: 'studio.example.test', certificateArn });
  const hosts = apiFunction(custom).Properties.Environment.Variables.KILOFRAME_ALLOWED_HOSTS['Fn::Join'][1];
  assert.equal(hosts[0], 'studio.example.test,');
});

const fnOf = (prefix: string) => resources('AWS::Lambda::Function')[refOf(prefix, 'AWS::Lambda::Function')] as any;
/** Statements of the policies attached to the role of a function */
const roleStatements = (fn: any) => {
  const role = fn.Properties.Role['Fn::GetAtt'][0];
  return Object.values(resources('AWS::IAM::Policy'))
    .filter((p: any) => p.Properties.Roles.some((r: any) => r.Ref === role))
    .flatMap((p: any) => statements(p.Properties.PolicyDocument));
};
const actionsOf = (st: any) => [st.Action].flat();
const allows = (fn: any, action: string) => roleStatements(fn).filter((st) => st.Effect === 'Allow' && actionsOf(st).includes(action));

test('task state machine: the server definition (layers, parallel nodes, token callbacks) calling the step Lambda', () => {
  const [id, sm] = Object.entries(resources('AWS::StepFunctions::StateMachine'))[0] as [string, any];
  assert.equal(Object.keys(resources('AWS::StepFunctions::StateMachine')).length, 1);
  assert.equal(sm.Properties.StateMachineName, 'Kiloframe-workflow');
  // The definition is a string with the step function's ARN joined in
  const parts: any[] = sm.Properties.DefinitionString['Fn::Join'][1];
  const step = refOf('ComputeStep', 'AWS::Lambda::Function');
  assert.ok(parts.some((x) => x?.['Fn::GetAtt']?.[0] === step && x['Fn::GetAtt'][1] === 'Arn'));
  const def = JSON.parse(
    parts
      .map((x) => (typeof x === 'string' ? x : '"STEP"'))
      .join('')
      .replace(/""STEP""/g, '"STEP"'),
  );
  assert.equal(def.StartAt, 'Layers');
  assert.equal(def.States.Layers.Type, 'Map');
  assert.equal(def.States.Layers.MaxConcurrency, 1);
  const inner = def.States.Layers.ItemProcessor.States.Nodes;
  assert.equal(inner.Type, 'Map');
  const stepState = inner.ItemProcessor.States.Step;
  assert.equal(stepState.Resource, 'arn:aws:states:::lambda:invoke.waitForTaskToken');
  assert.equal(stepState.Parameters.Payload['token.$'], '$$.Task.Token');
  assert.equal(def.States.Layers.Catch[0].Next, 'TaskFailed');
  for (const s of ['Pass', 'Start', 'Done']) assert.equal(def.States[s], undefined, `skeleton state ${s} is gone`);
  assert.equal(stepState.Parameters.FunctionName, 'STEP');
  assert.equal(def.States.TaskFailed.Parameters.FunctionName, 'STEP');
  assert.equal(JSON.stringify(def).includes('Skeleton'), false);

  // The machine may invoke the step Lambda, and nothing in its definition but that
  const smRole = sm.Properties.RoleArn['Fn::GetAtt'][0];
  const smStatements = Object.values(resources('AWS::IAM::Policy'))
    .filter((p: any) => p.Properties.Roles.some((r: any) => r.Ref === smRole))
    .flatMap((p: any) => statements(p.Properties.PolicyDocument));
  const invoke = smStatements.filter((st) => actionsOf(st).includes('lambda:InvokeFunction'));
  assert.ok(
    invoke.some((st) => JSON.stringify(st.Resource).includes(step)),
    `the machine invokes the step Lambda (${id})`,
  );
});

test('task Lambdas: step and notify run the tasks image with their handler; least-privilege grants', () => {
  const step = fnOf('ComputeStep');
  const notify = fnOf('ComputeNotify');
  for (const [fn, handler] of [
    [step, 'step'],
    [notify, 'notify'],
  ] as const) {
    assert.equal(fn.Properties.PackageType, 'Image');
    assert.match(JSON.stringify(fn.Properties.Code.ImageUri), /kiloframe-tasks/);
    const v = fn.Properties.Environment.Variables;
    assert.equal(v.KILOFRAME_HANDLER, handler);
    assert.equal(v.KILOFRAME_MODE, 'cloud');
    assert.equal(v.AWS_LWA_PORT, undefined, 'no web adapter settings');
  }
  assert.equal(step.Properties.Timeout, 900);

  // Step: answers task tokens of this one machine (by its fixed name: no Ref back to it)
  const answer = allows(step, 'states:SendTaskSuccess');
  assert.equal(answer.length, 1);
  assert.ok(actionsOf(answer[0]).includes('states:SendTaskFailure'));
  assert.match(JSON.stringify(answer[0].Resource), /stateMachine:Kiloframe-workflow/);
  // Starts queued tasks of this machine when its task gives a slot back, nothing else
  const startExec = allows(step, 'states:StartExecution');
  assert.equal(startExec.length, 1);
  assert.match(JSON.stringify(startExec[0].Resource), /stateMachine:Kiloframe-workflow/);
  assert.equal(allows(step, 'states:StopExecution').length, 0);
  const sm = allows(step, 'sagemaker:InvokeEndpointAsync');
  assert.equal(sm.length, 1);
  assert.match(JSON.stringify(sm[0].Resource), /endpoint\/\*/);
  assert.ok(!roleStatements(step).some((st) => actionsOf(st).some((a: string) => a === '*' || a === 'sagemaker:*')));

  // Notify: answers tokens of the state machine, nothing else of Step Functions
  const notifyAnswer = allows(notify, 'states:SendTaskSuccess');
  assert.equal(notifyAnswer.length, 1);
  assert.deepEqual(notifyAnswer[0].Resource, { Ref: refOf('ComputeWorkflow', 'AWS::StepFunctions::StateMachine') });
  assert.equal(allows(notify, 'sagemaker:InvokeEndpointAsync').length, 0);
  assert.equal(allows(notify, 's3:PutObject').length + allows(notify, 's3:PutObject*').length, 0);

  // API: starts and stops executions (cancel) of this machine
  const api = apiFunction(t);
  assert.ok(allows(api, 'states:StartExecution').length > 0);
  const stop = allows(api, 'states:StopExecution');
  assert.equal(stop.length, 1);
  assert.match(JSON.stringify(stop[0].Resource), /:execution:/);
  // A review decision answers the waiting Review token of this machine
  const apiAnswer = allows(api, 'states:SendTaskSuccess');
  assert.equal(apiAnswer.length, 1);
  assert.deepEqual(apiAnswer[0].Resource, { Ref: refOf('ComputeWorkflow', 'AWS::StepFunctions::StateMachine') });
});

test('long nodes: media step (ffmpeg image) for ffmpeg nodes, renders from the machine, a week-long execution limit', () => {
  const [, sm] = Object.entries(resources('AWS::StepFunctions::StateMachine'))[0] as [string, any];
  const defText = JSON.stringify(sm.Properties.DefinitionString);
  assert.match(defText, /\\"TimeoutSeconds\\":691200/, '8 days');
  // The definition names the render Lambda; the machine may invoke it
  const render = refOf('ComputeRender', 'AWS::Lambda::Function');
  const parts: any[] = sm.Properties.DefinitionString['Fn::Join'][1];
  assert.ok(parts.some((x) => x?.['Fn::GetAtt']?.[0] === render));
  const smRole = sm.Properties.RoleArn['Fn::GetAtt'][0];
  const smInvoke = Object.values(resources('AWS::IAM::Policy'))
    .filter((p: any) => p.Properties.Roles.some((r: any) => r.Ref === smRole))
    .flatMap((p: any) => statements(p.Properties.PolicyDocument))
    .filter((st) => actionsOf(st).includes('lambda:InvokeFunction'));
  assert.ok(smInvoke.some((st) => JSON.stringify(st.Resource).includes(render)));

  const media = fnOf('ComputeMediaStep');
  assert.match(JSON.stringify(media.Properties.Code.ImageUri), /kiloframe-media/);
  assert.deepEqual(media.Properties.ImageConfig.Command, ['server/lambda/media.step']);
  assert.equal(media.Properties.Timeout, 900);
  const mv = media.Properties.Environment.Variables;
  assert.match(JSON.stringify(mv.KILOFRAME_STATE_MACHINE), /stateMachine:Kiloframe-workflow/);
  assert.deepEqual(mv.KILOFRAME_RENDER_FUNCTION, { Ref: render });
  assert.equal(allows(media, 'states:SendTaskSuccess').length, 1);
  // The step forwards to it (asynchronous invoke) and knows its name
  const step = fnOf('ComputeStep');
  const mediaRef = refOf('ComputeMediaStep', 'AWS::Lambda::Function');
  assert.deepEqual(step.Properties.Environment.Variables.KILOFRAME_MEDIA_STEP_FUNCTION, { Ref: mediaRef });
  assert.ok(allows(step, 'lambda:InvokeFunction').some((st) => JSON.stringify(st.Resource).includes(mediaRef)));
});

test('scheduled Lambda: the tasks image, every EventBridge tick; sweep, slots and scale-down grants only', () => {
  const fn = fnOf('ComputeScheduled');
  assert.match(JSON.stringify(fn.Properties.Code.ImageUri), /kiloframe-tasks/);
  const v = fn.Properties.Environment.Variables;
  assert.equal(v.KILOFRAME_HANDLER, 'scheduled');
  assert.deepEqual(v.KILOFRAME_STATE_MACHINE, { Ref: refOf('ComputeWorkflow', 'AWS::StepFunctions::StateMachine') });
  const sched = Object.values(resources('AWS::Scheduler::Schedule')) as any[];
  assert.equal(sched.length, 1);
  assert.ok(JSON.stringify(sched[0].Properties.Target.Arn).includes(refOf('ComputeScheduled', 'AWS::Lambda::Function')));
  assert.equal(allows(fn, 'states:SendTaskSuccess').length, 1); // the sweep answers tokens
  assert.equal(allows(fn, 'states:StartExecution').length, 1); // queued tasks into free slots
  assert.equal(allows(fn, 'states:StopExecution').length, 0);
  assert.equal(allows(fn, 'sagemaker:InvokeEndpointAsync').length, 0, 'never submits inference');
  assert.equal(allows(fn, 'sagemaker:UpdateEndpointWeightsAndCapacities').length, 1); // scale an idle endpoint to zero
  assert.equal(allows(fn, 's3:PutObject').length + allows(fn, 's3:PutObject*').length, 0, 'reads S3 only');
});

test('internal ALB: idle timeout of at least 120 s; the API target group health-checks /api/health', () => {
  const [alb] = Object.values(resources('AWS::ElasticLoadBalancingV2::LoadBalancer')) as any[];
  const idle = alb.Properties.LoadBalancerAttributes.find((a: any) => a.Key === 'idle_timeout.timeout_seconds');
  assert.ok(Number(idle?.Value) >= 120, `idle timeout ${idle?.Value}`);
  t.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', {
    TargetType: 'lambda',
    HealthCheckEnabled: true,
    HealthCheckPath: '/api/health',
    Matcher: { HttpCode: '200' },
  });
  // CloudFront VPC origin traffic comes in through the origin-facing prefix list (a CIDR rule alone timed out on deploy)
  const albSg = refOf('ComputeAlbSg', 'AWS::EC2::SecurityGroup');
  t.hasResourceProperties('AWS::EC2::SecurityGroupIngress', {
    GroupId: { 'Fn::GetAtt': [albSg, 'GroupId'] },
    SourcePrefixListId: 'pl-0fedcba9876543210',
    IpProtocol: 'tcp',
    FromPort: 80,
    ToPort: 80,
  });
});

test('CloudFront SPA fallback: a viewer-request function on the default behavior only, no custom error responses', () => {
  const [dist] = Object.values(resources('AWS::CloudFront::Distribution')) as any[];
  const cfg = dist.Properties.DistributionConfig;
  assert.equal(cfg.CustomErrorResponses, undefined, 'error responses are distribution-wide and would rewrite /api/* and /media/* 404s');
  assert.deepEqual(
    cfg.DefaultCacheBehavior.FunctionAssociations.map((f: any) => f.EventType),
    ['viewer-request'],
  );
  const api = cfg.CacheBehaviors.find((b: any) => b.PathPattern === '/api/*');
  assert.equal(api.FunctionAssociations, undefined);

  const fn = resources('AWS::CloudFront::Function')[refOf('EdgeSpaRewrite', 'AWS::CloudFront::Function')] as any;
  assert.equal(fn.Properties.FunctionConfig.Runtime, 'cloudfront-js-2.0');
  const handler = new Function(`${fn.Properties.FunctionCode}; return handler;`)() as (e: any) => { uri: string };
  const uri = (u: string) => handler({ request: { uri: u } }).uri;
  for (const u of ['/', '/projects', '/projects/p1/tasks/t1', '/settings/']) assert.equal(uri(u), '/index.html', u);
  for (const u of ['/index.html', '/assets/index-1a2b.js', '/brand/logo.svg', '/favicon.ico']) assert.equal(uri(u), u, u);
});

test('the main stack has no dependency cycle (Ref, GetAtt, Sub, DependsOn)', () => {
  const tpl = t.toJSON().Resources as Record<string, any>;
  const ids = new Set(Object.keys(tpl));
  const deps = (v: any, out: Set<string>) => {
    if (Array.isArray(v)) v.forEach((x) => deps(x, out));
    else if (v && typeof v === 'object') {
      if (typeof v.Ref === 'string' && ids.has(v.Ref)) out.add(v.Ref);
      if (Array.isArray(v['Fn::GetAtt']) && ids.has(v['Fn::GetAtt'][0])) out.add(v['Fn::GetAtt'][0]);
      const sub = v['Fn::Sub'];
      const subText = typeof sub === 'string' ? sub : Array.isArray(sub) ? sub[0] : '';
      for (const m of String(subText).matchAll(/\$\{([A-Za-z0-9]+)(?:\.[^}]*)?\}/g)) if (ids.has(m[1])) out.add(m[1]);
      Object.values(v).forEach((x) => deps(x, out));
    }
  };
  const graph = new Map<string, Set<string>>();
  for (const [id, r] of Object.entries(tpl)) {
    const out = new Set<string>([r.DependsOn ?? []].flat());
    deps(r.Properties, out);
    graph.set(id, out);
  }
  const state = new Map<string, 'open' | 'done'>();
  const visit = (id: string, trail: string[]) => {
    if (state.get(id) === 'done') return;
    assert.notEqual(state.get(id), 'open', `cycle: ${[...trail, id].join(' -> ')}`);
    state.set(id, 'open');
    for (const d of graph.get(id) ?? []) visit(d, [...trail, id]);
    state.set(id, 'done');
  };
  for (const id of graph.keys()) visit(id, []);
});

test('WAF: CloudFront scope with managed rule groups and a rate limit, in its own stack', () => {
  assert.ok(waf);
  waf.hasResourceProperties('AWS::WAFv2::WebACL', {
    Scope: 'CLOUDFRONT',
    Rules: Match.arrayWith([
      Match.objectLike({ Statement: { ManagedRuleGroupStatement: Match.objectLike({ Name: 'AWSManagedRulesCommonRuleSet' }) } }),
      Match.objectLike({ Statement: { RateBasedStatement: { Limit: 2000, AggregateKeyType: 'IP' } } }),
    ]),
  });
  t.resourceCountIs('AWS::WAFv2::WebACL', 0);
});

test('Lambdas: arm64, in private or isolated subnets, never public; no Function URLs', () => {
  t.resourceCountIs('AWS::Lambda::Url', 0);
  const pub = new Set(subnetIds('public'));
  const ok = new Set([...subnetIds('private'), ...subnetIds('render')]);
  const fns = Object.entries(resources('AWS::Lambda::Function')) as [string, any][];
  const app = fns.filter(([id]) => id.startsWith('Compute'));
  // API, media ingest, media ops, media step, notify, scheduled, render, task step, chat worker
  assert.equal(app.length, 9);
  for (const [id, fn] of app) {
    assert.deepEqual(fn.Properties.Architectures, ['arm64'], id);
    const ids = fn.Properties.VpcConfig.SubnetIds.map((s: any) => s.Ref);
    assert.ok(ids.length > 0, id);
    for (const s of ids) {
      assert.ok(!pub.has(s), `${id} in public subnet ${s}`);
      assert.ok(ok.has(s), `${id} in unknown subnet ${s}`);
    }
  }
  // Only CDK's own deploy-time custom resource providers run outside the VPC: Custom* and the AwsCustomResource
  // singleton (AWS679f53fac002430cb0da5b7982bd2287...) that reads the Cognito client secret
  for (const [id, fn] of fns.filter(([id]) => !id.startsWith('Compute'))) {
    assert.ok(
      (id.startsWith('Custom') || id.startsWith('AWS679f53fac002430cb0da5b7982bd2287')) && !fn.Properties.VpcConfig,
      `unexpected function ${id}`,
    );
  }
  // API runs the container image
  const api = app.find(([id]) => id.startsWith('ComputeApi'))![1];
  assert.equal(api.Properties.PackageType, 'Image');
});

test('render subnets have no NAT or internet route; render Lambda reaches only the S3 prefix list', () => {
  const render = subnetIds('render');
  assert.equal(render.length, 2);
  const tables = new Set(
    Object.values(resources('AWS::EC2::SubnetRouteTableAssociation'))
      .filter((a: any) => render.includes(a.Properties.SubnetId.Ref))
      .map((a: any) => a.Properties.RouteTableId.Ref),
  );
  assert.equal(tables.size, 2);
  const routes = Object.values(resources('AWS::EC2::Route')) as any[];
  for (const r of routes.filter((r) => tables.has(r.Properties.RouteTableId.Ref))) {
    assert.equal(r.Properties.NatGatewayId, undefined);
    assert.equal(r.Properties.GatewayId, undefined);
  }
  // sanity: the private tier does route through NAT
  assert.ok(routes.some((r) => r.Properties.NatGatewayId));

  const render0 = (Object.entries(resources('AWS::Lambda::Function')) as [string, any][]).find(([id]) =>
    id.startsWith('ComputeRender'),
  )![1];
  for (const s of render0.Properties.VpcConfig.SubnetIds) assert.ok(render.includes(s.Ref));
  const [sgRef] = render0.Properties.VpcConfig.SecurityGroupIds.map((g: any) => g['Fn::GetAtt'][0]);
  const sg = t.toJSON().Resources[sgRef];
  const s3Egress = {
    DestinationPrefixListId: 'pl-0123456789abcdef0',
    IpProtocol: 'tcp',
    FromPort: 443,
    ToPort: 443,
    Description: 'S3 gateway endpoint',
  };
  // With the Fargate task: also HTTPS to the security groups of the ECR API, ECR registry and logs endpoints, nothing else
  const endpointSg = (id: string) => ({ 'Fn::GetAtt': [refOf(`NetworkVpc${id}SecurityGroup`, 'AWS::EC2::SecurityGroup'), 'GroupId'] });
  assert.deepEqual(sg.Properties.SecurityGroupEgress, [
    s3Egress,
    ...[
      ['ecrapi', 'ecr.api'],
      ['ecrdkr', 'ecr.dkr'],
      ['logs', 'logs'],
    ].map(([id, name]) => ({
      DestinationSecurityGroupId: endpointSg(id),
      IpProtocol: 'tcp',
      FromPort: 443,
      ToPort: 443,
      Description: `${name} interface endpoint`,
    })),
  ]);
  // Without those endpoints there is no Fargate task, and S3 stays the only egress
  const { t: trimmed } = synth({ interfaceEndpoints: 'sts,logs' });
  const [, sg2] = Object.entries(trimmed.findResources('AWS::EC2::SecurityGroup')).find(([id]) => id.startsWith('ComputeRenderSg'))!;
  assert.deepEqual((sg2 as any).Properties.SecurityGroupEgress, [s3Egress]);
  t.hasResourceProperties('AWS::EC2::VPCEndpoint', {
    VpcEndpointType: 'Gateway',
    RouteTableIds: Match.arrayWith([...tables].map((r) => ({ Ref: r }))),
  });
});

const RENDER_DIGEST = `kiloframe-render@sha256:${'a'.repeat(64)}`;
/** The policies' statements of a role, by the role's logical ID */
const statementsOfRole = (tpl: Template, role: string) =>
  Object.values(tpl.findResources('AWS::IAM::Policy'))
    .filter((p: any) => p.Properties.Roles.some((r: any) => r.Ref === role))
    .flatMap((p: any) => statements(p.Properties.PolicyDocument));
const renderObjectsOnly = (sts: any[]) => {
  const bucket = refOf('DataMainBucket', 'AWS::S3::Bucket');
  assert.deepEqual(sts, [
    {
      Action: ['s3:GetObject', 's3:PutObject'],
      Effect: 'Allow',
      Resource: { 'Fn::Join': ['', [{ 'Fn::GetAtt': [bucket, 'Arn'] }, '/render/*']] },
    },
  ]);
};

test('render Lambda: the render image (its handler), arm64, isolated subnets, Lambda limits, render/ only', () => {
  const fn = fnOf('ComputeRender');
  assert.equal(fn.Properties.PackageType, 'Image');
  assert.ok(JSON.stringify(fn.Properties.Code.ImageUri).includes(RENDER_DIGEST));
  assert.deepEqual(fn.Properties.ImageConfig.Command, ['render/index.handler']);
  assert.deepEqual(fn.Properties.Architectures, ['arm64']);
  assert.equal(fn.Properties.Timeout, 900); // runner.ts LAMBDA_MAX_MS
  assert.equal(fn.Properties.MemorySize, 4096);
  assert.equal(fn.Properties.EphemeralStorage.Size, 4096);
  const render = subnetIds('render');
  for (const s of fn.Properties.VpcConfig.SubnetIds) assert.ok(render.includes(s.Ref));
  // Its own policy holds the render/ objects and nothing else (logs and ENIs come from the managed Lambda policies)
  renderObjectsOnly(roleStatements(fn));
});

test('Fargate render: the same image, arm64, awsvpc in the isolated subnets with the render group; narrow roles', () => {
  const [tdId, td] = Object.entries(resources('AWS::ECS::TaskDefinition'))[0] as [string, any];
  assert.equal(Object.keys(resources('AWS::ECS::TaskDefinition')).length, 1);
  const p = td.Properties;
  assert.deepEqual(p.RequiresCompatibilities, ['FARGATE']);
  assert.deepEqual(p.RuntimePlatform, { CpuArchitecture: 'ARM64', OperatingSystemFamily: 'LINUX' });
  assert.equal(p.NetworkMode, 'awsvpc');
  assert.equal(p.Family, 'Kiloframe-render');
  const [c] = p.ContainerDefinitions;
  assert.equal(c.Name, 'render');
  assert.deepEqual(c.EntryPoint, ['node', '/var/task/render/fargate.mjs']);
  assert.ok(JSON.stringify(c.Image).includes(RENDER_DIGEST));
  assert.equal(c.LogConfiguration.LogDriver, 'awslogs');
  // Task role: render/ objects only. Execution role: pull this one repository, write its own log group
  renderObjectsOnly(statementsOfRole(t, p.TaskRoleArn['Fn::GetAtt'][0]));
  const exec = statementsOfRole(t, p.ExecutionRoleArn['Fn::GetAtt'][0]);
  assert.deepEqual(exec.map((s) => [s.Action].flat().sort().join(',')).sort(), [
    'ecr:BatchCheckLayerAvailability,ecr:BatchGetImage,ecr:GetDownloadUrlForLayer',
    'ecr:GetAuthorizationToken',
    'logs:CreateLogStream,logs:PutLogEvents',
  ]);
  assert.match(JSON.stringify(exec.find((s) => [s.Action].flat().includes('ecr:BatchGetImage')).Resource), /repository\/kiloframe-render"/);

  // The state machine runs it in the isolated subnets with the render security group
  const [, sm] = Object.entries(resources('AWS::StepFunctions::StateMachine'))[0] as [string, any];
  const text = JSON.stringify(sm.Properties.DefinitionString);
  assert.ok(text.includes('arn:aws:states:::ecs:runTask.sync'));
  const cluster = refOf('ComputeRenderCluster', 'AWS::ECS::Cluster');
  const sg = refOf('ComputeRenderSg', 'AWS::EC2::SecurityGroup');
  const parts: any[] = sm.Properties.DefinitionString['Fn::Join'][1];
  assert.ok(parts.some((x) => x?.['Fn::GetAtt']?.[0] === cluster));
  assert.ok(parts.some((x) => x?.Ref === tdId));
  assert.ok(parts.some((x) => x?.['Fn::GetAtt']?.[0] === sg));
  for (const s of subnetIds('render'))
    assert.ok(
      parts.some((x) => x?.Ref === s),
      s,
    );
  assert.ok(!subnetIds('private').some((s) => parts.some((x) => x?.Ref === s)), 'no private subnet in the definition');

  // ... and may: RunTask of this family on this cluster, watch / stop the tasks, pass exactly the two task roles
  const smSts = statementsOfRole(t, sm.Properties.RoleArn['Fn::GetAtt'][0]);
  const run = smSts.find((s) => [s.Action].flat().includes('ecs:RunTask'));
  assert.match(JSON.stringify(run.Resource), /task-definition\/Kiloframe-render:\*/);
  assert.deepEqual(run.Condition.ArnEquals['ecs:cluster'], { 'Fn::GetAtt': [cluster, 'Arn'] });
  const pass = smSts.find((s) => [s.Action].flat().includes('iam:PassRole'));
  assert.deepEqual(pass.Resource.map((r: any) => r['Fn::GetAtt'][0]).sort(), [
    p.ExecutionRoleArn['Fn::GetAtt'][0],
    p.TaskRoleArn['Fn::GetAtt'][0],
  ]);
  assert.equal(pass.Condition.StringEquals['iam:PassedToService'], 'ecs-tasks.amazonaws.com');
  const watch = smSts.find((s) => [s.Action].flat().includes('ecs:DescribeTasks'));
  assert.ok([watch.Action].flat().includes('ecs:StopTask'));
  assert.match(JSON.stringify(watch.Resource), /:task\//);
  assert.ok(smSts.some((s) => JSON.stringify(s.Resource).includes('rule/StepFunctionsGetEventsForECSTaskRule')));

  // The step functions get the runner settings (they hand the render to the machine; no ECS grants of their own)
  for (const prefix of ['ComputeStep', 'ComputeMediaStep']) {
    const fn = fnOf(prefix);
    const v = fn.Properties.Environment.Variables;
    assert.deepEqual(v.KILOFRAME_RENDER_CLUSTER, { 'Fn::GetAtt': [cluster, 'Arn'] });
    assert.deepEqual(v.KILOFRAME_RENDER_TASK_DEFINITION, { Ref: tdId });
    assert.deepEqual(v.KILOFRAME_RENDER_SECURITY_GROUPS, { 'Fn::GetAtt': [sg, 'GroupId'] });
    assert.deepEqual(
      v.KILOFRAME_RENDER_SUBNETS['Fn::Join'][1].filter((x: any) => x !== ','),
      subnetIds('render').map((Ref) => ({ Ref })),
    );
    assert.equal(v.KILOFRAME_RENDER_CONTAINER, 'render');
    assert.equal(allows(fn, 'ecs:RunTask').length, 0, prefix);
  }
});

test('no Fargate render without the ECR / logs endpoints: no cluster, no Fargate branch, no runner settings', () => {
  const { t: trimmed } = synth({ interfaceEndpoints: 'sts,logs' });
  trimmed.resourceCountIs('AWS::ECS::Cluster', 0);
  trimmed.resourceCountIs('AWS::ECS::TaskDefinition', 0);
  const [, sm] = Object.entries(trimmed.findResources('AWS::StepFunctions::StateMachine'))[0] as [string, any];
  assert.ok(!JSON.stringify(sm.Properties.DefinitionString).includes('ecs:runTask'));
  const [, step] = Object.entries(trimmed.findResources('AWS::Lambda::Function')).find(([id]) => /^ComputeStep[0-9A-F]+$/.test(id))!;
  assert.equal((step as any).Properties.Environment.Variables.KILOFRAME_RENDER_CLUSTER, undefined);
  // The render Lambda is there all the same
  assert.equal(Object.keys(trimmed.findResources('AWS::Lambda::Function')).filter((id) => id.startsWith('ComputeRender')).length, 1);
});

test('VPC endpoints: S3 + DynamoDB gateways and the configured interface endpoints', () => {
  t.resourcePropertiesCountIs('AWS::EC2::VPCEndpoint', { VpcEndpointType: 'Gateway' }, 2);
  t.resourcePropertiesCountIs('AWS::EC2::VPCEndpoint', { VpcEndpointType: 'Interface' }, 12);
  const { t: some } = synth({ interfaceEndpoints: 'sts,logs' });
  some.resourcePropertiesCountIs('AWS::EC2::VPCEndpoint', { VpcEndpointType: 'Interface' }, 2);
  const { t: none } = synth({ interfaceEndpoints: 'none' });
  none.resourcePropertiesCountIs('AWS::EC2::VPCEndpoint', { VpcEndpointType: 'Interface' }, 0);
});

// The Network construct's resources with egressAllowedDomains unset, as main had them before the egress firewall.
// Regenerate after an intended network change: KILOFRAME_UPDATE_SNAPSHOT=1 pnpm --filter @kiloframe/cdk test
const NETWORK_SNAPSHOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'network-off.snapshot.json');
const networkResources = (tpl: Template) =>
  Object.fromEntries(
    Object.entries(tpl.toJSON().Resources as Record<string, unknown>)
      .filter(([id]) => id.startsWith('Network'))
      .sort(),
  );

test('egress allowlist off (default): no Network Firewall, the network matches the snapshot', () => {
  for (const type of ['Firewall', 'FirewallPolicy', 'RuleGroup', 'LoggingConfiguration', 'TLSInspectionConfiguration'])
    t.resourceCountIs(`AWS::NetworkFirewall::${type}`, 0);
  assert.deepEqual(
    Object.keys(t.toJSON().Resources).filter((id) => id.includes('Egress') || id.includes('firewall')),
    [],
  );
  if (process.env.KILOFRAME_UPDATE_SNAPSHOT === '1')
    fs.writeFileSync(NETWORK_SNAPSHOT, JSON.stringify(networkResources(t), null, 2) + '\n');
  assert.deepEqual(networkResources(t), JSON.parse(fs.readFileSync(NETWORK_SNAPSHOT, 'utf8')));
});

test('egress allowlist on: per-AZ firewall, domain rule group, private -> firewall -> NAT, symmetric return', () => {
  const domains = ['.fal.run', 'api.kie.ai', 'API-Singapore.KlingAI.com'];
  const { t: on } = synth({ egressAllowedDomains: domains.join(',') });
  const res = (type: string) => on.findResources(type) as Record<string, any>;
  const subnetsOf = (tier: string) =>
    Object.entries(res('AWS::EC2::Subnet')).filter(([id]) => id.includes(`${tier}Subnet`)) as [string, any][];
  const tableOf = (subnetId: string) =>
    (Object.values(res('AWS::EC2::SubnetRouteTableAssociation')).find((a: any) => a.Properties.SubnetId.Ref === subnetId) as any).Properties
      .RouteTableId.Ref;
  const routesIn = (table: string) => Object.values(res('AWS::EC2::Route')).filter((r: any) => r.Properties.RouteTableId.Ref === table);
  const endpointOf = (fw: string) => ({
    'Fn::Select': [1, { 'Fn::Split': [':', { 'Fn::Select': [0, { 'Fn::GetAtt': [fw, 'EndpointIds'] }] }] }],
  });

  // Rule group: stateful ALLOWLIST on SNI + Host, the domains lower-cased; policy: strict order, drop + alert by default
  on.resourceCountIs('AWS::NetworkFirewall::RuleGroup', 1);
  on.hasResourceProperties('AWS::NetworkFirewall::RuleGroup', {
    Type: 'STATEFUL',
    RuleGroup: {
      StatefulRuleOptions: { RuleOrder: 'STRICT_ORDER' },
      RulesSource: {
        RulesSourceList: {
          GeneratedRulesType: 'ALLOWLIST',
          TargetTypes: ['TLS_SNI', 'HTTP_HOST'],
          Targets: ['.fal.run', 'api.kie.ai', 'api-singapore.klingai.com'],
        },
      },
    },
  });
  on.hasResourceProperties('AWS::NetworkFirewall::FirewallPolicy', {
    FirewallPolicy: Match.objectLike({
      StatefulEngineOptions: { RuleOrder: 'STRICT_ORDER' },
      StatefulDefaultActions: ['aws:drop_established', 'aws:alert_established'],
      StatelessDefaultActions: ['aws:forward_to_sfe'],
    }),
  });
  // Alerts to CloudWatch Logs with a retention
  const [logGroup] = Object.entries(res('AWS::Logs::LogGroup')).filter(([id]) => id.startsWith('NetworkEgress'));
  assert.equal(logGroup[1].Properties.RetentionInDays, 30);
  on.resourceCountIs('AWS::NetworkFirewall::LoggingConfiguration', 2);
  on.hasResourceProperties('AWS::NetworkFirewall::LoggingConfiguration', {
    LoggingConfiguration: {
      LogDestinationConfigs: [
        { LogType: 'ALERT', LogDestinationType: 'CloudWatchLogs', LogDestination: { logGroup: { Ref: logGroup[0] } } },
      ],
    },
  });

  // One firewall per AZ, each in that AZ's firewall subnet
  const fwSubnets = subnetsOf('firewall');
  assert.equal(fwSubnets.length, 2);
  const firewalls = Object.entries(res('AWS::NetworkFirewall::Firewall'));
  assert.equal(firewalls.length, 2);
  const fwByAz = new Map<string, string>();
  for (const [id, fw] of firewalls) {
    assert.equal(fw.Properties.SubnetMappings.length, 1);
    const sub = fwSubnets.find(([sid]) => sid === fw.Properties.SubnetMappings[0].SubnetId.Ref)!;
    fwByAz.set(sub[1].Properties.AvailabilityZone, id);
  }
  assert.deepEqual([...fwByAz.keys()].sort(), [`${REGION}a`, `${REGION}b`]);

  // private 0.0.0.0/0 -> the firewall endpoint of its AZ, no NAT route left
  const nats = Object.keys(res('AWS::EC2::NatGateway'));
  assert.equal(nats.length, 1);
  for (const [id, sub] of subnetsOf('private')) {
    const routes = routesIn(tableOf(id)) as any[];
    const dflt = routes.filter((r) => r.Properties.DestinationCidrBlock === '0.0.0.0/0');
    assert.equal(dflt.length, 1);
    assert.deepEqual(dflt[0].Properties.VpcEndpointId, endpointOf(fwByAz.get(sub.Properties.AvailabilityZone)!));
    assert.ok(routes.every((r) => !r.Properties.NatGatewayId && !r.Properties.GatewayId));
  }
  // firewall subnet 0.0.0.0/0 -> NAT
  for (const [id] of fwSubnets) {
    const routes = routesIn(tableOf(id)) as any[];
    assert.deepEqual(
      routes.map((r) => [r.Properties.DestinationCidrBlock, r.Properties.NatGatewayId]),
      [['0.0.0.0/0', { Ref: nats[0] }]],
    );
  }
  // public subnets: <private CIDR> -> that AZ's firewall endpoint (return path), 0.0.0.0/0 still -> IGW
  for (const [id] of subnetsOf('public')) {
    const routes = routesIn(tableOf(id)) as any[];
    assert.ok(routes.some((r) => r.Properties.DestinationCidrBlock === '0.0.0.0/0' && r.Properties.GatewayId));
    for (const [, sub] of subnetsOf('private')) {
      const back = routes.filter((r) => r.Properties.DestinationCidrBlock === sub.Properties.CidrBlock);
      assert.equal(back.length, 1);
      assert.deepEqual(back[0].Properties.VpcEndpointId, endpointOf(fwByAz.get(sub.Properties.AvailabilityZone)!));
    }
  }
  // render subnets: still no default route; the S3 gateway endpoint still serves them and the private subnets
  for (const [id] of subnetsOf('render')) {
    assert.ok((routesIn(tableOf(id)) as any[]).every((r) => r.Properties.DestinationCidrBlock !== '0.0.0.0/0'));
  }
  const s3 = Object.values(res('AWS::EC2::VPCEndpoint')).find((e: any) => JSON.stringify(e.Properties.ServiceName).includes('s3')) as any;
  assert.deepEqual(
    s3.Properties.RouteTableIds.map((r: any) => r.Ref).sort(),
    [...subnetsOf('private'), ...subnetsOf('render')].map(([id]) => tableOf(id)).sort(),
  );
  // Interface endpoints stay in the private subnets (VPC-local route, never through the firewall)
  for (const e of Object.values(res('AWS::EC2::VPCEndpoint')).filter((e: any) => e.Properties.VpcEndpointType === 'Interface') as any[])
    assert.deepEqual(
      e.Properties.SubnetIds.map((s: any) => s.Ref).sort(),
      subnetsOf('private')
        .map(([id]) => id)
        .sort(),
    );

  // Turning it on only adds resources and retargets the two private default routes
  const off = networkResources(t);
  const onNet = networkResources(on);
  for (const [id, r] of Object.entries(off)) {
    if (/privateSubnet\dDefaultRoute/.test(id)) continue;
    assert.deepEqual(onNet[id], r, id);
  }
});

test('egressAllowedDomains: malformed or too many entries fail synth', () => {
  for (const bad of ['https://fal.run', 'fal.run/path', '*.fal.run', 'fal', 'fal.run:443'])
    assert.throws(() => loadConfig(params({ egressAllowedDomains: bad })), /egressAllowedDomains: .* is not a domain/, bad);
  const many = Array.from({ length: 501 }, (_, i) => `d${i}.example.com`).join(',');
  assert.throws(() => loadConfig(params({ egressAllowedDomains: many })), /at most 500/);
  assert.deepEqual(loadConfig(params({ egressAllowedDomains: 'a.example.com, .Example.com,a.example.com' })).egressAllowedDomains, [
    'a.example.com',
    '.example.com',
  ]);
});

test('AgentCore Runtime (L1 CfnRuntime) in VPC mode; omitted without an image', () => {
  t.hasResourceProperties('AWS::BedrockAgentCore::Runtime', {
    NetworkConfiguration: { NetworkMode: 'VPC', NetworkModeConfig: Match.objectLike({ Subnets: Match.anyValue() }) },
    AgentRuntimeArtifact: { ContainerConfiguration: { ContainerUri: `${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/kiloframe-agent:test` } },
  });
  synth({ agentImageUri: '' }).t.resourceCountIs('AWS::BedrockAgentCore::Runtime', 0);
});

test('AgentCore wiring: runtime environment, execution role scoped to models, workspaces and the relay; API may invoke only it', () => {
  const runtimeId = refOf('AgentRuntime', 'AWS::BedrockAgentCore::Runtime');
  const runtimeArn = { 'Fn::GetAtt': [runtimeId, 'AgentRuntimeArn'] };
  const bucket = refOf('DataMainBucket', 'AWS::S3::Bucket');
  const alb = refOf('ComputeAlb', 'AWS::ElasticLoadBalancingV2::LoadBalancer');
  const apiUrl = { 'Fn::Join': ['', ['http://', { 'Fn::GetAtt': [alb, 'DNSName'] }]] };
  const [runtime] = Object.values(resources('AWS::BedrockAgentCore::Runtime')) as any[];
  const env = runtime.Properties.EnvironmentVariables;
  assert.equal(env.CLAUDE_CODE_USE_BEDROCK, '1');
  assert.equal(env.KILOFRAME_MODE, 'cloud');
  assert.deepEqual(env.KILOFRAME_AGENT_API_URL, apiUrl);
  assert.deepEqual(env.KILOFRAME_WORKSPACE_BUCKET, { Ref: bucket });
  assert.equal(env.KILOFRAME_WORKSPACE_PREFIX, 'media');
  assert.ok(env.KILOFRAME_TABLE, 'relay channel table');

  // Execution role: every statement of its policies
  const roleId = runtime.Properties.RoleArn['Fn::GetAtt'][0];
  const rolePolicies = Object.values(resources('AWS::IAM::Policy')) as any[];
  const of = (role: string) =>
    rolePolicies.filter((p) => p.Properties.Roles.some((r: any) => r.Ref === role)).flatMap((p) => statements(p.Properties.PolicyDocument));
  const exec = of(roleId);
  const find = (sts: any[], action: string) => sts.filter((s) => [s.Action].flat().includes(action));
  const models = find(exec, 'bedrock:InvokeModel');
  assert.equal(models.length, 1);
  assert.ok(models[0].Resource.some((r: any) => JSON.stringify(r).includes('foundation-model/*')));
  const s3Objects = find(exec, 's3:GetObject');
  assert.equal(s3Objects.length, 1);
  assert.deepEqual([s3Objects[0].Action].flat().sort(), ['s3:GetObject', 's3:PutObject']);
  assert.deepEqual(s3Objects[0].Resource, { 'Fn::Join': ['', [{ 'Fn::GetAtt': [bucket, 'Arn'] }, '/media/p/*/workspace/*']] });
  const list = find(exec, 's3:ListBucket');
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].Condition, { StringLike: { 's3:prefix': ['media/p/*/workspace/*'] } });
  assert.equal(find(exec, 's3:DeleteObject*').length + find(exec, 's3:*').length, 0, 'no other bucket access');
  const ddb = exec.filter((s) => JSON.stringify(s.Action).includes('dynamodb:'));
  assert.equal(ddb.length, 1);
  assert.deepEqual([ddb[0].Action].flat().sort(), ['dynamodb:DeleteItem', 'dynamodb:Query']);
  assert.deepEqual(ddb[0].Condition, { 'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': ['AGENTCTL#*'] } });

  // API Lambda: the runtime ARN, the bridge URL, and InvokeAgentRuntime / StopRuntimeSession on this runtime only
  const [apiId] = Object.keys(resources('AWS::Lambda::Function')).filter((k) => k.startsWith('ComputeApi'));
  const api = resources('AWS::Lambda::Function')[apiId] as any;
  assert.deepEqual(api.Properties.Environment.Variables.KILOFRAME_AGENTCORE_RUNTIME_ARN, runtimeArn);
  assert.deepEqual(api.Properties.Environment.Variables.KILOFRAME_AGENT_API_URL, apiUrl);
  const invoke = find(of(api.Properties.Role['Fn::GetAtt'][0]), 'bedrock-agentcore:InvokeAgentRuntime');
  assert.equal(invoke.length, 1);
  assert.deepEqual(invoke[0].Action, ['bedrock-agentcore:InvokeAgentRuntime', 'bedrock-agentcore:StopRuntimeSession']);
  assert.deepEqual(invoke[0].Resource, [runtimeArn, { 'Fn::Join': ['', [runtimeArn, '/runtime-endpoint/*']] }]);

  // Task step Lambda (workflow agent nodes, the quality check's AI review): the same runtime, the same two actions;
  // one-shot runs have no studio tools, so no bridge URL. The media step runs no agent
  const step = fnOf('ComputeStep');
  assert.deepEqual(step.Properties.Environment.Variables.KILOFRAME_AGENTCORE_RUNTIME_ARN, runtimeArn);
  assert.equal(step.Properties.Environment.Variables.KILOFRAME_AGENT_API_URL, undefined);
  const stepInvoke = find(of(step.Properties.Role['Fn::GetAtt'][0]), 'bedrock-agentcore:InvokeAgentRuntime');
  assert.equal(stepInvoke.length, 1);
  assert.deepEqual(stepInvoke[0].Action, ['bedrock-agentcore:InvokeAgentRuntime', 'bedrock-agentcore:StopRuntimeSession']);
  assert.deepEqual(stepInvoke[0].Resource, [runtimeArn, { 'Fn::Join': ['', [runtimeArn, '/runtime-endpoint/*']] }]);
  for (const id of ['ComputeMediaStep', 'ComputeScheduled', 'ComputeNotify']) {
    const fn = fnOf(id);
    assert.equal(fn.Properties.Environment.Variables.KILOFRAME_AGENTCORE_RUNTIME_ARN, undefined, id);
    assert.equal(find(of(fn.Properties.Role['Fn::GetAtt'][0]), 'bedrock-agentcore:InvokeAgentRuntime').length, 0, id);
  }

  // Without an agent image: no runtime and nothing to invoke
  const { t: bare } = synth({ agentImageUri: '' });
  const bareApi = Object.values(bare.findResources('AWS::Lambda::Function')).find(
    (f: any) => f.Properties.Environment?.Variables?.KILOFRAME_STATE_MACHINE,
  ) as any;
  assert.equal(bareApi.Properties.Environment.Variables.KILOFRAME_AGENTCORE_RUNTIME_ARN, undefined);
  assert.ok(!JSON.stringify(bare.findResources('AWS::IAM::Policy')).includes('bedrock-agentcore:InvokeAgentRuntime'));
});

test('chat worker: tasks image with handler chat, 15 minutes, private subnets, least privilege; only the API may invoke it', () => {
  const fns = resources('AWS::Lambda::Function') as Record<string, any>;
  const [workerId] = Object.keys(fns).filter((k) => k.startsWith('ComputeChatWorker'));
  assert.ok(workerId, 'chat worker function');
  const worker = fns[workerId];
  const env = worker.Properties.Environment.Variables;
  assert.equal(env.KILOFRAME_HANDLER, 'chat');
  assert.equal(env.KILOFRAME_MODE, 'cloud');
  assert.ok(env.KILOFRAME_TABLE && env.KILOFRAME_BUCKET);
  const runtimeArn = { 'Fn::GetAtt': [refOf('AgentRuntime', 'AWS::BedrockAgentCore::Runtime'), 'AgentRuntimeArn'] };
  assert.deepEqual(env.KILOFRAME_AGENTCORE_RUNTIME_ARN, runtimeArn);
  assert.ok(env.KILOFRAME_AGENT_API_URL);
  assert.equal(worker.Properties.Timeout, 900);
  assert.equal(worker.Properties.PackageType, 'Image');
  assert.ok(JSON.stringify(worker.Properties.Code).includes('kiloframe-tasks'), 'the tasks image');
  // Private subnets (the ones with a NAT route), as the API
  const [apiId] = Object.keys(fns).filter((k) => k.startsWith('ComputeApi'));
  assert.deepEqual(worker.Properties.VpcConfig.SubnetIds, fns[apiId].Properties.VpcConfig.SubnetIds);
  // Asynchronous invocations are not retried (a turn runs at most once)
  t.hasResourceProperties('AWS::Lambda::EventInvokeConfig', {
    FunctionName: { Ref: workerId },
    MaximumRetryAttempts: 0,
  });

  const policies = Object.values(resources('AWS::IAM::Policy')) as any[];
  const of = (role: string) =>
    policies.filter((p) => p.Properties.Roles.some((r: any) => r.Ref === role)).flatMap((p) => statements(p.Properties.PolicyDocument));
  const actions = (sts: any[]) => sts.flatMap((s) => [s.Action].flat());
  const workerSts = of(worker.Properties.Role['Fn::GetAtt'][0]);
  const invoke = workerSts.filter((s) => [s.Action].flat().includes('bedrock-agentcore:InvokeAgentRuntime'));
  assert.equal(invoke.length, 1);
  assert.deepEqual(invoke[0].Resource, [runtimeArn, { 'Fn::Join': ['', [runtimeArn, '/runtime-endpoint/*']] }]);
  const table = { 'Fn::GetAtt': [refOf('DataTable', 'AWS::DynamoDB::GlobalTable'), 'Arn'] };
  for (const a of ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:UpdateItem', 'dynamodb:Query'])
    assert.ok(
      workerSts.some((s) => [s.Action].flat().includes(a) && JSON.stringify(s.Resource).includes(JSON.stringify(table))),
      a,
    );
  const s3 = workerSts.filter((s) => JSON.stringify(s.Action).includes('s3:'));
  for (const s of s3)
    assert.ok(
      JSON.stringify(s.Resource).includes('/repo/*') || [s.Action].flat().every((a: string) => a === 's3:ListBucket'),
      'S3: only the repository spill objects',
    );
  // It may start the next turn of a chat (queued film changes): InvokeFunction on itself only
  assert.equal(worker.Properties.FunctionName, 'Kiloframe-chat-worker');
  assert.equal(env.KILOFRAME_CHAT_FUNCTION, 'Kiloframe-chat-worker');
  const self = workerSts.filter((s) => JSON.stringify(s.Action).includes('lambda:'));
  assert.equal(self.length, 1);
  assert.deepEqual([self[0].Action].flat(), ['lambda:InvokeFunction']);
  assert.match(JSON.stringify(self[0].Resource), /:function:Kiloframe-chat-worker"/);
  // Nothing else: no Step Functions, SageMaker or secrets
  assert.ok(!actions(workerSts).some((a: string) => /^(states|sagemaker|secretsmanager):/.test(a)), actions(workerSts).join(','));

  // The API: its name and InvokeFunction on this function only
  const api = fns[apiId];
  assert.deepEqual(api.Properties.Environment.Variables.KILOFRAME_CHAT_FUNCTION, { Ref: workerId });
  const apiInvoke = of(api.Properties.Role['Fn::GetAtt'][0]).filter((s) => [s.Action].flat().includes('lambda:InvokeFunction'));
  const targets = apiInvoke.flatMap((s) => [s.Resource].flat()).map((r) => JSON.stringify(r));
  assert.ok(targets.some((r) => r.includes(workerId)));
  assert.ok(
    targets.every((r) => r.includes(workerId) || r.includes('ComputeMediaOps')),
    targets.join(' '),
  );

  // Without an agent image there is no worker and the API runs no cloud chat turns
  const { t: bare } = synth({ agentImageUri: '' });
  assert.ok(!Object.keys(bare.findResources('AWS::Lambda::Function')).some((k) => k.startsWith('ComputeChatWorker')));
});

test('Cognito user pool, client and the outputs', () => {
  t.resourceCountIs('AWS::Cognito::UserPool', 1);
  t.hasResourceProperties('AWS::Cognito::UserPoolClient', { AllowedOAuthFlows: ['code'], GenerateSecret: true });
  const outputs = Object.keys(t.toJSON().Outputs);
  for (const o of ['DistributionDomainName', 'TableName', 'MainBucketName', 'FrontendBucketName', 'OutboundBucketName', 'UserPoolId']) {
    assert.ok(outputs.includes(o), o);
  }
});

test('WAF goes into the main stack when the Regions match, and is skipped for an existing WebACL', () => {
  const same = synth({ wafRegion: REGION });
  assert.equal(same.waf, undefined);
  same.t.resourceCountIs('AWS::WAFv2::WebACL', 1);
  // CDK rejects a literal WebACL ARN outside the CloudFront Region; a token passes the same value through unchecked
  const arn = `arn:aws:wafv2:xx-test-2:${ACCOUNT}:global/webacl/kf/abc`;
  const existing = synth({ webAclArn: Lazy.string({ produce: () => arn }), wafRegion: '' });
  assert.equal(existing.waf, undefined);
  existing.t.resourceCountIs('AWS::WAFv2::WebACL', 0);
  existing.t.hasResourceProperties('AWS::CloudFront::Distribution', { DistributionConfig: Match.objectLike({ WebACLId: arn }) });
});

test('missing or malformed parameters fail with one message naming each', () => {
  assert.throws(
    () => loadConfig(() => undefined),
    (e: Error) =>
      [
        'account',
        'region',
        'wafRegion',
        'apiImageUri',
        'tasksImageUri',
        'mediaImageUri',
        'renderImageUri',
        'mediaPublicKeyPem',
        's3PrefixListId',
        'cloudFrontPrefixListId',
        'cognitoDomainPrefix',
      ].every((k) => e.message.includes(k)),
  );
  assert.throws(() => loadConfig(params({ interfaceEndpoints: 'sts,ec2' })), /unknown interface endpoint "ec2"/);
  assert.throws(() => loadConfig(params({ domainName: 'example.com' })), /domainName and certificateArn/);
  assert.throws(() => loadConfig(params({ mediaPublicKeyPem: 'nope' })), /PEM public key/);
  assert.throws(() => synth({ apiImageUri: 'nginx:latest' }), /not an ECR image URI/);
  assert.throws(() => synth({ renderImageUri: 'kiloframe-render:latest' }), /not an ECR image URI/);
});

test('Cognito sign-in: code grant client, Hosted UI domain, admin group, secret for the API only, API settings', () => {
  const pool = { Ref: refOf('EdgeUserPool', 'AWS::Cognito::UserPool') };
  const clientId = refOf('EdgeUserPoolWebClient', 'AWS::Cognito::UserPoolClient');
  const dist = refOf('EdgeDistribution', 'AWS::CloudFront::Distribution');
  const host = { 'Fn::GetAtt': [dist, 'DomainName'] };
  t.hasResourceProperties('AWS::Cognito::UserPoolClient', {
    UserPoolId: pool,
    GenerateSecret: true,
    AllowedOAuthFlows: ['code'],
    AllowedOAuthFlowsUserPoolClient: true,
    AllowedOAuthScopes: Match.arrayWith(['openid', 'email', 'profile']),
    CallbackURLs: [{ 'Fn::Join': ['', ['https://', host, '/api/auth/callback']] }],
    LogoutURLs: [{ 'Fn::Join': ['', ['https://', host, '/']] }],
    SupportedIdentityProviders: ['COGNITO'],
  });
  t.hasResourceProperties('AWS::Cognito::UserPoolDomain', { Domain: 'kiloframe-test', UserPoolId: pool });
  t.hasResourceProperties('AWS::Cognito::UserPoolGroup', { GroupName: 'kiloframe-admin', UserPoolId: pool });

  // The client secret goes into Secrets Manager (from the custom resource that reads it), never into an env variable
  const secretId = refOf('EdgeWebClientSecret', 'AWS::SecretsManager::Secret');
  const secret = resources('AWS::SecretsManager::Secret')[secretId] as any;
  assert.ok(secret.Properties.SecretString['Fn::GetAtt'], 'secret value comes from the client');

  // The task Lambdas run images too: pick the API by its ID
  const api = apiFunction(t);
  const env = api.Properties.Environment.Variables;
  assert.deepEqual(env.KILOFRAME_COGNITO_USER_POOL_ID, pool);
  assert.deepEqual(env.KILOFRAME_COGNITO_CLIENT_ID, { Ref: clientId });
  assert.deepEqual(env.KILOFRAME_COGNITO_CLIENT_SECRET_ARN, { Ref: secretId });
  assert.equal(env.KILOFRAME_COGNITO_ADMIN_GROUP, 'kiloframe-admin');
  assert.deepEqual(env.KILOFRAME_COGNITO_REDIRECT_URI, { 'Fn::Join': ['', ['https://', host, '/api/auth/callback']] });
  assert.deepEqual(env.KILOFRAME_COGNITO_LOGOUT_URI, { 'Fn::Join': ['', ['https://', host, '/']] });
  assert.deepEqual(env.KILOFRAME_COGNITO_DOMAIN, {
    'Fn::Join': [
      '',
      ['https://', { Ref: refOf('EdgeUserPoolHostedUi', 'AWS::Cognito::UserPoolDomain') }, `.auth.${REGION}.amazoncognito.com`],
    ],
  });
  // The custom resource that reads the secret feeds the Secret only, no environment variable
  const reader = Object.keys(t.findResources('Custom::DescribeCognitoUserPoolClient'));
  assert.equal(reader.length, 1);
  assert.deepEqual(secret.Properties.SecretString['Fn::GetAtt'][0], reader[0]);
  for (const [k, v] of Object.entries(env)) assert.ok(!JSON.stringify(v).includes(reader[0]), k);

  // Only the API role may read the secret
  const readers = Object.values(resources('AWS::IAM::Policy')).filter((p: any) =>
    statements(p.Properties.PolicyDocument).some(
      (s) => [s.Action].flat().includes('secretsmanager:GetSecretValue') && JSON.stringify(s.Resource).includes(secretId),
    ),
  ) as any[];
  assert.equal(readers.length, 1);
  assert.ok(JSON.stringify(readers[0].Properties.Roles).includes('ComputeApi'));

  // Custom URLs and group: the first of each list is what the API sends
  const custom = synth({
    cognitoCallbackUrls: 'https://studio.example.com/api/auth/callback,http://localhost:5173/api/auth/callback',
    cognitoLogoutUrls: 'https://studio.example.com/',
    cognitoAdminGroup: 'studio-admins',
  }).t;
  custom.hasResourceProperties('AWS::Cognito::UserPoolGroup', { GroupName: 'studio-admins' });
  custom.hasResourceProperties('AWS::Lambda::Function', {
    Environment: {
      Variables: Match.objectLike({
        KILOFRAME_COGNITO_REDIRECT_URI: 'https://studio.example.com/api/auth/callback',
        KILOFRAME_COGNITO_LOGOUT_URI: 'https://studio.example.com/',
        KILOFRAME_COGNITO_ADMIN_GROUP: 'studio-admins',
      }),
    },
  });
  assert.throws(() => loadConfig(params({ cognitoDomainPrefix: 'My_Prefix' })), /cognitoDomainPrefix/);
  assert.throws(() => loadConfig(params({ cognitoDomainPrefix: 'kf-cognito' })), /cognitoDomainPrefix/);
});

// Real Region names look like <area>-<direction>-<n>; none may appear in the sources, docs or templates
const REGION_RE =
  /\b(?:us|eu|ap|sa|ca|me|af|il|mx|cn|us-gov|us-iso|us-isob)-(?:east|west|north|south|central|northeast|northwest|southeast|southwest)-\d\b/;

test('no concrete Region is hard-coded anywhere', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'cdk.out'].includes(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else files.push(p);
    }
  };
  walk(root);
  assert.ok(files.some((f) => f.endsWith('README.md')));
  for (const f of files) {
    const m = REGION_RE.exec(fs.readFileSync(f, 'utf8'));
    assert.equal(m, null, `${path.relative(root, f)} names ${m?.[0]}`);
  }
  for (const tpl of [t, waf!]) {
    const m = REGION_RE.exec(JSON.stringify(tpl.toJSON()));
    assert.equal(m, null, `template names ${m?.[0]}`);
  }
});

test('reusing existing SageMaker Endpoints: role prefixes on the main bucket, output bucket reads, extra topics', () => {
  const role = `arn:aws:iam::${ACCOUNT}:role/ExistingSageMakerRole`;
  const topics = [`arn:aws:sns:${REGION}:${ACCOUNT}:existing-success`, `arn:aws:sns:${REGION}:${ACCOUNT}:existing-error`];
  const { t: on } = synth({
    sagemakerRoleArns: role,
    sagemakerPrefixes: 'image,video',
    sagemakerOutputBuckets: 'existing-sagemaker-bucket',
    inferenceTopicArns: topics.join(','),
  });
  const policies = Object.values(on.findResources('AWS::S3::BucketPolicy')) as any[];
  const all = policies.flatMap((p) => statements(p.Properties.PolicyDocument));
  const allow = all.find((s) => s.Sid === 'SageMakerEndpointsObjects');
  assert.deepEqual(allow.Principal, { AWS: role });
  assert.equal(allow.Resource.length, 2);
  assert.match(JSON.stringify(allow.Resource), /\/image\/\*.*\/video\/\*/);
  const fence = all.find((s) => s.Sid === 'DenySageMakerRolesOutsidePrefixes');
  assert.equal(fence.Effect, 'Deny');
  assert.deepEqual(fence.Condition, { ArnEquals: { 'aws:PrincipalArn': [role] } });
  const vpc = all.find((s) => s.Sid === 'DenyOutsideVpcEndpointAndCloudFront');
  assert.deepEqual(vpc.Condition.ArnNotEquals, { 'aws:PrincipalArn': [OPS_ROLE, role] });
  // The queue is subscribed to the stack's topic and to both existing ones
  const subs = Object.values(on.findResources('AWS::SNS::Subscription')) as any[];
  for (const arn of topics) assert.ok(subs.some((s) => s.Properties.TopicArn === arn && s.Properties.Protocol === 'sqs'));
  // Step, media step, API and scheduled Lambdas read the output bucket
  const readers = Object.entries(on.findResources('AWS::IAM::Policy')).filter(([, p]: [string, any]) =>
    JSON.stringify(p.Properties.PolicyDocument).includes('existing-sagemaker-bucket/*'),
  );
  assert.equal(readers.length, 4, readers.map(([id]) => id).join(','));
  // ...and may list it under the Endpoints' prefixes (a missing output is then 404, not 403)
  for (const [id, p] of readers as [string, any][]) {
    const list = statements(p.Properties.PolicyDocument).find(
      (s: any) => [s.Action].flat().includes('s3:ListBucket') && JSON.stringify(s.Resource).includes('existing-sagemaker-bucket'),
    );
    assert.ok(list, `${id}: ListBucket`);
    assert.deepEqual(list.Condition, { StringLike: { 's3:prefix': ['image/*', 'video/*'] } });
  }
  // Without the parameters none of it is there
  const plain = (Object.values(resources('AWS::S3::BucketPolicy')) as any[]).flatMap((p) => statements(p.Properties.PolicyDocument));
  assert.ok(!plain.some((s) => s.Sid === 'SageMakerEndpointsObjects' || s.Sid === 'DenySageMakerRolesOutsidePrefixes'));
  assert.throws(() => synth({ sagemakerPrefixes: 'media' }), /sagemakerPrefixes/);
});

test('API Lambda: read-only SageMaker access for the model deployments page (adopting an Endpoint), nothing that changes one', () => {
  const sts = statementsOfRole(t, refOf('ComputeApiServiceRole', 'AWS::IAM::Role'));
  const actions = sts.flatMap((s: any) => [s.Action].flat()).filter((a: string) => a.startsWith('sagemaker:'));
  for (const a of ['sagemaker:DescribeEndpoint', 'sagemaker:DescribeEndpointConfig', 'sagemaker:ListEndpoints'])
    assert.ok(actions.includes(a), `${a} in ${actions}`);
  assert.deepEqual(
    actions.filter((a: string) => !/^sagemaker:(Describe|List)/.test(a)),
    [],
    'the API never creates, updates or invokes an Endpoint',
  );
});

test('SaaS provider keys: the API, the steps, and the scheduled Lambda may read kiloframe/saas/* (agent tools go through the API)', () => {
  for (const prefix of ['ComputeApiServiceRole', 'ComputeStepServiceRole', 'ComputeMediaStepServiceRole', 'ComputeScheduledServiceRole']) {
    const sts = statementsOfRole(t, refOf(prefix, 'AWS::IAM::Role')).filter((s: any) =>
      [s.Action].flat().includes('secretsmanager:GetSecretValue'),
    );
    assert.ok(
      sts.some((s: any) => JSON.stringify(s.Resource).includes(':secret:kiloframe/saas/*')),
      `${prefix}: ${JSON.stringify(sts.map((s: any) => s.Resource))}`,
    );
  }
});

test('Cognito password policy: minimum length from passwordMinLength (default 12), no character-class rules', () => {
  t.hasResourceProperties('AWS::Cognito::UserPool', { Policies: { PasswordPolicy: Match.objectLike({ MinimumLength: 12 }) } });
  const { t: ten } = synth({ passwordMinLength: '10' });
  ten.hasResourceProperties('AWS::Cognito::UserPool', {
    Policies: { PasswordPolicy: Match.objectLike({ MinimumLength: 10, RequireSymbols: false }) },
  });
  assert.throws(() => synth({ passwordMinLength: '6' }), /passwordMinLength/);
});
