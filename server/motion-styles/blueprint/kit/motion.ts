// 动画工具：全部按帧计算（画面只由 useCurrentFrame() 决定），可以任意跳帧。
// 节奏沿用原画风：108 BPM 的拍子网格，入场缓出、出场缓入、零件拆合用三次缓入缓出。
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";

export type EaseFn = (t: number) => number;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 缓动函数（输入 0~1，输出 0~1） */
export const EASE = {
  linear: ((t) => clamp01(t)) as EaseFn,
  /** 三次缓入缓出：镜头运动、零件拆开/合上 */
  inOut: ((t) => {
    t = clamp01(t);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }) as EaseFn,
  /** 三次缓出：入场、画线、写字 */
  out: ((t) => 1 - Math.pow(1 - clamp01(t), 3)) as EaseFn,
  /** 三次缓入：退场 */
  in: ((t) => Math.pow(clamp01(t), 3)) as EaseFn,
  /** 回弹缓出：指针过冲、零件"咔哒"装回 */
  back: ((t) => {
    const s = 1.8;
    t = clamp01(t) - 1;
    return 1 + t * t * ((s + 1) * t + s);
  }) as EaseFn,
  /** 平滑阶跃 */
  smooth: ((t) => {
    t = clamp01(t);
    return t * t * (3 - 2 * t);
  }) as EaseFn,
};

/** 节奏常量（秒）。镜头里的时长都从这里取，整片节奏才统一 */
export const TIMING = {
  bpm: 108,
  beat: 60 / 108, // ≈0.556 s：一层画线、一个标注、一次强调落在拍上
  eighth: 30 / 108, // ≈0.278 s：拆解时零件一个接一个离开的间隔
  enter: 0.5, // 入场（缓出）
  exit: 0.33, // 退场（缓入）
  write: 0.35, // 一行字写出
  leader: 0.33, // 引线画出
  emphasis: 0.4, // 高亮升起/落下
  step: 0.9, // 拆解一步的位移时长
  draw: 1.4, // 3D 模型线稿画出
} as const;

/** 在 [start, start+dur]（帧）上 0→1 的进度，夹紧，可带缓动 */
export const progress = (frame: number, start: number, dur: number, ease: EaseFn = EASE.linear) =>
  !Number.isFinite(start) ? (start > 0 ? 0 : 1) : ease(
    interpolate(frame, [start, start + Math.max(1e-6, dur)], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  );

/** 包络：a 帧开始入场，b 帧开始退场；返回 0~1 */
export const envelope = (frame: number, a: number, b: number, fadeIn: number, fadeOut: number) =>
  Math.min(progress(frame, a, fadeIn, EASE.out), 1 - progress(frame, b, fadeOut, EASE.in));

/** 多段关键帧（帧 → 数值），段间用同一个缓动 */
export const keyframes = (frame: number, keys: [number, number][], ease: EaseFn = EASE.inOut) => {
  if (frame <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [f0, v0] = keys[i];
    const [f1, v1] = keys[i + 1];
    if (frame <= f1) return v0 + (v1 - v0) * ease((frame - f0) / Math.max(1e-6, f1 - f0));
  }
  return keys[keys.length - 1][1];
};

/**
 * 镜头时间工具。用法：const T = useShotTime();
 *   T.f            当前帧（镜头内，从 0 开始）
 *   T.t            当前秒
 *   T.s(1.5)       秒 → 帧
 *   T.p(1, 0.5)    第 1 秒起 0.5 秒内 0→1（线性，夹紧），第三个参数给缓动
 *   T.enter(1)     第 1 秒起按统一入场时长缓出 0→1
 *   T.exit(4)      第 4 秒起按统一退场时长缓入 1→0
 *   T.on(1, 4)     第 1 秒入场、第 4 秒退场的包络
 *   T.pulse(2)     第 2 秒的强调：升起、停一拍、落下（0→1→0）
 *   T.beat(n)      第 n 拍的秒数（108 BPM）
 */
export const useShotTime = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const s = (sec: number) => sec * fps;
  return {
    f,
    fps,
    t: f / fps,
    duration: durationInFrames,
    s,
    p: (startSec: number, durSec: number, ease: EaseFn = EASE.linear) => progress(f, s(startSec), s(durSec), ease),
    enter: (startSec: number, durSec: number = TIMING.enter) => progress(f, s(startSec), s(durSec), EASE.out),
    exit: (startSec: number, durSec: number = TIMING.exit) => 1 - progress(f, s(startSec), s(durSec), EASE.in),
    on: (startSec: number, endSec: number = Infinity) =>
      envelope(f, s(startSec), s(endSec), s(TIMING.enter), s(TIMING.exit)),
    pulse: (startSec: number, holdSec: number = TIMING.beat) =>
      envelope(f, s(startSec), s(startSec + TIMING.emphasis + holdSec), s(TIMING.emphasis), s(TIMING.emphasis)),
    beat: (n: number) => n * TIMING.beat,
  };
};
export type ShotTime = ReturnType<typeof useShotTime>;
