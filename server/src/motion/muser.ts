// muser (github.com/claw-works/muser, MIT / Apache-2.0): the music-arrangement engine behind music.procedural.
// The binary is never in the source tree: a pinned release (server/motion-muser/manifest.json, sha256-checked) is
// downloaded to data/muser/<version>/ on first use or in the background at startup.
//
// It is a third-party native program, so every run:
//  - happens in its own work directory, with HOME / TMPDIR pointing into it and a minimal environment (no keys);
//  - is cut off from the network (macOS: sandbox-exec; Linux: unshare -rn when user namespaces are available;
//    Windows: no OS sandbox — only the work directory, the minimal environment and the timeout);
//  - may write only to its work directory (macOS sandbox), may read only the install dir, the work dir and, when audio
//    plugins are enabled, the plugin folders the admin listed (the user's home and the system plugin folders are denied);
//  - is killed with its process group on timeout or cancel.
// Projects are validated before rendering: no sample libraries, voicebanks, audio files or state files; plugins only
// when the admin enabled them, only from the listed folders, only ones the scan found.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DATA_DIR, ROOT_DIR, envVar } from '../config.ts';
import { MODE } from '../mode.ts';
import { all, now, run } from '../db.ts';
import { sha256 } from './runtime.ts';

const MANIFEST_FILE = path.join(ROOT_DIR, 'server', 'motion-muser', 'manifest.json');
interface PlatformPkg {
  url: string;
  sha256: string;
  bytes: number;
  dir: string;
  bin: string;
}
interface Manifest {
  version: string;
  platforms: Record<string, PlatformPkg>;
}
export const manifest = (): Manifest => JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
export const platformKey = () => `${process.platform}-${process.arch}`;
export const MUSER_ROOT = path.join(DATA_DIR, 'muser');
const installDir = () => path.join(MUSER_ROOT, manifest().version, platformKey());
const WORK_ROOT = path.join(MUSER_ROOT, 'work');

/** Path of the muser binary: KILOFRAME_MUSER_BIN, or the pinned release for this platform */
export function muserBin(): string | null {
  const o = envVar('MUSER_BIN');
  if (o) return o;
  const pkg = manifest().platforms[platformKey()];
  return pkg ? path.join(installDir(), pkg.dir, pkg.bin) : null;
}
export const muserInstalled = () => {
  const b = muserBin();
  return !!b && fs.existsSync(b);
};

// ---------------- Download (progress shown in the rail) ----------------
export interface MuserProgress {
  name: string;
  total: number;
  received: number;
  status: 'missing' | 'downloading' | 'done' | 'failed' | 'unsupported';
  error?: string;
}
const progress: MuserProgress = { name: 'muser', total: 0, received: 0, status: 'missing' };
export function muserDownload(): MuserProgress {
  if (muserInstalled()) return { ...progress, status: 'done', received: progress.total || 1, total: progress.total || 1 };
  if (!manifest().platforms[platformKey()]) return { ...progress, status: 'unsupported', error: `no muser build for ${platformKey()}` };
  return { ...progress };
}

let installing: Promise<string> | null = null;
/** Make sure the binary exists (download, verify, unpack); resolves to its path */
export function ensureMuser(log: (m: string) => void = () => {}): Promise<string> {
  const bin = muserBin();
  if (bin && fs.existsSync(bin)) return Promise.resolve(bin);
  if (envVar('MUSER_BIN')) return Promise.reject(new Error(`KILOFRAME_MUSER_BIN points to a missing file: ${bin}`));
  installing ??= install(log).finally(() => (installing = null));
  return installing;
}

