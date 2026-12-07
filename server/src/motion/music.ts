// music.procedural: background music arranged as a muser project and rendered by muser (see muser.ts).
// Without an agent: a project generated here from the mood (instruments, chords, form, drummer), with exactly the
// requested length (whole bars: the tempo is nudged so the last bar ends on the last second, which holds the tonic).
// With an agent: its own muser project ("arrangement"), validated and analysed before rendering.
// Either way the render is trimmed to the length, faded, and normalised to -20 LUFS (true peak <= -1 dBFS) so the
// film mix (compose bgmVolume 0.6, -16 LUFS film loudnorm) is unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg } from '../media.ts';
import { measureLoudness } from '../videotools.ts';
import { MUSER_ROOT, muserInfo, pluginSettings, projectProblems, runMuser } from './muser.ts';
import { sha256 } from './runtime.ts';

/** Bump when the post-processing below changes (part of the render cache key, with the muser version) */
const PIPELINE = 1;
const CACHE_DIR = path.join(MUSER_ROOT, 'cache');

export const BGM_MOODS = [
  'calm',
  'tense',
  'hopeful',
  'bright',
  'tech',
  'warm',
  'cinematic',
  'sad',
  'epic',
  'playful',
  'mystery',
  'romantic',
  'lofi',
  'chinese',
  'chiptune',
  'edm',
  'jazz',
  'rock',
  'hiphop',
] as const;
export type Mood = (typeof BGM_MOODS)[number];
export const BGM_LUFS = -20;

// ---------------- Harmony ----------------
const NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const DEG: Record<string, number> = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };
const MINOR_DEG: Record<string, number> = { I: 0, II: 2, III: 3, IV: 5, V: 7, VI: 8, VII: 10 };

