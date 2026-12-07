// 时间工具：节拍网格、一拍二、缓动、定格。所有时间都是秒（镜头内），由 useCurrentFrame()/fps 得到。
import { useCurrentFrame, useVideoConfig } from "remotion";

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
/** t 在 [a,b] 里的进度 0～1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a || 1e-6));

export const EASE = {
  linear: (u: number) => u,
  /** 减速停住（字幕滑入、落地） */
  out: (u: number) => 1 - Math.pow(1 - u, 3),
  /** 加速离开（劈开飞走、冲出画面） */
  in: (u: number) => u * u * u,
  inOut: (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  smooth: (u: number) => u * u * (3 - 2 * u),
  /** 带回弹（钥匙孔从一条缝长开） */
  back: (u: number, k = 1.3) => 1 + (k + 1) * Math.pow(u - 1, 3) + k * Math.pow(u - 1, 2),
};

/** 一拍二：把秒数取整到 1/12 秒（人物姿势、位置、落地的字母、交通工具） */
export const twos = (t: number) => Math.floor(t * 12 + 1e-6) / 12;

/** 节拍网格。tempo(132).B(2, 3) = 第 2 小节第 3 拍的秒数（off = 第 1 小节第 1 拍前让出的秒数） */
export const tempo = (bpm = 132, off = 0, beatsPerBar = 4) => {
  const beat = 60 / bpm, bar = beat * beatsPerBar;
  return { bpm, beat, bar, B: (n: number, b = 1) => off + (n - 1) * bar + (b - 1) * beat };
};

/**
 * 定格：freezes = [[开始秒, 冻结秒], …]。返回冻结后的"剧情时间"，所有动作（含背景滚动）都用它算，
 * 冻结段内画面完全不动，结束后从冻结处继续。
 */
export const stopTime = (t: number, freezes: [number, number][]) => {
  let lost = 0;
  for (const [a, d] of freezes) {
    if (t >= a + d) lost += d;
    else if (t >= a) return a - lost;
  }
  return t - lost;
};

/** 跑步/走路循环的相位：一个循环 = 2 拍（每拍一步），人物按一拍二取整 */
export const cyclePhase = (t: number, beat: number, speed = 1) => (((twos(t) / (beat * 2)) * speed) % 1 + 1) % 1;

/** 镜头内时间：f 帧、t 秒、t2 一拍二的秒、s(秒)→帧 */
export const useShotTime = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = f / fps;
  return { f, fps, t, t2: twos(t), dur: durationInFrames / fps, s: (sec: number) => Math.round(sec * fps) };
};