async function install(log: (m: string) => void) {
  const m = manifest();
  const pkg = m.platforms[platformKey()];
  if (!pkg) throw new Error(`muser has no build for this platform (${platformKey()})`);
  const dir = installDir();
  log(`Downloading the music engine muser ${m.version} (${Math.round(pkg.bytes / 1e6)} MB, first time only)…`);
  Object.assign(progress, { total: pkg.bytes, received: 0, status: 'downloading', error: undefined });
  try {
    const r = await fetch(pkg.url, { redirect: 'follow', signal: AbortSignal.timeout(900_000) });
    if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
    const chunks: Buffer[] = [];
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      progress.received += value.byteLength;
    }
    const buf = Buffer.concat(chunks);
    const got = sha256(buf);
    if (got !== pkg.sha256) throw new Error(`checksum mismatch (expected ${pkg.sha256.slice(0, 12)}…, got ${got.slice(0, 12)}…)`);
    fs.mkdirSync(dir, { recursive: true });
    const archive = path.join(dir, path.basename(new URL(pkg.url).pathname));
    fs.writeFileSync(archive, buf);
    // bsdtar (macOS, Windows 10+) and GNU tar both unpack .tar.gz; bsdtar also unpacks .zip
    const t = spawnSync('tar', ['-xf', archive, '-C', dir], { encoding: 'utf8' });
    if (t.status !== 0) throw new Error(`unpack failed: ${t.stderr || t.error?.message}`);
    fs.rmSync(archive, { force: true });
    if (process.platform === 'darwin') spawnSync('xattr', ['-cr', dir]);
    const bin = path.join(dir, pkg.dir, pkg.bin);
    if (!fs.existsSync(bin)) throw new Error(`binary not found after unpacking: ${bin}`);
    if (process.platform !== 'win32') fs.chmodSync(bin, 0o755);
    Object.assign(progress, { received: pkg.bytes, status: 'done' });
    log(`muser ${m.version} ready`);
    return bin;
  } catch (e) {
    Object.assign(progress, { status: 'failed', error: (e as Error).message });
    throw new Error(`Installing muser failed: ${(e as Error).message} (${pkg.url})`, { cause: e });
  }
}

/** Background download at startup when the pinned version is missing (failures are retried on first use) */
export function prefetchMuser() {
  if (muserInstalled() || !manifest().platforms[platformKey()]) return cleanOldVersions();
  ensureMuser((m) => console.log(`[muser] ${m}`))
    .then(() => cleanOldVersions())
    .catch((e) => console.log(`[muser] ${(e as Error).message}`));
}

