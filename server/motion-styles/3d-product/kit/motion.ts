// 动画工具：一切按帧计算，时间参数是秒。随机只用带种子的 rnd / hash。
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
/** 五次缓入缓出：相机推拉用它，起停更稳 */
export const eio5 = (t: number) => { t = clamp(t); return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2; };
/** 快出带一点过冲马上停稳（标注、芯片落位），s≈1.3 */
export const back = (t: number, s = 1.3) => { t = clamp(t) - 1; return 1 + t * t * ((s + 1) * t + s); };
/** 阻尼弹簧 0→1：w 角频率，z 阻尼比。t 是归一化时间（0~1 大致走完） */
export const spring01 = (t: number, w = 9, z = 0.42) => {
  if (t <= 0) return 0;
  const wd = w * Math.sqrt(Math.max(1e-6, 1 - z * z));
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
};
/** 带种子的伪随机 0~1（同一个种子永远同一个值） */
export const rnd = (seed: string | number) => random(`p3-${seed}`);
/** 0~1 的哈希（数值种子，快） */
export const hash = (x: number) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** 多段关键帧（秒 → 数值），段间缓动 */
export const keys = (t: number, k: [number, number][], ease: (x: number) => number = eio) => {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 0; i < k.length - 1; i++) {
    const [t0, v0] = k[i], [t1, v1] = k[i + 1];
    if (t <= t1) return lerp(v0, v1, ease((t - t0) / Math.max(1e-9, t1 - t0)));
  }
  return k[k.length - 1][1];
};

/** 本画风的时长底线：任何动作不短于 0.25 秒；环绕 15~30°/镜；标注进场 0.4 秒 */
export const TIMING = { min: 0.25, callout: 0.4, rise: 1.2, explode: 1.4, sweep: 0.6 } as const;

/**
 * 镜头时间：const T = useShotTime();
 *   T.t 秒、T.f 帧、T.fps、T.dur 镜头总秒数、T.p(a, d, ease) 第 a 秒起 d 秒 0→1
 */
export const useShotTime = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = f / fps;
  return { f, fps, t, dur: durationInFrames / fps, p: (a: number, d: number, ease: (x: number) => number = (x) => clamp(x)) => ease(seg(t, a, a + d)) };
};
export type ShotTime = ReturnType<typeof useShotTime>;
