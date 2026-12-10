import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import readline from 'node:readline';
import { randomUUID } from 'node:crypto';
import {
  DescribeEndpointCommand,
  DescribeEndpointConfigCommand,
  DescribeModelCommand,
  ListEndpointsCommand,
} from '@aws-sdk/client-sagemaker';
import { MODE } from './mode.ts';
import {
  MODEL_VARIANTS,
  ENDPOINT_PROFILES,
  deployCaps,
  capsOf,
  type Capability,
  defaultProfile,
  deployPlan,
  profileAllowsVariant,
  fitInstances,
  fallbackCandidates,
  defaultFallbacks,
  MAX_FALLBACK_INSTANCES,
  FLAVOR_ALIASES,
  MODULE_PREFIXES,
  STUDIO_ENDPOINT_RE,
  moduleOfEndpoint,
  type EndpointEntry,
  type ImageFlavor,
  type KeepWarm,
  type ModuleKind,
} from '@kiloframe/shared';
import { DATA_DIR, SAGEMAKER_DIR } from './config.ts';

/** Per-module S3 prefix (matches MODULE_PREFIX in sagemaker/infra/stage_weights.py; legacy prefixes in MODULE_PREFIXES). */
const MODULE_PREFIX: Record<ModuleKind, string> = {
  image: MODULE_PREFIXES.image[0],
  music: MODULE_PREFIXES.music[0],
  video: MODULE_PREFIXES.video[0],
};
import { getSettings, updateSettings, resolveHfToken, moduleEndpoints, endpointsPatch } from './settings.ts';
import { instanceQuota } from './resources.ts';
import { emit } from './events.ts';
import { scheduler } from './scheduler.ts';
import { smClient, variantInstanceType } from './providers/aws.ts';
import { repo } from './repo/index.ts';
import { localBlobs } from './blob.ts';

/**
 * One-click deploy: runs the deploy scripts under sagemaker/ (Python + boto3) in the background, streams logs,
 * and writes the result back into settings when done. Script contract: progress goes to stderr; the last stdout line
 * is `MUSE_RESULT {json}` or `MUSE_ERROR {json}`.
 * These operations create or delete resources in the user's AWS account and may only be triggered by an admin after
 * confirming in the UI.
 */

/** Keep in sync with POLICY_VERSION in sagemaker/infra/prepare.py. */
const REQUIRED_ROLE_POLICY_VERSION = 4;

const SCRIPT: Record<ModuleKind, string> = {
  music: 'music/deploy_music.py',
  image: 'image/deploy_image.py',
  video: 'video/deploy_video.py',
};
/** Old records have no prefix: remember the prefix they used before module prefixes changed, so inputs are not written where an old Endpoint cannot read them. */
const stampPrefix = (list: EndpointEntry[], modulePrefix: string) => list.map((x) => (x.prefix ? x : { ...x, prefix: modulePrefix }));
/** One fixed entry script per module; the entry script itself hands off to extension images (sagemaker/extensions/). */
const scriptFor = (module: ModuleKind, _flavor: ImageFlavor) => SCRIPT[module];

type JobKind = 'prepare' | 'deploy' | 'delete' | 'adopt' | 'stage' | 'purge';
interface Step {
  key: string;
  status: 'pending' | 'running' | 'done' | 'failed' | 'skipped';
}
export interface DeployJob {
  id: string;
  kind: JobKind;
  module?: ModuleKind;
  status: 'running' | 'succeeded' | 'failed';
  steps: Step[];
  logs: string[];
  result?: unknown;
  error?: string;
  hint?: string;
  startedAt: number;
  finishedAt?: number;
  params?: Record<string, unknown>;
  /** Interrupted by a service restart (can be adopted and resumed). */
  interrupted?: boolean;
}

const jobs = new Map<string, DeployJob>();

// ---- Job persistence: after a restart we know which deploys were interrupted and adopt/resume them ----
const JOBS_FILE = path.join(DATA_DIR, 'deploy-jobs.json');
// Full logs of failed jobs are kept for 3 days as admin-only blobs (admin/deploy-logs/<jobId>.log), then cleaned up;
// new jobs never evict them. Admins download them from the job's logUrl (/media/admin/...). One-click deploys run on this
// machine only (the cloud API has no Python), so the logs are local files.
export const FAILED_LOG_RETENTION_MS = 3 * 24 * 3600 * 1000;
const LOG_PREFIX = 'admin/deploy-logs';
const LOG_DIR = localBlobs.pathOf(LOG_PREFIX);
// Logs from before they were blobs (data/deploy-logs/): moved once
const LEGACY_LOG_DIR = path.join(DATA_DIR, 'deploy-logs');
if (fs.existsSync(LEGACY_LOG_DIR) && !fs.existsSync(LOG_DIR))
  try {
    fs.mkdirSync(path.dirname(LOG_DIR), { recursive: true });
    fs.renameSync(LEGACY_LOG_DIR, LOG_DIR);
  } catch {
    /* kept where it was; it ages out */
  }
const keepFailed = (j: DeployJob, now = Date.now()) =>
  j.status === 'failed' && now - (j.finishedAt ?? j.startedAt) < FAILED_LOG_RETENTION_MS;
