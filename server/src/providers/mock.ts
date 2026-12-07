import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import {
  LIPSYNC_MAX_SECONDS,
  isAsr,
  isCutout,
  isSeparate,
  isTts,
  isUpscale,
  type ImageRequest,
  type VideoRequest,
} from '@kiloframe/shared';
import { getSetting } from '../settings.ts';
import { tl } from '../lang.ts';
import { type GenerationProvider, type ProviderResult, type ProviderCallbacks, sleep } from './types.ts';

/**
 * Offline demo provider: no GPU / AWS needed. Simulates the cloud stages and produces placeholder works
 * (chord WAV / procedural PNG / ffmpeg-composed MP4) so the whole UI can be tried before deploying endpoints.
 */
export const mockProvider: GenerationProvider = {
  kind: 'mock',
  async run(job, cb, signal): Promise<ProviderResult> {
    const cfg = getSetting('mock');
    fs.mkdirSync(job.outDir, { recursive: true });
    const started = Date.now();
    const stages: Record<string, [string, string, number, number][]> = {
      music: [
        ['loading', 'Loading model', 0, 0.05],
        ['planning', 'Planning score', 0.05, 0.25],
        ['semantic', 'Generating song', 0.25, 0.75],
        ['synthesizing', 'Synthesizing audio', 0.75, 0.9],
        ['decoding', 'Decoding audio', 0.9, 0.97],
        ['uploading', 'Uploading', 0.97, 1],
      ],
      image: [
        ['loading', 'Loading pipeline', 0, 0.15],
        ['denoising', 'Denoising', 0.15, 0.95],
        ['uploading', 'Uploading', 0.95, 1],
      ],
      video: [
        ['loading', 'Loading', 0, 0.02],
        ['encoding', 'Encoding context', 0.02, 0.1],
        ['denoising', 'Denoising', 0.1, 0.92],
        ['decoding', 'Decoding video/audio', 0.92, 0.97],
        ['uploading', 'Uploading', 0.97, 1],
      ],
    };
    let list = stages[job.module];
    if (job.module === 'music' && job.request.mode === 'plan') list = list.slice(0, 2);
    await simulate(job.jobId, list, cb, signal, cfg.stepMs, started, job.module === 'music' && job.request.mode === 'plan' ? 0.25 : 1);
    if (job.module === 'music') {
      const req = job.request;
      const abc = req.abc ?? fakeAbc(req.seed, req.cot);
      if (req.mode === 'plan') return { files: [], abc };
      const p = path.join(job.outDir, 'audio.wav');
      fs.writeFileSync(p, renderWav(req.seed, cfg.musicSeconds));
      return {
        files: [{ path: p, kind: 'audio', format: 'wav', seconds: cfg.musicSeconds, sampleRate: 48000 }],
        abc,
        meta: { mock: true },
      };
    }
    if ('audio' in job && (job.request as any).task === 'avatar') {
      // Demo digital human: still portrait + original audio (the cloud uses InfiniteTalk).
      const out = path.join(job.outDir, 'video.mp4');
      const sec = Math.min(60, probeSeconds(job.audio) ?? 4);
      await runFfmpeg(
        [
          '-y',
          '-loop',
          '1',
          '-i',
          job.source,
          '-i',
          job.audio,
          '-t',
          String(sec),
          '-r',
          '25',
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-shortest',
          out,
        ],
        signal,
      );
      const [w, h] = probeSize(out);
      return {
        files: [{ path: out, kind: 'video', format: 'mp4', width: w, height: h, seconds: probeSeconds(out), fps: 25 }],
        meta: { mock: true, task: 'avatar' },
      };
    }
    if ('audio' in job) {
      // Demo lip-sync: mouth unchanged; just swaps the audio in with the same duration rules (the cloud uses LatentSync).
      const r = job.request;
      const out = path.join(job.outDir, 'video.mp4');
      const off = Math.max(0, Number(r.audio_offset) || 0);
      const vsec = probeSeconds(job.source) ?? 0;
      const asec = Math.max(0, (probeSeconds(job.audio) ?? 0) - off);
      const sec = Math.min(LIPSYNC_MAX_SECONDS, r.fit === 'audio' ? asec : vsec);
      if (!(sec > 0))
        throw new Error(
          r.fit === 'audio'
            ? tl(job.jobId, '音频起点之后没有内容', 'No audio after the start offset')
            : tl(job.jobId, '视频没有画面', 'The video has no frames'),
        );
      await runFfmpeg(
        [
          '-y',
          ...(r.fit === 'audio' ? ['-stream_loop', '-1'] : []),
          '-i',
          job.source,
          '-ss',
          String(off),
          '-i',
          job.audio,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-af',
          `apad=whole_dur=${sec}`,
          '-t',
          String(sec),
          '-r',
          '25',
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          out,
        ],
        signal,
      );
      const [w, h] = probeSize(out);
      cb.log(`[mock] lip-sync (audio replaced only) ${sec.toFixed(1)}s → ${w}×${h}`);
      return {
        files: [{ path: out, kind: 'video', format: 'mp4', width: w, height: h, seconds: probeSeconds(out), fps: 25 }],
        meta: { mock: true, task: 'lipsync' },
      };
    }
    if (isTts(job.request)) {
      // Demo voice-over: a tone whose length follows the text length (the cloud uses a real TTS model).
      const sec = Math.min(60, Math.max(1.5, [...job.request.text].length * 0.22));
      const out = path.join(job.outDir, 'voice.wav');
      await runFfmpeg(
        ['-y', '-f', 'lavfi', '-i', `sine=frequency=330:duration=${sec.toFixed(2)}`, '-ar', '24000', '-ac', '1', out],
        signal,
      );
      return { files: [{ path: out, kind: 'audio', format: 'wav', seconds: sec, sampleRate: 24000 }], meta: { mock: true, task: 'tts' } };
    }
    if ('source' in job && isAsr(job.request)) {
      const sec = probeSeconds(job.source) ?? 4;
      const segments = [
        {
          start: 0,
          end: Math.min(sec, 2),
          text: tl(job.jobId, '（演示模式）这里是识别出的第一句', '(Demo mode) This is the first recognised line'),
        },
        ...(sec > 2.5
          ? [
              {
                start: 2.2,
                end: Math.min(sec, 4.5),
                text: tl(
                  job.jobId,
                  '（演示模式）部署语音能力后会给出真实字幕',
                  '(Demo mode) Deploy the speech capability to get real subtitles',
                ),
              },
            ]
          : []),
      ];
      const ts = (x: number) => new Date(x * 1000).toISOString().slice(11, 23).replace('.', ',');
      const srt = segments.map((g, i) => `${i + 1}\n${ts(g.start)} --> ${ts(g.end)}\n${g.text}\n`).join('\n');
      return {
        files: [],
        meta: { mock: true, task: 'asr', transcript: { text: segments.map((g) => g.text).join('\n'), srt, language: 'zh', segments } },
      };
    }
    if ('source' in job && isSeparate(job.request)) {
      // Demo separation: vocals = mid band of the source, instrumental = low band (the cloud uses Mel-Band RoFormer / Demucs).
      const names = job.request.mode === '4stems' ? ['vocals', 'drums', 'bass', 'other'] : ['vocals', 'instrumental'];
      const files = [];
      for (const [i, n] of names.entries()) {
        const out = path.join(job.outDir, `${n}.wav`);
        const af = ['highpass=f=300,lowpass=f=3400', 'lowpass=f=250', 'lowpass=f=120', 'highpass=f=3000'][i] ?? 'anull';
        await runFfmpeg(['-y', '-i', job.source, '-vn', '-af', af, '-ac', '2', '-ar', '44100', out], signal);
        files.push({ path: out, kind: 'audio' as const, name: n, format: 'wav', seconds: probeSeconds(out), sampleRate: 44100 });
      }
      return { files, meta: { mock: true, task: 'separate' } };
    }
    if ('source' in job && isCutout(job.request)) {
      // Demo cutout: near-white background becomes transparent (the cloud uses a segmentation model).
      const out = path.join(job.outDir, 'image_0.png');
      await runFfmpeg(['-y', '-i', job.source, '-vf', 'format=rgba,colorkey=0xFFFFFF:0.25:0.1', '-frames:v', '1', out], signal);
      const [w, h] = probeSize(out);
      return { files: [{ path: out, kind: 'image', format: 'png', width: w, height: h }], meta: { mock: true, task: 'cutout' } };
    }
    if ('source' in job && isUpscale(job.request)) {
      // Demo upscale: ffmpeg Lanczos scaling (the cloud uses Real-ESRGAN).
      const { kind, scale, target } = job.request;
      const out = path.join(job.outDir, kind === 'video' ? 'video.mp4' : 'image_0.png');
      const cap = kind === 'video' ? 3840 : 8192;
      const vf = target
        ? `scale='if(gte(iw,ih),${Math.min(target, cap)},-2)':'if(gte(iw,ih),-2,${Math.min(target, cap)})':flags=lanczos`
        : `scale=trunc(iw*${scale ?? 2}/2)*2:trunc(ih*${scale ?? 2}/2)*2:flags=lanczos`;
      await runFfmpeg(
        kind === 'video'
          ? ['-y', '-i', job.source, '-vf', vf, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'copy', out]
          : ['-y', '-i', job.source, '-vf', vf, '-frames:v', '1', out],
        signal,
      );
      const [w, h] = probeSize(out);
      cb.log(`[mock] upscaled ${kind} ${target ? `→ long edge ${target}` : `×${scale ?? 2}`} → ${w}×${h}`);
      return {
        files: [
          kind === 'video'
            ? { path: out, kind: 'video', format: 'mp4', width: w, height: h, seconds: probeSeconds(out), fps: 24 }
            : { path: out, kind: 'image', format: 'png', width: w, height: h },
        ],
        meta: { mock: true, task: 'upscale' },
      };
    }
    if (job.module === 'image') {
      const r = job.request as ImageRequest;
      const files = Array.from({ length: Math.max(1, Math.min(4, r.num_images)) }, (_, i) => {
        const w = Math.min(r.width, 1024),
          h = Math.round((Math.min(r.width, 1024) * r.height) / r.width);
        const p = path.join(job.outDir, `image_${i}.png`);
        fs.writeFileSync(p, renderPng(w, h, hash(r.prompt) + r.seed + i));
        return { path: p, kind: 'image' as const, format: 'png', width: w, height: h };
      });
      return { files, meta: { mock: true } };
    }
    const r = job.request as Omit<VideoRequest, 'conditions'>;
    const p = path.join(job.outDir, 'video.mp4');
    const seconds = Math.min(r.target.duration_seconds, cfg.videoSeconds);
    const [w, h] = aspectWH(r.target.aspect_ratio, 432);
    await ffmpegVideo(p, w, h, seconds, hash(r.prompt) + r.seed, signal);
    cb.log(`[mock] rendered ${seconds}s ${w}x${h} placeholder video`);
    return {
      files: [{ path: p, kind: 'video', format: 'mp4', seconds, width: w, height: h, fps: 24 }],
      meta: { mock: true, task: r.task },
    };
  },
};

