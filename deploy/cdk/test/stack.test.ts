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
    agentImageUri: `${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/kiloframe-agent:test`,
    mediaPublicKeyPem: PEM,
    s3PrefixListId: 'pl-0123456789abcdef0',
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
  assert.equal(api.OriginRequestPolicyId, 'b689b0a8-53d0-40ab-baf2-68738e2966ac'); // managed AllViewerExceptHostHeader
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
  assert.equal(app.length, 5);
  for (const [id, fn] of app) {
    assert.deepEqual(fn.Properties.Architectures, ['arm64'], id);
    const ids = fn.Properties.VpcConfig.SubnetIds.map((s: any) => s.Ref);
    assert.ok(ids.length > 0, id);
    for (const s of ids) {
      assert.ok(!pub.has(s), `${id} in public subnet ${s}`);
      assert.ok(ok.has(s), `${id} in unknown subnet ${s}`);
    }
  }
  // Only CDK's own deploy-time custom resource provider runs outside the VPC
  for (const [id, fn] of fns.filter(([id]) => !id.startsWith('Compute'))) {
    assert.ok(id.startsWith('Custom') && !fn.Properties.VpcConfig, `unexpected function ${id}`);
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
  assert.deepEqual(sg.Properties.SecurityGroupEgress, [
    { DestinationPrefixListId: 'pl-0123456789abcdef0', IpProtocol: 'tcp', FromPort: 443, ToPort: 443, Description: 'S3 gateway endpoint' },
  ]);
  t.hasResourceProperties('AWS::EC2::VPCEndpoint', {
    VpcEndpointType: 'Gateway',
    RouteTableIds: Match.arrayWith([...tables].map((r) => ({ Ref: r }))),
  });
});

test('VPC endpoints: S3 + DynamoDB gateways and the configured interface endpoints', () => {
  t.resourcePropertiesCountIs('AWS::EC2::VPCEndpoint', { VpcEndpointType: 'Gateway' }, 2);
  t.resourcePropertiesCountIs('AWS::EC2::VPCEndpoint', { VpcEndpointType: 'Interface' }, 10);
  const { t: some } = synth({ interfaceEndpoints: 'sts,logs' });
  some.resourcePropertiesCountIs('AWS::EC2::VPCEndpoint', { VpcEndpointType: 'Interface' }, 2);
  const { t: none } = synth({ interfaceEndpoints: 'none' });
  none.resourcePropertiesCountIs('AWS::EC2::VPCEndpoint', { VpcEndpointType: 'Interface' }, 0);
});

test('AgentCore Runtime (L1 CfnRuntime) in VPC mode; omitted without an image', () => {
  t.hasResourceProperties('AWS::BedrockAgentCore::Runtime', {
    NetworkConfiguration: { NetworkMode: 'VPC', NetworkModeConfig: Match.objectLike({ Subnets: Match.anyValue() }) },
    AgentRuntimeArtifact: { ContainerConfiguration: { ContainerUri: `${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/kiloframe-agent:test` } },
  });
  synth({ agentImageUri: '' }).t.resourceCountIs('AWS::BedrockAgentCore::Runtime', 0);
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
      ['account', 'region', 'wafRegion', 'apiImageUri', 'mediaPublicKeyPem', 's3PrefixListId'].every((k) => e.message.includes(k)),
  );
  assert.throws(() => loadConfig(params({ interfaceEndpoints: 'sts,ec2' })), /unknown interface endpoint "ec2"/);
  assert.throws(() => loadConfig(params({ domainName: 'example.com' })), /domainName and certificateArn/);
  assert.throws(() => loadConfig(params({ mediaPublicKeyPem: 'nope' })), /PEM public key/);
  assert.throws(() => synth({ apiImageUri: 'nginx:latest' }), /not an ECR image URI/);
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
