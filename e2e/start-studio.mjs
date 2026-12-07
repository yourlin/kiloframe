// Starts one studio for the e2e run (Playwright's webServer): the server from source on the built web/dist, in the
// data directory and on the port Playwright passes in. Isolated from this machine's AWS setup (unless the optional
// real-agent smoke test is on) and offline: no background downloads (KILOFRAME_PREFETCH=0).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const repo = path.resolve(import.meta.dirname, '..');
const dataDir = process.env.KILOFRAME_DATA_DIR;
if (!dataDir) throw new Error('KILOFRAME_DATA_DIR is not set');
if (!fs.existsSync(path.join(repo, 'web', 'dist', 'index.html'))) throw new Error('web/dist is missing: run `pnpm build` first');
fs.mkdirSync(dataDir, { recursive: true });

const realAgent = process.env.KILOFRAME_E2E_REAL_AGENT === '1';
const env = {
  ...process.env,
  // No credentials or profile from this machine: a local studio on mock providers must never reach AWS. The optional
  // real-agent smoke test (tests/agent-smoke.spec.ts) keeps them: its agent reaches its model with them.
  ...(realAgent ? {} : { AWS_CONFIG_FILE: '/dev/null', AWS_SHARED_CREDENTIALS_FILE: '/dev/null', AWS_EC2_METADATA_DISABLED: 'true' }),
  // No background downloads at startup (code-animation fonts ~100 MB, the 13 MB music engine): these tests render no
  // code animation and play no procedural music. Drop this once an e2e needs them (they then download on first use)
  KILOFRAME_PREFETCH: '0',
};
if (!realAgent)
  for (const k of ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'AWS_PROFILE', 'HF_TOKEN']) delete env[k];

const tsx = path.join(repo, 'server', 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx');
const child = spawn(tsx, ['src/index.ts'], { cwd: path.join(repo, 'server'), env, stdio: 'inherit' });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
