import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Environment variable KILOFRAME_<NAME>; the legacy MUSE_<NAME> is still honoured. */
export const envVar = (name: string): string | undefined => process.env[`KILOFRAME_${name}`] ?? process.env[`MUSE_${name}`];
export const ROOT_DIR = path.resolve(here, '../..');
export const DATA_DIR = path.resolve(envVar('DATA_DIR') ?? path.join(ROOT_DIR, 'data'));
export const ASSETS_DIR = path.join(DATA_DIR, 'assets');
/** Files of one user (blob keys u/<userId>/...): character images, uploaded covers, style previews */
export const USERS_DIR = path.join(DATA_DIR, 'users');
/** Admin-only files (blob keys admin/...): deploy logs */
export const ADMIN_DIR = path.join(DATA_DIR, 'admin');
export const WORKSPACES_DIR = path.join(DATA_DIR, 'workspaces');
export const TMP_DIR = path.join(DATA_DIR, 'tmp');
export const DB_PATH = path.join(DATA_DIR, 'kiloframe.sqlite');
// Pre-rename database file (muse-studio.sqlite): if the new file doesn't exist yet, rename it over (incl. WAL / SHM), keeping data as is
const LEGACY_DB = path.join(DATA_DIR, 'muse-studio.sqlite');
export const WEB_DIST = path.join(ROOT_DIR, 'web', 'dist');
export const SAGEMAKER_DIR = path.join(ROOT_DIR, 'sagemaker');

// Private by default: loopback only. Widening this exposes the studio (and the
// AWS credentials it holds) to the network — use an SSH tunnel instead.
export const HOST = envVar('HOST') ?? '127.0.0.1';
export const PORT = Number(envVar('PORT') ?? 8787);

/**
 * Where the MCP bridge calls the studio API back (KILOFRAME_AGENT_API_URL). Default: this studio on loopback. In the
 * cloud the agent runs on AgentCore and this is the internal ALB's private name.
 */
export function agentApiUrl(env: NodeJS.ProcessEnv = process.env): string {
  const v = env.KILOFRAME_AGENT_API_URL?.trim();
  if (!v) return `http://127.0.0.1:${PORT}`;
  const u = new URL(v);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('KILOFRAME_AGENT_API_URL must be an http(s) URL');
  return v.replace(/\/+$/, '');
}

for (const d of [DATA_DIR, ASSETS_DIR, WORKSPACES_DIR, TMP_DIR]) fs.mkdirSync(d, { recursive: true });
if (!fs.existsSync(DB_PATH) && fs.existsSync(LEGACY_DB))
  for (const ext of ['', '-wal', '-shm']) if (fs.existsSync(LEGACY_DB + ext)) fs.renameSync(LEGACY_DB + ext, DB_PATH + ext);
