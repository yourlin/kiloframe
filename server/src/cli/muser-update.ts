// Pin another muser release: reads the release from the GitHub API, downloads every platform package to a temporary
// folder, checks it against the release's SHA256SUMS.txt, and rewrites server/motion-muser/manifest.json
// (version, URLs, sha256, sizes). Prints what changed; does not commit. The temporary folder is removed at the end.
// Usage: pnpm --filter server muser:update [version]      (no version = latest release)
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'claw-works/muser';
const MANIFEST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../motion-muser/manifest.json');
// platform key → release asset suffix (Linux: the headless build, no audio device / GUI libraries)
const ASSETS: Record<string, { suffix: string; bin: string }> = {
  'darwin-arm64': { suffix: 'aarch64-apple-darwin.tar.gz', bin: 'muser' },
  'darwin-x64': { suffix: 'x86_64-apple-darwin.tar.gz', bin: 'muser' },
  'linux-arm64': { suffix: 'aarch64-unknown-linux-gnu-headless.tar.gz', bin: 'muser' },
  'linux-x64': { suffix: 'x86_64-unknown-linux-gnu-headless.tar.gz', bin: 'muser' },
  'win32-x64': { suffix: 'x86_64-pc-windows-msvc.zip', bin: 'muser.exe' },
};

const want = process.argv[2]?.replace(/^v/, '');
const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'muser-manifest-update' };
// Anonymous API calls are rate-limited (60 an hour): use GITHUB_TOKEN, else the gh CLI's login when there is one
const token = process.env.GITHUB_TOKEN || spawnSync('gh', ['auth', 'token'], { encoding: 'utf8' }).stdout?.trim();
if (token) headers.Authorization = `Bearer ${token}`;
const api = `https://api.github.com/repos/${REPO}/releases/${want ? `tags/v${want}` : 'latest'}`;
const rel = (await fetch(api, { headers }).then((r) => {
  if (!r.ok) throw new Error(`${api}: HTTP ${r.status}${r.status === 403 ? ' (rate limit: set GITHUB_TOKEN or log in with gh)' : ''}`);
  return r.json();
})) as { tag_name: string; html_url: string; assets: { name: string; browser_download_url: string; size: number }[] };
const version = rel.tag_name.replace(/^v/, '');
const old = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
console.log(`muser ${old.version} → ${version}  (${rel.html_url})`);

const sumsAsset = rel.assets.find((a) => a.name === 'SHA256SUMS.txt');
const sums = new Map<string, string>();
if (sumsAsset) {
  const text = await fetch(sumsAsset.browser_download_url).then((r) => r.text());
  for (const line of text.split('\n')) {
    const m = /^([0-9a-f]{64})\s+\*?(\S+)/.exec(line.trim());
    if (m) sums.set(m[2], m[1]);
  }
} else console.log('  (the release has no SHA256SUMS.txt: digests are only computed, not cross-checked)');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'muser-update-'));
const platforms: Record<string, unknown> = {};
try {
  for (const [key, a] of Object.entries(ASSETS)) {
    const asset = rel.assets.find((x) => x.name.endsWith(a.suffix) && x.name.startsWith('muser-'));
    if (!asset) {
      console.log(`  ${key}: no asset *${a.suffix} in this release — left out`);
      continue;
    }
    const r = await fetch(asset.browser_download_url, { redirect: 'follow' });
    if (!r.ok) throw new Error(`${asset.name}: HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    fs.writeFileSync(path.join(tmp, asset.name), buf); // scratch copy only (deleted below)
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    const listed = sums.get(asset.name);
    if (listed && listed !== sha) throw new Error(`${asset.name}: sha256 ${sha} does not match SHA256SUMS.txt (${listed})`);
    if (buf.length !== asset.size) throw new Error(`${asset.name}: ${buf.length} bytes, the release says ${asset.size}`);
    platforms[key] = {
      url: asset.browser_download_url,
      sha256: sha,
      bytes: buf.length,
      dir: asset.name.replace(/\.(tar\.gz|zip)$/, ''),
      bin: a.bin,
    };
    const was = old.platforms?.[key]?.sha256;
    console.log(
      `  ${key}: ${asset.name} ${(buf.length / 1e6).toFixed(1)} MB sha256 ${sha.slice(0, 16)}…${listed ? ' ✔ SHA256SUMS' : ''}${was === sha ? ' (unchanged)' : ''}`,
    );
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
if (!Object.keys(platforms).length) throw new Error('no platform packages found');
const next = { ...old, version, source: rel.html_url, platforms };
fs.writeFileSync(MANIFEST, JSON.stringify(next, null, 2) + '\n');
console.log(
  `\nWrote ${path.relative(process.cwd(), MANIFEST)}. Next: pnpm --filter server test:music, restart Studio, review and commit the manifest.`,
);
