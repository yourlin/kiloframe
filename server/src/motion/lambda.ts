// Render Lambda (and Fargate task) for code-generated animation: one scene per invocation.
//
//   S3 render/in/<hash>.json.gz (the scene project the studio prepared: scene code, style kit, fonts, 3D assets,
//   the worker's job) -> static scan -> worker.mjs (the same renderer the studio runs locally) -> S3 render/cache/<hash>…
//
// It runs in the render image (render/Dockerfile) with Node's type stripping, so this file only imports node builtins
// and the S3 client, and only uses erasable TypeScript. The studio side is runner-cloud.ts.
//
// Isolation. Locally the browser runs with Chrome's own sandbox on (chrome-wrapper.sh drops --no-sandbox). Lambda
// (and Fargate) has no user namespaces, so that sandbox cannot start and the browser runs with --no-sandbox (see
// NO_SANDBOX_FLAGS). Isolation then comes from:
//   - the network: the function runs in an isolated subnet with no NAT route, and the browser still goes through the
//     wrapper's guard proxy (loopback to the renderer's own server only);
//   - the execution role: it can only read and write the render/ prefix of the render bucket;
//   - the static scan of the scene code: the studio runs it before it uploads a project, this handler runs it again
//     before it starts the worker, and the worker runs it a third time. None of them can be switched off by the input.
// The worker gets no AWS credentials in its environment.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export type ScanFinding = { file: string; line: number; rule: string };
export type ScanFn = (root: string, opts: { skip: string[]; skipPaths: string[] }) => ScanFinding[];

/** Renders a project the studio prepared (the worker job says video or Remotion stills) */
export interface RenderSceneEvent {
  kind: 'render';
  bucket: string;
  /** render/in/<hash>.json.gz */
  input: string;
  /** Video: the MP4 key. Stills: the key prefix (ends with /) the still-<frame>.png files go under */
  output: string;
  /** Worker time limit */
  timeoutMs: number;
  /** Fargate only: where the task writes its RenderResult as JSON */
  result?: string;
}
/** Grabs frames of an already rendered video (HTML scene stills) */
export interface GrabFramesEvent {
  kind: 'frames';
  bucket: string;
  video: string;
  frames: number[];
  fps: number;
  /** Scene length in seconds (a frame in its last 0.05 s is read from the end of the file) */
  seconds: number;
  output: string;
  result?: string;
}
export type RenderEvent = RenderSceneEvent | GrabFramesEvent;
export type RenderResult =
  | { ok: true; seconds: number; keys: string[] }
  | { ok: false; error: 'scan'; findings: ScanFinding[] }
  | { ok: false; error: 'render'; message: string };

// ---- project bundle (shared with runner-cloud.ts) ----
interface Bundle {
  v: 1;
  /** The worker's job.json without the machine-specific paths (project, out) */
  job: Record<string, unknown>;
  files: { name: string; data: string }[];
}
/** Directories of a prepared project that never travel: build output and installed modules (anywhere), and at the
 *  top the worker's own files (job.json, out.mp4, stills/) */
const NOT_PACKED = new Set(['node_modules', '.bundle']);
const NOT_PACKED_TOP = new Set(['job.json', 'out.mp4', 'stills']);

/** A relative path that stays inside its directory */
export function safeRelPath(name: string) {
  if (!name || name.length > 300 || name.includes('\\') || name.includes('\0') || name.startsWith('/')) return false;
  return name.split('/').every((s) => s !== '' && s !== '.' && s !== '..');
}

/** gzip JSON of a prepared project directory and its worker job (job.json and out.mp4 are left out) */
export function packProject(dir: string, job: Record<string, unknown>): Buffer {
  const files: Bundle['files'] = [];
  const walk = (d: string, rel: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (NOT_PACKED.has(e.name) || (!rel && NOT_PACKED_TOP.has(e.name))) continue;
      if (e.isDirectory()) walk(path.join(d, e.name), r);
      else if (e.isFile()) {
        files.push({ name: r, data: fs.readFileSync(path.join(d, e.name)).toString('base64') });
      }
    }
  };
  walk(dir, '');
  const { project: _p, out: _o, ...rest } = job;
  const bundle: Bundle = { v: 1, job: rest, files };
  return zlib.gzipSync(JSON.stringify(bundle));
}

