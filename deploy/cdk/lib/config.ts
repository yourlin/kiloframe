/**
 * Deployment parameters. Nothing here has a built-in account, Region, domain or certificate: every value comes from
 * CDK context (`-c key=value`, or cdk.context.json) or, failing that, from the environment variable
 * KILOFRAME_CDK_<KEY_IN_UPPER_SNAKE_CASE> (for example mediaPublicKeyPem -> KILOFRAME_CDK_MEDIA_PUBLIC_KEY_PEM).
 */

/** Interface endpoints the private subnets can get, keyed by their service name suffix. */
export const INTERFACE_ENDPOINT_NAMES = [
  'sagemaker.api',
  'sagemaker.runtime',
  'bedrock-runtime',
  'bedrock-agentcore',
  'secretsmanager',
  'sqs',
  'sts',
  'logs',
  'monitoring',
  'states',
  // The Fargate render task pulls its image through these (it runs in the isolated subnets, no NAT)
  'ecr.api',
  'ecr.dkr',
] as const;
/** Endpoints the Fargate render task needs (image pull, logs); without all of them there is no Fargate render task */
export const FARGATE_RENDER_ENDPOINTS: readonly InterfaceEndpointName[] = ['ecr.api', 'ecr.dkr', 'logs'];
export type InterfaceEndpointName = (typeof INTERFACE_ENDPOINT_NAMES)[number];

/**
 * Capacity of the egress domain-list rule group. It cannot change after creation, so it is fixed and the list is
 * capped instead: each domain is matched for two target types (TLS SNI, HTTP Host).
 */
export const EGRESS_RULE_CAPACITY = 1000;
const MAX_EGRESS_DOMAINS = EGRESS_RULE_CAPACITY / 2;

export interface KiloframeConfig {
  account: string;
  region: string;
  /** Region of the CloudFront-scope WAF WebACL. Unused when webAclArn is given. */
  wafRegion?: string;
  /** An existing CloudFront-scope WebACL ARN; when set, no WAF is created. */
  webAclArn?: string;
  /** Custom domain for the distribution; needs certificateArn (an ACM certificate CloudFront can use). */
  domainName?: string;
  certificateArn?: string;
  /** Container image of the API (Fastify behind the Lambda Web Adapter), arm64. */
  apiImageUri: string;
  /** Container image of the task Lambdas (server/lambda/Dockerfile, target `tasks`), arm64. */
  tasksImageUri: string;
  /** Container image of the media Lambdas (media/Dockerfile: server code + ffmpeg), arm64: upload ingest and media ops. */
  mediaImageUri: string;
  /**
   * Container image of code-animation renders (render/Dockerfile: motion runtime, chrome-headless-shell, ffmpeg), arm64:
   * the render Lambda and the Fargate render task.
   */
  renderImageUri: string;
  /** Container image of the agent for AgentCore Runtime, arm64. The runtime is only declared when it is set. */
  agentImageUri?: string;
  /** PEM public key of the CloudFront key pair that signs the /media/* cookies. */
  mediaPublicKeyPem: string;
  /**
   * Secrets Manager name of the matching PEM private key (the API signs cookies and upload URLs with it). The stack
   * creates the secret with a placeholder value; put the key in it before the first sign-in (README).
   */
  mediaPrivateKeySecretName: string;
  /** Hours the /media/* signed cookies are valid (the web app renews them before then). */
  mediaCookieHours: number;
  /** ID of the AWS-managed S3 prefix list in the deployment Region (render subnet egress). */
  s3PrefixListId: string;
  /**
   * ID of the AWS-managed prefix list com.amazonaws.global.cloudfront.origin-facing in the deployment Region. CloudFront
   * VPC origin traffic is not matched by a VPC CIDR rule: the ALB security group admits this prefix list instead.
   */
  cloudFrontPrefixListId: string;
  /** Cognito Hosted UI domain prefix (<prefix>.auth.<region>.amazoncognito.com): cloud sign-in goes through it. */
  cognitoDomainPrefix: string;
  /** Cognito group whose members are studio admins (synced on every sign-in). */
  cognitoAdminGroup: string;
  /** Minimum length of Cognito passwords (no character-class rules), 8–128, default 12. */
  passwordMinLength: number;
  /** OAuth callback / logout URLs; default https://<distribution domain>/api/auth/callback and / */
  cognitoCallbackUrls?: string[];
  cognitoLogoutUrls?: string[];
  /** Role still allowed to reach the table and the main bucket from outside the VPC (operations). */
  opsRoleArn?: string;
  /**
   * Reusing SageMaker async Endpoints made outside this stack (README "Reusing existing SageMaker Endpoints").
   * sagemakerRoleArns: their execution roles; they may read and write sagemakerPrefixes of the main bucket (job
   * inputs, outputs, progress) from outside the VPC. sagemakerOutputBuckets: buckets of their S3OutputPath /
   * S3FailurePath, which the task Lambdas read. inferenceTopicArns: their async success / error topics, subscribed to
   * the stack's notification queue next to its own topic.
   */
  sagemakerRoleArns: string[];
  sagemakerPrefixes: string[];
  sagemakerOutputBuckets: string[];
  inferenceTopicArns: string[];
  interfaceEndpoints: InterfaceEndpointName[];
  natGateways: number;
  /** Explicit Availability Zones; when unset CDK looks them up (read-only) with the deploying credentials. */
  availabilityZones?: string[];
  maxAzs: number;
  /** Requests per 5 minutes per IP before the WAF rate rule blocks. */
  wafRateLimit: number;
  /** EventBridge Scheduler expression of the periodic Lambda. */
  scheduleExpression: string;
  /**
   * Domains NAT egress is limited to (Network Firewall, TLS SNI / HTTP Host; `.example.com` also matches subdomains).
   * Empty: no firewall, egress through NAT is open. See README (NAT egress allowlist).
   */
  egressAllowedDomains: string[];
}