const logKey = (id: string) => (/^[0-9a-f-]{36}$/.test(id) ? `${LOG_PREFIX}/${id}.log` : null);
/** Download URL of a failed job's full log (admins only), or undefined when the job has none */
export function failedLogUrl(id: string) {
  const key = logKey(id);
  return key && localBlobs.statSync(key) ? localBlobs.url(key, { download: `kiloframe-deploy-${id}.log` }) : undefined;
}
function writeFailedLog(j: DeployJob) {
  try {
    const head = [
      `# ${j.kind} ${j.module ?? ''} ${new Date(j.startedAt).toISOString()}`,
      `# error: ${j.error ?? ''}`,
      j.hint ? `# hint: ${j.hint}` : '',
    ];
    localBlobs.putSync(logKey(j.id)!, [...head.filter(Boolean), '', ...j.logs].join('\n'));
  } catch {
    /* ignore */
  }
}
function pruneFailedLogs() {
  const now = Date.now();
  try {
    for (const f of fs.readdirSync(LOG_DIR))
      if (now - fs.statSync(path.join(LOG_DIR, f)).mtimeMs > FAILED_LOG_RETENTION_MS) fs.rmSync(path.join(LOG_DIR, f), { force: true });
  } catch {
    /* no dir yet */
  }
}
let saveTimer: NodeJS.Timeout | null = null;
function saveJobs() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const sorted = [...jobs.values()].sort((a, b) => b.startedAt - a.startedAt);
    const list = sorted.filter((j, i) => i < 30 || keepFailed(j)).map((j) => ({ ...j, logs: j.logs.slice(keepFailed(j) ? -2000 : -200) }));
    try {
      fs.writeFileSync(JOBS_FILE, JSON.stringify(list));
    } catch {
      /* ignore */
    }
  }, 500);
}
try {
  for (const j of JSON.parse(fs.readFileSync(JOBS_FILE, 'utf8')) as DeployJob[]) {
    if (j.status === 'running') {
      j.status = 'failed';
      j.interrupted = true;
      j.error = 'The Studio service was restarted or interrupted during the deploy';
      j.finishedAt = Date.now();
    }
    jobs.set(j.id, j);
  }
} catch {
  /* first run */
}
pruneFailedLogs();
scheduler.register('deploy.pruneFailedLogs', 3600_000, pruneFailedLogs);
const ENDPOINT_RE = /\b((?:kiloframe|muse)-(?:image|video|music|h3|yue2)-\d{8}-\d{6})\b/;
let lastEmit = 0;
function push(job: DeployJob, force = false) {
  if (!force && Date.now() - lastEmit < 250) return;
  lastEmit = Date.now();
  emit({ type: 'deploy', data: jobView(job) });
}
const jobView = (j: DeployJob) => ({
  ...j,
  logs: j.logs.slice(-300),
  logUrl: j.status === 'failed' ? failedLogUrl(j.id) : undefined,
});
export const listJobs = () =>
  [...jobs.values()]
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, 20)
    .map(jobView);
const busy = (key: string) =>
  [...jobs.values()].some((j) => j.status === 'running' && (j.kind === 'prepare' || `${j.kind}:${j.module}` === key || key === 'prepare'));

// ---------------- Python runtime ----------------
let pythonCache: string | null = null;
async function ensurePython(log: (l: string) => void): Promise<string> {
  if (pythonCache) return pythonCache;
  const venvPy = path.join(DATA_DIR, 'pyenv', 'bin', 'python');
  for (const py of [venvPy, 'python3']) {
    if (py === venvPy && !fs.existsSync(venvPy)) continue;
    const r = spawnSync(py, ['-c', 'import boto3; print(boto3.__version__)'], { encoding: 'utf8' });
    if (r.status === 0) {
      log(`Using ${py} (boto3 ${r.stdout.trim()})`);
      return (pythonCache = py);
    }
  }
  log('boto3 not found; creating a dedicated Python environment data/pyenv and installing boto3 (first time only)…');
  await runProc('python3', ['-m', 'venv', path.join(DATA_DIR, 'pyenv')], log);
  // pip retries only 5 times by default on a flaky network; give the first setup more tries and say clearly when it is a network problem.
  const pipArgs = ['-m', 'pip', 'install', '--quiet', '--retries', '10', '--timeout', '60', '--upgrade', 'pip', 'boto3'];
  try {
    await runProc(venvPy, pipArgs, log);
  } catch (e) {
    throw new Error(
      `Failed to install boto3 (PyPI is most likely unreachable; check your network / proxy and retry): ${(e as Error).message}`,
      { cause: e },
    );
  }
  return (pythonCache = venvPy);
}

function runProc(
  cmd: string,
  args: string[],
  log: (l: string) => void,
  env: Record<string, string> = {},
): Promise<{ result?: any; error?: any }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, {
      cwd: SAGEMAKER_DIR,
      env: { ...process.env, ...env, PYTHONUNBUFFERED: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let result: any, error: any;
    readline.createInterface({ input: p.stdout }).on('line', (l) => {
      if (l.startsWith('MUSE_RESULT ')) {
        try {
          result = JSON.parse(l.slice(12));
        } catch {
          log(l);
        }
      } else if (l.startsWith('MUSE_ERROR ')) {
        try {
          error = JSON.parse(l.slice(11));
        } catch {
          error = { error: l };
        }
      } else if (l.trim()) log(l);
    });
    readline.createInterface({ input: p.stderr }).on('line', (l) => {
      if (l.trim()) log(l.replace(/^\[(kiloframe|muse)\] /, ''));
    });
    p.on('error', (e) => reject(new Error(`Cannot start ${cmd}: ${e.message}`)));
    p.on('close', (code) => {
      if (code === 0 && !error) resolve({ result });
      else {
        // Only the hint field of the child's MUSE_ERROR line is copied onto the error
        const err = new Error(error?.error ?? `${path.basename(args[0] ?? cmd)} exited with code ${code}`) as Error & { hint?: unknown };
        err.hint = error?.hint;
        reject(err);
      }
    });
  });
}

function commonArgs() {
  const s = getSettings();
  return [...(s.aws.region ? ['--region', s.aws.region] : []), ...(s.aws.profile ? ['--profile', s.aws.profile] : [])];
}

/** Explicit AK/SK are passed to the child process via env vars (never on the command line). */
function credEnv(): Record<string, string> {
  const s = getSettings();
  const env: Record<string, string> = {};
  if (s.aws.accessKeyId && s.aws.secretAccessKey) {
    env.AWS_ACCESS_KEY_ID = s.aws.accessKeyId;
    env.AWS_SECRET_ACCESS_KEY = s.aws.secretAccessKey;
    if (s.aws.sessionToken) env.AWS_SESSION_TOKEN = s.aws.sessionToken;
  }
  const hf = resolveHfToken();
  if (hf) env.HF_TOKEN = hf;
  return env;
}

