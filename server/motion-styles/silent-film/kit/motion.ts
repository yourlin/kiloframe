// 帧动画工具：手摇采样、缓动、关键帧列表。画面只由 useCurrentFrame() 决定。
import { useCurrentFrame, useVideoConfig } from "remotion";

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** smoothstep：旧版所有姿势、幕布、光圈都用它 */
export const ss = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
export const EASE = {
  inOut: ss,
  out: (x: number) => 1 - Math.pow(1 - clamp(x), 3),
  in: (x: number) => Math.pow(clamp(x), 3),
  linear: (x: number) => clamp(x),
} as const;

/** 确定性哈希 0～1（随机数一律用它或 remotion 的 random） */
export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** 一维值噪声 */
export const vnoise = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
};

export type CrankOpts = { sample?: number; speed?: number };

/**
 * 手摇采样：人物和镜头的动作按 sample 帧/秒取样（默认 16），speed 是速度倍数（追逐 1.3）。
 * 返回取样后的秒数。印片的闪烁、颗粒、划痕不走这个，每个输出帧都变。
 */
export const crankTime = (frame: number, fps: number, o: CrankOpts = {}) => {
  const sample = o.sample ?? 16;
  const speed = o.speed ?? 1;
  return Math.floor((frame / fps) * speed * sample + 1e-6) / sample;
};

/**
 * 镜头时间。t = 手摇取样后的秒数（动作用它），real = 真实秒数，frame = 输出帧，
 * film = 按 24 格/秒换算的胶片格号（印片用），boil = 墨线重描键（每秒 12 次，即"一拍二"）。
 */
export const useShotTime = (o: CrankOpts = {}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const real = frame / fps;
  return {
    frame,
    fps,
    real,
    dur: durationInFrames / fps,
    t: crankTime(frame, fps, o),
    film: Math.floor(real * 24 + 1e-6),
    boil: Math.floor(real * 12 + 1e-6),
  };
};

/** 数值关键帧：[[秒, 值], …]，段间用 ease（默认 smoothstep） */
export const numAt = (keys: [number, number][], t: number, ease: (x: number) => number = ss): number => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    const [t0, v0] = keys[i - 1];
    if (t <= t1) return t1 === t0 ? v1 : lerp(v0, v1, ease((t - t0) / (t1 - t0)));
  }
  return keys[keys.length - 1][1];
};

/** 0→1 的进度：从 start 秒开始、持续 dur 秒 */
export const prog = (t: number, start: number, dur: number, ease: (x: number) => number = ss) =>
  ease((t - start) / Math.max(1e-6, dur));
