// 时间：拍子网格、缓动、带种子的随机数。画面只由 useCurrentFrame() 决定。
import { useCurrentFrame, useVideoConfig } from "remotion";

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** x 在 a..b 之间的进度，夹在 0..1。所有时间都用它算 */
export const inv = (a: number, b: number, x: number) => clamp((x - a) / (b - a));
export const mod = (u: number, L: number) => ((u % L) + L) % L;

/** 缓动（输入夹在 0..1）。入场几乎都用 oExp；甩镜、擦除用 ioExp；面板、圆盘用 o5 / o3；oBack 全片最多一次 */
export const E = {
  lin: (t: number) => clamp(t),
  io: (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t)),
  o2: (t: number) => 1 - (1 - clamp(t)) ** 2,
  o3: (t: number) => 1 - (1 - clamp(t)) ** 3,
  i3: (t: number) => clamp(t) ** 3,
  io3: (t: number) => {
    t = clamp(t);
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  },
  oExp: (t: number) => {
    t = clamp(t);
    return t >= 1 ? 1 : 1 - 2 ** (-10 * t);
  },
  iExp: (t: number) => {
    t = clamp(t);
    return t <= 0 ? 0 : 2 ** (10 * t - 10);
  },
  ioExp: (t: number) => {
    t = clamp(t);
    return t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2;
  },
  oBack: (t: number, s = 1.4) => {
    t = clamp(t) - 1;
    return t * t * ((s + 1) * t + s) + 1;
  },
  o5: (t: number) => 1 - (1 - clamp(t)) ** 5,
};
export type EaseName = keyof typeof E;

/** 带种子的随机数（mulberry32）。同一个种子永远给同一串数 */
export const rng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** 默认节拍：150 BPM，1 拍 0.4 s，1 小节 1.6 s */
export const BPM = 150;

/**
 * 镜头内时间。t 秒、u 拍（u = 0,1,2,3 是重拍）、f 帧。
 * b(拍) → 帧，s(秒) → 帧：给 <Sequence from> 用。
 */
export const useBeat = (bpm: number = BPM) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const beat = 60 / bpm;
  const t = f / fps;
  return { f, fps, t, beat, u: t / beat, b: (n: number) => Math.round(n * beat * fps), s: (sec: number) => Math.round(sec * fps) };
};