function startJob(
  kind: JobKind,
  module: ModuleKind | undefined,
  stepKeys: string[],
  params: Record<string, unknown>,
  body: (job: DeployJob, step: (k: string) => { done(): void; skip(): void }, log: (l: string) => void) => Promise<unknown>,
) {
  const key = kind === 'prepare' ? 'prepare' : kind === 'stage' || kind === 'purge' ? `cache:${String(params.key)}` : `${kind}:${module}`;
  if (busy(key)) throw Object.assign(new Error('A related deploy job is already running'), { statusCode: 409 });
  const job: DeployJob = {
    id: randomUUID(),
    kind,
    module,
    status: 'running',
    steps: stepKeys.map((k) => ({ key: k, status: 'pending' })),
    logs: [],
    startedAt: Date.now(),
    params,
  };
  jobs.set(job.id, job);
  const log = (l: string) => {
    job.logs.push(`${new Date().toLocaleTimeString('zh-CN', { hour12: false })}  ${l}`);
    const ep = (kind === 'deploy' || kind === 'adopt') && !job.params?.endpointName ? l.match(ENDPOINT_RE)?.[1] : undefined;
    if (ep) job.params = { ...job.params, endpointName: ep };
    push(job);
    saveJobs();
  };
  const step = (k: string) => {
    const st = job.steps.find((x) => x.key === k)!;
    st.status = 'running';
    push(job, true);
    return {
      done: () => {
        st.status = 'done';
        push(job, true);
      },
      skip: () => {
        st.status = 'skipped';
        push(job, true);
      },
    };
  };
  body(job, step, log)
    .finally(saveJobs)
    .then((r) => {
      job.status = 'succeeded';
      job.result = r;
      job.finishedAt = Date.now();
      log('Done');
    })
    .catch((e) => {
      job.status = 'failed';
      job.error = (e as Error).message;
      job.hint = (e as any).hint;
      job.finishedAt = Date.now();
      for (const s of job.steps) if (s.status === 'running') s.status = 'failed';
      log(`Failed: ${job.error}`);
      writeFailedLog(job);
    })
    .finally(() => push(job, true));
  push(job, true);
  return job;
}

async function runPrepare(log: (l: string) => void) {
  const py = await ensurePython(log);
  const s = getSettings();
  const { result } = await runProc(
    py,
    ['infra/prepare.py', ...commonArgs(), ...(s.aws.bucket ? ['--bucket', s.aws.bucket] : [])],
    log,
    credEnv(),
  );
  await updateSettings({
    aws: {
      ...s.aws,
      region: result.region ?? s.aws.region,
      bucket: result.bucket,
      roleArn: result.role_arn,
      rolePolicyVersion: result.policy_version ?? 1,
    },
    notifications: {
      ...s.notifications,
      enabled: !!result.queue_url,
      queueUrl: result.queue_url ?? '',
      successTopicArn: result.success_topic_arn ?? '',
      errorTopicArn: result.error_topic_arn ?? '',
    },
  } as any);
  emit({ type: 'settings', data: {} });
  return result;
}

/**
 * Cloud: the base resources (bucket, notifications) come from the CDK stack and the API image has no Python, so the
 * jobs that run the sagemaker/ scripts (prepare, deploy, delete, weight staging) are refused with a message saying
 * where to do them. Adopting an existing Endpoint works (adoptInCloud).
 */
function localOnly() {
  if (MODE === 'cloud')
    throw Object.assign(
      new Error(
        'Not available in the cloud studio: deploy, delete and stage SageMaker models from a local studio, then adopt the Endpoint here',
      ),
      { statusCode: 409 },
    );
}

/** Prepare base resources: S3 bucket + least-privilege execution role + SNS/SQS completion notifications. */
export function startPrepare() {
  localOnly();
  return startJob('prepare', undefined, ['python', 'prepare'], {}, async (_job, step, log) => {
    const a = step('python');
    await ensurePython(log);
    a.done();
    const b = step('prepare');
    const r = await runPrepare(log);
    b.done();
    return r;
  });
}