/** Keep the pinned version and the most recent other one (for a quick rollback); remove the rest */
export function cleanOldVersions(root = MUSER_ROOT, current = manifest().version) {
  let dirs: string[];
  try {
    dirs = fs.readdirSync(root).filter((d) => /^\d+\.\d+\.\d+/.test(d) && d !== current);
  } catch {
    return [];
  }
  const old = dirs
    .map((d) => ({ d, t: fs.statSync(path.join(root, d)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
    .slice(1)
    .map((x) => x.d);
  for (const d of old) fs.rmSync(path.join(root, d), { recursive: true, force: true });
  return old;
}

/** Version and where the binary comes from (shown in settings) */
export function muserInfo() {
  const override = envVar('MUSER_BIN');
  return {
    version: manifest().version,
    source: override ? ('env' as const) : ('manifest' as const),
    bin: muserBin(),
    installed: muserInstalled(),
    platform: platformKey(),
  };
}

// ---------------- Audio plugins (admin setting, off by default) ----------------
export interface PluginSettings {
  enabled: boolean;
  dirs: string[];
  /** When the admin confirmed the security notice */
  acknowledgedAt: number | null;
}
const SETTINGS_KEY = 'motionAudioPlugins';
export function pluginSettings(): PluginSettings {
  // Cloud: no third-party plugins at all, whatever is stored (an uploaded project must use built-in sounds)
  if (MODE === 'cloud') return { enabled: false, dirs: [], acknowledgedAt: null };
  const row = all<{ value: string }>('SELECT value FROM settings WHERE key = ?', SETTINGS_KEY)[0];
  try {
    const v = row ? JSON.parse(row.value) : {};
    return {
      enabled: v.enabled === true && !!v.acknowledgedAt,
      dirs: Array.isArray(v.dirs) ? v.dirs.filter((d: unknown) => typeof d === 'string') : [],
      acknowledgedAt: Number(v.acknowledgedAt) || null,
    };
  } catch {
    return { enabled: false, dirs: [], acknowledgedAt: null };
  }
}
/** Validate and store: absolute, existing directories only; enabling requires the security notice to be confirmed */
export function savePluginSettings(next: { enabled?: boolean; dirs?: string[]; acknowledge?: boolean }): PluginSettings {
  if (MODE === 'cloud' && next.enabled) throw new Error('Third-party plugins are not available in the cloud');
  const cur = pluginSettings();
  const dirs = (next.dirs ?? cur.dirs).map((d) => d.trim()).filter(Boolean);
  const bad = dirs.filter((d) => !path.isAbsolute(d) || !fs.existsSync(d) || !fs.statSync(d).isDirectory());
  if (bad.length) throw new Error(`Not an existing absolute folder: ${bad.join(', ')}`);
  const unique = [...new Set(dirs.map((d) => path.resolve(d)))].slice(0, 30);
  const acknowledgedAt = next.acknowledge ? now() : cur.acknowledgedAt;
  const enabled = next.enabled ?? cur.enabled;
  if (enabled && !acknowledgedAt) throw new Error('Confirm the security notice before enabling third-party plugins');
  const v: PluginSettings = { enabled, dirs: unique, acknowledgedAt };
  run(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    SETTINGS_KEY,
    JSON.stringify(v),
    now(),
  );
  // scan results from folders no longer listed are dropped
  const scan = scannedPlugins();
  if (scan.plugins.some((p) => !within(p.path, unique)))
    fs.writeFileSync(SCAN_FILE, JSON.stringify({ ...scan, plugins: scan.plugins.filter((p) => within(p.path, unique)) }, null, 1));
  return pluginSettings();
}

/** The platform's standard plugin folders that exist on this machine (offered by "Add default folders") */
export function defaultPluginDirs(): string[] {
  const home = os.homedir();
  let list: string[];
  if (process.platform === 'darwin') {
    const kinds = ['VST3', 'CLAP', 'Components', 'VST', 'LV2'];
    list = [
      ...kinds.map((k) => path.join(home, 'Library/Audio/Plug-Ins', k)),
      ...kinds.map((k) => path.join('/Library/Audio/Plug-Ins', k)),
    ];
  } else if (process.platform === 'win32') {
    const e = process.env;
    const cpf = e.CommonProgramFiles ?? e.COMMONPROGRAMFILES ?? 'C:\\Program Files\\Common Files';
    const pf = e.ProgramFiles ?? 'C:\\Program Files';
    const local = e.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local');
    const roaming = e.APPDATA ?? path.join(home, 'AppData', 'Roaming');
    list = [
      path.join(cpf, 'VST3'),
      path.join(cpf, 'CLAP'),
      path.join(local, 'Programs', 'Common', 'VST3'),
      path.join(local, 'Programs', 'Common', 'CLAP'),
      path.join(pf, 'VSTPlugins'),
      path.join(pf, 'Steinberg', 'VSTPlugins'),
      path.join(roaming, 'LV2'),
      path.join(cpf, 'LV2'),
    ];
  } else {
    list = [
      path.join(home, '.vst3'),
      '/usr/lib/vst3',
      '/usr/local/lib/vst3',
      path.join(home, '.clap'),
      '/usr/lib/clap',
      path.join(home, '.lv2'),
      '/usr/lib/lv2',
    ];
  }
  return list.filter((d) => {
    try {
      return fs.statSync(d).isDirectory();
    } catch {
      return false;
    }
  });
}

export interface ScannedPlugin {
  path: string;
  format: 'vst3' | 'clap' | 'lv2';
  name: string;
  vendor: string;
  kind: string;
  ok: boolean;
  error?: string;
}
const SCAN_FILE = path.join(MUSER_ROOT, 'plugins.json');
export function scannedPlugins(): { scannedAt: number | null; plugins: ScannedPlugin[]; unsupported: number } {
  try {
    return JSON.parse(fs.readFileSync(SCAN_FILE, 'utf8'));
  } catch {
    return { scannedAt: null, plugins: [], unsupported: 0 };
  }
}
const FORMAT: Record<string, ScannedPlugin['format']> = { '.vst3': 'vst3', '.clap': 'clap', '.lv2': 'lv2' };
/** Plugin bundles in the listed folders (up to 4 levels deep); Audio Units (.component) are counted but not hosted */
function findBundles(dirs: string[]) {
  const found: { path: string; format: ScannedPlugin['format'] }[] = [];
  let unsupported = 0;
  const walk = (d: string, depth: number) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      const ext = path.extname(e.name).toLowerCase();
      if (FORMAT[ext]) found.push({ path: p, format: FORMAT[ext] });
      else if (ext === '.component' || ext === '.vst' || ext === '.dll') unsupported++;
      else if (e.isDirectory() && depth < 4) walk(p, depth + 1);
    }
  };
  for (const d of dirs) walk(d, 0);
  return { found: found.slice(0, 300), unsupported };
}

/** Read every plugin in the listed folders with `muser plugin info` (sandboxed, one at a time, 30 s each) */
export async function scanPlugins(log: (m: string) => void = () => {}) {
  const s = pluginSettings();
  if (!s.enabled) throw new Error('Third-party plugins are off');
  await ensureMuser(log);
  const { found, unsupported } = findBundles(s.dirs);
  const plugins: ScannedPlugin[] = [];
  for (const b of found) {
    const r = await runMuser(['plugin', 'info', b.path, '--json'], { timeoutMs: 30_000, pluginDirs: s.dirs }).catch((e: Error) => ({
      code: -1,
      stdout: '',
      stderr: e.message,
    }));
    let info: Record<string, unknown> = {};
    try {
      info = JSON.parse(r.stdout);
    } catch {
      /* not JSON: failed */
    }
    const pick = (...k: string[]) => String(k.map((x) => info[x]).find((v) => typeof v === 'string' && v) ?? '');
    plugins.push({
      path: b.path,
      format: b.format,
      name: pick('name') || path.basename(b.path, path.extname(b.path)),
      vendor: pick('vendor', 'manufacturer'),
      kind: pick('kind', 'type', 'category'),
      ok: r.code === 0 && !!Object.keys(info).length,
      ...(r.code === 0 ? {} : { error: (r.stderr || `exit ${r.code}`).trim().slice(-300) }),
    });
  }
  const out = { scannedAt: Date.now(), plugins, unsupported };
  fs.mkdirSync(MUSER_ROOT, { recursive: true });
  fs.writeFileSync(SCAN_FILE, JSON.stringify(out, null, 1));
  return out;
}

// ---------------- Project validation ----------------
const within = (p: string, dirs: string[]) => {
  const r = path.resolve(p.replace(/^~(?=\/)/, os.homedir()));
  return dirs.some((d) => r === d || r.startsWith(d.endsWith(path.sep) ? d : d + path.sep));
};
/**
 * Reject anything that would make muser read files or load code we did not allow. Returns the problems (empty = ok).
 * Plugins: only when enabled, only paths inside the listed folders that the last scan read successfully.
 */
export function projectProblems(project: unknown, plugins: PluginSettings = pluginSettings()): string[] {
  const problems: string[] = [];
  if (!project || typeof project !== 'object' || Array.isArray(project)) return ['the project must be a JSON object'];
  const text = JSON.stringify(project);
  if (text.length > 400_000) problems.push('the project is larger than 400 KB');
  const okPlugins = new Set(
    scannedPlugins()
      .plugins.filter((p) => p.ok)
      .map((p) => path.resolve(p.path)),
  );
  const checkPlugin = (ref: string, where: string) => {
    const p = ref.replace(/^plugin:/, '').split('#')[0];
    if (!plugins.enabled) problems.push(`${where}: third-party plugins are off (Settings → Audio plugins)`);
    else if (!within(p, plugins.dirs)) problems.push(`${where}: plugin ${p} is not in a listed plugin folder`);
    else if (!okPlugins.has(path.resolve(p.replace(/^~(?=\/)/, os.homedir()))))
      problems.push(`${where}: plugin ${p} was not found by the last scan`);
  };
  const walk = (v: unknown, where: string) => {
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${where}[${i}]`));
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const w = where ? `${where}.${k}` : k;
      if (k === 'instrument' && typeof x === 'string') {
        if (x.startsWith('plugin:')) checkPlugin(x, w);
        else if (/^(sfz|ysvocal|yinse-file|file):/.test(x) || x === 'audio') problems.push(`${w}: "${x}" reads files (not allowed here)`);
      }
      if (k === 'type' && x === 'plugin') {
        const ref = (v as Record<string, unknown>).plugin ?? (v as Record<string, unknown>).path;
        if (typeof ref === 'string') checkPlugin(ref, where);
        else problems.push(`${where}: plugin effect without a path`);
      }
      if (k === '@state' || k === 'scala' || k === 'kbm' || (k === 'file' && /audio|clips/.test(where)))
        problems.push(`${w}: file references are not allowed`);
      if (k === 'audio' && x && typeof x === 'object') problems.push(`${w}: audio clips are not allowed`);
      walk(x, w);
    }
  };
  walk(project, '');
  return problems;
}

// ---------------- Sandboxed runs ----------------
let unshareOk: boolean | null = null;
function linuxNetIsolation() {
  unshareOk ??= spawnSync('unshare', ['-rn', 'true'], { timeout: 5000 }).status === 0;
  return unshareOk;
}
const real = (p: string) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
};
const q = (p: string) => JSON.stringify(real(p));
export function macProfile(work: string, bin: string, pluginDirs: string[]) {
  const home = os.homedir();
  return [
    '(version 1)',
    '(allow default)',
    '(deny network*)',
    // reads: not the user's files, not the system plugin folders; then the few places it needs
    `(deny file-read* (subpath ${q(home)}) (subpath "/Library/Audio") (subpath "/Volumes"))`,
    `(allow file-read* (subpath ${q(path.dirname(bin))}) (subpath ${q(work)}))`,
    ...pluginDirs.map((d) => `(allow file-read* (subpath ${q(d)}))`),
    // writes: only the work directory (and devices)
    '(deny file-write*)',
    `(allow file-write* (subpath ${q(work)}) (subpath "/dev"))`,
  ].join('\n');
}

export interface MuserRun {
  code: number;
  stdout: string;
  stderr: string;
}
/**
 * Run muser in an isolated work directory. `files` are written into it first (project JSON etc.); arguments refer
 * to them by name. Returns the work directory so the caller can pick up outputs.
 */
export async function runMuser(
  args: string[],
  o: { timeoutMs?: number; signal?: AbortSignal; files?: Record<string, string>; work?: string; pluginDirs?: string[] } = {},
): Promise<MuserRun & { work: string }> {
  const bin = await ensureMuser();
  const work = o.work ?? fs.mkdtempSync(path.join((fs.mkdirSync(WORK_ROOT, { recursive: true }), WORK_ROOT), 'job-'));
  fs.mkdirSync(path.join(work, 'tmp'), { recursive: true });
  for (const [name, text] of Object.entries(o.files ?? {})) fs.writeFileSync(path.join(work, name), text);
  const plugins = pluginSettings();
  const pluginDirs = plugins.enabled ? (o.pluginDirs ?? plugins.dirs) : [];
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: work,
    USERPROFILE: work,
    APPDATA: path.join(work, 'tmp'),
    LOCALAPPDATA: path.join(work, 'tmp'),
    XDG_CONFIG_HOME: path.join(work, 'tmp'),
    XDG_CACHE_HOME: path.join(work, 'tmp'),
    TMPDIR: path.join(work, 'tmp'),
    TEMP: path.join(work, 'tmp'),
    TMP: path.join(work, 'tmp'),
    MUSER_SFZ_PATH: '',
    MUSER_YSVOCAL_PATH: '',
    LANG: 'en_US.UTF-8',
  };
  if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot ?? 'C:\\Windows';
  let cmd = bin;
  let argv = args;
  if (process.platform === 'darwin') {
    const profile = path.join(work, 'tmp', 'sandbox.sb');
    fs.writeFileSync(profile, macProfile(work, bin, pluginDirs));
    cmd = '/usr/bin/sandbox-exec';
    argv = ['-f', profile, bin, ...args];
  } else if (process.platform === 'linux' && linuxNetIsolation()) {
    cmd = 'unshare';
    argv = ['-rn', bin, ...args];
  }
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, argv, { cwd: work, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let so = '';
    let se = '';
    p.stdout.on('data', (d) => (so = (so + d).slice(-2_000_000)));
    p.stderr.on('data', (d) => (se = (se + d).slice(-200_000)));
    const kill = () => {
      try {
        if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']);
        else process.kill(-p.pid!, 'SIGKILL');
      } catch {
        p.kill('SIGKILL');
      }
    };
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, o.timeoutMs ?? 300_000);
    const onAbort = () => kill();
    o.signal?.addEventListener('abort', onAbort, { once: true });
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      o.signal?.removeEventListener('abort', onAbort);
      if (o.signal?.aborted) return reject(new Error('cancelled'));
      if (timedOut) return reject(new Error(`muser timed out after ${Math.round((o.timeoutMs ?? 300_000) / 1000)} s`));
      resolve({ code: code ?? -1, stdout: so, stderr: se, work });
    });
  });
}

/** Which isolation this machine gets (shown in the settings notice) */
export function isolationLevel(): 'sandbox' | 'netns' | 'none' {
  if (process.platform === 'darwin') return 'sandbox';
  if (process.platform === 'linux') return linuxNetIsolation() ? 'netns' : 'none';
  return 'none';
}

/** Remove work directories older than a day and cached renders older than 30 days */
export function cleanWork() {
  try {
    const cache = path.join(MUSER_ROOT, 'cache');
    for (const f of fs.readdirSync(cache)) {
      const p = path.join(cache, f);
      if (Date.now() - fs.statSync(p).mtimeMs > 30 * 86_400_000) fs.rmSync(p, { force: true });
    }
  } catch {
    /* no cache yet */
  }
  try {
    for (const d of fs.readdirSync(WORK_ROOT)) {
      const p = path.join(WORK_ROOT, d);
      if (Date.now() - fs.statSync(p).mtimeMs > 86_400_000) fs.rmSync(p, { recursive: true, force: true });
    }
  } catch {
    /* nothing to clean */
  }
}
