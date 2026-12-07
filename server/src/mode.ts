// Which implementation the dual-mode interfaces use. Local (the default) keeps everything on this machine; cloud is
// chosen with KILOFRAME_MODE=cloud and needs its own settings (fail fast at startup when one is missing).
import { envVar } from './config.ts';

export type Mode = 'local' | 'cloud';

export const MODE: Mode = envVar('MODE') === 'cloud' ? 'cloud' : 'local';

/**
 * How browsers receive events: 'sse' (one EventSource on /api/events) or 'poll' (short polling /api/events/poll).
 * KILOFRAME_EVENT_TRANSPORT overrides; otherwise SSE locally and polling in the cloud (Lambda cannot hold a stream).
 */
const transportEnv = envVar('EVENT_TRANSPORT');
export const EVENT_TRANSPORT: 'sse' | 'poll' =
  transportEnv === 'sse' || transportEnv === 'poll' ? transportEnv : MODE === 'cloud' ? 'poll' : 'sse';

/** A setting the cloud implementation cannot run without */
export function cloudSetting(name: string): string {
  const v = envVar(name)?.trim();
  if (!v) throw new Error(`KILOFRAME_MODE=cloud needs KILOFRAME_${name}`);
  return v;
}

/** MODE === 'cloud', read from `env` (for tests) */
export const isCloud = (env: NodeJS.ProcessEnv = process.env) => (env.KILOFRAME_MODE ?? env.MUSE_MODE) === 'cloud';

/**
 * A cloud setting a feature may go without (it then stays on this machine): KILOFRAME_<NAME> in cloud mode, otherwise
 * undefined, so a cloud setting never switches a local studio over. `env` is for tests.
 */
export function optionalCloudSetting(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (!isCloud(env)) return undefined;
  return (env[`KILOFRAME_${name}`] ?? env[`MUSE_${name}`])?.trim() || undefined;
}