/** Deploy a module's async Endpoint (preparing base resources first if needed; the video module builds its image with CodeBuild first). */
export function startDeploy(
  module: ModuleKind,
  opts: {
    variantId: string;
    instanceType: string;
    autoscaleToZero: boolean;
    keepWarm?: KeepWarm;
    timezone?: string;
    /** After the new Endpoint is ready and switched over, delete the old Endpoint of the same profile (on by default; can be unchecked in the wizard). */
    replaceOld?: boolean;
    /** Capability profile (ENDPOINT_PROFILES id); defaults to the module's default profile. */
    profile?: string;
    /**
     * Fallback instance types in priority order after instanceType (SageMaker instance pools, at most 4). Undefined =
     * defaultFallbacks(); [] = no fallback. Each must be one of fallbackCandidates() (same GPU count, enough VRAM/RAM).
     */
    fallbackInstanceTypes?: string[];
  },
) {
  localOnly();
  const variant = MODEL_VARIANTS.find((v) => v.id === opts.variantId && v.module === module);
  if (!variant) throw Object.assign(new Error('Unknown model version'), { statusCode: 400 });
  const fit = fitInstances(variant).find((f) => f.instance.type === opts.instanceType);
  if (!fit?.fits)
    throw Object.assign(
      new Error(
        `Instance type ${opts.instanceType} does not meet the requirements of ${variant.title.en}: ${fit?.reasons.map((r) => r.en).join('; ') ?? 'not supported'}`,
      ),
      {
        statusCode: 400,
      },
    );
  const basePlan = deployPlan(variant);
  const profile = opts.profile || defaultProfile(module);
  // Each profile can only deploy the model family it accepts (e.g. Wan profile <-> Wan models, digital-human profile <-> InfiniteTalk).
  if (!profileAllowsVariant(profile, variant))
    throw Object.assign(
      new Error(`Profile "${profile}" cannot deploy ${variant.title.en} (each profile only accepts its own model family)`),
      {
        statusCode: 400,
      },
    );
  // Image: use the profile's flavor if set (e.g. video-plus with upscaling / lip-sync / speech), otherwise infer from the model version.
  const profileSpec = ENDPOINT_PROFILES.find((p) => p.id === profile);
  const profileFlavor = profileSpec?.flavor ? (FLAVOR_ALIASES[profileSpec.flavor] ?? profileSpec.flavor) : undefined;
  const plan = profileFlavor ? { ...basePlan, flavor: profileFlavor } : basePlan;
  const steps = ['python', 'prepare', 'build', 'stage', 'deploy', 'apply'];
  return startJob('deploy', module, steps, opts, async (_job, step, log) => {
    const a = step('python');
    const py = await ensurePython(log);
    a.done();
    const b = step('prepare');
    let s = getSettings();
    if (!s.aws.bucket || !s.aws.roleArn || !s.notifications.queueUrl || (s.aws.rolePolicyVersion ?? 1) < REQUIRED_ROLE_POLICY_VERSION) {
      if (s.aws.roleArn && (s.aws.rolePolicyVersion ?? 1) < REQUIRED_ROLE_POLICY_VERSION)
        log('The execution role policy needs an update (fixes SageMaker validation of the S3 bucket); updating automatically…');
      await runPrepare(log);
      b.done();
    } else {
      log('Base resources are ready, skipping');
      b.skip();
    }
    s = getSettings();
    const extra: string[] = [];
    // (1)(4) Pre-built image (dependencies baked in, no pip install at startup); skipped automatically when sources are unchanged.
    const c = step('build');
    log(`Preparing runtime image (${plan.flavor}): about 15–30 minutes the first time, reused afterwards while sources are unchanged`);
    const built = await runProc(
      py,
      ['infra/build_image.py', ...commonArgs(), '--bucket', s.aws.bucket, '--flavor', plan.flavor],
      log,
      credEnv(),
    );
    await updateSettings({
      deploy: { ...getSettings().deploy, images: { ...(getSettings().deploy.images ?? {}), [plan.flavor]: built.result.image_uri } },
    } as any);
    extra.push('--image-uri', built.result.image_uri);
    if (built.result.skipped) c.skip();
    else c.done();
    // (2) Weights are pre-staged to S3 in the same region (CodeBuild copies them in the cloud, not via this machine); SageMaker pulls them in parallel at startup.
    const st = step('stage');
    log(`Preparing model weight cache (${plan.weightsKey}): about 10–30 minutes the first time depending on model size, reused afterwards`);
    // Models from local YAML: the weight list is in variant.weights and is handed to stage_weights.py (built-in models have their list in the script).
    const specFile = variant.weights ? path.join(DATA_DIR, 'tmp', `weights-${plan.weightsKey}.json`) : null;
    if (specFile) {
      fs.mkdirSync(path.dirname(specFile), { recursive: true });
      const prefix = variant.weights!.prefix ?? MODULE_PREFIX[module];
      fs.writeFileSync(
        specFile,
        JSON.stringify({
          prefix,
          gatedHint: variant.weights!.gatedHint,
          sources: variant.weights!.sources,
        }),
      );
      log(`Weight list from local model config: ${variant.weights!.sources.map((x) => x.repo).join(', ')}`);
    }
    const staged = await runProc(
      py,
      [
        'infra/stage_weights.py',
        ...commonArgs(),
        '--bucket',
        s.aws.bucket,
        '--key',
        plan.weightsKey,
        ...(specFile ? ['--spec-file', specFile] : []),
      ],
      log,
      credEnv(),
    );
    await updateSettings({
      deploy: {
        ...getSettings().deploy,
        weights: { ...(getSettings().deploy.weights ?? {}), [plan.weightsKey]: staged.result.weights_s3_uri },
      },
    } as any);
    extra.push('--weights-s3-uri', staged.result.weights_s3_uri);
    if (staged.result.skipped) st.skip();
    else st.done();
    // (6) Keep-warm policy
    extra.push('--keep-warm', opts.keepWarm ?? 'none', '--timezone', opts.timezone ?? 'Asia/Shanghai');
    // Music: the entry script picks the public runtime (ACE-Step) or hands off to an extension by --runtime; versions in local config without --runtime get their runtime added.
    if (module === 'music' && !variant.deployArgs.includes('--runtime')) extra.push('--runtime', variant.runtime);
    extra.push(...variant.deployArgs);
    const d = step('deploy');
    log(`Deploying ${variant.title.en} → ${opts.instanceType} (usually 10–30 minutes; longer the first time for video)`);
    // Candidate instances: the chosen one first; on insufficient capacity / quota, fall back to the next fitting instance in the list (at most one price tier up, at most 2 switches).
    const chosen = fitInstances(variant).find((f) => f.instance.type === opts.instanceType)!.instance;
    // Fallbacks run inside one endpoint (SageMaker instance pools): on insufficient capacity at deploy time *and* on
    // every scale-out from zero, the endpoint provisions the next type instead of failing.
    const allowed = new Set(fallbackCandidates(variant, chosen.type).map((i) => i.type));
    const requested = (opts.fallbackInstanceTypes ?? defaultFallbacks(variant, chosen.type)).filter((t) => allowed.has(t));
    const fallbacks: string[] = [];
    for (const t of requested.slice(0, MAX_FALLBACK_INSTANCES)) {
      if ((await instanceQuota(t)) > 0) fallbacks.push(t);
      else log(`Skipping fallback ${t}: the account has no SageMaker endpoint quota for it`);
    }
    if (fallbacks.length) {
      extra.push('--fallback-instance-types', fallbacks.join(','));
      log(`Instance pools: ${[chosen.type, ...fallbacks].join(' → ')} (automatic fallback when an instance type has no capacity)`);
    }
    const candidates = [chosen.type];
    const argsFor = (instanceType: string) => [
      scriptFor(module, plan.flavor),
      ...commonArgs(),
      '--bucket',
      s.aws.bucket,
      '--role-arn',
      s.aws.roleArn,
      '--instance-type',
      instanceType,
      ...(s.notifications.successTopicArn ? ['--success-topic-arn', s.notifications.successTopicArn] : []),
      ...(s.notifications.errorTopicArn ? ['--error-topic-arn', s.notifications.errorTopicArn] : []),
      ...(opts.autoscaleToZero ? ['--autoscale-to-zero'] : []),
      ...extra,
    ];
    const cleanupFailed = async (msg: string) => {
      // The deploy script rolls back itself; clean up once more here as a fallback (old scripts or failed rollback).
      const failedName = msg.match(/endpoint ((?:kiloframe|muse)-[a-z0-9-]+) is Failed/)?.[1];
      if (!failedName) return;
      if (
        msg.includes(`rolled back endpoint ${failedName}`) ||
        _job.logs.some((l: string) => l.includes(`rolled back endpoint ${failedName}`))
      )
        return; // already rolled back by the script
      log(`Cleaning up the failed Endpoint ${failedName}…`);
      await runProc(py, ['cleanup.py', ...commonArgs(), '--endpoint-name', failedName, '--yes'], log, credEnv()).catch(() => {});
    };
    let result: any;
    let usedInstance = chosen.type;
    let roleRetried = false;
    for (let i = 0; i < candidates.length;) {
      usedInstance = candidates[i];
      _job.params = { ...(_job.params ?? {}), currentInstanceType: usedInstance, endpointName: undefined };
      log(`Using instance type ${usedInstance}${i > 0 ? ' (automatic fallback)' : ''}`);
      try {
        ({ result } = await runProc(py, argsFor(usedInstance), log, credEnv()));
        break;
      } catch (err) {
        const msg = (err as Error).message;
        await cleanupFailed(msg);
        if (!roleRetried && /provided role .* is invalid/i.test(msg)) {
          roleRetried = true; // a just-updated IAM policy may not have propagated yet: wait and retry once with the same instance
          log('Execution role permissions may not be effective yet (IAM propagation delay); retrying in 60 seconds…');
          await new Promise((r) => setTimeout(r, 60_000));
          continue;
        }
        if (/InsufficientInstanceCapacity|ResourceLimitExceeded|capacity/i.test(msg) && i + 1 < candidates.length) {
          log(`${usedInstance} has no capacity right now or is over quota; retrying with ${candidates[i + 1]}…`);
          i++;
          continue;
        }
        if (/InsufficientInstanceCapacity|ResourceLimitExceeded/i.test(msg)) {
          throw Object.assign(
            new Error(
              `All selected instance types (${[chosen.type, ...fallbacks].join(', ')}) currently have no capacity or are over quota`,
            ),
            {
              hint: 'Capacity shortages are usually temporary: retry later, select more fallback instance types in the deploy wizard, switch region, or request a SageMaker Endpoint quota for the instance type in Service Quotas.',
              cause: err,
            },
          );
        }
        throw err;
      }
    }
    opts = { ...opts, instanceType: usedInstance };
    d.done();
    const e = step('apply');
    const cur = getSettings();
    // Multiple Endpoints: replace the old Endpoint of the same profile (or add one); Endpoints of other profiles are untouched.
    const profile = opts.profile || defaultProfile(module);
    const list = moduleEndpoints(module, cur);
    const oldEntry = list.find((x) => x.profile === profile);
    const entry = {
      endpointName: result.endpoint_name,
      profile,
      variantId: variant.id,
      instanceType: opts.instanceType,
      createdAt: Date.now(),
      // The profile's capabilities plus extras provided by this model version's runtime (e.g. score planning).
      capabilities: deployCaps(profile, variant),
      prefix: result.s3_prefix,
      ...(fallbacks.length ? { instancePools: [usedInstance, ...fallbacks] } : {}),
    };
    const next = stampPrefix(oldEntry ? list.map((x) => (x === oldEntry ? entry : x)) : [...list, entry], cur.modules[module].prefix);
    await updateSettings({
      modules: {
        ...cur.modules,
        [module]: { ...endpointsPatch(module, next, cur), prefix: result.s3_prefix ?? cur.modules[module].prefix },
      },
    } as any);
    emit({ type: 'settings', data: {} });
    log(`Switched to cloud: ${result.endpoint_name} (${profile})`);
    // A redeploy creates a new Endpoint (timestamped name); after switching, clean up the old Endpoint of the same profile.
    const old = oldEntry?.endpointName;
    if (opts.replaceOld !== false && old && old !== result.endpoint_name && STUDIO_ENDPOINT_RE.test(old)) {
      const busyTasks = await repo.tasks.countActiveByModule(module);
      if (busyTasks > 0) {
        log(
          `Old Endpoint ${old} may still have ${busyTasks} running task(s); not deleting it now. You can delete it later in the AWS console`,
        );
      } else {
        log(`Deleting old Endpoint ${old}…`);
        await runProc(py, ['cleanup.py', ...commonArgs(), '--endpoint-name', old, '--yes'], log, credEnv()).then(
          () => log(`Deleted old Endpoint ${old}`),
          (err: Error) => log(`Failed to delete old Endpoint ${old} (the new Endpoint is unaffected): ${err.message}`),
        );
      }
    }
    e.done();
    return result;
  });
}