/** Writes the bundle's files under `dir` and returns its job */
export function unpackProject(data: Buffer, dir: string): Record<string, unknown> {
  const b = JSON.parse(zlib.gunzipSync(data).toString('utf8')) as Bundle;
  if (b?.v !== 1 || !Array.isArray(b.files) || typeof b.job !== 'object' || !b.job) throw new Error('Not a render project bundle');
  for (const f of b.files) {
    if (typeof f?.name !== 'string' || !safeRelPath(f.name) || typeof f.data !== 'string')
      throw new Error(`Invalid file in bundle: ${String(f?.name)}`);
    const p = path.join(dir, ...f.name.split('/'));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, Buffer.from(f.data, 'base64'), { flag: 'wx' });
  }
  return b.job;
}

/** Scan options for a worker job: the same ones worker.mjs uses */
export function scanOptions(job: Record<string, unknown>) {
  const trusted = Array.isArray(job.trustedPaths) ? (job.trustedPaths as unknown[]).map(String) : [];
  return { skip: ['node_modules', '.bundle'], skipPaths: [...(job.trustedKit ? ['src/kit'] : []), 'public', ...trusted] };
}
/** Only the paths the studio itself generates may skip the scan, whatever the input says */
const TRUSTED_PATHS = new Set(['src/slate']);

// ---- handler ----
type Sender = { send(command: any, options?: any): Promise<any> };
export interface HandlerDeps {
  s3: Sender;
  /** Runs worker.mjs on a job file and resolves with its final JSON line ({ ok, … } or { error, … }) */
  runWorker(jobFile: string, timeoutMs: number): Promise<Record<string, unknown>>;
  scan: ScanFn;
  /** ffmpeg: one frame of `video` at `at` seconds (or the last frame when `last`) into `png` */
  grabFrame(video: string, at: number, last: boolean, png: string): Promise<void>;
  /** Scratch directory (Lambda: /tmp) */
  workDir: string;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** server/motion-runtime: the same relative place in the repository and in the render image */
export const RUNTIME_DIR = process.env.MOTION_RUNTIME_DIR ?? path.resolve(HERE, '../../motion-runtime');

/**
 * Chrome flags the render browser gets here and nowhere else. --no-sandbox: Lambda / Fargate have no user namespaces,
 * so Chrome's sandbox cannot start (isolation: see the top of this file). --no-zygote goes with it;
 * --disable-dev-shm-usage because /dev/shm is tiny in Lambda.
 */
export const NO_SANDBOX_FLAGS = ['--no-sandbox', '--no-zygote', '--disable-dev-shm-usage'];
/**
 * chrome-wrapper.sh drops --no-sandbox from its arguments, so the flags go in one level below it: MOTION_REAL_BROWSER
 * (what the wrapper execs) points at this small script, which execs the real browser (CHROME_BIN) with them.
 */
export function noSandboxBrowser(dir: string, chrome: string) {
  const file = path.join(dir, 'chrome-no-sandbox.sh');
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  const text = `#!/bin/sh\nexec ${q(chrome)} ${NO_SANDBOX_FLAGS.join(' ')} "$@"\n`;
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text, { mode: 0o755 });
  return file;
}

/** The worker's environment: no AWS credentials or metadata endpoints, HOME in the scratch directory */
export function workerEnv(env: NodeJS.ProcessEnv, extra: Record<string, string>): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) if (!/^(AWS_|ECS_CONTAINER_METADATA)/.test(k)) out[k] = v;
  return { ...out, NODE_OPTIONS: '', ...extra };
}

/** An object key (or, with a trailing /, a key prefix) inside render/ */
const isKey = (k: unknown): k is string =>
  typeof k === 'string' && k.startsWith('render/') && safeRelPath(k.endsWith('/') ? k.slice(0, -1) : k);

