// Sound effects for code-animation scenes: a small set synthesised with ffmpeg (no samples, no licences), cached as
// WAV in data/motion-sfx. Scenes list them as "<seconds> <name> [volume]" lines; they are mixed into the scene's audio.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config.ts';
import { ffmpeg } from '../media.ts';

const DIR = path.join(DATA_DIR, 'motion-sfx');
/** name -> ffmpeg lavfi source (48 kHz mono) */
const RECIPES: Record<string, string> = {
  whoosh:
    'anoisesrc=d=0.7:color=pink:a=0.6:r=48000,highpass=f=350,lowpass=f=3500,afade=t=in:d=0.32:curve=qsin,afade=t=out:st=0.34:d=0.36:curve=qsin',
  swish: 'anoisesrc=d=0.35:color=white:a=0.35:r=48000,highpass=f=1500,afade=t=in:d=0.12,afade=t=out:st=0.12:d=0.23',
  pop: 'sine=f=520:d=0.14:r=48000,afade=t=out:st=0.005:d=0.135:curve=exp,volume=0.8',
  click: 'sine=f=2200:d=0.035:r=48000,afade=t=out:st=0:d=0.035:curve=exp,volume=0.6',
  tick: 'sine=f=3400:d=0.02:r=48000,afade=t=out:st=0:d=0.02:curve=exp,volume=0.45',
  ding: "aevalsrc='0.5*sin(2*PI*1318.5*t)*exp(-3*t)+0.25*sin(2*PI*2637*t)*exp(-5*t)':d=1.4:s=48000",
  chime: "aevalsrc='0.35*sin(2*PI*1046.5*t)*exp(-2.5*t)+0.3*sin(2*PI*1568*(t-0.12))*exp(-2.5*(t-0.12))*gte(t,0.12)':d=1.6:s=48000",
  rise: "aevalsrc='0.4*sin(2*PI*(180*t+260*t*t))*min(1,t*1.5)':d=1.1:s=48000,afade=t=out:st=0.95:d=0.15",
  impact: "aevalsrc='0.9*sin(2*PI*55*t)*exp(-6*t)':d=0.9:s=48000,lowpass=f=400",
  thud: "aevalsrc='0.8*sin(2*PI*90*t)*exp(-14*t)':d=0.4:s=48000",
};
export const SFX_NAMES = Object.keys(RECIPES);

export async function sfxFile(name: string): Promise<string> {
  const recipe = RECIPES[name];
  if (!recipe) throw new Error(`Unknown sound effect: ${name} (${SFX_NAMES.join(', ')})`);
  const f = path.join(DIR, `${name}.wav`);
  if (!fs.existsSync(f)) {
    fs.mkdirSync(DIR, { recursive: true });
    const tmp = `${f}.${process.pid}.tmp.wav`;
    await ffmpeg(['-f', 'lavfi', '-i', recipe, '-ac', '1', '-ar', '48000', tmp]);
    fs.renameSync(tmp, f);
  }
  return f;
}

export interface SfxCue {
  at: number;
  name: string;
  volume: number;
}
/** "0.5 whoosh", "2 ding 0.6" (one per line, # comments) -> cues within the scene */
export function parseSfx(text: string, seconds: number): SfxCue[] {
  const out: SfxCue[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const m = /^(\d+(?:\.\d+)?)s?\s+([a-z]+)(?:\s+(\d+(?:\.\d+)?))?$/i.exec(line);
    if (!m) throw new Error(`Sound effect line not understood: "${line}" (write e.g. "0.5 whoosh" or "2 ding 0.6")`);
    const name = m[2].toLowerCase();
    if (!RECIPES[name]) throw new Error(`Unknown sound effect: ${name} (${SFX_NAMES.join(', ')})`);
    const at = Number(m[1]);
    if (at >= seconds) continue;
    out.push({ at, name, volume: Math.min(2, Math.max(0, m[3] ? Number(m[3]) : 1)) });
  }
  return out.slice(0, 40);
}

/** Video (silent or with voice) + effects -> out. Keeps the voice as is and adds the effects on top */
export async function mixSfx(video: string, voice: string | null, cues: SfxCue[], seconds: number, out: string) {
  const files = await Promise.all(cues.map((c) => sfxFile(c.name)));
  const inputs = ['-i', video, ...(voice ? ['-i', voice] : ['-f', 'lavfi', '-t', String(seconds), '-i', 'anullsrc=r=48000:cl=stereo'])];
  for (const f of files) inputs.push('-i', f);
  const parts = [`[1:a]aresample=48000,aformat=channel_layouts=stereo,apad[base]`];
  cues.forEach((c, i) => {
    const ms = Math.round(c.at * 1000);
    parts.push(`[${i + 2}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${c.volume.toFixed(2)},adelay=${ms}|${ms}[s${i}]`);
  });
  parts.push(`[base]${cues.map((_, i) => `[s${i}]`).join('')}amix=inputs=${cues.length + 1}:duration=first:normalize=0[a]`);
  await ffmpeg(
    [
      ...inputs,
      '-filter_complex',
      parts.join(';'),
      '-map',
      '0:v',
      '-map',
      '[a]',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-t',
      String(seconds),
      out,
    ],
    180_000,
  );
}