/** Delete a module's Endpoint (with its config, model and scaling policy) and switch back to demo mode. */
/**
 * Adopt an Endpoint that exists or is being created in the cloud: wait for InService (retrying on network loss) ->
 * optionally configure scale-to-zero when idle -> write settings.
 * Used when the local deploy script exited midway because Studio restarted or the network dropped.
 */
export function startAdopt(
  module: ModuleKind,
  opts: {
    endpointName: string;
    autoscaleToZero: boolean;
    variantId?: string;
    instanceType?: string;
    keepWarm?: KeepWarm;
    timezone?: string;
    profile?: string;
  },
) {
  if (moduleOfEndpoint(opts.endpointName) !== module)
    throw Object.assign(new Error('Only Endpoints created by Kiloframe can be adopted'), { statusCode: 400 });
  if (MODE === 'cloud') return adoptInCloud(module, opts);
  return startJob('adopt', module, ['python', 'deploy', 'apply'], { ...opts }, async (_job, step, log) => {
    const a = step('python');
    const py = await ensurePython(log);
    a.done();
    const b = step('deploy');
    log(`Adopting ${opts.endpointName}: waiting until ready${opts.autoscaleToZero ? ', then configuring scale-to-zero when idle' : ''}`);
    const { result } = await runProc(
      py,
      [
        'infra/adopt_endpoint.py',
        ...commonArgs(),
        '--endpoint-name',
        opts.endpointName,
        ...(opts.autoscaleToZero ? ['--autoscale-to-zero'] : []),
        '--keep-warm',
        opts.keepWarm ?? 'none',
        '--timezone',
        opts.timezone ?? 'Asia/Shanghai',
      ],
      log,
      credEnv(),
    );
    b.done();
    const c = step('apply');
    const cur = getSettings();
    const list = moduleEndpoints(module, cur).filter((x) => x.endpointName !== result.endpoint_name);
    const entry = {
      endpointName: result.endpoint_name,
      profile: opts.profile || defaultProfile(module),
      variantId: opts.variantId ?? cur.modules[module].variantId ?? '',
      instanceType: result.instance_type ?? opts.instanceType ?? '',
      createdAt: Date.now(),
      prefix: result.s3_prefix,
    };
    await updateSettings({
      modules: {
        ...cur.modules,
        [module]: {
          ...endpointsPatch(module, stampPrefix([...list, entry], cur.modules[module].prefix), cur),
          prefix: result.s3_prefix ?? cur.modules[module].prefix,
        },
      },
    } as any);
    emit({ type: 'settings', data: {} });
    log(`Switched to cloud: ${result.endpoint_name}`);
    c.done();
    return result;
  });
}

/**
 * Cloud adopt: no Python and no background job (an API Lambda instance may be frozen or gone once the request ends),
 * so it is done inside the request with read-only calls: the Endpoint must be InService (or Updating) and asynchronous;
 * its S3 prefix comes from the config's S3OutputPath (s3://<bucket>/<prefix>/...), which the stack's
 * sagemakerPrefixes must cover. Its scaling policy is left as it was set where it was deployed.
 */