async function getObject(s3: Sender, bucket: string, key: string): Promise<Buffer> {
  const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return Buffer.from(await r.Body.transformToByteArray());
}
const put = (s3: Sender, bucket: string, key: string, body: Buffer, contentType: string) =>
  s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));

export async function handleRender(event: RenderEvent, deps: HandlerDeps): Promise<RenderResult> {
  const keys = event.kind === 'render' ? [event.input, event.output] : [event.video, event.output];
  if (!event.bucket || !keys.every(isKey) || (event.result !== undefined && !isKey(event.result)))
    throw new Error('Render event keys must sit under render/');
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const base = path.join(deps.workDir, 'work');
  fs.mkdirSync(base, { recursive: true });
  const project = path.join(base, id);
  const jobFile = path.join(base, `${id}.job.json`);
  const out = path.join(base, `${id}.out`);
  try {
    if (event.kind === 'frames') return await grabFrames(event, deps, out);
    // Remotion resolves the scene's imports from the runtime's node_modules: projects sit under a link to it
    const modules = path.join(base, 'node_modules');
    try {
      fs.symlinkSync(path.join(RUNTIME_DIR, 'node_modules'), modules);
    } catch (e: any) {
      if (e?.code !== 'EEXIST') throw e;
    }
    fs.mkdirSync(project);
    const job = unpackProject(await getObject(deps.s3, event.bucket, event.input), project);
    job.trustedPaths = (Array.isArray(job.trustedPaths) ? job.trustedPaths : []).filter((p) => TRUSTED_PATHS.has(String(p)));
    const findings = deps.scan(project, scanOptions(job));
    if (findings.length) return { ok: false, error: 'scan', findings };
    const stills = Array.isArray(job.stills) ? (job.stills as number[]) : null;
    if (stills) fs.mkdirSync(out);
    // No GPU here: software WebGL for 3D; browser tabs from this machine's CPUs
    const tabs = Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2)));
    const workerJob = { ...job, project, out, concurrency: job.gl ? 1 : tabs, ...(job.gl ? { gl: 'swangle' } : {}) };
    fs.writeFileSync(jobFile, JSON.stringify(workerJob));
    const r = await deps.runWorker(jobFile, event.timeoutMs);
    if (r.error === 'scan') return { ok: false, error: 'scan', findings: (r.findings as ScanFinding[]) ?? [] };
    if (!r.ok) return { ok: false, error: 'render', message: String(r.message ?? 'render failed').slice(0, 3000) };
    const seconds = typeof r.seconds === 'number' ? r.seconds : 0;
    if (!stills) {
      if (!fs.existsSync(out)) return { ok: false, error: 'render', message: 'The renderer produced no file' };
      await put(deps.s3, event.bucket, event.output, fs.readFileSync(out), 'video/mp4');
      return { ok: true, seconds, keys: [event.output] };
    }
    const written: string[] = [];
    for (const f of stills) {
      const png = path.join(out, `still-${f}.png`);
      if (!fs.existsSync(png)) return { ok: false, error: 'render', message: `The renderer produced no still for frame ${f}` };
      const key = `${event.output}still-${f}.png`;
      await put(deps.s3, event.bucket, key, fs.readFileSync(png), 'image/png');
      written.push(key);
    }
    return { ok: true, seconds, keys: written };
  } catch (e) {
    return { ok: false, error: 'render', message: String((e as Error)?.message ?? e).slice(0, 3000) };
  } finally {
    for (const p of [project, jobFile, out]) fs.rmSync(p, { recursive: true, force: true });
  }
}

async function grabFrames(event: GrabFramesEvent, deps: HandlerDeps, out: string): Promise<RenderResult> {
  fs.mkdirSync(out);
  const video = path.join(out, 'scene.mp4');
  fs.writeFileSync(video, await getObject(deps.s3, event.bucket, event.video));
  const written: string[] = [];
  for (const f of event.frames) {
    const at = f / event.fps;
    const png = path.join(out, `still-${f}.png`);
    await deps.grabFrame(video, at, at >= event.seconds - 0.05, png);
    const key = `${event.output}still-${f}.png`;
    await put(deps.s3, event.bucket, key, fs.readFileSync(png), 'image/png');
    written.push(key);
  }
  return { ok: true, seconds: 0, keys: written };
}