export type Lookup = (key: string) => string | undefined;

const envName = (key: string) => 'KILOFRAME_CDK_' + key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();

/** Context first, then KILOFRAME_CDK_* environment variables. */
export function contextLookup(tryGetContext: (key: string) => unknown, env: NodeJS.ProcessEnv = process.env): Lookup {
  return (key) => {
    const v = tryGetContext(key) ?? env[envName(key)];
    if (v == null) return undefined;
    const s = String(v).trim();
    return s === '' ? undefined : s;
  };
}

const list = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

function int(get: Lookup, key: string, dflt: number, min: number, max: number, errors: string[]): number {
  const raw = get(key);
  if (raw == null) return dflt;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) errors.push(`${key} must be an integer in [${min}, ${max}], got "${raw}"`);
  return n;
}

/** Reads and validates every parameter; throws one error naming everything that is missing or malformed. */
export function loadConfig(get: Lookup): KiloframeConfig {
  const errors: string[] = [];
  const need = (key: string) => {
    const v = get(key);
    if (v == null) errors.push(`missing ${key} (context -c ${key}=... or env ${envName(key)})`);
    return v ?? '';
  };

  const account = get('account') ?? process.env.CDK_DEFAULT_ACCOUNT;
  const region = get('region') ?? process.env.CDK_DEFAULT_REGION;
  if (!account) errors.push(`missing account (context -c account=... or env ${envName('account')})`);
  else if (!/^\d{12}$/.test(account)) errors.push(`account must be 12 digits`);
  if (!region) errors.push(`missing region (context -c region=... or env ${envName('region')})`);

  const webAclArn = get('webAclArn');
  const wafRegion = webAclArn ? undefined : need('wafRegion');

  const domainName = get('domainName');
  const certificateArn = get('certificateArn');
  if (!!domainName !== !!certificateArn) errors.push('domainName and certificateArn go together');

  // A PEM passed through a single-line variable may carry literal "\n"
  const mediaPublicKeyPem = need('mediaPublicKeyPem').replace(/\\n/g, '\n');
  if (mediaPublicKeyPem && !/^-----BEGIN PUBLIC KEY-----[\s\S]+-----END PUBLIC KEY-----\s*$/.test(mediaPublicKeyPem)) {
    errors.push('mediaPublicKeyPem must be a PEM public key (-----BEGIN PUBLIC KEY----- ...)');
  }

  // Cognito: lower-case letters, digits and hyphens, not starting or ending with one, without the reserved words
  const cognitoDomainPrefix = need('cognitoDomainPrefix');
  if (
    cognitoDomainPrefix &&
    (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(cognitoDomainPrefix) || /aws|amazon|cognito/.test(cognitoDomainPrefix))
  )
    errors.push('cognitoDomainPrefix must be lower-case letters, digits and hyphens, without "aws", "amazon" or "cognito"');
  const cognitoAdminGroup = get('cognitoAdminGroup') ?? 'kiloframe-admin';
  if (!/^[\w+=,.@-]{1,128}$/.test(cognitoAdminGroup)) errors.push('cognitoAdminGroup is not a valid Cognito group name');

  const s3PrefixListId = need('s3PrefixListId');
  if (s3PrefixListId && !/^pl-[0-9a-f]+$/.test(s3PrefixListId)) errors.push('s3PrefixListId must look like pl-xxxxxxxx');
  const cloudFrontPrefixListId = need('cloudFrontPrefixListId');
  if (cloudFrontPrefixListId && !/^pl-[0-9a-f]+$/.test(cloudFrontPrefixListId))
    errors.push('cloudFrontPrefixListId must look like pl-xxxxxxxx');

  const endpointsRaw = get('interfaceEndpoints');
  const interfaceEndpoints = (
    endpointsRaw == null ? [...INTERFACE_ENDPOINT_NAMES] : endpointsRaw === 'none' ? [] : list(endpointsRaw)
  ) as InterfaceEndpointName[];
  for (const e of interfaceEndpoints) {
    if (!INTERFACE_ENDPOINT_NAMES.includes(e))
      errors.push(`unknown interface endpoint "${e}" (known: ${INTERFACE_ENDPOINT_NAMES.join(', ')})`);
  }

  // Lower-case host names, optionally with a leading "." (that name and every subdomain); no scheme, port, path or "*"
  const egressAllowedDomains = list(get('egressAllowedDomains')).map((d) => d.toLowerCase());
  for (const d of egressAllowedDomains) {
    if (!/^\.?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(d))
      errors.push(`egressAllowedDomains: "${d}" is not a domain (example.com, or .example.com for it and its subdomains)`);
  }
  if (egressAllowedDomains.length > MAX_EGRESS_DOMAINS)
    errors.push(`egressAllowedDomains has ${egressAllowedDomains.length} entries, at most ${MAX_EGRESS_DOMAINS}`);

  const sagemakerRoleArns = list(get('sagemakerRoleArns'));
  for (const a of sagemakerRoleArns)
    if (!/^arn:aws[a-z-]*:iam::\d{12}:role\/[\w+=,.@/-]+$/.test(a)) errors.push(`sagemakerRoleArns: "${a}" is not an IAM role ARN`);
  // Top-level key prefixes the Endpoints use (settings.ts module prefixes); never the studio's own areas
  const sagemakerPrefixes = get('sagemakerPrefixes') ? list(get('sagemakerPrefixes')) : ['image', 'video', 'music'];
  for (const p of sagemakerPrefixes)
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(p) || ['media', 'render', 'exports', 'spill'].includes(p))
      errors.push(`sagemakerPrefixes: "${p}" must be one top-level name and not media, render, exports or spill`);
  const sagemakerOutputBuckets = list(get('sagemakerOutputBuckets'));
  for (const b of sagemakerOutputBuckets)
    if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(b)) errors.push(`sagemakerOutputBuckets: "${b}" is not a bucket name`);
  const inferenceTopicArns = list(get('inferenceTopicArns'));
  for (const t of inferenceTopicArns)
    if (!/^arn:aws[a-z-]*:sns:[a-z0-9-]+:\d{12}:[\w-]+$/.test(t)) errors.push(`inferenceTopicArns: "${t}" is not an SNS topic ARN`);

  const cfg: KiloframeConfig = {
    account: account ?? '',
    region: region ?? '',
    wafRegion,
    webAclArn,
    domainName,
    certificateArn,
    apiImageUri: need('apiImageUri'),
    tasksImageUri: need('tasksImageUri'),
    mediaImageUri: need('mediaImageUri'),
    renderImageUri: need('renderImageUri'),
    agentImageUri: get('agentImageUri'),
    mediaPublicKeyPem,
    mediaPrivateKeySecretName: get('mediaPrivateKeySecretName') ?? 'kiloframe/media/cloudfront-private-key',
    mediaCookieHours: int(get, 'mediaCookieHours', 4, 1, 24, errors),
    s3PrefixListId,
    cloudFrontPrefixListId,
    cognitoDomainPrefix,
    cognitoAdminGroup,
    passwordMinLength: int(get, 'passwordMinLength', 12, 8, 128, errors),
    cognitoCallbackUrls: get('cognitoCallbackUrls') ? list(get('cognitoCallbackUrls')) : undefined,
    cognitoLogoutUrls: get('cognitoLogoutUrls') ? list(get('cognitoLogoutUrls')) : undefined,
    opsRoleArn: get('opsRoleArn'),
    sagemakerRoleArns,
    sagemakerPrefixes,
    sagemakerOutputBuckets,
    inferenceTopicArns,
    interfaceEndpoints,
    natGateways: int(get, 'natGateways', 1, 1, 3, errors),
    availabilityZones: get('availabilityZones') ? list(get('availabilityZones')) : undefined,
    maxAzs: int(get, 'maxAzs', 2, 2, 3, errors),
    wafRateLimit: int(get, 'wafRateLimit', 2000, 10, 2_000_000_000, errors),
    scheduleExpression: get('scheduleExpression') ?? 'rate(5 minutes)',
    egressAllowedDomains: [...new Set(egressAllowedDomains)],
  };
  if (errors.length) throw new Error('Kiloframe CDK parameters:\n  - ' + errors.join('\n  - '));
  return cfg;
}
