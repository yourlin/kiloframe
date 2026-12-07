// P0 render prototype: node render.mjs hf|remotion [--fps 30]
// Scan -> render through the isolated browser wrapper -> report time and output (frames, size).
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scan } from './scan.mjs';
import { browserEnv, WRAPPER } from './browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
const engine = process.argv[2];
const fps = Number(process.argv[process.argv.indexOf('--fps') + 1]) || 30;
fs.mkdirSync(OUT, { recursive: true });

function probe(file) {
  const j = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-count_frames',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,nb_read_frames,r_frame_rate',
      '-of',
      'json',
      file,
    ]).toString(),
  );
  const s = j.streams[0];
  return { width: s.width, height: s.height, frames: Number(s.nb_read_frames), fps: s.r_frame_rate, bytes: fs.statSync(file).size };
}

function run(cmd, args, opts) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    let err = '';
    p.stdout.on('data', () => {});
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}: ${err.slice(-1500)}`))));
  });
}

async function renderHyperFrames() {
  const proj = path.join(HERE, 'hf-scene');
  fs.mkdirSync(path.join(proj, 'shared'), { recursive: true });
  fs.copyFileSync(path.join(HERE, 'node_modules/gsap/dist/gsap.min.js'), path.join(proj, 'shared/gsap.min.js'));
  const findings = scan(proj);
  if (findings.length) throw new Error(`scan: ${JSON.stringify(findings)}`);
  const file = path.join(OUT, 'hf.mp4');
  const t0 = Date.now();
  await run(
    path.join(HERE, 'node_modules/.bin/hyperframes'),
    ['render', '.', '-c', 'scenes/01/index.html', '-o', file, '--fps', String(fps), '--quality', 'looks', '--workers', '3', '--quiet'],
    {
      cwd: proj,
      env: {
        ...process.env,
        ...browserEnv(),
        HYPERFRAMES_BROWSER_PATH: WRAPPER,
        HYPERFRAMES_AGENT: '1',
        HYPERFRAMES_NO_UPDATE_CHECK: '1',
        HYPERFRAMES_NO_OPTIONAL_INSTALL: '1',
        HYPERFRAMES_NO_PREVIEW_DISCOVERY: '1',
      },
    },
  );
  return { file, seconds: (Date.now() - t0) / 1000 };
}

async function renderRemotion() {
  const proj = path.join(HERE, 'remotion-scene');
  const findings = scan(proj);
  if (findings.length) throw new Error(`scan: ${JSON.stringify(findings)}`);
  Object.assign(process.env, browserEnv());
  const { bundle } = await import('@remotion/bundler');
  const { renderMedia, selectComposition } = await import('@remotion/renderer');
  const t0 = Date.now();
  // Fixed bundler config owned by the renderer: no remotion.config / webpack override from the scene project.
  const serveUrl = await bundle({
    entryPoint: path.join(proj, 'src/index.ts'),
    rootDir: proj,
    outDir: path.join(OUT, 'remotion-bundle'),
    webpackOverride: (c) => c,
    enableCaching: true,
  });
  const tBundle = (Date.now() - t0) / 1000;
  const common = { serveUrl, browserExecutable: WRAPPER, logLevel: 'error' };
  const composition = await selectComposition({ ...common, id: 'Main' });
  const file = path.join(OUT, 'remotion.mp4');
  await renderMedia({ ...common, composition, codec: 'h264', outputLocation: file, muted: true, concurrency: 3 });
  return { file, seconds: (Date.now() - t0) / 1000, bundleSeconds: tBundle };
}

const r = engine === 'hf' ? await renderHyperFrames() : engine === 'remotion' ? await renderRemotion() : null;
if (!r) {
  console.error('usage: node render.mjs hf|remotion');
  process.exit(2);
}
const info = probe(r.file);
console.log(JSON.stringify({ engine, ...r, ...info, renderFps: +(info.frames / r.seconds).toFixed(1) }));
