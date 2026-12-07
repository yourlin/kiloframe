// 节拍网格和缓动。所有时间都是"秒"，从所在 Sequence 的开头算（t = frame / fps）。
// 画面只由 t 决定：这里的函数都是 t 的纯函数，不记录上一帧的状态。
import { useCurrentFrame, useVideoConfig, random } from "remotion";

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/** t 在 [a, b] 里的进度 0～1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

/** 缓动（和旧引擎同一组数字） */
export const E = {
  out: (p: number) => 1 - Math.pow(1 - p, 3),
  in: (p: number) => p * p * p,
  io: (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  /** 回弹：过冲约 10%，所有"出现"都用它 */
  back: (p: number) => {
    const c = 1.9;
    return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
  },
  elastic: (p: number) =>
    p <= 0 ? 0 : p >= 1 ? 1 : Math.pow(2, -10 * p) * Math.sin(((p * 10 - 0.75) * 2 * Math.PI) / 3) + 1,
};

/** t0 起 d 秒的回弹弹出（t0 之前为 0） */
export const pop = (t: number, t0: number, d = 0.35) => (t < t0 ? 0 : E.back(seg(t, t0, t0 + d)));

/** 带种子的随机数（0～1），同一个种子永远同一个值 */
export const rnd = (seed: string | number) => random(`gs-${seed}`);

/** 当前时间（秒） */
export const useT = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return f / fps;
};

export type Grid = {
  bpm: number;
  /** 一拍多少秒 */
  B: number;
  /** 一小节（4 拍）多少秒 */
  BARL: number;
  /** 第 bar 小节第 beat 拍的时间（都从 0 数，beat 可以是小数：0.5 = 半拍） */
  at: (bar: number, beat?: number) => number;
  /** t 在当前拍里的进度 0～1 */
  frac: (t: number) => number;
};

/** 节拍网格。默认 150 BPM：一拍 0.4 秒、一小节 1.6 秒。offset 是第 0 拍的时间 */
export const grid = (bpm = 150, offset = 0): Grid => {
  const B = 60 / bpm;
  return {
    bpm,
    B,
    BARL: 4 * B,
    at: (bar, beat = 0) => offset + (bar * 4 + beat) * B,
    frac: (t) => ((((t - offset) / B) % 1) + 1) % 1,
  };
};
export const GRID = grid(150);

/** 待机小跳：每拍一个抛物线，h 像素（8～30）。返回 y 偏移（负数向上） */
export const hopY = (t: number, h = 20, g: Grid = GRID) => {
  const f = g.frac(t);
  return -h * 4 * f * (1 - f);
};

/** 被打中的挤压：t0 起 0.35 秒阻尼回弹（30 rad/s）。返回纵向缩放（1 = 不挤） */
export const hitSq = (t: number, t0: number | null, amt = 0.2) =>
  t0 !== null && t >= t0 && t < t0 + 0.35 ? 1 - amt * Math.exp(-(t - t0) * 14) * Math.cos((t - t0) * 30) : 1;

/** 每个重拍的小挤压：1 - 0.1·e^(-16·拍内进度) */
export const beatSq = (t: number, g: Grid = GRID, amt = 0.1) => 1 - amt * Math.exp(-g.frac(t) * 16);

/**
 * 从天而降：在 t0 正好落到 y。t0-d 之前返回 null（还没入画），
 * 下落 h 像素、ease-in（越落越快），d 默认 0.28 秒。
 */
export const dropY = (t: number, t0: number, y: number, h = 600, d = 0.28): number | null => {
  if (t < t0 - d) return null;
  return t < t0 ? y - h * (1 - E.in(seg(t, t0 - d, t0))) : y;
};

/** 喊的姿势窗口：任一拍点 t0 的 [-0.02, +w) 内为 true（w 默认 0.24 秒 ≈ 半拍） */
export const heyAt = (times: number[], t: number, w = 0.24) => times.some((t0) => t >= t0 - 0.02 && t < t0 + w);

/** 离 t 最近的、正在生效的拍点（用来喂 hitSq） */
export const nearestIn = (times: number[], t: number, before = 0.15, after = 0.35) => {
  let b: number | null = null;
  for (const x of times) if (t >= x - before && t < x + after) b = x;
  return b;
};

/** 已经过去了几个拍点 */
export const countPast = (times: number[], t: number) => times.filter((x) => t >= x).length;

/** 一组拍点：从 bar/beat 开始，每 step 拍一个，共 n 个 */
export const beats = (g: Grid, bar: number, beat: number, n: number, step = 1) =>
  Array.from({ length: n }, (_, i) => g.at(bar, beat + i * step));

/** 镜头冲击：[时间, 幅度]。幅度 0.008（轻拍）、0.02（打击）、0.03～0.05（重击） */
export type Punch = [number, number];
/** 当前画框缩放：每个冲击 0.16 秒内二次衰减。同时叠加的总幅度保持在 0.06 以下 */
export const punchZoom = (t: number, punches: Punch[]) => {
  let z = 1;
  for (const [t0, a] of punches) if (t >= t0 && t < t0 + 0.16) z += a * Math.pow(1 - (t - t0) / 0.16, 2);
  return Math.min(z, 1.06);
};
/** 切点白闪：每个切点 0.08 秒、从 50% 线性降到 0 */
export const cutFlash = (t: number, cuts: number[]) => {
  let fl = 0;
  for (const c of cuts) if (t >= c && t < c + 0.08) fl = Math.max(fl, 0.5 * (1 - (t - c) / 0.08));
  return fl;
};
