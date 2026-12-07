// 动画工具：一切按帧计算。节奏是"沉稳"：出场 0.75～0.9 秒，由模糊到清晰地升起；只有 pop 带很轻的过冲；任何动作不短于 0.25 秒。
import type React from "react";
import { random, useCurrentFrame, useVideoConfig } from "remotion";

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** t 在 [a, b] 上的进度 0~1（夹紧） */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / Math.max(1e-9, b - a));
export const ss = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** 缓出（五次，本画风的标准落位：快起、长长地停稳） */
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 5);
/** 三次缓出 / 缓入 / 缓入缓出 */
export const eo3 = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
export const ei = (t: number) => Math.pow(clamp(t), 3);
export const eio = (t: number) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
/** 带种子的伪随机 0~1 */
export const rnd = (seed: string | number) => random(`eb-${seed}`);
export const hash = (x: number) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export const TIMING = {
  reveal: 0.85, // 一行大字 / 一个元素出场（由模糊到清晰）
  stagger: 0.3, // 逐行、逐项错开
  rule: 0.9, // 一条线画完
  marker: 0.6, // 强调色下划线扫过
  count: 1.6, // 数字计数
  settle: 0.5, // 小元素落位
  min: 0.25, // 任何动作不短于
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
/** 对数空间的缩放关键帧（推进、后拉用它，速度连续） */
export const zoomKeys = (t: number, k: [number, number][], ease: (x: number) => number = eio) =>
  Math.exp(keys(t, k.map(([a, z]) => [a, Math.log(z)] as [number, number]), ease));

/** 出场姿态：从 t0 起 d 秒，向上升 dy 像素并淡入（本画风所有文字和卡片的标准进场）。返回 {a, dy, p} */
export const rise = (t: number, t0: number, d: number = TIMING.reveal, dy: number = 28) => {
  const p = eo(seg(t, t0, t0 + d));
  return { p, a: p, dy: (1 - p) * dy };
};
/** 进场用的 CSS（opacity + translateY） */
export const riseStyle = (t: number, t0: number, d: number = TIMING.reveal, dy: number = 28): React.CSSProperties => {
  const r = rise(t, t0, d, dy);
  return { opacity: r.a, transform: `translateY(${r.dy.toFixed(2)}px)` };
};
/** 数字计数：from→to，缓出；decimals 小数位 */
export const countTo = (p: number, from: number, to: number, decimals = 0) => (from + (to - from) * eo(p)).toFixed(decimals);

/**
 * 镜头时间：const T = useShotTime();
 *   T.t 秒、T.f 帧、T.fps、T.dur 镜头总秒数
 *   T.p(a, d, ease)  第 a 秒起 d 秒 0→1
 *   T.at(i, t0, gap) 第 i 项的出场时刻 t0 + i × gap
 */
export const useShotTime = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = f / fps;
  return {
    f, fps, t, dur: durationInFrames / fps,
    p: (a: number, d: number, ease: (x: number) => number = (x) => clamp(x)) => ease(seg(t, a, a + d)),
    at: (i: number, t0: number, gap: number = TIMING.stagger) => t0 + i * gap,
  };
};
export type ShotTime = ReturnType<typeof useShotTime>;

// ---------- 本画风特有的进场 ----------
/** 由模糊到清晰地升起（原片 fadeUp：上移 30u + blur 8px → 0），d 默认 0.9 秒 */
export const riseBlurStyle = (t: number, t0: number, d = 0.9, dy = 30): React.CSSProperties => {
  const p = eo(seg(t, t0, t0 + d));
  return { opacity: p, transform: `translateY(${((1 - p) * dy).toFixed(2)}px)`, filter: p < 1 ? `blur(${((1 - p) * 8).toFixed(2)}px)` : undefined };
};
/** 从左滑入（原片 slideL：−60u → 0，0.9 秒） */
export const slideInStyle = (t: number, t0: number, d = 0.9, dx = 60): React.CSSProperties => {
  const p = eo(seg(t, t0, t0 + d));
  return { opacity: p, transform: `translateX(${(-(1 - p) * dx).toFixed(2)}px)` };
};
/** 弹出（原片 pop：0.8 → 1，带很轻的过冲，0.75 秒）；本画风唯一允许过冲的动作 */
export const popStyle = (t: number, t0: number, d = 0.75): React.CSSProperties => {
  const x = clamp(seg(t, t0, t0 + d));
  // 0.8 → 1，到 70% 处过冲到 1.04 再回落（cubic-bezier(.34,1.56,.64,1) 的近似）
  const over = x < 1 ? 0.04 * Math.sin(Math.PI * clamp((x - 0.45) / 0.55)) : 0;
  const scale = 0.8 + 0.2 * eo(x) + over;
  return { opacity: Math.min(1, x * 2), transform: `scale(${scale.toFixed(4)})` };
};
