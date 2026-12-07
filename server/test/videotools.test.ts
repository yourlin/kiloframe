/** Local video tools: verify frame grab, trim, concat (incl. silent padding for clips without audio) on ffmpeg-generated clips */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-vt-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { extractFrame, trimVideo, concatVideos, probeVideo } = await import('../src/videotools.ts');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-vt-clips-'));

function clip(name: string, seconds: number, color: string, audio: boolean, size = '320x180') {
  const out = path.join(dir, name);
  const args = ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=${size}:r=24:d=${seconds}`];
  if (audio) args.push('-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`);
  args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...(audio ? ['-c:a', 'aac', '-shortest'] : []), out);
  assert.equal(spawnSync('ffmpeg', args).status, 0);
  return out;
}
const pixel = (file: string) => {
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], {
    encoding: 'buffer',
  });
  return [...r.stdout.subarray(0, 3)];
};

test('grab first / last frame / a given time', async () => {
  const a = clip('red.mp4', 2, 'red', true);
  const b = clip('blue.mp4', 2, 'blue', false);
  const both = path.join(dir, 'rb.mp4');
  await concatVideos([a, b], both);
  const first = await extractFrame(both, 'first', path.join(dir, 'f.png'));
  assert.deepEqual([first.width, first.height], [320, 180]);
  assert.ok(pixel(path.join(dir, 'f.png'))[0] > 200, 'first frame is red');
  await extractFrame(both, 'last', path.join(dir, 'l.png'));
  assert.ok(pixel(path.join(dir, 'l.png'))[2] > 200, 'last frame is blue');
  await extractFrame(both, 3, path.join(dir, 't.png'));
  assert.ok(pixel(path.join(dir, 't.png'))[2] > 200, 'blue at 3 s');
  const tooFar = await extractFrame(both, 99, path.join(dir, 'x.png'));
  assert.ok(tooFar.width > 0, 'past the end takes the last frame');
});

test('trimming keeps the audio track; duration 0 = to the end', async () => {
  const a = clip('long.mp4', 4, 'green', true);
  const t = await trimVideo(a, 1, 2, path.join(dir, 'trim.mp4'));
  assert.ok(Math.abs(t.seconds - 2) < 0.15, `duration ${t.seconds}`);
  assert.ok(t.hasAudio);
  const rest = await trimVideo(a, 3, undefined, path.join(dir, 'rest.mp4'));
  assert.ok(Math.abs(rest.seconds - 1) < 0.15, `rest ${rest.seconds}`);
  await assert.rejects(trimVideo(a, 10, 1, path.join(dir, 'bad.mp4')));
});

test('concat: with + without audio (padded with silence), size unified to the first clip, duplicate first frame dropped when extending', async () => {
  const a = clip('a.mp4', 2, 'red', true);
  const b = clip('b.mp4', 2, 'blue', false, '640x360');
  const j = await concatVideos([a, b], path.join(dir, 'j.mp4'), { skipFirstFrame: true });
  assert.deepEqual([j.width, j.height], [320, 180]);
  assert.ok(j.hasAudio, 'the clip without audio got silence, so the whole video still has audio');
  assert.ok(j.seconds > 3.8 && j.seconds < 4.1, `seconds ${j.seconds}`);
  const v = probeVideo(path.join(dir, 'j.mp4'));
  assert.equal(Math.round(v.fps), 24);
});

test('grid split: 3×3 into 9 images, correct size after removing gutters, row-major order', async () => {
  const { splitGrid } = await import('../src/videotools.ts');
  const grid = path.join(dir, 'grid.png');
  // 300×300: top-left cell red, bottom-right cell blue, the rest grey
  const r = spawnSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=gray:s=300x300',
    '-f',
    'lavfi',
    '-i',
    'color=c=red:s=100x100',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=100x100',
    '-filter_complex',
    '[0][1]overlay=0:0[a];[a][2]overlay=200:200',
    '-frames:v',
    '1',
    grid,
  ]);
  assert.equal(r.status, 0);
  const cells = await splitGrid(grid, 3, 3, path.join(dir, 'cells'), 0.05);
  assert.equal(cells.length, 9);
  assert.deepEqual([cells[0].width, cells[0].height], [90, 90]);
  assert.ok(pixel(cells[0].path)[0] > 200, 'cell 1 is red');
  assert.ok(pixel(cells[8].path)[2] > 200, 'cell 9 is blue');
  assert.deepEqual([cells[5].row, cells[5].col], [2, 3]);
});

test('subtitles: SRT by timecode; plain text one cue per line spread by length, section tags ignored', async () => {
  const { parseCues, toSrt } = await import('../src/videotools.ts');
  const srt = '1\n00:00:01,000 --> 00:00:02,500\nHello\n\n2\n00:00:03,000 --> 00:00:04,000\nWorld\n';
  const c = parseCues(srt, 10);
  assert.deepEqual(
    c.map((x) => [x.start, x.end, x.text]),
    [
      [1, 2.5, 'Hello'],
      [3, 4, 'World'],
    ],
  );
  const plain = parseCues('[Verse]\nThe first lyric line is quite long\n\nShort\n', 10);
  assert.equal(plain.length, 2);
  assert.ok(plain[0].end - plain[0].start > plain[1].end - plain[1].start, 'longer lines last longer');
  assert.ok(plain[1].end <= 10);
  assert.match(toSrt(c), /^1\n00:00:01,000 --> 00:00:02,500\nHello\n/);
});

test('final cut: crossfade + background music + fade-out + soft subtitle track', async () => {
  const { composeVideo, parseCues } = await import('../src/videotools.ts');
  const a = clip('ca.mp4', 2, 'red', true);
  const b = clip('cb.mp4', 2, 'blue', false);
  const bgm = path.join(dir, 'bgm.m4a');
  assert.equal(spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=1.5', bgm]).status, 0);
  const out = path.join(dir, 'film.mp4');
  const v = await composeVideo([a, b], out, {
    transition: 'fade',
    transitionSeconds: 0.5,
    bgm,
    duck: true,
    fadeOut: 0.5,
    subtitles: parseCues('First line\nSecond line', 3.5),
  });
  assert.ok(Math.abs(v.seconds - 3.5) < 0.2, `seconds ${v.seconds}`);
  assert.ok(v.hasAudio);
  assert.ok(v.srt && fs.existsSync(v.srt));
  const streams = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', out], {
    encoding: 'utf8',
  }).stdout;
  assert.match(streams, /subtitle/);
  const cut = await composeVideo([a, b], path.join(dir, 'film2.mp4'), { transition: 'cut', keepAudio: false, bgm });
  assert.ok(Math.abs(cut.seconds - 4) < 0.2, `cut ${cut.seconds}`);
});

test('outpaint pre-processing: source centered, padded to the target aspect (grey fill), even dimensions', async () => {
  const { padToAspect, probeImage } = await import('../src/videotools.ts');
  const src = path.join(dir, 'sq.png');
  assert.equal(
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=400x400', '-frames:v', '1', src]).status,
    0,
  );
  const out = path.join(dir, 'pad.png');
  const r = await padToAspect(src, [9, 16], out);
  assert.deepEqual([r.width, r.height, r.grew], [400, 712, true]);
  assert.deepEqual([probeImage(out).width, probeImage(out).height], [400, 712]);
  const wide = await padToAspect(src, [16, 9], path.join(dir, 'pad2.png'));
  assert.deepEqual([wide.width, wide.height], [712, 400]);
  assert.equal((await padToAspect(src, [1, 1], path.join(dir, 'pad3.png'))).grew, false);
});