/** Video runtimes in the video-plus image also upscale, lip-sync, speak, transcribe and separate (profile video-wan) */
const VIDEO_PLUS_EXTRAS: Capability[] = ['upscale', 'lipsync', 'tts', 'asr', 'separate'];
/**
 * Profile, capabilities and built-in model version of an Endpoint from its container, as the deploy scripts set it up
 * (sagemaker/video/deploy_video.py MUSE_VIDEO_MODEL / WAN_GGUF_QUANT, image IMAGE_DEFAULT_MODEL / IMAGE_QUANT, music
 * ACESTEP_DIT_MODEL / ACESTEP_LM_MODEL). A model from a local studio's own config (config/models.local.yaml, e.g. H3 or a
 * Wan Q4 build) has no built-in version here: its variantId stays empty and its capabilities follow the runtime.
 */
export function inferEndpoint(
  module: ModuleKind,
  image: string,
  env: Record<string, string>,
): { profile: string; variantId: string; capabilities: Capability[] } {
  const argsMatch = (args: string[], pairs: Record<string, string | undefined>) =>
    Object.entries(pairs).every(([flag, v]) => {
      const i = args.indexOf(flag);
      return v !== undefined && i >= 0 && args[i + 1]?.toLowerCase() === v.toLowerCase();
    });
  const variant = (pairs: Record<string, string | undefined>) =>
    MODEL_VARIANTS.find((v) => v.module === module && v.source !== 'local' && argsMatch(v.deployArgs, pairs))?.id ?? '';
  if (module === 'image')
    return {
      profile: 'image',
      variantId: variant({ '--default-model': env.IMAGE_DEFAULT_MODEL, '--quant': env.IMAGE_QUANT }),
      capabilities: capsOf('image'),
    };
  if (module === 'music')
    return {
      profile: 'music',
      variantId: variant({ '--dit-model': env.ACESTEP_DIT_MODEL, '--lm-model': env.ACESTEP_LM_MODEL }),
      capabilities: capsOf('music'),
    };
  const runner = (env.MUSE_VIDEO_MODEL ?? env.KILOFRAME_VIDEO_MODEL ?? '').toLowerCase();
  const repoName = image.split('/').pop()?.split(/[:@]/)[0] ?? '';
  if (runner === 'infinitetalk' || /avatar/.test(repoName))
    return { profile: 'video-avatar', variantId: variant({ '--runtime': 'avatar' }), capabilities: capsOf('video-avatar') };
  if (runner === 'wan22' || runner === '')
    return {
      profile: 'video-wan',
      variantId: variant({ '--video-model': 'wan22', '--gguf-quant': env.WAN_GGUF_QUANT ?? 'Q8_0' }),
      capabilities: capsOf('video-wan'),
    };
  // Another generator in the video image (an extension such as H3): generic video generation, plus the video-plus extras
  return {
    profile: `video-${runner}`,
    variantId: '',
    capabilities: ['generate', ...(/video-plus/.test(repoName) ? VIDEO_PLUS_EXTRAS : [])],
  };
}

async function adoptInCloud(
  module: ModuleKind,
  opts: { endpointName: string; variantId?: string; instanceType?: string; profile?: string },
) {
  const name = opts.endpointName;
  const d = await smClient().send(new DescribeEndpointCommand({ EndpointName: name }));
  if (d.EndpointStatus !== 'InService' && d.EndpointStatus !== 'Updating')
    throw Object.assign(new Error(`Endpoint ${name} is ${d.EndpointStatus}; adopt it once it is InService`), { statusCode: 409 });
  const c = await smClient().send(new DescribeEndpointConfigCommand({ EndpointConfigName: d.EndpointConfigName }));
  const out = c.AsyncInferenceConfig?.OutputConfig?.S3OutputPath ?? '';
  if (!out) throw Object.assign(new Error(`Endpoint ${name} is not an asynchronous Endpoint`), { statusCode: 400 });
  const prefix = out.replace(/^s3:\/\/[^/]+\/?/, '').split('/')[0] || undefined;
  // What the Endpoint runs (the container's image and the variables the deploy scripts set) decides its profile,
  // capabilities and model version; only those names are read, never other values of the environment (it may hold tokens)
  const modelName = c.ProductionVariants?.[0]?.ModelName;
  const model = modelName ? await smClient().send(new DescribeModelCommand({ ModelName: modelName })) : undefined;
  const container = model?.PrimaryContainer ?? model?.Containers?.[0];
  const guess = inferEndpoint(module, container?.Image ?? '', container?.Environment ?? {});
  const cur = getSettings();
  const list = moduleEndpoints(module, cur).filter((x) => x.endpointName !== name);
  const entry = {
    endpointName: name,
    profile: opts.profile || guess.profile,
    variantId: opts.variantId ?? guess.variantId,
    instanceType: variantInstanceType(c.ProductionVariants?.[0]) || opts.instanceType || '',
    createdAt: Date.now(),
    capabilities: opts.profile ? capsOf(opts.profile) : guess.capabilities,
    prefix,
  };
  await updateSettings({
    modules: {
      ...cur.modules,
      [module]: {
        ...endpointsPatch(module, stampPrefix([...list, entry], cur.modules[module].prefix), cur),
        prefix: prefix ?? cur.modules[module].prefix,
      },
    },
  } as any);
  emit({ type: 'settings', data: {} });
  const at = Date.now();
  const stamp = new Date(at).toLocaleTimeString('zh-CN', { hour12: false });
  const job: DeployJob = {
    id: randomUUID(),
    kind: 'adopt',
    module,
    status: 'succeeded',
    steps: [
      { key: 'deploy', status: 'done' },
      { key: 'apply', status: 'done' },
    ],
    logs: [
      `${stamp}  ${name}: ${d.EndpointStatus}, ${entry.instanceType || 'instance type unknown'}, prefix ${prefix ?? '(module default)'}`,
      `${stamp}  Switched to cloud: ${name} (its scaling policy is kept as configured where it was deployed)`,
    ],
    result: { endpoint_name: name, s3_prefix: prefix, instance_type: entry.instanceType },
    startedAt: at,
    finishedAt: at,
    params: { ...opts },
  };
  jobs.set(job.id, job);
  push(job, true);
  return job;
}

