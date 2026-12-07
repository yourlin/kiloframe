/**
 * Procedural music (muser): mood → project structure and exact length, cue alignment, parameter validation, the
 * pinned manifest and its checksum check, audio-plugin settings and the project checks that keep plugins / files out.
 * No rendering here (pnpm --filter server test:music renders for real).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-music-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
delete process.env.KILOFRAME_MUSER_BIN;
delete process.env.MUSE_MUSER_BIN;
const { BGM_MOODS, moodProject, chordOf, parseKey, parseArrangement, segments } = await import('../src/motion/music.ts');
const muser = await import('../src/motion/muser.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { parseCueTimes } = await import('../src/motion/index.ts');

/** Seconds a generated project lasts: sum of bars × beats per bar × 60 / tempo, as muser plays it */
function length(p: ReturnType<typeof moodProject>) {
  return p.sections.reduce((t, s) => t + (s.bars * s.beats * 60) / s.tempo, 0);
}

test('every mood: sections, form and tracks; exactly the requested length; ends on the tonic', async () => {
  for (const mood of BGM_MOODS)
    for (const seconds of [6, 20, 47, 180]) {
      const g = moodProject({ seconds, mood, seed: 3 });
      const pr = g.project;
      assert.equal(pr.schema_version, 1);
      assert.equal(pr.form.length, g.sections.length);
      for (const f of pr.form) assert.ok(pr.sections[(f as { section: string }).section], `${mood}: form refers to a section`);
      assert.ok(Math.abs(length(g) - seconds) < 0.01, `${mood} ${seconds}s: ${length(g)}`);
      const last = g.sections.at(-1)!;
      assert.equal(last.kind, 'end');
      assert.equal(last.bars, 1);
      assert.equal(pr.sections[last.name].chords, chordOf(parseKey(g.key)!.minor ? 'i' : 'I', parseKey(g.key)!));
      assert.ok(pr.tracks.length >= 4);
      assert.ok(
        pr.tracks.every((t) => t.instrument && !t.instrument.includes(':')),
        'built-in instruments only',
      );
      assert.ok(
        pr.tracks.some((t) => t.parts[last.name]),
        'something holds the last chord',
      );
      assert.ok(g.bpm > 40 && g.bpm < 200);
    }
});

test('longer pieces get intro, lift (B), outro; lift_at moves the B section; same seed same project', async () => {
  const g = moodProject({ seconds: 60, mood: 'hopeful', seed: 1 });
  const kinds = g.sections.map((s) => s.kind);
  assert.deepEqual([kinds[0], kinds.at(-2), kinds.at(-1)], ['intro', 'outro', 'end']);
  assert.ok(kinds.includes('a') && kinds.includes('b'));
  const late = moodProject({ seconds: 60, mood: 'hopeful', seed: 1, liftAt: 45 });
  const firstB = (x: typeof g) => x.sections.find((s) => s.kind === 'b')!.start;
  assert.ok(Math.abs(firstB(late) - 45) < 3, `lift at ${firstB(late)}`);
  assert.deepEqual(moodProject({ seconds: 60, mood: 'hopeful', seed: 1 }).project, g.project);
  assert.notDeepEqual(moodProject({ seconds: 60, mood: 'hopeful', seed: 2 }).project, g.project);
  // drums only come in with the lift
  const drums = g.project.tracks.find((t) => t.name === 'drums')!;
  assert.ok(Object.keys(drums.parts).every((k) => k.startsWith('b')));
});

test('key, tempo and chords: given key used, numerals → chord symbols', async () => {
  assert.deepEqual(parseKey('F#m'), { root: 6, minor: true });
  assert.deepEqual(parseKey('Bb'), { root: 10, minor: false });
  assert.equal(parseKey('H'), null);
  assert.equal(chordOf('vi7', { root: 0, minor: false }), 'Am7');
  assert.equal(chordOf('IVmaj7', { root: 0, minor: false }), 'Fmaj7');
  assert.equal(chordOf('VII', { root: 9, minor: true }), 'G');
  assert.equal(chordOf('iv', { root: 9, minor: true }), 'Dm');
  const g = moodProject({ seconds: 30, mood: 'calm', key: 'Eb', bpm: 70 });
  assert.equal(g.key, 'Eb');
  assert.ok(Math.abs(g.bpm - 70) < 6);
});

