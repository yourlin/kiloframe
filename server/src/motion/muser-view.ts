// The muser mixing desk ("muser view") for a procedural-music work: a local web page with the tracks, mute / solo /
// volume, sounds (built-in, SFZ, VST3 / CLAP / LV2 instruments when plugins are allowed) and effects. It runs muser
// sandboxed like every other muser call, except that it may listen on its one loopback port (muser binds 127.0.0.1).
// It edits a copy of the work's arrangement; when the page saves, Studio renders the edited arrangement as the next
// version of the work. Sessions stop after an idle hour, when the work's page closes them, or when Studio exits.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { DATA_DIR } from '../config.ts';
import { ensureMuser, macProfile, pluginSettings, projectProblems } from './muser.ts';

const ROOT = path.join(DATA_DIR, 'tmp', 'muser-desk');
const IDLE_MS = 60 * 60_000;

interface Session {
  taskId: string;
  port: number;
  work: string;
  file: string;
  proc: ChildProcess;
  /** Hash of the arrangement last turned into a version (or the original) */
  baseline: string;
  lastActive: number;
  /** Version made from the last save, if any */
  lastRun?: string;
  error?: string;
}
const sessions = new Map<string, Session>();
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(p));
    });
  });
}

async function waitListening(port: number, ms = 20_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('the muser desk did not start');
}

function stop(s: Session) {
  sessions.delete(s.taskId);
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(s.proc.pid), '/t', '/f']);
    else process.kill(-s.proc.pid!, 'SIGTERM');
  } catch {
    s.proc.kill('SIGTERM');
  }
  fs.rmSync(s.work, { recursive: true, force: true });
}
export function stopDesk(taskId: string) {
  const s = sessions.get(taskId);
  if (s) stop(s);
}
process.on('exit', () => {
  for (const s of sessions.values()) {
    try {
      process.kill(-s.proc.pid!, 'SIGTERM');
    } catch {
      /* gone */
    }
  }
});

export function deskStatus(taskId: string) {
  const s = sessions.get(taskId);
  if (!s) return { open: false as const };
  s.lastActive = Date.now();
  return { open: true as const, url: `http://127.0.0.1:${s.port}/`, lastRun: s.lastRun ?? null, error: s.error ?? null };
}

/**
 * Open (or reuse) the desk for a work. `onSave` gets the saved arrangement (checked) and returns the new version's task id.
 */
export async function openDesk(taskId: string, project: unknown, onSave: (arrangement: Record<string, unknown>) => Promise<string>) {
  const had = sessions.get(taskId);
  if (had && had.proc.exitCode === null) return deskStatus(taskId);
  if (had) stop(had);
  const bin = await ensureMuser();
  fs.mkdirSync(ROOT, { recursive: true });
  const work = fs.mkdtempSync(path.join(ROOT, 'desk-'));
  fs.mkdirSync(path.join(work, 'tmp'), { recursive: true });
  const file = path.join(work, 'song.muser.json');
  const text = JSON.stringify(project, null, 1);
  fs.writeFileSync(file, text);
  const port = await freePort();
  const plugins = pluginSettings();
  const pluginDirs = plugins.enabled ? plugins.dirs : [];
  const env: Record<string, string> = {
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: work,
    TMPDIR: path.join(work, 'tmp'),
    XDG_CONFIG_HOME: path.join(work, 'tmp'),
    XDG_CACHE_HOME: path.join(work, 'tmp'),
    MUSER_SFZ_PATH: '',
    MUSER_YSVOCAL_PATH: '',
    LANG: 'en_US.UTF-8',
  };
  const args = ['view', 'song.muser.json', '--port', String(port)];
  let cmd = bin;
  let argv = args;
  if (process.platform === 'darwin') {
    // Same profile as rendering, plus listening on this one loopback port (the page talks to it)
    const profile = path.join(work, 'tmp', 'sandbox.sb');
    fs.writeFileSync(
      profile,
      `${macProfile(work, bin, pluginDirs)}\n(allow network-bind network-inbound (local ip "localhost:${port}"))\n(allow network-outbound (remote ip "localhost:${port}"))`,
    );
    cmd = '/usr/bin/sandbox-exec';
    argv = ['-f', profile, bin, ...args];
  }
  // Linux: a network namespace would hide the page from this machine, so the desk relies on muser's own 127.0.0.1 bind
  const proc = spawn(cmd, argv, { cwd: work, env, detached: process.platform !== 'win32', stdio: 'ignore' });
  const s: Session = { taskId, port, work, file, proc, baseline: sha(text), lastActive: Date.now() };
  sessions.set(taskId, s);
  proc.on('exit', () => {
    if (sessions.get(taskId) === s) sessions.delete(taskId);
  });
  try {
    await waitListening(port);
  } catch (e) {
    stop(s);
    throw e;
  }
  // Saving on the page writes the project file: that becomes the next version of the work
  const timer = setInterval(() => {
    if (!sessions.has(taskId)) return clearInterval(timer);
    if (Date.now() - s.lastActive > IDLE_MS) {
      clearInterval(timer);
      return stop(s);
    }
    let now: string;
    try {
      now = fs.readFileSync(file, 'utf8');
    } catch {
      return;
    }
    const h = sha(now);
    if (h === s.baseline) return;
    s.baseline = h;
    void (async () => {
      try {
        const arr = JSON.parse(now) as Record<string, unknown>;
        const problems = projectProblems(arr);
        if (problems.length) throw new Error(problems.slice(0, 5).join('; '));
        s.lastRun = await onSave(arr);
        s.error = undefined;
      } catch (e) {
        s.error = (e as Error).message;
      }
    })();
  }, 2000);
  timer.unref();
  return deskStatus(taskId);
}
