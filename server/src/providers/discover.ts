import { loadSharedConfigFiles } from '@smithy/shared-ini-file-loader';
import { fromNodeProviderChain, fromIni } from '@aws-sdk/credential-providers';
import { STSClient, GetCallerIdentityCommand } from '@aws-sdk/client-sts';
import { SageMakerClient, ListEndpointsCommand, DescribeEndpointCommand, DescribeEndpointConfigCommand } from '@aws-sdk/client-sagemaker';
import { S3Client, HeadBucketCommand } from '@aws-sdk/client-s3';
import { SQSClient, ListQueuesCommand } from '@aws-sdk/client-sqs';
import { moduleOfPrefix, type ModuleKind } from '@kiloframe/shared';
import { variantInstanceType } from './aws.ts';

/**
 * Auto-detect the local AWS environment to fill in "Settings → Cloud inference / Completion notifications" in one click.
 * Only read-only APIs are called (STS / List* / Describe* / HeadBucket); no secrets are read or returned:
 * credentials always go through the SDK default chain (env vars, profile, SSO, ECS/EC2 IAM role).
 */

export interface DiscoveredEndpoint {
  module: ModuleKind;
  name: string;
  status: string;
  bucket: string;
  prefix: string;
  createdAt?: string;
  instanceType?: string;
  successTopicArn?: string;
  errorTopicArn?: string;
}

export interface DiscoveryResult {
  ok: boolean;
  error?: string;
  hint?: string;
  profiles: string[];
  profile: string;
  credentialSource: string;
  region: string;
  identity?: { account: string; arn: string };
  bucket?: string;
  bucketSource?: 'endpoint' | 'sagemaker-default';
  endpoints: DiscoveredEndpoint[];
  /** Recommended Endpoint per module (InService and newest). */
  modules: Partial<Record<ModuleKind, DiscoveredEndpoint>>;
  notifications?: { queueUrl?: string; successTopicArn?: string; errorTopicArn?: string };
}

/** Profile names and regions from local ~/.aws/config and ~/.aws/credentials (secret fields are not read). */
async function localProfiles() {
  try {
    const { configFile, credentialsFile } = await loadSharedConfigFiles();
    const names = [...new Set([...Object.keys(configFile ?? {}), ...Object.keys(credentialsFile ?? {})])].sort((a, b) =>
      a === 'default' ? -1 : b === 'default' ? 1 : a.localeCompare(b),
    );
    const regionOf = (p: string) => configFile?.[p]?.region;
    const isSso = (p: string) => !!(configFile?.[p]?.sso_session || configFile?.[p]?.sso_start_url);
    return { names, regionOf, isSso };
  } catch {
    return { names: [] as string[], regionOf: () => undefined, isSso: () => false };
  }
}

function credentialSourceLabel(profile: string, isSso: (p: string) => boolean) {
  if (profile) return isSso(profile) ? `profile:${profile} (SSO)` : `profile:${profile}`;
  if (process.env.AWS_ACCESS_KEY_ID) return 'env';
  if (process.env.AWS_PROFILE) return `profile:${process.env.AWS_PROFILE}${isSso(process.env.AWS_PROFILE) ? ' (SSO)' : ''}`;
  if (process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI || process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI) return 'container-role';
  if (process.env.AWS_WEB_IDENTITY_TOKEN_FILE) return 'web-identity';
  return 'default-chain';
}

function hintFor(err: string) {
  if (/sso|token.*expired|refresh/i.test(err))
    return 'The local SSO session may have expired; run aws sso login (with your --profile) in a terminal and retry.';
  if (/could not load credentials|credential/i.test(err))
    return 'No usable credentials found: configure ~/.aws/credentials, set AWS_PROFILE, or use an IAM role on EC2/ECS.';
  if (/AccessDenied|not authorized/i.test(err))
    return 'Credentials work but lack read-only permissions (sagemaker:ListEndpoints / Describe*, sqs:ListQueues); you can fill in the fields manually.';
  return undefined;
}

