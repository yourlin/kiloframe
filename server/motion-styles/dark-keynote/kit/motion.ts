// 动画工具：一切按帧计算。节奏照旧版：120 BPM，一拍 0.5 秒，十六分音符 0.125 秒。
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
/** 快出带一点过冲马上停稳（本风格的标准落位缓动），s≈1.3 */
export const back = (t: number, s = 1.3) => { t = clamp(t) - 1; return 1 + t * t * ((s + 1) * t + s); };
/** 阻尼弹簧 0→1：w 角频率，z 阻尼比。t 单位是"归一化时间"（0~1 大致走完） */
export const spring01 = (t: number, w = 9, z = 0.42) => {
  if (t <= 0) return 0;
  const wd = w * Math.sqrt(Math.max(1e-6, 1 - z * z));
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
};
/** 带种子的伪随机 0~1（同一个种子永远同一个值） */
export const rnd = (seed: string | number) => random(`dk-${seed}`);
/** 0~1 的哈希（数值种子，快） */
export const hash = (x: number) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export const TIMING = {
  bpm: 120,
  beat: 0.5, // 一拍
  s16: 0.125, // 十六分音符：逐位锁数字、元素错开出场
  bar: 2,
  blink: 0.5, // 光标亮 0.5 / 灭 0.5
  toastIn: 0.25, // 字幕气泡升起（旧版 0.16 秒 = 30 fps 下不到 5 帧，看着是闪出来；拉到一个八分音符）
  spawn: { drop: 0.3, fling: 0.3, slide: 0.3, pop: 0.3 }, // 出场：旧版 0.22～0.24 秒只有 6～7 帧过渡，统一到 0.3 秒（9 帧），back 过冲的性格不变
  fly: [0.26, 0.4] as const, // 吸附飞行时长（按距离）
  reveal: 1.3, // 光扫揭幕
  crt: 0.22, // CRT 关机
  windUp: 12 / 24, // 光标蓄力（≥8 帧，旧版 12 帧 @24fps）
} as const;

/** 多段关键帧（秒 → 数值），段间缓动 */
export const keys = (t: number, k: [number, number][], ease: (x: number) => number = eio) => {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 0; i < k.length - 1; i++) {
    const [t0, v0] = k[i], [t1, v1] = k[i + 1];
    if (t <= t1) return lerp(v0, v1, ease((t - t0) / Math.max(1e-9, t1 - t0)));
  }
  return k[k.length - 1][1];
};
/** 对数空间的缩放关键帧（后拉、推进都该用它：每段"一格"，速度连续） */
export const zoomKeys = (t: number, k: [number, number][], ease: (x: number) => number = eio) =>
  Math.exp(keys(t, k.map(([a, z]) => [a, Math.log(z)] as [number, number]), ease));

/**
 * 镜头时间：const T = useShotTime();
 *   T.t 秒、T.f 帧、T.fps、T.dur 镜头总秒数
 *   T.p(a, d, ease)  第 a 秒起 d 秒 0→1
 *   T.beat(n)        第 n 拍的秒数
 *   T.blink(t0)      从 t0 起的光标眨眼 1/0
 */
export const useShotTime = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = f / fps;
  return {
    f, fps, t, dur: durationInFrames / fps,
    p: (a: number, d: number, ease: (x: number) => number = (x) => clamp(x)) => ease(seg(t, a, a + d)),
    beat: (n: number) => n * TIMING.beat,
    blink: (t0 = 0) => (Math.floor(Math.max(0, t - t0) / TIMING.blink) % 2 === 0 ? 1 : 0),
  };
};
export type ShotTime = ReturnType<typeof useShotTime>;