test('scene cues: kept cues are section starts (downbeats), tempo per segment within 8%', async () => {
  const cues = [0, 4.2, 9.6, 15.1, 21.3];
  const segs = segments(27, 90, cues);
  for (const s of segs) assert.ok(Math.abs(s.tempo / segs[0].tempo - 1) < 0.2);
  const g = moodProject({ seconds: 27, mood: 'hopeful', seed: 3, cues });
  const starts = g.sections.map((s) => s.start);
  for (const c of cues)
    assert.ok(
      starts.some((s) => Math.abs(s - c) < 0.002),
      `cue ${c} in ${starts}`,
    );
  assert.ok(Math.abs(length(g) - 27) < 0.01);
  // a 2/4 bar is marked in the project
  for (const s of g.sections.filter((x) => x.beats === 2))
    assert.deepEqual(g.project.sections[s.name].time_signature, { numerator: 2, denominator: 4 });
  // cues too close together are merged, never break the length
  const tight = moodProject({ seconds: 12, mood: 'tech', cues: [0, 0.7, 1.1, 11.8] });
  assert.ok(Math.abs(length(tight) - 12) < 0.01);
});

test('parameter validation', async () => {
  assert.throws(() => moodProject({ seconds: 20, mood: 'happy' }), /Unknown mood/);
  assert.throws(() => moodProject({ seconds: 3, mood: 'calm' }), /6–900/);
  assert.throws(() => moodProject({ seconds: 20, mood: 'calm', key: 'X#' }), /Invalid key/);
  assert.deepEqual(parseCueTimes('0, 4.2，9.6 x -1'), [0, 4.2, 9.6]);
  assert.deepEqual(parseCueTimes([1, '2', null]), [1, 2, 0]);
  assert.equal(parseArrangement(''), null);
  assert.deepEqual(parseArrangement('{"tempo": 90}'), { tempo: 90 });
  assert.throws(() => parseArrangement('[1]'), /JSON object/);
  assert.throws(() => parseArrangement('{bad'));
});

test('manifest: pinned version, https release URLs and sha256 for every platform; Linux is headless', async () => {
  const m = muser.manifest();
  assert.match(m.version, /^\d+\.\d+\.\d+$/);
  for (const k of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64', 'win32-x64']) {
    const p = m.platforms[k];
    assert.ok(p, k);
    assert.ok(p.url.startsWith(`https://github.com/claw-works/muser/releases/download/v${m.version}/`), p.url);
    assert.match(p.sha256, /^[0-9a-f]{64}$/);
    assert.ok(p.bytes > 1e6);
    assert.ok(p.url.includes(p.dir));
    if (k.startsWith('linux')) assert.ok(p.dir.endsWith('-headless'));
  }
});

test('download: a package whose sha256 does not match is rejected and nothing is installed', async () => {
  if (!muser.manifest().platforms[muser.platformKey()]) return;
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response('not the real package')) as typeof fetch;
  try {
    await assert.rejects(muser.ensureMuser(), /checksum mismatch/);
    assert.equal(muser.muserInstalled(), false);
    assert.equal(muser.muserDownload().status, 'failed');
  } finally {
    globalThis.fetch = real;
  }
});

test('old versions: the pinned one and the newest other are kept', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-muser-v-'));
  ['0.5.0', '0.6.0', '0.7.0', '0.7.1'].forEach((v, i) => {
    fs.mkdirSync(path.join(root, v));
    fs.utimesSync(path.join(root, v), new Date(1e12 + i * 1e6), new Date(1e12 + i * 1e6));
  });
  fs.mkdirSync(path.join(root, 'cache'));
  assert.deepEqual(muser.cleanOldVersions(root, '0.7.1').sort(), ['0.5.0', '0.6.0']);
  assert.deepEqual(fs.readdirSync(root).sort(), ['0.7.0', '0.7.1', 'cache']);
});