export async function discoverAws(opts: { profile?: string; region?: string }): Promise<DiscoveryResult> {
  const prof = await localProfiles();
  const profile = opts.profile ?? '';
  const region =
    opts.region ||
    process.env.AWS_REGION ||
    process.env.AWS_DEFAULT_REGION ||
    prof.regionOf(profile || process.env.AWS_PROFILE || 'default') ||
    'us-east-1';
  const credentials = profile ? fromIni({ profile }) : fromNodeProviderChain();
  const cfg = { region, credentials };
  const base: DiscoveryResult = {
    ok: false,
    profiles: prof.names,
    profile,
    credentialSource: credentialSourceLabel(profile, prof.isSso),
    region,
    endpoints: [],
    modules: {},
  };

  // 1) Identity
  try {
    const who = await new STSClient(cfg).send(new GetCallerIdentityCommand({}));
    base.identity = { account: who.Account!, arn: who.Arn! };
  } catch (e) {
    const msg = (e as Error).message;
    return { ...base, error: msg, hint: hintFor(msg) };
  }

  // 2) Async inference Endpoints: identify the module from AsyncInferenceConfig's S3OutputPath (s3://<bucket>/<image|video|music>/async/output, legacy prefixes included).
  const sm = new SageMakerClient(cfg);
  try {
    const list: { EndpointName?: string; EndpointStatus?: string; CreationTime?: Date }[] = [];
    let token: string | undefined;
    do {
      const r = await sm.send(
        new ListEndpointsCommand({ MaxResults: 100, NextToken: token, SortBy: 'CreationTime', SortOrder: 'Descending' }),
      );
      list.push(...(r.Endpoints ?? []));
      token = r.NextToken;
    } while (token && list.length < 300);
    const described = await Promise.all(
      list.slice(0, 60).map(async (ep): Promise<DiscoveredEndpoint | null> => {
        try {
          const d = await sm.send(new DescribeEndpointCommand({ EndpointName: ep.EndpointName! }));
          if (!d.AsyncInferenceConfig && !d.EndpointConfigName) return null;
          const c = await sm.send(new DescribeEndpointConfigCommand({ EndpointConfigName: d.EndpointConfigName! }));
          const out = c.AsyncInferenceConfig?.OutputConfig;
          const m = out?.S3OutputPath?.match(/^s3:\/\/([^/]+)\/(.+?)\/async\/output\/?$/);
          if (!m) return null;
          const prefix = m[2];
          const module = moduleOfPrefix(prefix.split('/').pop()!);
          if (!module) return null;
          return {
            module,
            name: ep.EndpointName!,
            status: ep.EndpointStatus ?? d.EndpointStatus ?? 'Unknown',
            bucket: m[1],
            prefix,
            createdAt: ep.CreationTime?.toISOString(),
            instanceType: variantInstanceType(c.ProductionVariants?.[0]) || undefined,
            successTopicArn: out?.NotificationConfig?.SuccessTopic,
            errorTopicArn: out?.NotificationConfig?.ErrorTopic,
          };
        } catch {
          return null;
        }
      }),
    );
    base.endpoints = described.filter((x): x is DiscoveredEndpoint => !!x);
    for (const ep of base.endpoints) {
      const cur = base.modules[ep.module];
      const rank = (e: DiscoveredEndpoint) => (e.status === 'InService' ? 2 : e.status === 'Updating' || e.status === 'Creating' ? 1 : 0);
      if (!cur || rank(ep) > rank(cur)) base.modules[ep.module] = ep; // list is newest-first; keep the newest among equals
    }
  } catch (e) {
    base.hint = hintFor((e as Error).message) ?? `Failed to list SageMaker Endpoints: ${(e as Error).message}`;
  }

  // 3) S3 bucket: prefer the Endpoint output bucket, else try the SageMaker default bucket.
  const fromEp = Object.values(base.modules)[0]?.bucket ?? base.endpoints[0]?.bucket;
  if (fromEp) {
    base.bucket = fromEp;
    base.bucketSource = 'endpoint';
  } else {
    const def = `sagemaker-${region}-${base.identity.account}`;
    try {
      await new S3Client(cfg).send(new HeadBucketCommand({ Bucket: def }));
      base.bucket = def;
      base.bucketSource = 'sagemaker-default';
    } catch {
      /* missing or no permission */
    }
  }

  // 4) Completion notifications: SNS topic configured on the Endpoint + the <prefix>-notifications queue created by setup_notifications.py.
  const withTopic = Object.values(base.modules).find((e) => e.successTopicArn) ?? base.endpoints.find((e) => e.successTopicArn);
  const notif: DiscoveryResult['notifications'] = { successTopicArn: withTopic?.successTopicArn, errorTopicArn: withTopic?.errorTopicArn };
  const topicPrefix = withTopic?.successTopicArn
    ?.split(':')
    .pop()
    ?.replace(/-success$/, '');
  try {
    const q = await new SQSClient(cfg).send(new ListQueuesCommand({ QueueNamePrefix: topicPrefix ?? 'studio', MaxResults: 50 }));
    const urls = (q.QueueUrls ?? []).filter((u) => u.endsWith('-notifications'));
    notif.queueUrl = urls.find((u) => topicPrefix && u.endsWith(`/${topicPrefix}-notifications`)) ?? urls[0];
  } catch {
    /* ignored without sqs:ListQueues */
  }
  if (notif.queueUrl || notif.successTopicArn) base.notifications = notif;

  base.ok = true;
  return base;
}
