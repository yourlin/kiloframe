/**
 * Local video tools (ffmpeg, no cloud resources): frame grab, trim, join.
 * Used by the video.frame / video.trim nodes, video extend (video.extend) and the quick actions in the asset detail view.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg } from './media.ts';

export interface VideoInfo {
  seconds: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
}

export function probeVideo(file: string): VideoInfo {
  const r = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate:format=duration', '-of', 'json', file],
    { encoding: 'utf8', timeout: 30_000 },
  );
  const d = JSON.parse(r.stdout || '{}') as { streams?: any[]; format?: { duration?: string } };
  const v = d.streams?.find((s) => s.codec_type === 'video') ?? {};
  const [n, den] = String(v.r_frame_rate ?? '25/1')
    .split('/')
    .map(Number);
  return {
    seconds: Number(d.format?.duration) || 0,
    width: Number(v.width) || 0,
    height: Number(v.height) || 0,
    fps: den ? n / den : n || 25,
    hasAudio: !!d.streams?.some((s) => s.codec_type === 'audio'),
  };
}

export interface MediaInfo {
  /** Container format, e.g. mov,mp4 */
  container?: string;
  /** Overall bit rate, bits/s */
  bitrate?: number;
  video?: { codec: string; profile?: string; pixFmt?: string; bitrate?: number };
  audio?: { codec: string; bitrate?: number; sampleRate?: number; channels?: number };
}
const CODEC_NAMES: Record<string, string> = {
  h264: 'H.264',
  hevc: 'H.265',
  av1: 'AV1',
  vp9: 'VP9',
  vp8: 'VP8',
  prores: 'ProRes',
  aac: 'AAC',
  mp3: 'MP3',
  opus: 'Opus',
  flac: 'FLAC',
  pcm_s16le: 'PCM',
  mov_text: 'mov_text',
};
export const codecName = (c: string) => CODEC_NAMES[c] ?? c.toUpperCase();
/** Codecs and bit rates (for the work's facts) */
/** A media file's length in seconds, or 0 when ffprobe cannot tell */
export function probeSeconds(file: string): number {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], {
    encoding: 'utf8',
    timeout: 30_000,
  });
  const s = Number((r.stdout || '').trim());
  return Number.isFinite(s) && s > 0 ? s : 0;
}

export function probeMedia(file: string): MediaInfo {
  const r = spawnSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,codec_name,profile,pix_fmt,bit_rate,sample_rate,channels:format=format_name,bit_rate',
      '-of',
      'json',
      file,
    ],
    { encoding: 'utf8', timeout: 30_000 },
  );
  const d = JSON.parse(r.stdout || '{}') as { streams?: any[]; format?: { format_name?: string; bit_rate?: string } };
  const v = d.streams?.find((s) => s.codec_type === 'video');
  const a = d.streams?.find((s) => s.codec_type === 'audio');
  const n = (x: unknown) => (Number(x) > 0 ? Number(x) : undefined);
  return {
    container: d.format?.format_name,
    bitrate: n(d.format?.bit_rate),
    ...(v ? { video: { codec: codecName(String(v.codec_name)), profile: v.profile, pixFmt: v.pix_fmt, bitrate: n(v.bit_rate) } } : {}),
    ...(a
      ? { audio: { codec: codecName(String(a.codec_name)), bitrate: n(a.bit_rate), sampleRate: n(a.sample_rate), channels: n(a.channels) } }
      : {}),
  };
}

export type FrameAt = 'first' | 'last' | number;
/** Grab one frame as PNG. at: first / last / seconds (past the end -> last frame) */
export async function extractFrame(src: string, at: FrameAt, out: string) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const info = probeVideo(src);
  if (at === 'last' || (typeof at === 'number' && info.seconds && at >= info.seconds - 0.05)) {
    // Decode the last second; -update 1 keeps overwriting the output so the real last frame remains
    await ffmpeg(['-sseof', '-1', '-i', src, '-update', '1', '-frames:v', '9999', out], 120_000);
  } else {
    const t = at === 'first' ? 0 : Math.max(0, at);
    await ffmpeg(['-ss', t.toFixed(3), '-i', src, '-frames:v', '1', out], 120_000);
  }
  if (!fs.existsSync(out)) throw new Error('Failed to grab frame');
  return { ...probeImage(out), at: at === 'first' ? 0 : at === 'last' ? info.seconds : at };
}

export function probeImage(file: string) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], {
    encoding: 'utf8',
  });
  const [w, h] = r.stdout.trim().split(',').map(Number);
  return { width: w || 0, height: h || 0 };
}

