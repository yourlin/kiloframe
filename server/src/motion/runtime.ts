// Local renderer runtime for code-generated animation: the npm project in server/motion-runtime is copied to
// data/motion-runtime and installed there on first use (npm ci from the shipped lockfile, install scripts off), plus a
// pinned chrome-headless-shell unless KILOFRAME_MOTION_BROWSER / MOTION_REAL_BROWSER points at a browser.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { DATA_DIR, ROOT_DIR, envVar } from '../config.ts';

export const RUNTIME_SRC = path.join(ROOT_DIR, 'server', 'motion-runtime');
export const RUNTIME_DIR = path.join(DATA_DIR, 'motion-runtime');
const FILES = ['package.json', 'package-lock.json', 'guard.mjs', 'chrome-wrapper.sh', 'scan.mjs', 'worker.mjs', 'setup.mjs'];

/**
 * WebGL backend for scenes that need it (3D assets, <Model3D>, @remotion/three). macOS / Windows: ANGLE on the GPU
 * (Metal / D3D). Linux with a GPU device (/dev/nvidia0 or a DRM render node): ANGLE over EGL. No GPU (e.g. a plain EC2
 * instance): SwiftShader, software WebGL on the CPU (works, several times slower). Override with
 * KILOFRAME_MOTION_GL=angle|angle-egl|swangle|vulkan|egl|swiftshader.
 */
const GL_BACKENDS = ['angle', 'angle-egl', 'swangle', 'vulkan', 'egl', 'swiftshader'] as const;
export type GlBackend = (typeof GL_BACKENDS)[number];
let glCache: GlBackend | null = null;
export function webglBackend(): GlBackend {
  const o = envVar('MOTION_GL');
  if (o && (GL_BACKENDS as readonly string[]).includes(o)) return o as GlBackend;
  if (glCache) return glCache;
  if (process.platform !== 'linux') return (glCache = 'angle');
  let dri: string[] = [];
  try {
    dri = fs.readdirSync('/dev/dri').filter((f) => f.startsWith('renderD'));
  } catch {
    /* no DRM devices */
  }
  return (glCache = fs.existsSync('/dev/nvidia0') || dri.length ? 'angle-egl' : 'swangle');
}

/**
 * Remotion's webpack cache (node_modules/.cache/webpack) grows with every new scene project and is never trimmed
 * (it reached 18 GB). Rendered scenes are cached by content anyway, so when it passes the cap it is simply dropped and
 * rebuilt on the next bundle. Checked at startup and every 20 renders.
 */
const BUNDLE_CACHE = path.join(RUNTIME_DIR, 'node_modules', '.cache', 'webpack');
const BUNDLE_CACHE_CAP = 2 * 1024 ** 3;
function dirBytes(dir: string): number {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) n += dirBytes(p);
    else if (e.isFile()) n += fs.statSync(p).size;
  }
  return n;
}
let renders = 0;
export function pruneBundleCache(force = false) {
  if (!force && ++renders % 20 !== 0) return;
  try {
    if (!fs.existsSync(BUNDLE_CACHE)) return;
    const bytes = dirBytes(BUNDLE_CACHE);
    if (bytes <= BUNDLE_CACHE_CAP) return;
    fs.rmSync(BUNDLE_CACHE, { recursive: true, force: true });
    console.log(`[motion] dropped the Remotion bundle cache (${(bytes / 1024 ** 3).toFixed(1)} GB > 2 GB)`);
  } catch {
    /* a render may be writing it; try again later */
  }
}

export const sha256 = (data: string | Buffer) => crypto.createHash('sha256').update(data).digest('hex');
/** Changes whenever the renderer code or its locked dependencies change: part of every cache key */
export const runtimeVersion = () => sha256(FILES.map((f) => fs.readFileSync(path.join(RUNTIME_SRC, f))).join('\0')).slice(0, 16);

export function runProc(
  cmd: string,
  args: string[],
  opts: { cwd: string; env?: NodeJS.ProcessEnv; log?: (l: string) => void },
): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const tail: string[] = [];
    readline.createInterface({ input: p.stdout }).on('line', (l) => (out += l + '\n'));
    readline.createInterface({ input: p.stderr }).on('line', (l) => {
      tail.push(l);
      if (tail.length > 40) tail.shift();
      if (l.trim()) opts.log?.(l);
    });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} ${args[0]} exited ${code}: ${tail.join('\n')}`))));
  });
}

let ready: Promise<{ browser: string }> | null = null;
/** Install (once) and return the browser binary the wrapper should exec */
export function ensureRuntime(log: (l: string) => void) {
  ready ??= install(log).catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

async function install(log: (l: string) => void) {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  for (const f of FILES) {
    const src = path.join(RUNTIME_SRC, f);
    const dst = path.join(RUNTIME_DIR, f);
    const data = fs.readFileSync(src);
    if (!fs.existsSync(dst) || !fs.readFileSync(dst).equals(data)) fs.writeFileSync(dst, data);
  }
  fs.chmodSync(path.join(RUNTIME_DIR, 'chrome-wrapper.sh'), 0o755);
  const stamp = path.join(RUNTIME_DIR, '.installed');
  const lock = sha256(fs.readFileSync(path.join(RUNTIME_DIR, 'package-lock.json')));
  const installed = fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === lock;
  if (!installed || !fs.existsSync(path.join(RUNTIME_DIR, 'node_modules', 'remotion'))) {
    log('Installing the animation renderer (npm ci, first time only)…');
    // Install scripts stay off: the platform binaries (esbuild, Remotion compositor) come as optional dependencies
    await runProc('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: RUNTIME_DIR, log });
    fs.writeFileSync(stamp, lock);
  }
  let browser = envVar('MOTION_BROWSER') ?? process.env.MOTION_REAL_BROWSER;
  if (!browser) {
    if (!fs.existsSync(path.join(RUNTIME_DIR, '.browsers'))) log('Downloading chrome-headless-shell (first time only)…');
    browser = (await runProc(process.execPath, ['setup.mjs'], { cwd: RUNTIME_DIR, log })).trim().split('\n').pop()!;
  }
  if (!fs.existsSync(browser)) throw new Error(`Render browser not found: ${browser}`);
  return { browser };
}
