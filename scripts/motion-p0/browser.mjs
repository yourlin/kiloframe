// Locate the downloaded chrome-headless-shell (npm run browser) and expose it to the wrapper.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const WRAPPER = path.join(HERE, 'chrome-wrapper.sh');

export function realBrowser() {
  if (process.env.MOTION_REAL_BROWSER) return process.env.MOTION_REAL_BROWSER;
  const root = path.join(HERE, '.browsers', 'chrome-headless-shell');
  if (!fs.existsSync(root)) throw new Error('chrome-headless-shell not found: run `npm run browser` first');
  for (const ver of fs.readdirSync(root).sort().reverse()) {
    const dir = path.join(root, ver);
    for (const sub of fs.readdirSync(dir)) {
      const bin = path.join(dir, sub, 'chrome-headless-shell');
      if (fs.existsSync(bin)) return bin;
    }
  }
  throw new Error(`no chrome-headless-shell binary under ${root}`);
}

export const browserEnv = () => ({ MOTION_REAL_BROWSER: realBrowser() });