/** Trim [start, start + duration); no duration = to the end. Re-encodes so any start time is exact */
export async function trimVideo(src: string, start: number, duration: number | undefined, out: string) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const info = probeVideo(src);
  if (info.seconds && start >= info.seconds)
    throw new Error(`Start time ${start}s is beyond the video duration ${info.seconds.toFixed(1)}s`);
  const s = Math.max(0, start);
  const d = duration && duration > 0 ? Math.min(duration, info.seconds - s) : info.seconds - s;
  if (!(d > 0.04)) throw new Error('The trimmed clip has zero length');
  await ffmpeg(
    [
      '-ss',
      s.toFixed(3),
      '-i',
      src,
      '-t',
      d.toFixed(3),
      '-c:v',
      'libx264',
      '-crf',
      '17',
      '-preset',
      'medium',
      '-pix_fmt',
      'yuv420p',
      ...(info.hasAudio ? ['-c:a', 'aac', '-b:a', '192k'] : ['-an']),
      '-movflags',
      '+faststart',
      out,
    ],
    600_000,
  );
  return { ...probeVideo(out), start: s };
}

/**
 * Join videos in order (size / frame rate follow the first clip; clips without audio get silence to keep A/V in sync).
 * skipFirstFrame: when extending, the next clip's first frame equals the previous clip's last frame; drop it to avoid a one-frame stall.
 */
