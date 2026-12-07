// Real renders with muser: every mood (20 s), a cue-aligned mood render, and an agent-style arrangement.
// Reports render time, duration error, loudness (ebur128), true peak and clipping. Downloads muser on first use.
// Usage: pnpm --filter server test:music [out-dir]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BGM_LUFS, BGM_MOODS, moodProject, renderProject } from '../motion/music.ts';
import os from 'node:os';
import { ensureMuser, isolationLevel, pluginSettings, runMuser, savePluginSettings, scanPlugins } from '../motion/muser.ts';
import { repo } from '../repo/index.ts';
import { loadSettings } from '../settings.ts';

// The plugin settings live with the studio's settings
await repo.init();
await loadSettings();

const out = path.resolve(process.argv[2] ?? '/tmp/muser-samples');
fs.mkdirSync(out, { recursive: true });

function probe(file: string) {
  const d = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  const e = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], {
    encoding: 'utf8',
  });
  const summary = e.stderr.split('Summary:').pop() ?? '';
  const lufs = Number(/I:\s*(-?[\d.]+) LUFS/.exec(summary)?.[1]);
  const peak = Number(/Peak:\s*(-?[\d.]+) dBFS/.exec(summary.split('True peak:').pop() ?? '')?.[1]);
  return { duration: Number(d.stdout.trim()), lufs, peak };
}

const rows: Record<string, unknown>[] = [];
let failed = 0;
function check(name: string, file: string, seconds: number, renderSeconds: number, extra: Record<string, unknown> = {}, also = true) {
  const p = probe(file);
  // mp3 frames: the encoder may add up to ~50 ms
  const ok = also && Math.abs(p.duration - seconds) < 0.08 && Math.abs(p.lufs - BGM_LUFS) < 1 && p.peak <= -0.5;
  if (!ok) failed++;
  rows.push({
    name,
    ok,
    render_s: +renderSeconds.toFixed(2),
    duration: p.duration,
    error_ms: Math.round((p.duration - seconds) * 1000),
    lufs: p.lufs,
    true_peak_db: p.peak,
    ...extra,
  });
  console.log(
    `${ok ? '✔' : '✖'} ${name}: render ${renderSeconds.toFixed(2)} s · ${p.duration.toFixed(3)} s (${Math.round((p.duration - seconds) * 1000)} ms) · ${p.lufs} LUFS · peak ${p.peak} dBTP`,
  );
}

await ensureMuser((m) => console.log(m));
for (const mood of BGM_MOODS) {
  const g = moodProject({ seconds: 20, mood, seed: 7 });
  fs.writeFileSync(path.join(out, `${mood}.muser.json`), JSON.stringify(g.project, null, 1));
  const r = await renderProject(g.project, path.join(out, `${mood}-20s.mp3`), { seconds: 20, noCache: true });
  check(`${mood} 20s`, path.join(out, `${mood}-20s.mp3`), 20, r.renderSeconds, { key: g.key, bpm: g.bpm });
}

// Cue-aligned: scene starts at 0 / 4.2 / 9.6 / 15.1 / 21.3 of a 27 s film, each should be a downbeat
const cues = [0, 4.2, 9.6, 15.1, 21.3];
const g = moodProject({ seconds: 27, mood: 'hopeful', cues, seed: 3 });
fs.writeFileSync(path.join(out, 'hopeful-cues.muser.json'), JSON.stringify(g.project, null, 1));
const r = await renderProject(g.project, path.join(out, 'hopeful-cues-27s.mp3'), { seconds: 27, noCache: true });
const exp = await runMuser(['export-data', 'song.muser.json'], { files: { 'song.muser.json': JSON.stringify(g.project) } });
const data = JSON.parse(exp.stdout) as { sections?: { name: string; start: number }[] };
const starts = (data.sections ?? []).map((s) => s.start);
const miss = cues.slice(1).map((c) => Math.min(...starts.map((s) => Math.abs(s - c))));
const hit = miss.filter((m) => m <= 0.005).length;
console.log(
  `  cues ${cues.join(' / ')} → section starts (muser export-data) ${starts.map((s) => s.toFixed(3)).join(' / ')} · ${hit}/${miss.length} cuts on a downbeat`,
);
const cueOk = hit === miss.length;
check(
  'hopeful 27s aligned to 5 scene cuts',
  path.join(out, 'hopeful-cues-27s.mp3'),
  27,
  r.renderSeconds,
  { cuts_on_downbeat: `${hit}/${miss.length}` },
  cueOk,
);

