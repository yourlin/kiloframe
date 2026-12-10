import { S3Client } from '@aws-sdk/client-s3';
import { SageMakerRuntimeClient } from '@aws-sdk/client-sagemaker-runtime';
import { SageMakerClient } from '@aws-sdk/client-sagemaker';
import { fromIni } from '@aws-sdk/credential-providers';
import { getSetting } from '../settings.ts';
import { MODE } from '../mode.ts';

/**
 * Credentials: temporary keys entered in the settings (access key + secret + session token, stored in local SQLite) >
 * named profile > default provider chain (SSO, IAM role, environment). Keys without a session token are ignored:
 * the studio does not use long-lived access keys.
 */
export function awsClientConfig() {
  const aws = getSetting('aws');
  // Cloud: the function's own role in its own Region; a profile or keys typed into the settings page would not exist
  // in a Lambda (and must not replace the role)
  if (MODE === 'cloud') return { region: process.env.AWS_REGION ?? aws.region };
  const base: Record<string, unknown> = { region: aws.region };
  if (aws.accessKeyId && aws.secretAccessKey && aws.sessionToken) {
    base.credentials = { accessKeyId: aws.accessKeyId, secretAccessKey: aws.secretAccessKey, sessionToken: aws.sessionToken };
  } else if (aws.profile) {
    base.credentials = fromIni({ profile: aws.profile });
  }
  return base;
}

/**
 * Clients are reused per (region + credential config): each new client opens its own connection pool, so polling would pile up connections.
 * Changing region / credentials in settings changes the key and yields a fresh client.
 */
const clients = new Map<string, unknown>();
function cached<T>(kind: string, make: (cfg: Record<string, unknown>) => T): T {
  const aws = getSetting('aws');
  const key = `${kind}|${aws.region}|${aws.profile}|${aws.accessKeyId}|${aws.secretAccessKey ? aws.secretAccessKey.slice(-4) : ''}|${aws.sessionToken ? aws.sessionToken.slice(-6) : ''}`;
  if (!clients.has(key)) {
    for (const k of clients.keys()) if (k.startsWith(`${kind}|`)) clients.delete(k);
    clients.set(key, make(awsClientConfig()));
  }
  return clients.get(key) as T;
}
export const s3Client = () => cached('s3', (c) => new S3Client(c));
export const smRuntimeClient = () => cached('smr', (c) => new SageMakerRuntimeClient(c));
export const smClient = () => cached('sm', (c) => new SageMakerClient(c));

/**
 * The instance type of an Endpoint config's production variant: InstanceType, or with instance pools (fallback types,
 * where InstanceType is absent) the priority-1 pool, the type the deploy asked for first. '' when neither is set.
 */
export function variantInstanceType(v?: { InstanceType?: string; InstancePools?: { InstanceType?: string; Priority?: number }[] }): string {
  if (v?.InstanceType) return v.InstanceType;
  const pools = [...(v?.InstancePools ?? [])].sort((a, b) => (a.Priority ?? 0) - (b.Priority ?? 0));
  return pools.find((p) => p.InstanceType)?.InstanceType ?? '';
}

export function parseS3Uri(uri: string): { bucket: string; key: string } {
  const u = new URL(uri);
  if (u.protocol === 's3:') return { bucket: u.host, key: decodeURIComponent(u.pathname.slice(1)) };
  // https://bucket.s3.region.amazonaws.com/key  or https://s3.region.amazonaws.com/bucket/key
  const hostParts = u.host.split('.');
  if (hostParts[1] === 's3' || hostParts[1]?.startsWith('s3-'))
    return { bucket: hostParts[0], key: decodeURIComponent(u.pathname.slice(1)) };
  const [, bucket, ...rest] = u.pathname.split('/');
  return { bucket, key: decodeURIComponent(rest.join('/')) };
}