// ---- real dependencies (render image) ----
function spawnWorker(jobFile: string, timeoutMs: number): Promise<Record<string, unknown>> {
  const chrome = process.env.CHROME_BIN;
  if (!chrome) return Promise.reject(new Error('CHROME_BIN is not set'));
  const scratch = process.env.RENDER_WORK_DIR ?? os.tmpdir();
  const browser = noSandboxBrowser(scratch, chrome);
  return new Promise((resolve, reject) => {
    // Own process group, so the timeout takes down the browsers too
    const p = spawn(process.execPath, [path.join(RUNTIME_DIR, 'worker.mjs'), jobFile], {
      cwd: RUNTIME_DIR,
      env: workerEnv(process.env, { MOTION_REAL_BROWSER: browser, HOME: scratch }),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    let final: Record<string, unknown> | null = null;
    const tail: string[] = [];
    let timedOut = false;
    const killGroup = () => {
      try {
        process.kill(-p.pid!, 'SIGKILL');
      } catch {
        /* already gone */
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup();
    }, timeoutMs);
    readline.createInterface({ input: p.stdout }).on('line', (l) => {
      try {
        const o = JSON.parse(l);
        if (typeof o.progress !== 'number') final = o;
      } catch {
        /* not a JSON line */
      }
    });
    readline.createInterface({ input: p.stderr }).on('line', (l) => {
      tail.push(l);
      if (tail.length > 30) tail.shift();
    });
    p.on('error', reject);
    p.on('close', (code) => {
      clearTimeout(timer);
      killGroup();
      if (timedOut) return resolve({ error: 'render', message: `Render timed out after ${Math.round(timeoutMs / 1000)}s` });
      resolve(final ?? { error: 'render', message: tail.join('\n') || `worker exited ${code}` });
    });
  });
}

function ffmpegFrame(video: string, at: number, last: boolean, png: string): Promise<void> {
  const args = last
    ? ['-sseof', '-1', '-i', video, '-update', '1', '-frames:v', '9999', png]
    : ['-ss', at.toFixed(3), '-i', video, '-frames:v', '1', png];
  return new Promise((resolve, reject) => {
    const p = spawn(process.env.FFMPEG_BIN ?? 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => p.kill('SIGKILL'), 120_000);
    p.on('error', reject);
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(png)) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${err.slice(-1000)}`));
    });
  });
}

let defaults: Promise<HandlerDeps> | null = null;
function defaultDeps(): Promise<HandlerDeps> {
  defaults ??= (async () => {
    const { scan } = await import(path.join(RUNTIME_DIR, 'scan.mjs'));
    return {
      s3: new S3Client({}),
      runWorker: spawnWorker,
      scan,
      grabFrame: ffmpegFrame,
      workDir: process.env.RENDER_WORK_DIR ?? os.tmpdir(),
    };
  })();
  return defaults;
}

/** Lambda entry (render/index.mjs re-exports it) */
export async function handler(event: RenderEvent): Promise<RenderResult> {
  return handleRender(event, await defaultDeps());
}

/** Fargate entry (render/fargate.mjs): the event comes in RENDER_EVENT, the result goes to S3 at event.result */
export async function runTask(env: NodeJS.ProcessEnv = process.env, deps?: HandlerDeps): Promise<RenderResult> {
  const event = JSON.parse(env.RENDER_EVENT ?? 'null') as RenderEvent | null;
  if (!event || !isKey(event.result)) throw new Error('RENDER_EVENT with a render/ result key is required');
  const d = deps ?? (await defaultDeps());
  const r = await handleRender(event, d);
  await put(d.s3, event.bucket, event.result, Buffer.from(JSON.stringify(r)), 'application/json');
  return r;
}
