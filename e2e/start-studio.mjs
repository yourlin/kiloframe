// Starts one studio for the e2e run (Playwright's webServer): the server from source on the built web/dist, in the
// data directory and on the port Playwright passes in. Isolated from this machine's AWS setup (unless the optional
// real-agent smoke test is on) and offline apart from the background font download (see below).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const repo = path.resolve(import.meta.dirname, '..');
const dataDir = process.env.KILOFRAME_DATA_DIR;
if (!dataDir) throw new Error('KILOFRAME_DATA_DIR is not set');
if (!fs.existsSync(path.join(repo, 'web', 'dist', 'index.html'))) throw new Error('web/dist is missing: run `pnpm build` first');
fs.mkdirSync(dataDir, { recursive: true });

// The studio downloads its code-animation fonts (~100 MB) into <data>/motion-fonts at startup. Point that at one cache
// per machine so each run does not fetch them again (CI caches the same directory). Downloads are written to a temp
// file and renamed, so the two studios can share it.
const cache = process.env.KILOFRAME_E2E_CACHE ?? path.join(os.homedir(), '.cache', 'kiloframe-e2e');
const fonts = path.join(cache, 'motion-fonts');
fs.mkdirSync(fonts, { recursive: true });
const link = path.join(dataDir, 'motion-fonts');
if (!fs.existsSync(link)) fs.symlinkSync(fonts, link, 'dir');

const realAgent = process.env.KILOFRAME_E2E_REAL_AGENT === '1';
const env = {
  ...process.env,
  // No credentials or profile from this machine: a local studio on mock providers must never reach AWS. The optional
  // real-agent smoke test (tests/agent-smoke.spec.ts) keeps them: its agent reaches its model with them.
  ...(realAgent ? {} : { AWS_CONFIG_FILE: '/dev/null', AWS_SHARED_CREDENTIALS_FILE: '/dev/null', AWS_EC2_METADATA_DISABLED: 'true' }),
  // shortcut: the music engine (13 MB download) is not exercised by these tests, so an existing file stands in for its
  // binary and nothing is fetched. Point this at a real muser build once a music e2e is added.
  KILOFRAME_MUSER_BIN: process.env.KILOFRAME_E2E_MUSER_BIN ?? process.execPath,
};
if (!realAgent)
  for (const k of ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'AWS_PROFILE', 'HF_TOKEN']) delete env[k];

const tsx = path.join(repo, 'server', 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx');
const child = spawn(tsx, ['src/index.ts'], { cwd: path.join(repo, 'server'), env, stdio: 'inherit' });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
