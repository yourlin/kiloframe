// 动画工具：一切按帧计算，确定性随机用 rnd / hash，不要用 Math.random。
import { random, useCurrentFrame, useVideoConfig } from "remotion";

export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** t 在 [a, b] 上的进度 0~1（夹紧） */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / Math.max(1e-9, b - a));
/** 平滑阶跃 */
export const ss = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** 三次缓出 / 缓入 / 缓入缓出 */
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
export const ei = (t: number) => Math.pow(clamp(t), 3);
export const eio = (t: number) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
/** 五次缓出：相机大范围运动（推轨、环绕起步）用它 */
export const eo5 = (t: number) => 1 - Math.pow(1 - clamp(t), 5);
/** 快出带一点过冲马上停稳（卡片、面板落位），s≈1.2 */
export const back = (t: number, s = 1.2) => { t = clamp(t) - 1; return 1 + t * t * ((s + 1) * t + s); };
/** 带种子的伪随机 0~1（同一个种子永远同一个值） */
export const rnd = (seed: string | number) => random(`ct-${seed}`);
/** 0~1 的哈希（数值种子，快，不经过 remotion random） */
export const hash = (x: number) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** mulberry32：需要在模块顶层（渲染前）生成一整套确定性数据时用它（比如建一次城市） */
export const mulberry32 = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export type Rng = () => number;
export const range = (r: Rng, a: number, b: number) => a + (b - a) * r();
export const pick = <T,>(r: Rng, arr: T[]): T => arr[Math.floor(r() * arr.length) % arr.length];

export const TIMING = {
  bpm: 100,
  beat: 0.6,
  bar: 2.4,
  s8: 0.25, // 最短动作
  rise: 0.5, // 卡片 / HUD 落位
  glowUp: 1.0, // 路线 / 光束从暗到亮
  count: 1.4, // 数字计数
  dolly: 4, // 一镜推轨 / 环绕的参考时长
} as const;
export const beat = (n: number) => n * TIMING.beat;

/** 多段关键帧（秒 → 数值），段间缓动 */
export const keys = (t: number, k: [number, number][], ease: (x: number) => number = eio) => {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 0; i < k.length - 1; i++) {
    const [t0, v0] = k[i], [t1, v1] = k[i + 1];
    if (t <= t1) return lerp(v0, v1, ease((t - t0) / Math.max(1e-9, t1 - t0)));
  }
  return k[k.length - 1][1];
};

/**
 * 镜头时间：const T = useShotTime();
 *   T.t 秒、T.f 帧、T.fps、T.dur 镜头总秒数
 *   T.p(a, d, ease)  第 a 秒起 d 秒 0→1
 */
export const useShotTime = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = f / fps;
  return {
    f, fps, t, dur: durationInFrames / fps,
    p: (a: number, d: number, ease: (x: number) => number = (x) => clamp(x)) => ease(seg(t, a, a + d)),
  };
};
export type ShotTime = ReturnType<typeof useShotTime>;