/** On startup: adopt and finish deploys that were interrupted by a restart and already have an Endpoint name. */
export function resumeInterruptedDeploys() {
  for (const j of jobs.values()) {
    const name = j.params?.endpointName as string | undefined;
    if (!j.interrupted || j.kind !== 'deploy' || !j.module || !name || (j.params as any)?.resumed) continue;
    j.params = { ...j.params, resumed: true };
    try {
      startAdopt(j.module, {
        endpointName: name,
        autoscaleToZero: (j.params as any).autoscaleToZero !== false,
        variantId: (j.params as any).variantId,
        keepWarm: (j.params as any).keepWarm,
        instanceType: (j.params as any).instanceType,
        profile: (j.params as any).profile,
      });
      console.log(`[deploy] resuming interrupted deploy of ${name}`);
    } catch (e) {
      console.warn('[deploy] resume failed', (e as Error).message);
    }
  }
  saveJobs();
}

export function startDelete(module: ModuleKind, endpointName?: string) {
  localOnly();
  const name = endpointName || getSettings().modules[module].endpointName;
  if (endpointName && !moduleEndpoints(module).some((e) => e.endpointName === endpointName))
    throw Object.assign(new Error('This Endpoint does not belong to this module'), { statusCode: 400 });
  if (!name) throw Object.assign(new Error('This module has no Endpoint configured yet'), { statusCode: 400 });
  return startJob('delete', module, ['python', 'delete', 'apply'], { endpointName: name }, async (_job, step, log) => {
    const a = step('python');
    const py = await ensurePython(log);
    a.done();
    const b = step('delete');
    const { result } = await runProc(py, ['cleanup.py', ...commonArgs(), '--endpoint-name', name, '--yes'], log, credEnv());
    b.done();
    const c = step('apply');
    const cur = getSettings();
    // Remove only this Endpoint; once all are gone the module switches back to demo mode.
    const rest = moduleEndpoints(module, cur).filter((x) => x.endpointName !== name);
    await updateSettings({ modules: { ...cur.modules, [module]: endpointsPatch(module, rest, cur) } } as any);
    emit({ type: 'settings', data: {} });
    c.done();
    return result;
  });
}

/** Live status of each module's Endpoints (read-only DescribeEndpoint). */
export async function endpointStatus() {
  const s = getSettings();
  const out: Record<string, unknown> = {};
  await Promise.all(
    (Object.keys(s.modules) as ModuleKind[]).map(async (m) => {
      const name = s.modules[m].endpointName;
      if (!name) {
        // Not connected yet: find this module's most recent non-failed Studio Endpoint (e.g. left over by an interrupted deploy; includes the pre-rename muse-* prefix).
        try {
          const prefixes = MODULE_PREFIXES[m];
          const found = (
            await Promise.all(
              ['kiloframe', 'muse'].flatMap((p) =>
                prefixes.map((prefix) =>
                  smClient().send(
                    new ListEndpointsCommand({
                      NameContains: `${p}-${prefix}-`,
                      SortBy: 'CreationTime',
                      SortOrder: 'Descending',
                      MaxResults: 10,
                    }),
                  ),
                ),
              ),
            )
          )
            .flatMap((r) => r.Endpoints ?? [])
            .sort((a, b) => (b.CreationTime?.getTime() ?? 0) - (a.CreationTime?.getTime() ?? 0));
          const ep = found.find((e) => e.EndpointStatus !== 'Failed' && e.EndpointStatus !== 'Deleting');
          out[m] = ep ? { state: 'found', name: ep.EndpointName, status: ep.EndpointStatus } : { state: 'none' };
        } catch {
          out[m] = { state: 'none' };
        }
        return;
      }
      try {
        const d = await smClient().send(new DescribeEndpointCommand({ EndpointName: name }));
        out[m] = {
          state: 'ok',
          name,
          status: d.EndpointStatus,
          instances: d.ProductionVariants?.[0]?.CurrentInstanceCount ?? 0,
          instanceType: undefined,
          failureReason: d.FailureReason,
        };
      } catch (e) {
        out[m] = { state: 'error', name, error: (e as Error).message };
      }
    }),
  );
  // Multiple Endpoints: attach the status of all Endpoints per module (the primary Endpoint's status stays at the top level for the old UI).
  await Promise.all(
    (Object.keys(s.modules) as ModuleKind[]).map(async (m) => {
      const list = moduleEndpoints(m, s);
      const endpoints = await Promise.all(
        list.map(async (e) => {
          try {
            const d = await smClient().send(new DescribeEndpointCommand({ EndpointName: e.endpointName }));
            return { ...e, status: d.EndpointStatus, instances: d.ProductionVariants?.[0]?.CurrentInstanceCount ?? 0 };
          } catch (err) {
            return { ...e, status: 'error', error: (err as Error).message };
          }
        }),
      );
      out[m] = {
        ...((out[m] as object) ?? {}),
        endpoints,
        maxParallel: s.modules[m].maxParallel ?? 1,
        scaleDownAfterMin: s.modules[m].scaleDownAfterMin ?? 1,
      };
    }),
  );
  // Cloud: every Kiloframe Endpoint of a module that is not connected yet can be adopted (models are deployed from a
  // local studio, often several per module), not only the newest one while the module has none
  if (MODE === 'cloud')
    await Promise.all(
      (Object.keys(s.modules) as ModuleKind[]).map(async (m) => {
        const known = new Set(moduleEndpoints(m, s).map((e) => e.endpointName));
        try {
          // kiloframe-* only: the older muse-* Endpoints belong to another studio (other role, bucket and topics)
          const found = (
            await Promise.all(
              MODULE_PREFIXES[m].map((prefix) =>
                smClient().send(new ListEndpointsCommand({ NameContains: `kiloframe-${prefix}-`, MaxResults: 100 })),
              ),
            )
          ).flatMap((r) => r.Endpoints ?? []);
          const seen = new Set<string>();
          const candidates = found
            .filter((e) => {
              const n = e.EndpointName ?? '';
              if (seen.has(n) || known.has(n) || moduleOfEndpoint(n) !== m) return false;
              seen.add(n);
              return e.EndpointStatus === 'InService' || e.EndpointStatus === 'Updating';
            })
            .sort((a, b) => (b.CreationTime?.getTime() ?? 0) - (a.CreationTime?.getTime() ?? 0))
            .map((e) => ({ name: e.EndpointName!, status: e.EndpointStatus! }));
          out[m] = { ...(out[m] as object), candidates };
        } catch {
          out[m] = { ...(out[m] as object), candidates: [] };
        }
      }),
    );
  return out;
}

