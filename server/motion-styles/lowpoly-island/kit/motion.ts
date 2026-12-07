// 时间和出场曲线：全部按帧算（t = frame / fps），可以任意跳帧。
import { useCurrentFrame, useVideoConfig } from "remotion";

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** 线性进度：t 在 [a, b] 上 0→1，夹紧 */
export const seg = (t: number, a: number, b: number) => clamp01((t - a) / Math.max(1e-6, b - a));
/** 平滑阶跃 */
export const ss = (u: number) => {
  u = clamp01(u);
  return u * u * (3 - 2 * u);
};
export const TAU = Math.PI * 2;

/** 缓动（输入 0~1） */
export const EASE = {
  linear: (u: number) => clamp01(u),
  smooth: ss,
  inOut: (u: number) => {
    u = clamp01(u);
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  },
  out: (u: number) => 1 - Math.pow(1 - clamp01(u), 3),
  in: (u: number) => Math.pow(clamp01(u), 3),
};
export type EaseFn = (u: number) => number;

/** 带种子的伪随机，0~1。同一个 n 永远同一个值 */
export const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * 升起（地块、礁石从水下冲出）。s = t − 到位时刻（秒）。
 * 到位前 0.5 s 三次曲线从 −depth 冲上来，到位后 sin(13s)·e^(−7s)·0.18·k 衰减过冲。s < −0.5 返回 null（还在水下，不画）。
 */
export const riseY = (s: number, depth: number, k = 1): number | null => {
  if (s < -0.5) return null;
  if (s < 0) {
    const u = 1 + s / 0.5;
    return -depth * (1 - u * u * u);
  }
  return Math.sin(s * 13) * Math.exp(-s * 7) * 0.18 * k;
};

/**
 * 落下（楼层、屋顶、木板、塔节）。s = t − 落定时刻。
 * 落定前 dur 秒从 h0 高处缓入落下（下落时 Y 拉长到 1.12），落定后 |sin(15s)|·e^(−9s)·0.22 弹跳，
 * Y 向挤压 1 − 0.16·e^(−12s)·cos(26s)；XZ 用 1/√sy 保持体积。s < −dur 返回 null（还没出现）。
 */
export const dropY = (s: number, h0 = 2.4, dur = 0.22): { y: number; sy: number } | null => {
  if (s < -dur) return null;
  if (s < 0) {
    const u = 1 + s / dur;
    return { y: h0 * (1 - u * u), sy: 1 + 0.12 * u };
  }
  return { y: Math.abs(Math.sin(s * 15)) * Math.exp(-s * 9) * 0.22, sy: 1 - 0.16 * Math.exp(-s * 12) * Math.cos(s * 26) };
};

/** 弹出（树、灯、花、细节）：缩放 1 − e^(−9s)·cos(17s)，约 25% 过冲。s < 0 为 0 */
export const popS = (s: number) => (s <= 0 ? 0 : s > 1.2 ? 1 : 1 - Math.exp(-s * 9) * Math.cos(s * 17));

/** 衰减的一次闪亮（钟声、光束扫过）：t ≥ at 后 e^(−k(t−at)) */
export const ping = (t: number, at: number, k = 1.4) => (t >= at ? Math.exp(-(t - at) * k) : 0);

/** 多段关键帧（秒 → 数值），段间用同一个缓动 */
export const keys = (t: number, ks: [number, number][], ease: EaseFn = EASE.inOut) => {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 0; i < ks.length - 1; i++) {
    const [a, va] = ks[i];
    const [b, vb] = ks[i + 1];
    if (t <= b) return lerp(va, vb, ease((t - a) / Math.max(1e-6, b - a)));
  }
  return ks[ks.length - 1][1];
};

/**
 * 镜头时间。const T = useIslandTime();
 *   T.t 当前秒；T.f 当前帧；T.fps；T.dur 镜头总秒数
 *   T.s(秒) → 帧；T.p(a, b, ease?) 第 a 到 b 秒 0→1
 */
export const useIslandTime = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = f / fps;
  return {
    f,
    t,
    fps,
    dur: durationInFrames / fps,
    s: (sec: number) => Math.round(sec * fps),
    p: (a: number, b: number, ease: EaseFn = EASE.linear) => ease(seg(t, a, b)),
  };
};