async function simulate(
  jobId: string,
  list: [string, string, number, number][],
  cb: ProviderCallbacks,
  signal: AbortSignal,
  stepMs: number,
  started: number,
  scale: number,
) {
  for (const [stage, label, from, to] of list) {
    const steps = stage === 'semantic' || stage === 'denoising' ? 28 : 6;
    for (let i = 0; i <= steps; i++) {
      await sleep(stepMs, signal);
      const f = i / steps;
      cb.onProgress({
        stage,
        stage_label: label,
        progress: Math.min(1, (from + (to - from) * f) / scale),
        completed: i,
        total: steps,
        unit: stage === 'semantic' ? 'tokens' : 'steps',
        elapsed: (Date.now() - started) / 1000,
        message: `${tl(jobId, '[演示]', '[Demo]')} ${label}`,
      });
    }
  }
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

function aspectWH(aspect: string, short: number): [number, number] {
  const [a, b] = aspect === 'auto' ? [16, 9] : aspect.split(':').map(Number);
  const even = (x: number) => Math.round(x / 2) * 2;
  return a >= b ? [even((short * a) / b), short] : [short, even((short * b) / a)];
}

function runFfmpeg(args: string[], signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    const onAbort = () => p.kill('SIGKILL');
    signal.addEventListener('abort', onAbort, { once: true });
    p.on('error', reject);
    p.on('close', (code) => {
      signal.removeEventListener('abort', onAbort);
      if (code === 0) resolve();
      else reject(new Error(err.trim() || `ffmpeg exited with ${code}`));
    });
  });
}
function probeSize(file: string): [number, number] {
  const r = spawnSync(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file],
    {
      encoding: 'utf8',
    },
  );
  const [w, h] = r.stdout.trim().split(',').map(Number);
  return [w || 0, h || 0];
}
function probeSeconds(file: string) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  return Number(r.stdout.trim()) || undefined;
}

