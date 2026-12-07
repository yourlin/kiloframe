// Which implementation the dual-mode interfaces use. Local (the default) keeps everything on this machine; cloud is
// chosen with KILOFRAME_MODE=cloud and needs its own settings (fail fast at startup when one is missing).
import { envVar } from './config.ts';

export type Mode = 'local' | 'cloud';

export const MODE: Mode = envVar('MODE') === 'cloud' ? 'cloud' : 'local';

/** A setting the cloud implementation cannot run without */
export function cloudSetting(name: string): string {
  const v = envVar(name)?.trim();
  if (!v) throw new Error(`KILOFRAME_MODE=cloud needs KILOFRAME_${name}`);
  return v;
}