// Agent-style: an arrangement written by hand like the guide teaches (sections on the scene starts, downbeat hits on cuts)
const agent = {
  schema_version: 1,
  name: 'agent-explainer',
  tempo: 90,
  time_signature: { numerator: 4, denominator: 4 },
  seed: 11,
  sections: {
    intro: { bars: 2, chords: 'Cmaj7 Am7' },
    verse: { bars: 4, chords: 'C G Am F' },
    lift: { bars: 4, chords: 'F G Em Am' },
    end: { bars: 1, chords: 'C' },
  },
  form: ['intro', 'verse', 'lift', 'end'],
  tracks: [
    {
      name: 'keys',
      instrument: 'poly.fm_electric_piano',
      gain_db: -7,
      humanize: { timing_ms: 6, velocity: 0.08 },
      parts: { '*': { chordal: "1 5 8 3' 5' 3' 8 5", octave: 4, velocity: 0.55 }, end: { chordal: 'c - - - - - - -', octave: 4 } },
    },
    {
      name: 'pad',
      instrument: 'strings.ensemble',
      gain_db: -11,
      effects: [{ type: 'reverb', mix: 0.35, decay_seconds: 2.4 }],
      parts: {
        verse: { chordal: 'c - - - - - - -', octave: 3 },
        lift: { chordal: 'c - - - - - - -', octave: 3, velocity: 0.8 },
        end: { chordal: 'c - - - - - - -', octave: 3 },
      },
    },
    {
      name: 'bass',
      instrument: 'bass.finger',
      gain_db: -8,
      parts: {
        verse: { chordal: '1 - - - 5 - - -', octave: 2 },
        lift: { chordal: '1 . 1 5 8 . 5 .', octave: 2 },
        end: { chordal: '1 - - - - - - -', octave: 2 },
      },
    },
    {
      name: 'drums',
      instrument: 'drums.acoustic',
      gain_db: -12,
      parts: {
        lift: { drummer: { loop: 'pop_ballad', complexity: 0.3, intensity: 0.5 } },
        end: { grid: { kick: 'X...............', crash: 'X...............' } },
      },
    },
  ],
};
const seconds = (11 * 240) / 90;
fs.writeFileSync(path.join(out, 'agent.muser.json'), JSON.stringify(agent, null, 1));
const ra = await renderProject(agent, path.join(out, 'agent-arrangement.mp3'), { seconds, analyze: true, noCache: true });
check(`agent arrangement ${seconds.toFixed(2)}s`, path.join(out, 'agent-arrangement.mp3'), seconds, ra.renderSeconds);
fs.writeFileSync(path.join(out, 'agent.analyze.json'), JSON.stringify(ra.analyze, null, 1));

// Isolation: a file in the home folder is unreadable from inside the sandbox; the same file in the work folder is fine
if (isolationLevel() === 'sandbox') {
  const probe = ['.zshrc', '.bashrc', '.profile', '.gitconfig'].map((f) => path.join(os.homedir(), f)).find((f) => fs.existsSync(f));
  if (probe) {
    const home = await runMuser(['validate', probe]);
    const denied = /not permitted|denied/i.test(home.stderr + home.stdout);
    const local = await runMuser(['validate', 'copy.json'], { files: { 'copy.json': '{"schema_version":1,"tempo":90,"tracks":[]}' } });
    console.log(`${denied ? '✔' : '✖'} sandbox: reading ${probe} from muser → ${(home.stderr || home.stdout).trim().split('\n')[0]}`);
    console.log(`${local.code === 0 ? '✔' : '✖'} sandbox: a file in the work folder validates (exit ${local.code})`);
    if (!denied || local.code !== 0) failed++;
  }
  // Plugin scan of a listed folder (with a fake bundle: listed as failed, nothing crashes); only when nothing is configured yet
  if (!pluginSettings().dirs.length) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-plugin-probe-'));
    fs.mkdirSync(path.join(dir, 'Fake.clap', 'Contents'), { recursive: true });
    await savePluginSettings({ enabled: true, dirs: [dir], acknowledge: true });
    const scan = await scanPlugins();
    console.log(
      `${scan.plugins.length === 1 && !scan.plugins[0].ok ? '✔' : '✖'} plugin scan of a listed folder: ${JSON.stringify(scan.plugins.map((p) => ({ name: p.name, ok: p.ok, error: p.error?.slice(0, 120) })))}`,
    );
    await savePluginSettings({ enabled: false, dirs: [] });
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(rows, null, 1));
console.log(`\n${rows.length - failed}/${rows.length} ok · samples in ${out}`);
process.exit(failed ? 1 : 0);