function ffmpegVideo(out: string, w: number, h: number, seconds: number, seed: number, signal: AbortSignal) {
  const hue = seed % 360;
  const args = [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `gradients=s=${w}x${h}:c0=0x${col(hue)}:c1=0x${col(hue + 120)}:x0=0:y0=0:x1=${w}:y1=${h}:speed=0.02:d=${seconds}:r=24`,
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${220 + (seed % 5) * 55}:sample_rate=32000:duration=${seconds}`,
    '-ac',
    '2',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-shortest',
    out,
  ];
  return new Promise<void>((resolve, reject) => {
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => {
      err = (err + d).slice(-2000);
    });
    signal.addEventListener('abort', () => p.kill('SIGKILL'), { once: true });
    p.on('error', () => reject(new Error('Demo mode needs ffmpeg installed locally to make videos (brew install ffmpeg)')));
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg failed: ${err}`))));
  });
}
function col(h: number) {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (0.6 - 0.35 * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

// ---- PNG: procedural "ink on paper" pattern ----
function renderPng(w: number, h: number, seed: number): Buffer {
  let s = seed >>> 0;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const blobs = Array.from({ length: 7 }, () => ({
    x: rnd() * w,
    y: rnd() * h,
    r: (0.15 + rnd() * 0.35) * Math.min(w, h),
    c: [
      [217, 67, 43],
      [44, 74, 138],
      [47, 111, 98],
      [232, 180, 60],
      [28, 26, 23],
    ][Math.floor(rnd() * 5)],
  }));
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      let r = 244,
        g = 240,
        b = 230; // paper colour
      for (const bl of blobs) {
        const d = Math.hypot(x - bl.x, y - bl.y) / bl.r;
        if (d < 1) {
          const a = (1 - d) ** 1.6 * 0.85;
          r = r * (1 - a) + bl.c[0] * a;
          g = g * (1 - a) + bl.c[1] * a;
          b = b * (1 - a) + bl.c[2] * a;
        }
      }
      const grain = (rnd() - 0.5) * 10;
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = clamp(r + grain);
      raw[o + 1] = clamp(g + grain);
      raw[o + 2] = clamp(b + grain);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Buffer) {
  let c = 0xffffffff;
  for (const x of b) c = CRC_TABLE[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---- Music: arpeggiated chord WAV ----
function fakeAbc(seed: number, cot: string) {
  const prog = [
    ['C', 'Am', 'F', 'G'],
    ['Am', 'F', 'C', 'G'],
    ['Dm', 'G', 'C', 'Am'],
  ][seed % 3];
  const bar = (c: string) => (cot === 'full' ? `"${c}"` : '') + 'c2 e2 g2 e2';
  return `X:1\nT:Mock plan (seed ${seed})\nM:4/4\nL:1/8\nQ:1/4=104\nK:C\n%%section Verse\n| ${prog.map(bar).join(' | ')} |\n%%section Chorus\n| ${prog.map(bar).join(' | ')} |]\n`;
}
function renderWav(seed: number, seconds: number): Buffer {
  const sr = 48000,
    ch = 2,
    n = Math.floor(sr * seconds);
  const buf = Buffer.alloc(44 + n * ch * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * ch * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(ch, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * ch * 2, 28);
  buf.writeUInt16LE(ch * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * ch * 2, 40);
  const roots = [
    [261.63, 329.63, 392.0],
    [220.0, 261.63, 329.63],
    [174.61, 220.0, 261.63],
    [196.0, 246.94, 293.66],
  ];
  const shift = 2 ** (((seed % 7) - 3) / 12),
    beat = 60 / (96 + (seed % 5) * 8),
    barLen = beat * 4;
  const q = (x: number) => Math.max(-32768, Math.min(32767, Math.round(x * 26000)));
  for (let i = 0; i < n; i++) {
    const t = i / sr,
      chord = roots[Math.floor(t / barLen) % 4],
      step = Math.floor(t / (beat / 2)),
      tIn = t % (beat / 2);
    const note = chord[step % 3] * shift * (step % 6 >= 3 ? 2 : 1);
    let v = 0.22 * Math.exp(-tIn * 6) * (Math.sin(2 * Math.PI * note * t) + 0.3 * Math.sin(4 * Math.PI * note * t));
    v += (0.08 * chord.reduce((a, f) => a + Math.sin(2 * Math.PI * f * shift * 0.5 * t), 0)) / 3;
    const kt = t % beat;
    v += 0.35 * Math.exp(-kt * 30) * Math.sin(2 * Math.PI * (50 + 80 * Math.exp(-kt * 40)) * kt);
    v *= Math.min(1, t / 0.5, (seconds - t) / 1.5);
    const pan = 0.5 + 0.3 * Math.sin((2 * Math.PI * t) / barLen);
    buf.writeInt16LE(q(v * (1 - pan) * 1.4), 44 + i * 4);
    buf.writeInt16LE(q(v * pan * 1.4), 46 + i * 4);
  }
  return buf;
}