export async function concatVideos(srcs: string[], out: string, opts: { skipFirstFrame?: boolean } = {}) {
  if (srcs.length === 0) throw new Error('No videos to join');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const infos = srcs.map(probeVideo);
  const { width, height } = infos[0];
  const fps = Math.round(infos[0].fps) || 25;
  const anyAudio = infos.some((i) => i.hasAudio);
  const inputs: string[] = [];
  srcs.forEach((s) => inputs.push('-i', s));
  const parts: string[] = [];
  infos.forEach((info, i) => {
    const trimFirst = opts.skipFirstFrame && i > 0 ? `trim=start_frame=1,setpts=PTS-STARTPTS,` : '';
    parts.push(
      `[${i}:v]${trimFirst}scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p[v${i}]`,
    );
    if (anyAudio) {
      const cut = opts.skipFirstFrame && i > 0 ? `atrim=start=${(1 / fps).toFixed(4)},asetpts=PTS-STARTPTS,` : '';
      if (info.hasAudio) parts.push(`[${i}:a]${cut}aresample=48000,aformat=channel_layouts=stereo[a${i}]`);
      else {
        // Clip without audio: generate silence of the same length
        const dur = Math.max(0.04, info.seconds - (opts.skipFirstFrame && i > 0 ? 1 / fps : 0));
        parts.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${dur.toFixed(3)}[a${i}]`);
      }
    }
  });
  const chain = infos.map((_, i) => `[v${i}]${anyAudio ? `[a${i}]` : ''}`).join('');
  parts.push(`${chain}concat=n=${srcs.length}:v=1:a=${anyAudio ? 1 : 0}[v]${anyAudio ? '[a]' : ''}`);
  await ffmpeg(
    [
      ...inputs,
      '-filter_complex',
      parts.join(';'),
      '-map',
      '[v]',
      ...(anyAudio ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '192k'] : []),
      '-c:v',
      'libx264',
      '-crf',
      '17',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      out,
    ],
    1_800_000,
  );
  return probeVideo(out);
}

/**
 * Grid split: cut a rows×cols collage into single cells (with the "multi-angle 3×3 / 2×2 storyboard" presets this yields
 * several shot first frames in one generation). inset: fraction cropped from each cell edge to remove the dividers.
 */
export async function splitGrid(src: string, rows: number, cols: number, outDir: string, inset = 0.006) {
  fs.mkdirSync(outDir, { recursive: true });
  const { width, height } = probeImage(src);
  if (!width || !height) throw new Error('Failed to read image size');
  const cw = Math.floor(width / cols),
    ch = Math.floor(height / rows);
  const dx = Math.round(cw * inset),
    dy = Math.round(ch * inset);
  const cells: { path: string; row: number; col: number; width: number; height: number }[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const w = cw - 2 * dx,
        h = ch - 2 * dy;
      const out = path.join(outDir, `cell_${r * cols + c + 1}.png`);
      await ffmpeg(['-i', src, '-vf', `crop=${w}:${h}:${c * cw + dx}:${r * ch + dy}`, '-frames:v', '1', out], 60_000);
      cells.push({ path: out, row: r + 1, col: c + 1, width: w, height: h });
    }
  return cells;
}

// ---------------- Final cut: join + transitions + music (auto ducking) + soft subtitles ----------------
export interface Cue {
  start: number;
  end: number;
  text: string;
}
const ts = (s: number) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const h = Math.floor(ms / 3_600_000),
    m = Math.floor((ms % 3_600_000) / 60_000),
    sec = Math.floor((ms % 60_000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};
export const toSrt = (cues: Cue[]) => cues.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.text}\n`).join('\n');

/**
 * Subtitle text -> timeline: use SRT timecodes if present; otherwise one cue per line, spread over the whole video by length
 * (section markers such as [Verse] and blank lines are ignored).
 */
export function parseCues(text: string, total: number): Cue[] {
  const t = text.replace(/\r\n/g, '\n').trim();
  if (!t) return [];
  const re = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;
  if (re.test(t)) {
    const sec = (h: string, m: string, s: string, ms: string) => +h * 3600 + +m * 60 + +s + +ms.padEnd(3, '0') / 1000;
    return t
      .split(/\n\s*\n/)
      .map((block) => {
        const lines = block.split('\n');
        const i = lines.findIndex((l) => re.test(l));
        if (i < 0) return null;
        const m = re.exec(lines[i])!;
        return {
          start: sec(m[1], m[2], m[3], m[4]),
          end: sec(m[5], m[6], m[7], m[8]),
          text: lines
            .slice(i + 1)
            .join('\n')
            .trim(),
        };
      })
      .filter((c): c is Cue => !!c && !!c.text && c.end > c.start);
  }
  const lines = t
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^\[.*\]$/.test(l));
  if (!lines.length || !(total > 0)) return [];
  const weight = lines.map((l) => Math.max(4, [...l].length));
  const sum = weight.reduce((a, b) => a + b, 0);
  let at = 0;
  return lines.map((l, i) => {
    const d = (weight[i] / sum) * total;
    const c = { start: at, end: Math.min(total, at + d - 0.05), text: l };
    at += d;
    return c;
  });
}

export interface ComposeOpts {
  transition?: 'cut' | 'fade';
  transitionSeconds?: number;
  bgm?: string;
  bgmVolume?: number;
  bgmOffset?: number;
  keepAudio?: boolean;
  duck?: boolean;
  fadeOut?: number;
  subtitles?: Cue[];
  /** Integrated loudness target in LUFS (EBU R128, e.g. -16 for online video); 0 / undefined = leave levels as they are */
  loudness?: number;
}

/** Final cut: join in order (cut / dissolve) -> music (looped to length, optionally ducked under original audio) -> fade out -> soft subtitle track */
export async function composeVideo(clips: string[], out: string, o: ComposeOpts = {}) {
  if (!clips.length) throw new Error('At least one video is required');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const infos = clips.map(probeVideo);
  const { width, height } = infos[0];
  const fps = Math.round(infos[0].fps) || 24;
  const fade = o.transition === 'fade' && clips.length > 1;
  const td = fade ? Math.min(o.transitionSeconds ?? 0.5, ...infos.map((i) => i.seconds / 3)) : 0;
  const parts: string[] = [];
  const args: string[] = [];
  clips.forEach((c) => args.push('-i', c));
  infos.forEach((info, i) => {
    parts.push(
      `[${i}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p,settb=AVTB[v${i}]`,
    );
    parts.push(
      info.hasAudio
        ? `[${i}:a]aresample=48000,aformat=channel_layouts=stereo:sample_fmts=fltp[a${i}]`
        : `anullsrc=r=48000:cl=stereo,atrim=duration=${info.seconds.toFixed(3)},aformat=sample_fmts=fltp[a${i}]`,
    );
  });
  let total = infos.reduce((a, i) => a + i.seconds, 0) - td * (clips.length - 1);
  if (fade) {
    let v = 'v0',
      a = 'a0',
      off = 0;
    for (let i = 1; i < clips.length; i++) {
      off += infos[i - 1].seconds - td;
      parts.push(`[${v}][v${i}]xfade=transition=fade:duration=${td.toFixed(3)}:offset=${off.toFixed(3)}[vx${i}]`);
      parts.push(`[${a}][a${i}]acrossfade=d=${td.toFixed(3)}[ax${i}]`);
      v = `vx${i}`;
      a = `ax${i}`;
    }
    parts.push(`[${v}]null[vcat]`, `[${a}]anull[acat]`);
  } else {
    parts.push(`${infos.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${clips.length}:v=1:a=1[vcat][acat]`);
  }
  // Music
  let aout = 'acat';
  if (o.bgm) {
    const bi = clips.length;
    args.push('-stream_loop', '-1', ...(o.bgmOffset ? ['-ss', String(o.bgmOffset)] : []), '-i', o.bgm);
    const vol = Math.max(0, Math.min(2, o.bgmVolume ?? 0.6));
    parts.push(
      `[${bi}:a]aresample=48000,aformat=channel_layouts=stereo:sample_fmts=fltp,atrim=duration=${total.toFixed(3)},volume=${vol}[bgm]`,
    );
    if (o.keepAudio === false) aout = 'bgm';
    else if (o.duck !== false) {
      // Duck the music when original audio (dialogue / singing) is present
      parts.push(`[acat]asplit=2[main][side]`, `[bgm][side]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[bgmd]`);
      parts.push(`[main][bgmd]amix=inputs=2:duration=first:normalize=0[amix]`);
      aout = 'amix';
    } else {
      parts.push(`[acat][bgm]amix=inputs=2:duration=first:normalize=0[amix]`);
      aout = 'amix';
    }
  } else if (o.keepAudio === false) {
    parts.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${total.toFixed(3)}[mute]`);
    aout = 'mute';
  }
  // With original audio muted nobody consumes [acat]: it must go to anullsink, or ffmpeg fails with "Error binding filtergraph inputs/outputs"
  if (o.keepAudio === false) parts.push('[acat]anullsink');
  // Fade out at the end
  let vout = 'vcat';
  const fo = Math.min(o.fadeOut ?? 0, total / 2);
  if (fo > 0) {
    parts.push(
      `[vcat]fade=t=out:st=${(total - fo).toFixed(3)}:d=${fo.toFixed(3)}[vf]`,
      `[${aout}]afade=t=out:st=${(total - fo).toFixed(3)}:d=${fo.toFixed(3)}[af]`,
    );
    vout = 'vf';
    aout = 'af';
  }
  // Loudness normalisation (single-pass loudnorm, true peak -1.5 dBTP), last in the audio chain
  if (o.loudness && o.loudness < 0 && aout) {
    parts.push(`[${aout}]loudnorm=I=${o.loudness}:TP=-1.5:LRA=11,aresample=48000[aln]`);
    aout = 'aln';
  }
  // Soft subtitles (mp4 mov_text track, toggleable in players)
  let srt: string | null = null;
  if (o.subtitles?.length) {
    srt = out.replace(/\.mp4$/, '') + '.srt';
    fs.writeFileSync(srt, toSrt(o.subtitles));
    args.push('-i', srt);
  }
  const subIndex = clips.length + (o.bgm ? 1 : 0);
  await ffmpeg(
    [
      ...args,
      '-filter_complex',
      parts.join(';'),
      '-map',
      `[${vout}]`,
      '-map',
      `[${aout}]`,
      ...(srt ? ['-map', `${subIndex}:s`, '-c:s', 'mov_text', '-metadata:s:s:0', 'language=chi'] : []),
      '-c:v',
      'libx264',
      '-crf',
      '17',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-t',
      total.toFixed(3),
      '-movflags',
      '+faststart',
      out,
    ],
    1_800_000,
  );
  if (o.loudness && o.loudness < 0) await trimLoudness(out, o.loudness, !!srt);
  total = probeVideo(out).seconds || total;
  return { ...probeVideo(out), srt, seconds: total };
}

/** Integrated loudness (LUFS) of a file's audio, via ffmpeg's EBU R128 meter */
export function measureLoudness(file: string): number | null {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'ebur128', '-f', 'null', '-'], {
    encoding: 'utf8',
    timeout: 300_000,
  });
  const m = /Summary:[\s\S]*?I:\s*(-?[\d.]+)\s*LUFS/.exec(r.stderr ?? '');
  return m ? Number(m[1]) : null;
}

/** Single-pass loudnorm lands within about 1 LU: measure and correct the remaining gain (video stream copied) */
async function trimLoudness(file: string, target: number, subs: boolean) {
  const lufs = measureLoudness(file);
  if (lufs === null || !Number.isFinite(lufs) || lufs < -70 || Math.abs(lufs - target) < 0.3) return;
  const tmp = file.replace(/\.mp4$/, '.gain.mp4');
  await ffmpeg(
    [
      '-i',
      file,
      '-map',
      '0',
      '-c',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-af',
      `volume=${(target - lufs).toFixed(2)}dB,alimiter=limit=0.84:level=false`,
      ...(subs ? ['-c:s', 'mov_text'] : []),
      '-movflags',
      '+faststart',
      tmp,
    ],
    600_000,
  );
  fs.renameSync(tmp, file);
}

/** Outpaint pre-processing: center the source on a canvas of the target aspect, fill the border with neutral gray (for the image-edit model to complete) */
export async function padToAspect(src: string, aspect: [number, number], out: string) {
  const { width: w, height: h } = probeImage(src);
  if (!w || !h) throw new Error('Failed to read image size');
  const [a, b] = aspect;
  let W = w,
    H = h;
  if (w / h < a / b) W = Math.round((h * a) / b);
  else H = Math.round((w * b) / a);
  W += W % 2;
  H += H % 2;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await ffmpeg(['-i', src, '-vf', `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x808080`, '-frames:v', '1', out], 60_000);
  return { width: W, height: H, grew: W !== w || H !== h };
}
