// Downloads the pinned chrome-headless-shell (the build puppeteer-core 25.19.0 is tested against) into ./.browsers
// and prints its executable path. Used by Studio when MOTION_REAL_BROWSER is not set.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, computeExecutablePath, detectBrowserPlatform, install } from '@puppeteer/browsers';

export const BUILD_ID = '158.0.8127.88';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const cacheDir = path.join(HERE, '.browsers');
const opts = { browser: Browser.CHROMEHEADLESSSHELL, buildId: BUILD_ID, cacheDir, platform: detectBrowserPlatform() };
const exe = computeExecutablePath(opts);
const fs = await import('node:fs');
if (!fs.existsSync(exe)) await install(opts);
process.stdout.write(exe + '\n');
