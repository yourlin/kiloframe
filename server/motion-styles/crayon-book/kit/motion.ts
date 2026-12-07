// 时间工具：镜头内秒数、12 fps 步进的"画出"进度、缓动、镜头路径。
import { Easing, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, lerp } from "./noise";
import { DRAW_FPS } from "./theme";
import type { Camera } from "./context";

export const EASE = {
  linear: (u: number) => u,
  inOut: Easing.inOut(Easing.cubic),
  inOutQuad: (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2),
  out: Easing.out(Easing.cubic),
  in: Easing.in(Easing.cubic),
};

export type ShotTime = {
  f: number;
  fps: number;
  /** 秒（连续，给镜头、水彩前沿、闪烁用） */
  t: number;
  /** 秒，按 12 fps 步进（给画出来的东西用） */
  t12: number;
  /** 秒 → 帧 */
  s: (sec: number) => number;
  /** 连续进度：a 秒到 b 秒 0→1 */
  p: (a: number, b: number, ease?: (u: number) => number) => number;
  /** 画出进度：同 p，但按 12 fps 步进（线、涂色、字、角色换画都用它） */
  d: (a: number, b: number, ease?: (u: number) => number) => number;
  /** 镜头总秒数 */
  dur: number;
};

export const useShotTime = (): ShotTime => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = f / fps;
  const t12 = Math.floor(t * DRAW_FPS + 1e-6) / DRAW_FPS;
  const prog = (tt: number) => (a: number, b: number, ease: (u: number) => number = EASE.linear) => ease(clamp((tt - a) / Math.max(1e-6, b - a)));
  return { f, fps, t, t12, s: (sec) => Math.round(sec * fps), p: prog(t), d: prog(t12), dur: durationInFrames / fps };
};

/** 镜头路径：[[秒, {x,y,s}], …]，相邻关键帧之间用 ease（默认 inOut 三次） */
export const camPath = (t: number, keys: [number, Camera][], ease: (u: number) => number = EASE.inOut): Camera => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t0, a] = keys[i - 1], [t1, b] = keys[i];
    if (t <= t1) {
      const u = ease(clamp((t - t0) / Math.max(1e-6, t1 - t0)));
      // 缩放按对数插值，推拉速度均匀
      return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), u)) };
    }
  }
  return keys[keys.length - 1][1];
};

/** 两张关键画交替（重复动作）：每 period 秒换一张，返回 0 或 1 */
export const alt2 = (t12: number, period = 0.5) => Math.floor(t12 / period) % 2;