/** The module's in-progress deploy (for hints on the module page; only non-sensitive progress info). */
export function moduleDeploying(m: ModuleKind) {
  const j = [...jobs.values()].find((x) => x.status === 'running' && x.module === m && (x.kind === 'deploy' || x.kind === 'adopt'));
  if (!j) return undefined;
  const idx = j.steps.findIndex((st) => st.status === 'running');
  return {
    kind: j.kind,
    startedAt: j.startedAt,
    step: idx >= 0 ? j.steps[idx].key : undefined,
    stepIndex: idx >= 0 ? idx + 1 : undefined,
    totalSteps: j.steps.length,
    variantId: j.params?.variantId as string | undefined,
    instanceType: (j.params?.currentInstanceType ?? j.params?.instanceType) as string | undefined,
  };
}

/** Instance count of a module's Endpoint (read-only, 20 s cache): for the "scaled to 0 / cold starting" hint on the module page. */
const capCache = new Map<ModuleKind, { at: number; v: Record<string, unknown> }>();
export async function endpointCapacity(m: ModuleKind) {
  const mod = getSettings().modules[m];
  if (mod.provider !== 'sagemaker' || !mod.endpointName) return { provider: mod.provider };
  const hit = capCache.get(m);
  if (hit && Date.now() - hit.at < 20_000 && hit.v.name === mod.endpointName) return hit.v;
  try {
    const d = await smClient().send(new DescribeEndpointCommand({ EndpointName: mod.endpointName }));
    const pv = d.ProductionVariants?.[0];
    const v = {
      provider: mod.provider,
      name: mod.endpointName,
      status: d.EndpointStatus,
      current: pv?.CurrentInstanceCount ?? 0,
      desired: pv?.DesiredInstanceCount ?? 0,
    };
    capCache.set(m, { at: Date.now(), v });
    return v;
  } catch (e) {
    return { provider: mod.provider, name: mod.endpointName, error: (e as Error).message };
  }
}

// ---------------- S3 model weight cache management ----------------
export interface CacheItem {
  key: string;
  module?: string;
  s3_uri?: string;
  complete?: boolean;
  bytes?: number;
  created?: string;
  repos?: string[];
}

/** All cacheable weight keys in the catalog (derived from versions), with the versions using each key. */
export function cacheCatalog() {
  const map = new Map<string, { key: string; module: ModuleKind; variants: string[]; titles: string[] }>();
  for (const v of MODEL_VARIANTS) {
    const { weightsKey } = deployPlan(v);
    const e = map.get(weightsKey) ?? { key: weightsKey, module: v.module, variants: [], titles: [] };
    e.variants.push(v.id);
    e.titles.push(v.title.zh);
    map.set(weightsKey, e);
  }
  return [...map.values()];
}

/** Which configured Endpoints use a given weight key. */
export function cacheUsage(): Record<string, { module: ModuleKind; endpointName: string }[]> {
  const s = getSettings();
  const out: Record<string, { module: ModuleKind; endpointName: string }[]> = {};
  for (const m of Object.keys(s.modules) as ModuleKind[]) {
    if (s.modules[m].provider !== 'sagemaker') continue;
    // Multiple Endpoints: weights used by any Endpoint count as "in use".
    for (const e of moduleEndpoints(m, s)) {
      const v = MODEL_VARIANTS.find((x) => x.id === e.variantId);
      if (v) (out[deployPlan(v).weightsKey] ??= []).push({ module: m, endpointName: e.endpointName });
    }
  }
  return out;
}

let cacheList: { at: number; items: CacheItem[] } | null = null;
export async function listCache(force = false): Promise<CacheItem[]> {
  if (!force && cacheList && Date.now() - cacheList.at < 30_000) return cacheList.items;
  const s = getSettings();
  if (!s.aws.bucket) return [];
  const py = await ensurePython(() => {});
  const { result } = await runProc(
    py,
    ['infra/stage_weights.py', ...commonArgs(), '--bucket', s.aws.bucket, '--list'],
    () => {},
    credEnv(),
  );
  cacheList = { at: Date.now(), items: result.items ?? [] };
  return cacheList.items;
}

/** Stage / re-sync a weight key (a catalog key or a custom Hugging Face repo). */
export function startStage(key: string, custom?: { repo: string; module: ModuleKind }) {
  localOnly();
  const s = getSettings();
  if (!s.aws.bucket) throw Object.assign(new Error('Please complete "Prepare base resources" first'), { statusCode: 400 });
  const known = cacheCatalog().find((c) => c.key === key);
  if (!known && !custom) throw Object.assign(new Error('Unknown model cache key'), { statusCode: 400 });
  if (custom && !/^[\w.-]+\/[\w.-]+$/.test(custom.repo))
    throw Object.assign(new Error('Hugging Face repo ID must be in the form org/name'), { statusCode: 400 });
  const module = known?.module ?? custom!.module;
  return startJob('stage', module, ['python', 'stage'], { key, repo: custom?.repo }, async (_job, step, log) => {
    const a = step('python');
    const py = await ensurePython(log);
    a.done();
    const b = step('stage');
    const args = [
      'infra/stage_weights.py',
      ...commonArgs(),
      '--bucket',
      s.aws.bucket,
      '--key',
      key,
      ...(custom ? ['--repo', custom.repo, '--module', custom.module] : []),
    ];
    const { result } = await runProc(py, args, log, credEnv());
    cacheList = null;
    await updateSettings({
      deploy: { ...getSettings().deploy, weights: { ...(getSettings().deploy.weights ?? {}), [key]: result.weights_s3_uri } },
    } as any);
    if (result.skipped) b.skip();
    else b.done();
    return result;
  });
}

/** Delete a weight cache (refused while a deployed Endpoint uses it). */
export function startPurge(key: string) {
  localOnly();
  const used = cacheUsage()[key];
  if (used?.length)
    throw Object.assign(new Error(`This model is in use by ${used.map((u) => u.endpointName).join(', ')}; delete those Endpoints first`), {
      statusCode: 409,
    });
  const s = getSettings();
  return startJob('purge', undefined, ['python', 'delete'], { key }, async (_job, step, log) => {
    const a = step('python');
    const py = await ensurePython(log);
    a.done();
    const b = step('delete');
    const { result } = await runProc(
      py,
      ['infra/stage_weights.py', ...commonArgs(), '--bucket', s.aws.bucket, '--delete', '--key', key, '--yes'],
      log,
      credEnv(),
    );
    cacheList = null;
    const w = { ...(getSettings().deploy.weights ?? {}) };
    delete w[key];
    await updateSettings({ deploy: { ...getSettings().deploy, weights: w } } as any);
    b.done();
    return result;
  });
}