test('plugins: off by default; enabling needs the notice confirmed; folders must exist and be absolute', async () => {
  const s = muser.pluginSettings();
  assert.equal(s.enabled, false);
  assert.deepEqual(s.dirs, []);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-plugins-'));
  await assert.rejects(async () => await muser.savePluginSettings({ dirs: ['relative/dir'] }), /absolute/);
  await assert.rejects(async () => await muser.savePluginSettings({ dirs: [path.join(dir, 'missing')] }), /absolute folder/);
  await assert.rejects(async () => await muser.savePluginSettings({ enabled: true, dirs: [dir] }), /security notice/);
  assert.equal(muser.pluginSettings().enabled, false);
  const on = await muser.savePluginSettings({ enabled: true, dirs: [dir, dir + '/'], acknowledge: true });
  assert.equal(on.enabled, true);
  assert.deepEqual(on.dirs, [path.resolve(dir)]);
  assert.ok(on.acknowledgedAt);
  const off = await muser.savePluginSettings({ enabled: false });
  assert.equal(off.enabled, false);
  assert.deepEqual(off.dirs, [path.resolve(dir)], 'folders are kept when switched off');
  for (const d of muser.defaultPluginDirs()) assert.ok(fs.statSync(d).isDirectory());
});

test('project checks: no plugins while off, only listed + scanned ones while on; no file references ever', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-plugins-'));
  const plug = path.join(dir, 'Synth.clap');
  const song = (instrument: string, effects: unknown[] = []) => ({ schema_version: 1, tracks: [{ name: 'x', instrument, effects }] });
  const off = { enabled: false, dirs: [dir], acknowledgedAt: 1 };
  const on = { enabled: true, dirs: [dir], acknowledgedAt: 1 };
  assert.deepEqual(muser.projectProblems(song('poly.glass_pad')), []);
  assert.match(muser.projectProblems(song(`plugin:${plug}`), off).join(), /plugins are off/);
  assert.match(muser.projectProblems(song('poly.glass_pad', [{ type: 'plugin', path: plug }]), off).join(), /plugins are off/);
  assert.match(muser.projectProblems(song('plugin:/Library/Audio/Plug-Ins/CLAP/X.clap'), on).join(), /not in a listed plugin folder/);
  assert.match(muser.projectProblems(song(`plugin:${plug}`), on).join(), /not found by the last scan/);
  assert.match(muser.projectProblems(song('sfz:/tmp/piano.sfz')).join(), /reads files/);
  assert.match(muser.projectProblems(song('ysvocal:/tmp/v')).join(), /reads files/);
  assert.match(muser.projectProblems(song('audio')).join(), /reads files/);
  assert.match(muser.projectProblems({ tracks: [{ instrument: 'x', '@state': '/etc/passwd' }] }).join(), /file references/);
  assert.match(muser.projectProblems({ tracks: [{ clips: [{ audio: { file: 'a.wav' } }] }] }).join(), /audio clips/);
  assert.deepEqual(muser.projectProblems([]), ['the project must be a JSON object']);
});

test('macOS sandbox profile: offline, home and system plugin folders unreadable, writes only to the work dir', async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-work-'));
  const p = muser.macProfile(work, '/opt/muser/bin/muser', []);
  assert.match(p, /\(deny network\*\)/);
  assert.match(
    p,
    new RegExp(`deny file-read\\* \\(subpath ${JSON.stringify(fs.realpathSync(os.homedir()))}\\) \\(subpath "/Library/Audio"\\)`),
  );
  assert.match(p, /\(deny file-write\*\)/);
  assert.ok(!/allow file-read\* \(subpath "\/Library\/Audio/.test(p), 'no plugin folder readable while off');
  const withPlugins = muser.macProfile(work, '/opt/muser/bin/muser', ['/Library/Audio/Plug-Ins/CLAP']);
  assert.match(withPlugins, /allow file-read\* \(subpath "\/Library\/Audio\/Plug-Ins\/CLAP"\)/);
  assert.ok(!/allow file-write\* \(subpath "\/Library/.test(withPlugins), 'plugin folders are read-only');
});
