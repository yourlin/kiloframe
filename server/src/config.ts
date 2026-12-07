import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Environment variable KILOFRAME_<NAME>; the legacy MUSE_<NAME> is still honoured. */
export const envVar = (name: string): string | undefined => process.env[`KILOFRAME_${name}`] ?? process.env[`MUSE_${name}`];
export const ROOT_DIR = path.resolve(here, '../..');
export const DATA_DIR = path.resolve(envVar('DATA_DIR') ?? path.join(ROOT_DIR, 'data'));
export const ASSETS_DIR = path.join(DATA_DIR, 'assets');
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

/** Where the studio runs: 'local' (this machine, the default) or 'cloud' (KILOFRAME_MODE=cloud). */
export const MODE: 'local' | 'cloud' = envVar('MODE') === 'cloud' ? 'cloud' : 'local';
/**
 * How browsers receive events: 'sse' (one EventSource on /api/events) or 'poll' (short polling /api/events/poll).
 * KILOFRAME_EVENT_TRANSPORT overrides; otherwise SSE locally and polling in the cloud (Lambda cannot hold a stream).
 */
const transportEnv = envVar('EVENT_TRANSPORT');
export const EVENT_TRANSPORT: 'sse' | 'poll' =
  transportEnv === 'sse' || transportEnv === 'poll' ? transportEnv : MODE === 'cloud' ? 'poll' : 'sse';

for (const d of [DATA_DIR, ASSETS_DIR, WORKSPACES_DIR, TMP_DIR]) fs.mkdirSync(d, { recursive: true });
if (!fs.existsSync(DB_PATH) && fs.existsSync(LEGACY_DB))
  for (const ext of ['', '-wal', '-shm']) if (fs.existsSync(LEGACY_DB + ext)) fs.renameSync(LEGACY_DB + ext, DB_PATH + ext);