export function parseKey(k: string): { root: number; minor: boolean } | null {
  const m = /^\s*([A-Ga-g])([#b]?)\s*(m|min|minor|maj|major)?\s*$/.exec(k ?? '');
  if (!m) return null;
  const root = (PC[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const q = m[3] ?? '';
  return { root, minor: q.startsWith('m') && !q.startsWith('maj') };
}
export const keyName = (k: { root: number; minor: boolean }) => NOTES[k.root] + (k.minor ? 'm' : '');

/** Roman numeral (in the key's mode) → chord symbol: "vi7" in C → "Am7", "VII" in Am → "G", "IVmaj7" → "Fmaj7" */
export function chordOf(numeral: string, key: { root: number; minor: boolean }): string {
  const m = /^(b?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(.*)$/.exec(numeral);
  if (!m) throw new Error(`bad numeral ${numeral}`);
  const up = m[2].toUpperCase();
  const semis = (key.minor ? MINOR_DEG : DEG)[up] - (m[1] ? 1 : 0);
  const lower = m[2] !== up;
  let suffix = m[3];
  if (lower && suffix === '7') suffix = 'm7';
  else if (lower) suffix = 'm' + suffix;
  return NOTES[(key.root + semis + 12) % 12] + suffix;
}

const PROG = {
  major: [
    ['I', 'V', 'vi', 'IV'],
    ['I', 'vi', 'IV', 'V'],
    ['IV', 'I', 'V', 'vi'],
    ['I', 'iii', 'IV', 'V'],
    ['vi', 'IV', 'I', 'V'],
    ['I', 'IV', 'vi', 'V'],
    ['ii', 'V', 'I', 'IV'],
    ['I', 'iii', 'vi', 'IV'],
  ],
  minor: [
    ['i', 'VI', 'III', 'VII'],
    ['i', 'iv', 'VI', 'V'],
    ['i', 'VII', 'VI', 'VII'],
    ['VI', 'VII', 'i', 'i'],
    ['i', 'III', 'VII', 'iv'],
    ['iv', 'i', 'VI', 'V'],
    ['i', 'v', 'VI', 'III'],
    ['i', 'VI', 'iv', 'v'],
  ],
};
// Seventh / added colours for the softer moods
const COLOUR: Record<string, string> = { I: 'Imaj7', IV: 'IVmaj7', ii: 'ii7', vi: 'vi7', iii: 'iii7' };

/** Deterministic PRNG (mulberry32) */
export function rng(seed: number) {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------- Moods ----------------
type Kind = 'intro' | 'a' | 'break' | 'b' | 'outro' | 'end';
type Part = Record<string, unknown> | null;
interface TrackDef {
  name: string;
  instrument: string;
  gain_db: number;
  pan?: number;
  effects?: Record<string, unknown>[];
  humanize?: Record<string, unknown>;
  part(kind: Kind, r: () => number): Part;
}
interface MoodDef {
  bpm: [number, number];
  minor: boolean;
  keys: string[];
  colour: boolean;
  tracks: TrackDef[];
}
const room = (mix = 0.28, decay = 2.2, size = 0.6) => ({ type: 'reverb', mix, decay_seconds: decay, size, damping: 0.5 });
const hum = { timing_ms: 7, drift: 0.5, velocity: 0.08 };
const pick = <T>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length) % xs.length];
const on = (kinds: Kind[], kind: Kind, p: Record<string, unknown>) => (kinds.includes(kind) ? p : null);
// one chord per bar held (8 eighths); the ending bar holds the tonic
const pad = (octave: number, velocity = 0.7) => ({ chordal: 'c - - - - - - -', step: 0.5, octave, velocity });
const held = (sym: string, octave: number, velocity = 0.75) => ({ chordal: `${sym} - - - - - - -`, step: 0.5, octave, velocity });

const MOODS: Record<Mood, MoodDef> = {
  calm: {
    bpm: [62, 76],
    minor: false,
    keys: ['C', 'F', 'G', 'D', 'Eb', 'A', 'Bb'],
    colour: true,
    tracks: [
      {
        name: 'pad',
        instrument: 'poly.soft_sine_pad',
        gain_db: -10,
        effects: [room(0.4, 3)],
        part: (k) => (k === 'end' ? pad(3, 0.6) : pad(3, 0.55)),
      },
      {
        name: 'piano',
        instrument: 'poly.polysynth_piano',
        gain_db: -7,
        humanize: hum,
        effects: [room(0.3, 2.4)],
        part: (k, r) =>
          k === 'end'
            ? held('c', 4, 0.6)
            : on(['a', 'b', 'outro', 'break'], k, {
                chordal: pick(r, ["1 5 8 5 3' 5 8 5", "1 5 3' 5 8 5 3' 5", "1 . 5 . 8 . 3' ."]),
                step: 0.5,
                octave: 4,
                velocity: k === 'b' ? 0.6 : 0.5,
              }),
      },
      {
        name: 'celesta',
        instrument: 'mallet.celesta',
        gain_db: -9,
        humanize: hum,
        effects: [room(0.4, 2.8)],
        part: (k, r) =>
          on(['b'], k, {
            chordal: pick(r, ['5 - 3 - 8 - - - 9 - 8 - 5 - - -', '3 - 5 - 8 - 9 - 8 - - - 5 - - -']),
            step: 0.5,
            octave: 5,
            velocity: 0.5,
            transform: [{ vary: 0.3 }],
          }),
      },
      {
        name: 'strings',
        instrument: 'strings.ensemble',
        gain_db: -13,
        effects: [room(0.35, 2.6)],
        part: (k) => on(['b'], k, pad(4, 0.45)),
      },
      {
        name: 'bass',
        instrument: 'strings.cello',
        gain_db: -10,
        part: (k) => on(['a', 'b', 'outro', 'end', 'break'], k, held('1', 2, 0.55)),
      },
    ],
  },
  tense: {
    bpm: [80, 96],
    minor: true,
    keys: ['Dm', 'Am', 'Em', 'Gm', 'Cm', 'Bm', 'F#m'],
    colour: false,
    tracks: [
      { name: 'drone', instrument: 'poly.dark_drone', gain_db: -11, part: () => pad(2, 0.6) },
      {
        name: 'pulse',
        instrument: 'poly.moog_bass',
        gain_db: -8,
        part: (k) =>
          k === 'end' ? held('1', 2, 0.7) : on(['a', 'b', 'outro'], k, { chordal: '1 1 1 1 1 1 1 1', step: 0.5, octave: 2, velocity: 0.6 }),
      },
      {
        name: 'ostinato',
        instrument: 'strings.cello_pizz',
        gain_db: -8,
        part: (k, r) =>
          on(['a', 'b', 'break'], k, { chordal: pick(r, ['1 5 8 5 3 5 8 5', '1 3 5 3 8 5 3 5']), step: 0.25, octave: 3, velocity: 0.55 }),
      },
      {
        name: 'strings',
        instrument: 'strings.ensemble',
        gain_db: -12,
        effects: [room(0.3, 2)],
        part: (k) => on(['b', 'end'], k, pad(4, 0.55)),
      },
      {
        name: 'ticks',
        instrument: 'drums.cr78',
        gain_db: -14,
        part: (k) =>
          k === 'b'
            ? { grid: { kick: 'x.......x.......', rim: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' } }
            : on(['intro', 'a', 'outro'], k, { grid: { hat: 'x.x.x.x.x.x.x.x.', rim: '........x.......' } }),
      },
    ],
  },
  hopeful: {
    bpm: [84, 100],
    minor: false,
    keys: ['G', 'C', 'D', 'A', 'F', 'E', 'Bb'],
    colour: true,
    tracks: [
      {
        name: 'epiano',
        instrument: 'poly.fm_electric_piano',
        gain_db: -7,
        humanize: hum,
        effects: [{ type: 'chorus', mix: 0.3 }, room(0.25, 1.8)],
        part: (k, r) =>
          k === 'end'
            ? held('c', 4, 0.6)
            : { chordal: pick(r, ["1 5 8 3' 5' 3' 8 5", "1 5 8 5 3' 5 8 5"]), step: 0.5, octave: 4, velocity: k === 'b' ? 0.65 : 0.5 },
      },
      {
        name: 'strings',
        instrument: 'strings.ensemble',
        gain_db: -11,
        effects: [room(0.35, 2.4)],
        part: (k) => on(['a', 'b', 'outro', 'end'], k, pad(3, k === 'b' ? 0.75 : 0.45)),
      },
      {
        name: 'bass',
        instrument: 'bass.finger',
        gain_db: -8,
        part: (k) =>
          k === 'end' ? held('1', 2) : on(['a', 'b', 'outro'], k, { chordal: '1 - - - 5 - - -', step: 0.5, octave: 2, velocity: 0.65 }),
      },
      {
        name: 'flute',
        instrument: 'wind.flute',
        gain_db: -9,
        humanize: hum,
        effects: [room(0.3, 2)],
        part: (k, r) =>
          on(['b'], k, {
            chordal: pick(r, ['3 - 5 - 8 - - - 9 - 8 - 5 - 3 -', '5 - - 3 5 - 8 - 9 - 8 5 3 - - -']),
            step: 0.5,
            octave: 5,
            velocity: 0.55,
            transform: [{ vary: 0.25 }],
          }),
      },
      {
        name: 'drums',
        instrument: 'drums.acoustic',
        gain_db: -12,
        part: (k) => on(['b'], k, { drummer: { loop: 'pop_ballad', complexity: 0.3, intensity: 0.35 } }),
      },
    ],
  },
  bright: {
    bpm: [100, 120],
    minor: false,
    keys: ['D', 'G', 'C', 'A', 'E', 'F', 'Bb'],
    colour: false,
    tracks: [
      {
        name: 'guitar',
        instrument: 'guitar.nylon',
        gain_db: -7,
        humanize: hum,
        part: (k) =>
          k === 'end'
            ? held('c', 3)
            : on(['a', 'b', 'outro', 'break'], k, { chordal: "1 5 8 5 3' 5 8 5", step: 0.5, octave: 3, velocity: 0.6 }),
      },
      {
        name: 'marimba',
        instrument: 'mallet.marimba',
        gain_db: -7,
        humanize: hum,
        effects: [room(0.2, 1.2)],
        part: (k, r) =>
          on(['intro', 'a', 'b'], k, {
            chordal: pick(r, ['1 . 3 5 8 . 5 3', "5 . 8 . 3' . 8 5", '8 5 3 5 8 . 9 .']),
            step: 0.5,
            octave: 5,
            velocity: 0.6,
            transform: [{ vary: 0.2 }],
          }),
      },
      { name: 'pad', instrument: 'poly.glass_pad', gain_db: -14, part: (k) => on(['a', 'b', 'end'], k, pad(4, 0.5)) },
      {
        name: 'bass',
        instrument: 'bass.finger',
        gain_db: -8,
        part: (k) =>
          k === 'end' ? held('1', 2) : on(['a', 'b', 'outro'], k, { chordal: '1 . 5 . 8 . 5 .', step: 0.5, octave: 2, velocity: 0.7 }),
      },
      {
        name: 'perc',
        instrument: 'drums.cr78',
        gain_db: -14,
        part: (k) => on(['a', 'b'], k, { grid: { shaker: 'x.x.x.x.x.x.x.x.', clap: '....x.......x...' } }),
      },
      {
        name: 'drums',
        instrument: 'drums.acoustic',
        gain_db: -12,
        part: (k) => on(['b'], k, { drummer: { loop: 'funk', complexity: 0.3, intensity: 0.45 } }),
      },
    ],
  },
  tech: {
    bpm: [104, 126],
    minor: true,
    keys: ['Am', 'Em', 'Dm', 'Cm', 'Gm', 'Bm', 'F#m'],
    colour: false,
    tracks: [
      { name: 'pad', instrument: 'poly.pwm_pad', gain_db: -12, effects: [room(0.25, 1.6)], part: () => pad(3, 0.55) },
      {
        name: 'bass',
        instrument: 'poly.synthpop_bass',
        gain_db: -8,
        part: (k) =>
          k === 'end' ? held('1', 2) : on(['a', 'b', 'outro'], k, { chordal: '1 1 8 1 1 8 1 5', step: 0.5, octave: 2, velocity: 0.7 }),
      },
      {
        name: 'arp',
        instrument: 'poly.trance_pluck',
        gain_db: -12,
        effects: [{ type: 'delay', mix: 0.2 }],
        part: (k) => on(['b', 'break'], k, { chordal: '1 5 8 5', step: 0.25, octave: 4, velocity: 0.5 }),
      },
      {
        name: 'bells',
        instrument: 'poly.bell_pluck',
        gain_db: -11,
        effects: [room(0.3, 2)],
        part: (k, r) =>
          on(['a', 'b'], k, {
            chordal: pick(r, ['5 . . 3 . . 8 . . . 5 . . . . .', "8 . . 5 . . 3' . . . . . 5 . . ."]),
            step: 0.25,
            octave: 5,
            velocity: 0.5,
          }),
      },
      {
        name: 'drums',
        instrument: 'drums.909',
        gain_db: -11,
        part: (k) =>
          k === 'b'
            ? { drummer: { loop: 'techno_drive', complexity: 0.35, intensity: 0.55 } }
            : on(['intro', 'a', 'outro'], k, {
                grid: { hat: '..x...x...x...x.', kick: k === 'a' ? 'x...x...x...x...' : '................' },
              }),
      },
    ],
  },
  warm: {
    bpm: [72, 88],
    minor: false,
    keys: ['F', 'Bb', 'C', 'Eb', 'G', 'D', 'Ab'],
    colour: true,
    tracks: [
      {
        name: 'guitar',
        instrument: 'guitar.nylon',
        gain_db: -6,
        humanize: { ...hum, swing: 58 },
        part: (k, r) =>
          k === 'end'
            ? held('c', 3)
            : { chordal: pick(r, ["1 5 8 3' 5 8 3' 8", "1 . 5 8 3' 8 5 ."]), step: 0.5, octave: 3, velocity: 0.55 },
      },
      {
        name: 'keys',
        instrument: 'poly.wurly',
        gain_db: -12,
        humanize: hum,
        part: (k) =>
          k === 'end'
            ? held('c', 4, 0.5)
            : on(['a', 'b', 'outro'], k, { chordal: 'c - . c - - . .', step: 0.5, octave: 4, velocity: 0.45 }),
      },
      {
        name: 'bass',
        instrument: 'bass.finger',
        gain_db: -8,
        part: (k) =>
          k === 'end' ? held('1', 2) : on(['a', 'b', 'outro'], k, { chordal: '1 - - - 5 - - -', step: 0.5, octave: 2, velocity: 0.6 }),
      },
      {
        name: 'vibes',
        instrument: 'mallet.vibraphone',
        gain_db: -10,
        humanize: hum,
        effects: [room(0.3, 2)],
        part: (k, r) =>
          on(['b'], k, {
            chordal: pick(r, ['3 - 5 - 8 - 5 - 6 - 5 - 3 - - -', "5 - - - 3 - 1' - 9 - 8 - - - - -"]),
            step: 0.5,
            octave: 5,
            velocity: 0.5,
            transform: [{ vary: 0.25 }],
          }),
      },
      {
        name: 'drums',
        instrument: 'drums.lofi',
        gain_db: -13,
        part: (k) => on(['b'], k, { drummer: { loop: 'lofi', complexity: 0.25, intensity: 0.35 } }),
      },
    ],
  },
  cinematic: {
    bpm: [60, 78],
    minor: true,
    keys: ['Dm', 'Cm', 'Gm', 'Am', 'Em', 'Bbm', 'Fm'],
    colour: false,
    tracks: [
      {
        name: 'strings',
        instrument: 'strings.ensemble',
        gain_db: -9,
        effects: [room(0.45, 3.5, 0.8)],
        part: (k) => pad(3, k === 'b' ? 0.8 : 0.55),
      },
      {
        name: 'low',
        instrument: 'strings.contrabass',
        gain_db: -9,
        effects: [room(0.3, 3)],
        part: (k) => on(['a', 'b', 'outro', 'end', 'break'], k, held('1', 2, 0.6)),
      },
      { name: 'choir', instrument: 'choir.ooh', gain_db: -13, effects: [room(0.5, 4, 0.8)], part: (k) => on(['b', 'end'], k, pad(4, 0.5)) },
      {
        name: 'piano',
        instrument: 'poly.polysynth_piano',
        gain_db: -10,
        humanize: hum,
        effects: [room(0.5, 3.5, 0.8)],
        part: (k, r) =>
          on(['a', 'b', 'break'], k, {
            chordal: pick(r, ["8 . . . 5 . . . 3' . . . . . . .", '5 . . . 8 . . . 9 . . . 8 . . .']),
            step: 0.5,
            octave: 5,
            velocity: 0.45,
            transform: [{ vary: 0.3 }],
          }),
      },
      {
        name: 'taiko',
        instrument: 'drums.acoustic',
        gain_db: -12,
        effects: [room(0.35, 2.5)],
        part: (k) => on(['b'], k, { grid: { floor_tom: 'X.......o.o.....', tom_low: '........x.......' } }),
      },
    ],
  },
  sad: {
    bpm: [58, 72],
    minor: true,
    keys: ['Am', 'Dm', 'Em', 'Cm', 'Gm', 'Fm', 'Bm'],
    colour: true,
    tracks: [
      {
        name: 'piano',
        instrument: 'poly.polysynth_piano',
        gain_db: -7,
        humanize: hum,
        effects: [room(0.45, 3.2, 0.75)],
        part: (k, r) =>
          k === 'end'
            ? held('c', 3, 0.5)
            : { chordal: pick(r, ["1 5 8 5 3' 5 8 5", '1 . 5 . 8 . 5 .']), step: 0.5, octave: 3, velocity: k === 'b' ? 0.5 : 0.4 },
      },
      {
        name: 'cello',
        instrument: 'strings.cello',
        gain_db: -9,
        humanize: hum,
        effects: [room(0.4, 3)],
        part: (k, r) =>
          on(['a', 'b', 'outro'], k, {
            chordal: pick(r, ['5 - - - 3 - - - 1 - - - 2 - - -', '8 - - - 7 - - - 5 - - - 3 - - -']),
            step: 0.5,
            octave: 3,
            velocity: 0.5,
            transform: [{ vary: 0.25 }],
          }),
      },
      {
        name: 'strings',
        instrument: 'strings.ensemble',
        gain_db: -14,
        effects: [room(0.45, 3.5, 0.8)],
        part: (k) => on(['b', 'end'], k, pad(4, 0.45)),
      },
      { name: 'bass', instrument: 'strings.contrabass', gain_db: -12, part: (k) => on(['a', 'b', 'outro', 'end'], k, held('1', 2, 0.5)) },
    ],
  },
  epic: {
    bpm: [76, 92],
    minor: true,
    keys: ['Dm', 'Cm', 'Em', 'Gm', 'Am', 'Fm', 'Bbm'],
    colour: false,
    tracks: [
      {
        name: 'strings',
        instrument: 'strings.ensemble',
        gain_db: -8,
        effects: [room(0.4, 3, 0.8)],
        part: (k) =>
          k === 'b' || k === 'end'
            ? pad(3, 0.85)
            : on(['intro', 'a', 'outro', 'break'], k, { chordal: '1 1 1 1 5 5 5 5', step: 0.25, octave: 3, velocity: 0.6 }),
      },
      {
        name: 'choir',
        instrument: 'choir.aah',
        gain_db: -11,
        effects: [room(0.5, 4, 0.85)],
        part: (k) => on(['b', 'end'], k, pad(4, 0.6)),
      },
      {
        name: 'brass',
        instrument: 'poly.fanfare',
        gain_db: -10,
        effects: [room(0.35, 2.6)],
        part: (k, r) =>
          on(['b'], k, {
            chordal: pick(r, ['1 - - 5 8 - - - 7 - 5 - 8 - - -', '5 - 8 - 9 - 8 - 5 - - - 3 - - -']),
            step: 0.5,
            octave: 4,
            velocity: 0.7,
          }),
      },
      { name: 'low', instrument: 'strings.contrabass', gain_db: -9, part: (k) => on(['a', 'b', 'outro', 'end'], k, held('1', 1, 0.7)) },
      {
        name: 'drums',
        instrument: 'drums.acoustic',
        gain_db: -10,
        effects: [room(0.4, 2.8)],
        part: (k) =>
          k === 'b'
            ? { grid: { kick: 'X.......X...x...', floor_tom: 'x...x...x...x.x.', snare: '....X.......X...' } }
            : on(['a', 'outro'], k, { grid: { floor_tom: 'X.......o.o.....', tom_low: '........x.......' } }),
      },
    ],
  },
  playful: {
    bpm: [108, 124],
    minor: false,
    keys: ['C', 'F', 'G', 'D', 'Bb', 'A', 'Eb'],
    colour: false,
    tracks: [
      {
        name: 'pizz',
        instrument: 'strings.violin_pizz',
        gain_db: -7,
        humanize: hum,
        part: (k, r) =>
          k === 'end'
            ? held('1', 4, 0.6)
            : on(['intro', 'a', 'b', 'outro'], k, {
                chordal: pick(r, ['1 . 5 . 3 . 5 .', '8 . 5 . 3 5 1 .']),
                step: 0.5,
                octave: 4,
                velocity: 0.6,
              }),
      },
      {
        name: 'glock',
        instrument: 'mallet.glockenspiel',
        gain_db: -11,
        effects: [room(0.25, 1.4)],
        part: (k, r) =>
          on(['a', 'b'], k, {
            chordal: pick(r, ['5 . 8 . 9 . 8 5', '3 5 8 . 5 . 3 .']),
            step: 0.5,
            octave: 5,
            velocity: 0.5,
            transform: [{ vary: 0.3 }],
          }),
      },
      {
        name: 'clarinet',
        instrument: 'wind.clarinet',
        gain_db: -10,
        humanize: hum,
        part: (k, r) =>
          on(['b'], k, {
            chordal: pick(r, ['1 - 3 - 5 - 3 - 8 - 5 - 3 - - -', '5 - 3 - 1 - 3 - 5 - 8 - 5 - - -']),
            step: 0.5,
            octave: 4,
            velocity: 0.55,
          }),
      },
      {
        name: 'bass',
        instrument: 'strings.contrabass_pizz',
        gain_db: -8,
        part: (k) =>
          k === 'end' ? held('1', 2) : on(['a', 'b', 'outro'], k, { chordal: '1 . 5 . 1 . 5 .', step: 0.5, octave: 2, velocity: 0.65 }),
      },
      {
        name: 'perc',
        instrument: 'drums.cr78',
        gain_db: -14,
        part: (k) => on(['a', 'b'], k, { grid: { rim: '..x...x...x...x.', shaker: 'x.x.x.x.x.x.x.x.' } }),
      },
    ],
  },
  mystery: {
    bpm: [66, 80],
    minor: true,
    keys: ['Em', 'Bm', 'F#m', 'Cm', 'Am', 'Dm', 'Gm'],
    colour: false,
    tracks: [
      { name: 'drone', instrument: 'poly.dark_drone', gain_db: -11, effects: [room(0.5, 4, 0.85)], part: () => pad(2, 0.55) },
      {
        name: 'celesta',
        instrument: 'mallet.celesta',
        gain_db: -10,
        humanize: hum,
        effects: [room(0.55, 4, 0.85)],
        part: (k, r) =>
          on(['a', 'b', 'break'], k, {
            chordal: pick(r, ['1 . . 5 . . 8 . . 7 . . 5 . . .', '8 . . . 6 . . . 5 . . . 3 . . .']),
            step: 0.5,
            octave: 5,
            velocity: 0.45,
            transform: [{ vary: 0.35 }],
          }),
      },
      {
        name: 'pizz',
        instrument: 'strings.contrabass_pizz',
        gain_db: -9,
        part: (k) => on(['a', 'b', 'outro'], k, { chordal: '1 . . . . . 5 . 1 . . . . . . .', step: 0.5, octave: 2, velocity: 0.55 }),
      },
      { name: 'shimmer', instrument: 'poly.shimmer_pad', gain_db: -15, part: (k) => on(['b', 'end'], k, pad(4, 0.4)) },
      {
        name: 'ticks',
        instrument: 'drums.cr78',
        gain_db: -16,
        part: (k) => on(['b'], k, { grid: { rim: '....x.......x..x', hat: '..x...x...x...x.' } }),
      },
    ],
  },
  romantic: {
    bpm: [66, 80],
    minor: false,
    keys: ['Eb', 'Ab', 'Db', 'F', 'Bb', 'C', 'G'],
    colour: true,
    tracks: [
      {
        name: 'piano',
        instrument: 'poly.polysynth_piano',
        gain_db: -7,
        humanize: hum,
        effects: [room(0.4, 3)],
        part: (k, r) =>
          k === 'end'
            ? held('c', 4, 0.55)
            : { chordal: pick(r, ["1 5 8 3' 5' 3' 8 5", "1 5 3' 5 8 5 3' 5"]), step: 0.5, octave: 3, velocity: 0.5 },
      },
      {
        name: 'strings',
        instrument: 'strings.ensemble',
        gain_db: -11,
        effects: [room(0.45, 3.2, 0.8)],
        part: (k) => on(['a', 'b', 'outro', 'end'], k, pad(4, k === 'b' ? 0.7 : 0.45)),
      },
      {
        name: 'flute',
        instrument: 'wind.flute',
        gain_db: -9,
        humanize: hum,
        effects: [room(0.35, 2.6)],
        part: (k, r) =>
          on(['b'], k, {
            chordal: pick(r, ['3 - - - 5 - 8 - 9 - 8 - 5 - - -', '8 - - 9 8 - 5 - 3 - 5 - 8 - - -']),
            step: 0.5,
            octave: 5,
            velocity: 0.5,
            transform: [{ vary: 0.25 }],
          }),
      },
      { name: 'cello', instrument: 'strings.cello', gain_db: -11, part: (k) => on(['a', 'b', 'outro', 'end'], k, held('1', 2, 0.5)) },
    ],
  },
  lofi: {
    bpm: [72, 88],
    minor: false,
    keys: ['F', 'C', 'G', 'Bb', 'D', 'Eb', 'A'],
    colour: true,
    tracks: [
      {
        name: 'keys',
        instrument: 'poly.fm_electric_piano',
        gain_db: -7,
        humanize: { timing_ms: 14, drift: 0.6, velocity: 0.12 },
        effects: [{ type: 'chorus', mix: 0.35 }, room(0.3, 1.8)],
        part: (k, r) =>
          k === 'end'
            ? held('c', 4, 0.55)
            : { chordal: pick(r, ['c - - - . . c .', 'c - - . c - . .']), step: 0.5, octave: 4, velocity: 0.5 },
      },
      {
        name: 'bass',
        instrument: 'bass.finger',
        gain_db: -8,
        part: (k) =>
          k === 'end' ? held('1', 2) : on(['a', 'b', 'outro'], k, { chordal: '1 - - . 5 - 1 .', step: 0.5, octave: 2, velocity: 0.6 }),
      },
      {
        name: 'vibes',
        instrument: 'mallet.vibraphone',
        gain_db: -12,
        humanize: hum,
        effects: [room(0.35, 2.2)],
        part: (k, r) =>
          on(['b'], k, {
            chordal: pick(r, ['5 . 3 . 9 . 8 . . . 5 . 3 . . .', '8 . 9 . 5 . 3 . . . . . 5 . . .']),
            step: 0.5,
            octave: 5,
            velocity: 0.45,
          }),
      },
      {
        name: 'drums',
        instrument: 'drums.lofi',
        gain_db: -10,
        part: (k) => on(['a', 'b', 'outro'], k, { drummer: { loop: 'lofi', complexity: 0.35, intensity: 0.4 } }),
      },
    ],
  },
  chinese: {
    bpm: [70, 88],
    minor: false,
    keys: ['D', 'G', 'C', 'F', 'A', 'E', 'Bb'],
    colour: false,
    tracks: [
      {
        name: 'pluck',
        instrument: 'poly.plucked_string',
        gain_db: -7,
        humanize: hum,
        effects: [room(0.35, 2.4)],
        // pentatonic figures (1 2 3 5 6), like a zither
        part: (k, r) =>
          k === 'end'
            ? held('1', 3, 0.6)
            : on(['intro', 'a', 'b', 'outro'], k, {
                chordal: pick(r, ['1 2 3 5 6 5 3 2', '1 3 5 6 8 6 5 3', '6 5 3 2 1 2 3 5']),
                step: 0.5,
                octave: 4,
                velocity: 0.55,
              }),
      },
      {
        name: 'flute',
        instrument: 'wind.flute',
        gain_db: -8,
        humanize: hum,
        effects: [room(0.45, 3)],
        part: (k, r) =>
          on(['b'], k, {
            chordal: pick(r, ['5 - 6 5 3 - - - 2 - 3 5 6 - - -', '8 - 6 - 5 - 3 5 6 - 5 - 3 - - -']),
            step: 0.5,
            octave: 5,
            velocity: 0.55,
            transform: [{ vary: 0.2 }],
          }),
      },
      {
        name: 'kalimba',
        instrument: 'mallet.kalimba',
        gain_db: -13,
        part: (k) => on(['a', 'break'], k, { chordal: '1 . 5 . 8 . 5 .', step: 0.5, octave: 5, velocity: 0.4 }),
      },
      {
        name: 'strings',
        instrument: 'strings.ensemble',
        gain_db: -14,
        effects: [room(0.4, 3)],
        part: (k) => on(['b', 'end'], k, pad(3, 0.45)),
      },
      {
        name: 'drum',
        instrument: 'drums.acoustic',
        gain_db: -14,
        part: (k) => on(['b'], k, { grid: { floor_tom: 'x.......x...x...', rim: '....x.......x...' } }),
      },
    ],
  },
  chiptune: {
    bpm: [128, 150],
    minor: false,
    keys: ['C', 'G', 'D', 'A', 'F', 'E', 'Bb'],
    colour: false,
    tracks: [
      {
        name: 'lead',
        instrument: 'poly.chiptune',
        gain_db: -10,
        part: (k, r) =>
          k === 'end'
            ? held('1', 5, 0.6)
            : on(['a', 'b'], k, {
                chordal: pick(r, ['1 3 5 8 5 3 1 3', '8 . 5 . 3 5 8 9', '5 5 8 5 3 5 1 .']),
                step: 0.25,
                octave: 5,
                velocity: 0.6,
              }),
      },
      {
        name: 'arp',
        instrument: 'poly.square_lead',
        gain_db: -15,
        part: (k) => on(['intro', 'a', 'b', 'outro'], k, { chordal: '1 5 8 5 1 5 8 5', step: 0.25, octave: 4, velocity: 0.45 }),
      },
      {
        name: 'bass',
        instrument: 'poly.garage_square',
        gain_db: -10,
        part: (k) =>
          k === 'end' ? held('1', 2) : on(['a', 'b', 'outro'], k, { chordal: '1 . 1 . 5 . 1 .', step: 0.5, octave: 2, velocity: 0.6 }),
      },
      {
        name: 'drums',
        instrument: 'drums.808',
        gain_db: -12,
        part: (k) => on(['a', 'b'], k, { grid: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' } }),
      },
    ],
  },
  edm: {
    bpm: [120, 128],
    minor: true,
    keys: ['Am', 'Fm', 'Gm', 'Cm', 'Dm', 'Em', 'Bm'],
    colour: false,
    tracks: [
      {
        name: 'supersaw',
        instrument: 'poly.trance_supersaw',
        gain_db: -12,
        effects: [room(0.25, 1.6)],
        part: (k) => on(['b', 'end'], k, { chordal: 'c . c . c . c .', step: 0.5, octave: 4, velocity: 0.6 }),
      },
      {
        name: 'pluck',
        instrument: 'poly.house_pluck',
        gain_db: -10,
        part: (k, r) =>
          on(['intro', 'a', 'break'], k, {
            chordal: pick(r, ['1 . 5 8 . 5 3 .', '8 . 5 . 3 5 . 1']),
            step: 0.25,
            octave: 4,
            velocity: 0.55,
          }),
      },
      {
        name: 'bass',
        instrument: 'poly.rolling_bass',
        gain_db: -8,
        part: (k) => on(['a', 'b', 'outro'], k, { chordal: '. 1 . 1 . 1 . 1', step: 0.5, octave: 2, velocity: 0.65 }),
      },
      {
        name: 'drums',
        instrument: 'drums.house',
        gain_db: -9,
        part: (k) => on(['a', 'b', 'outro'], k, { drummer: { loop: 'house_basic', complexity: 0.4, intensity: k === 'b' ? 0.7 : 0.45 } }),
      },
    ],
  },
  jazz: {
    bpm: [110, 140],
    minor: false,
    keys: ['F', 'Bb', 'Eb', 'C', 'G', 'Ab', 'D'],
    colour: true,
    tracks: [
      {
        name: 'keys',
        instrument: 'poly.fm_electric_piano',
        gain_db: -9,
        humanize: hum,
        part: (k) =>
          k === 'end'
            ? held('c', 4, 0.5)
            : on(['a', 'b', 'outro'], k, { chordal: '. c . . . c . .', step: 0.5, octave: 4, velocity: 0.45 }),
      },
      {
        name: 'bass',
        instrument: 'bass.finger',
        gain_db: -8,
        humanize: hum,
        part: (k) => (k === 'end' ? held('1', 2) : on(['a', 'b', 'outro'], k, { chordal: '1 3 5 6', step: 1, octave: 2, velocity: 0.6 })),
      },
      {
        name: 'sax',
        instrument: 'wind.sax',
        gain_db: -9,
        humanize: hum,
        effects: [room(0.3, 2)],
        part: (k, r) =>
          on(['b'], k, {
            chordal: pick(r, ['5 - 6 5 3 - 2 - 1 - - - 3 5 6 -', '8 - 7 - 6 5 3 - 5 - - - 6 - 8 -']),
            step: 0.5,
            octave: 4,
            velocity: 0.55,
            transform: [{ vary: 0.3 }],
          }),
      },
      {
        name: 'drums',
        instrument: 'drums.acoustic',
        gain_db: -13,
        part: (k) => on(['a', 'b', 'outro'], k, { drummer: { loop: 'jazz_swing', complexity: 0.35, intensity: 0.35 } }),
      },
    ],
  },
  rock: {
    bpm: [110, 132],
    minor: false,
    keys: ['E', 'A', 'D', 'G', 'C', 'B', 'F#'],
    colour: false,
    tracks: [
      {
        name: 'guitar',
        instrument: 'guitar.steel',
        gain_db: -7,
        humanize: hum,
        part: (k) =>
          k === 'end'
            ? held('c', 3)
            : on(['a', 'b', 'outro'], k, { chordal: 'c c c c c c c c', step: 0.5, octave: 3, velocity: k === 'b' ? 0.75 : 0.55 }),
      },
      { name: 'organ', instrument: 'organ.full', gain_db: -15, part: (k) => on(['b', 'end'], k, pad(4, 0.5)) },
      {
        name: 'bass',
        instrument: 'bass.finger',
        gain_db: -7,
        part: (k) =>
          k === 'end' ? held('1', 2) : on(['a', 'b', 'outro'], k, { chordal: '1 1 1 1 1 1 5 5', step: 0.5, octave: 2, velocity: 0.7 }),
      },
      {
        name: 'drums',
        instrument: 'drums.acoustic',
        gain_db: -9,
        part: (k) => on(['a', 'b', 'outro'], k, { drummer: { loop: 'rock_basic', complexity: 0.35, intensity: k === 'b' ? 0.75 : 0.5 } }),
      },
    ],
  },
  hiphop: {
    bpm: [84, 94],
    minor: true,
    keys: ['Cm', 'Am', 'Fm', 'Gm', 'Dm', 'Ebm', 'Bbm'],
    colour: true,
    tracks: [
      {
        name: 'keys',
        instrument: 'poly.polysynth_piano',
        gain_db: -8,
        humanize: hum,
        effects: [room(0.2, 1.4)],
        part: (k, r) =>
          k === 'end'
            ? held('c', 4, 0.5)
            : on(['intro', 'a', 'b', 'outro'], k, {
                chordal: pick(r, ['c - . c - . . .', '1 5 8 . 3 . 5 .']),
                step: 0.5,
                octave: 4,
                velocity: 0.5,
              }),
      },
      {
        name: 'bass',
        instrument: 'poly.808_glide',
        gain_db: -8,
        part: (k) => on(['a', 'b', 'outro'], k, { chordal: '1 - - . . 1 . 5', step: 0.5, octave: 1, velocity: 0.7 }),
      },
      { name: 'strings', instrument: 'strings.ensemble', gain_db: -15, part: (k) => on(['b'], k, pad(4, 0.45)) },
      {
        name: 'drums',
        instrument: 'drums.acoustic',
        gain_db: -9,
        part: (k) => on(['a', 'b', 'outro'], k, { drummer: { loop: 'boom_bap', complexity: 0.35, intensity: 0.55 } }),
      },
    ],
  },
};

// ---------------- Form ----------------
export interface ProceduralOpts {
  seconds: number;
  mood: string;
  bpm?: number;
  key?: string;
  /** Second at which the lift (B section) starts */
  liftAt?: number;
  /** Scene starts in seconds: section boundaries land on them, each on a downbeat */
  cues?: number[];
  seed?: number;
}
export interface SectionInfo {
  name: string;
  kind: Kind;
  bars: number;
  /** Beats per bar: 4, or 2 for the short bar before a cut */
  beats: number;
  start: number;
  tempo: number;
}

/**
 * Split [0, seconds] at the cues into segments of whole bars, each at its own tempo, so every kept cue is a downbeat.
 * Per base tempo (searched within ±10% of the mood's), the cues kept are the largest set whose segments each stay
 * within 8% of that tempo (dynamic programming over the cues); the rest fall inside a segment.
 */
export function segments(seconds: number, bpm: number, cues: number[]) {
  const pts = [0, ...[...new Set(cues.filter((c) => c > 0.5 && c < seconds - 0.5))].sort((x, y) => x - y), seconds];
  // whole bars plus at most one 2/4 bar (before the cut) so short scenes can still land on a downbeat
  const seg = (from: number, to: number, barSec: number) => {
    const dur = to - from;
    const halves = Math.max(2, Math.round((dur / barSec) * 2));
    const beats = halves * 2;
    return {
      start: from,
      dur,
      bars: Math.floor(halves / 2),
      half: halves % 2 === 1,
      tempo: (beats * 60) / dur,
      dev: Math.abs((halves * barSec) / 2 / dur - 1),
    };
  };
  const build = (b: number) => {
    const barSec = 240 / b;
    // best[j]: [score, previous point] for a path 0 → pts[j] of acceptable segments
    const best: ([number, number] | null)[] = pts.map((_, j) => (j === 0 ? [0, -1] : null));
    for (let j = 1; j < pts.length; j++)
      for (let i = 0; i < j; i++) {
        const prev = best[i];
        if (!prev) continue;
        const sg = seg(pts[i], pts[j], barSec);
        if (sg.dev > 0.08) continue;
        const sc = prev[0] + 100 - sg.dev * 200;
        if (!best[j] || sc > best[j]![0]) best[j] = [sc, i];
      }
    const last = best[pts.length - 1];
    if (!last) return { segs: [seg(0, seconds, barSec)], score: -1e9 };
    const idx: number[] = [];
    for (let j = pts.length - 1; j > 0; j = best[j]![1]) idx.unshift(j);
    const segs = idx.map((j, k) => seg(pts[k ? idx[k - 1] : 0], pts[j], barSec));
    return { segs, score: last[0] - (Math.abs(b - bpm) / bpm) * 50 };
  };
  let best = build(bpm);
  if (pts.length > 2)
    for (let b = bpm * 0.9; b <= bpm * 1.1; b += 0.25) {
      const x = build(b);
      if (x.score > best.score) best = x;
    }
  return best.segs.map(({ dev: _dev, ...s }) => s);
}

/**
 * How long an arrangement plays: the bars of its form at each section's tempo and metre (section values win over the
 * project's), plus a short tail for reverb to ring out. Null when the project does not say enough to tell.
 */
export function projectSeconds(project: unknown, tail = 2): number | null {
  const p = project as {
    tempo?: number;
    time_signature?: { numerator?: number; denominator?: number };
    sections?: Record<string, { bars?: number; tempo?: number; time_signature?: { numerator?: number; denominator?: number } }>;
    form?: string[];
  };
  if (!p?.form?.length || !p.sections) return null;
  let total = 0;
  for (const name of p.form) {
    const sec = p.sections[name];
    const bpm = Number(sec?.tempo ?? p.tempo);
    const ts = sec?.time_signature ?? p.time_signature ?? {};
    const beats = Number(ts.numerator ?? 4) * (4 / Number(ts.denominator ?? 4));
    if (!sec?.bars || !(bpm > 0) || !(beats > 0)) return null;
    total += (sec.bars * beats * 60) / bpm;
  }
  return total > 0 ? total + tail : null;
}

/** Mood → muser project with exactly `seconds` of music (the last bar holds the tonic and ends on the last second) */
export function moodProject(o: ProceduralOpts) {
  const mood = MOODS[o.mood as Mood];
  if (!mood) throw new Error(`Unknown mood: ${o.mood} (one of ${BGM_MOODS.join(', ')})`);
  if (!(o.seconds >= 6 && o.seconds <= 900)) throw new Error('Length must be 6–900 s');
  const seed = Math.trunc(Number(o.seed) || 0);
  const r = rng(seed * 7919 + BGM_MOODS.indexOf(o.mood as Mood) + 1);
  const key = o.key ? parseKey(o.key) : parseKey(pick(r, mood.keys));
  if (!key) throw new Error(`Invalid key: ${o.key} (e.g. Am, C, F#m, Bb)`);
  const base = o.bpm && o.bpm >= 40 && o.bpm <= 200 ? o.bpm : Math.round(mood.bpm[0] + r() * (mood.bpm[1] - mood.bpm[0]));
  const progs = PROG[key.minor ? 'minor' : 'major'];
  const ia = Math.floor(r() * progs.length);
  const ib = (ia + 1 + Math.floor(r() * (progs.length - 1))) % progs.length;
  const colour = (p: string[]) => (mood.colour ? p.map((x, i) => (i % 2 === 1 && COLOUR[x] && r() < 0.6 ? COLOUR[x] : x)) : p);
  const chords = (p: string[]) =>
    colour(p)
      .map((n) => chordOf(n, key))
      .join(' ');
  const chordsA = chords(progs[ia]);
  const chordsB = chords(progs[ib]);
  const tonic = chordOf(key.minor ? 'i' : 'I', key);
  const cadence = chordOf(key.minor ? 'VII' : 'V', key);

  // The film's segments (between cues) each get whole bars at their own tempo, so every cue is a downbeat.
  // Without cues: one segment, the tempo nudged so whole bars fill the length.
  const segs = segments(o.seconds, base, o.cues ?? []);
  // Bars in order: [beats, segment]; a segment's 2/4 bar comes last, just before its cut (in the last segment: before the ending bar)
  const barList: { beats: number; seg: number }[] = [];
  segs.forEach((sg, i) => {
    for (let k = 0; k < sg.bars; k++) barList.push({ beats: 4, seg: i });
    if (sg.half) {
      if (i === segs.length - 1) barList.splice(barList.length - 1, 0, { beats: 2, seg: i });
      else barList.push({ beats: 2, seg: i });
    }
  });
  const totalBars = barList.length;
  const body = totalBars - 1; // the last bar is the ending chord
  const intro = body >= 24 ? 4 : body >= 10 ? 2 : body >= 6 ? 1 : 0;
  const outro = body >= 16 ? 2 : 0;
  const startOf = (bar: number) => {
    let t = 0;
    for (let k = 0; k < bar; k++) t += (barList[k].beats * 60) / segs[barList[k].seg].tempo;
    return t;
  };
  const barAt = (sec: number) => {
    let k = 0;
    while (k < totalBars && startOf(k + 1) <= sec + 0.01) k++;
    return k;
  };
  let lift = o.liftAt != null && Number.isFinite(o.liftAt) ? barAt(o.liftAt) : intro + Math.round((body - intro - outro) * 0.5);
  if (body - intro - outro < 4) lift = body - outro; // too short for a lift: all A
  lift = Math.min(Math.max(lift, intro + 2), body - outro);

  // bar → kind; long A stretches get a breakdown every 4th chunk of 8 bars
  const kinds: Kind[] = [];
  for (let b = 0; b < totalBars; b++) {
    if (b === totalBars - 1) kinds.push('end');
    else if (b < intro) kinds.push('intro');
    else if (b >= body - outro) kinds.push('outro');
    else if (b >= lift) kinds.push('b');
    else kinds.push(Math.floor((b - intro) / 8) % 4 === 3 && lift - b > 4 ? 'break' : 'a');
  }
  // Sections: runs of one kind, cut at segment boundaries (tempo changes), at 2/4 bars and every 8 bars
  const sections: Record<string, Record<string, unknown>> = {};
  const form: Record<string, unknown>[] = [];
  const info: SectionInfo[] = [];
  const same = (x: number, y: number) =>
    kinds[x] === kinds[y] && barList[x].seg === barList[y].seg && barList[x].beats === barList[y].beats;
  let b = 0;
  let tempoNow = 0;
  let n = 0;
  while (b < totalBars) {
    const kind = kinds[b];
    let e = b + 1;
    while (e < totalBars && same(e, b) && e - b < 8) e++;
    // don't leave a 1-bar scrap of the same kind for the next section
    if (e < totalBars && same(e, b) && !(e + 1 < totalBars && same(e + 1, b))) e++;
    const name = `${kind}${++n}`;
    const tempo = Math.round(segs[barList[b].seg].tempo * 1000) / 1000;
    const half = barList[b].beats === 2;
    const isLastA = kind !== 'end' && kinds[e] === 'end';
    sections[name] = {
      bars: e - b,
      ...(half ? { time_signature: { numerator: 2, denominator: 4 } } : {}),
      chords:
        kind === 'end'
          ? tonic
          : half
            ? cadence
            : kind === 'b'
              ? chordsB
              : kind === 'outro' || isLastA
                ? `${chordsA
                    .split(' ')
                    .slice(0, Math.max(1, e - b - 1))
                    .join(' ')} ${cadence}`
                : chordsA,
      ...(tempo !== tempoNow ? { tempo } : {}),
    };
    tempoNow = tempo;
    form.push({ section: name, seed: seed + n });
    info.push({ name, kind, bars: e - b, beats: barList[b].beats, start: Math.round(startOf(b) * 1000) / 1000, tempo });
    b = e;
  }
  const tracks = mood.tracks.map((tr) => {
    const parts: Record<string, unknown> = {};
    for (const s of info) {
      const p = tr.part(s.kind, rng(seed * 31 + s.name.length * 17 + tr.name.length));
      // drummer patterns are written for 4/4: a 2/4 bar keeps only the step-grid parts
      if (p && !(s.beats === 2 && 'drummer' in p)) parts[s.name] = p;
    }
    return {
      name: tr.name,
      instrument: tr.instrument,
      gain_db: tr.gain_db,
      pan: tr.pan ?? 0,
      ...(tr.effects ? { effects: tr.effects } : {}),
      ...(tr.humanize ? { humanize: tr.humanize } : {}),
      parts,
    };
  });
  const project = {
    schema_version: 1,
    name: `bgm-${o.mood}`,
    tempo: segs[0].tempo,
    time_signature: { numerator: 4, denominator: 4 },
    master_gain_db: -3,
    master_effects: [{ type: 'compressor', threshold_db: -18, ratio: 2, attack_ms: 20, release_ms: 200, makeup_db: 0 }],
    seed,
    sections,
    form,
    tracks,
  };
  return { project, key: keyName(key), bpm: Math.round(segs[0].tempo * 10) / 10, sections: info, chords: { a: chordsA, b: chordsB } };
}

// ---------------- Render ----------------
export interface RenderResult {
  seconds: number;
  renderSeconds: number;
  lufs: number | null;
  validate: string;
  analyze?: unknown;
  cached?: boolean;
}

/** Validate + analyse a project (the agent's feedback); throws with the problems if it cannot be rendered */
export async function checkProject(project: unknown, o: { signal?: AbortSignal } = {}) {
  const problems = projectProblems(project);
  if (problems.length) throw new Error(`The arrangement cannot be used:\n- ${problems.slice(0, 20).join('\n- ')}`);
  const files = { 'song.muser.json': JSON.stringify(project) };
  const v = await runMuser(['validate', 'song.muser.json'], { files, timeoutMs: 60_000, signal: o.signal });
  const validate = (v.stdout + v.stderr).trim().slice(-4000);
  if (v.code !== 0) throw new Error(`muser validate: ${validate}`);
  const a = await runMuser(['analyze', 'song.muser.json', '--json'], { work: v.work, timeoutMs: 120_000, signal: o.signal });
  let analyze: unknown = (a.stdout || a.stderr).trim().slice(-6000);
  try {
    analyze = JSON.parse(a.stdout);
  } catch {
    /* plain text */
  }
  return { validate, analyze, work: v.work };
}

/**
 * Render a project to `out` (.mp3): exactly `seconds` long (trimmed / padded, faded over the last `fade` seconds),
 * normalised to -20 LUFS with a -1 dBFS ceiling.
 */
export async function renderProject(
  project: unknown,
  out: string,
  o: { seconds: number; fade?: number; signal?: AbortSignal; analyze?: boolean; noCache?: boolean },
): Promise<RenderResult> {
  const t0 = Date.now();
  // Same project, length, engine version and plugin settings → the same file (the key changes when muser is upgraded)
  const info = muserInfo();
  const ps = pluginSettings();
  const key = sha256(
    JSON.stringify({
      v: PIPELINE,
      muser: info.version,
      bin: info.source === 'env' ? info.bin : null,
      project,
      seconds: o.seconds,
      fade: o.fade,
      lufs: BGM_LUFS,
      plugins: ps.enabled ? ps.dirs : null,
    }),
  ).slice(0, 32);
  const cached = path.join(CACHE_DIR, `${key}.mp3`);
  if (fs.existsSync(cached) && !o.analyze && !o.noCache) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(cached, out);
    return { seconds: o.seconds, renderSeconds: (Date.now() - t0) / 1000, lufs: measureLoudness(out), validate: 'ok', cached: true };
  }
  const chk = o.analyze
    ? await checkProject(project, o)
    : (() => {
        const problems = projectProblems(project);
        if (problems.length) throw new Error(`The arrangement cannot be used:\n- ${problems.slice(0, 20).join('\n- ')}`);
        return null;
      })();
  const r = await runMuser(['render', 'song.muser.json', '-o', 'song.wav', '--sample-rate', '48000', '--tail', '3'], {
    files: { 'song.muser.json': JSON.stringify(project) },
    work: chk?.work,
    timeoutMs: Math.max(120_000, o.seconds * 4000),
    signal: o.signal,
  });
  const wav = path.join(r.work, 'song.wav');
  if (r.code !== 0 || !fs.existsSync(wav)) throw new Error(`muser render failed: ${(r.stderr || r.stdout).trim().slice(-1500)}`);
  const renderSeconds = (Date.now() - t0) / 1000;
  const fade = Math.min(o.fade ?? 1.5, o.seconds / 4);
  const shaped = path.join(r.work, 'shaped.wav');
  await ffmpeg(
    [
      '-i',
      wav,
      '-af',
      `apad,atrim=0:${o.seconds},afade=t=out:st=${(o.seconds - fade).toFixed(3)}:d=${fade.toFixed(3)}`,
      '-ar',
      '48000',
      '-ac',
      '2',
      shaped,
    ],
    120_000,
  );
  const lufs = measureLoudness(shaped);
  const gain = lufs !== null && Number.isFinite(lufs) && lufs > -70 ? BGM_LUFS - lufs : 0;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await ffmpeg(
    [
      '-i',
      shaped,
      '-af',
      `volume=${gain.toFixed(2)}dB,alimiter=limit=0.89:level=false`,
      '-c:a',
      'libmp3lame',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      out,
    ],
    120_000,
  );
  fs.rmSync(r.work, { recursive: true, force: true });
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.copyFileSync(out, cached);
  return { seconds: o.seconds, renderSeconds, lufs: measureLoudness(out), validate: chk?.validate ?? 'ok', analyze: chk?.analyze };
}

/** Parse an agent's arrangement (object or JSON text) */
export function parseArrangement(v: unknown): Record<string, unknown> | null {
  if (v == null || v === '') return null;
  const x = typeof v === 'string' ? JSON.parse(v) : v;
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error('arrangement must be a muser project JSON object');
  return x as Record<string, unknown>;
}
