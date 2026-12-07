// 时间和缓动：全部按 useCurrentFrame() 换算成秒（t = frame / fps），数字照旧引擎。
import { useCurrentFrame, useVideoConfig } from "remotion";
import { C, MARGIN } from "./theme";

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/** t 在 [a, b] 里的进度 0..1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

/** 缓动：out/in/io 三次方；back 回弹（overshoot 1.9），一切入场都用它 */
export const E = {
  out: (p: number) => 1 - Math.pow(1 - p, 3),
  in: (p: number) => p * p * p,
  io: (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  back: (p: number) => {
    const c = 1.9;
    return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
  },
};
/** 从 0 弹到 1（t0 之前是 0），d 秒，默认 0.35 */
export const pop = (t: number, t0: number, d = 0.35) => (t < t0 ? 0 : E.back(seg(t, t0, t0 + d)));
/** 从画面下方升起：返回当前 y。from 默认画面下方 */
export const rise = (t: number, t0: number, y: number, from: number, d = 0.4) => lerp(from, y, E.back(seg(t, t0, t0 + d)));
/** 眨眼：返回睁眼程度 0..1，times 是眨眼时刻（秒），每次 0.16 秒 */
export const blinkAt = (t: number, times: number[], d = 0.16) => {
  let o = 1;
  for (const b of times) {
    const p = seg(t, b, b + d);
    if (p > 0 && p < 1) o = Math.min(o, Math.abs(1 - 2 * p));
  }
  return o;
};
/** 落地挤压：a = 落地后的秒数；返回 sq，用 scale(1/sq, sq) 保体积 */
export const squash = (a: number, k = 0.3, decay = 7, freq = 22) => (a < 0 ? 1 : 1 - k * Math.exp(-a * decay) * Math.cos(a * freq));

/** 当前秒数（相对所在 Sequence） */
export const useT = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return f / fps;
};

/** 画面尺寸：W、H、u（= 短边 / 1080，所有 1080p 像素数乘它）、是否竖屏，和版面锚点 */
export const useBox = () => {
  const { width: W, height: H } = useVideoConfig();
  const u = Math.min(W, H) / 1080;
  const portrait = H > W;
  return {
    W,
    H,
    u,
    portrait,
    /** 标题左边距（左对齐的 x） */
    left: MARGIN * u * (portrait ? 0.7 : 1),
    /** 标题基线 y（第一行） */
    headY: portrait ? H * 0.2 : 330 * u,
    /** 主体中心 */
    subject: portrait ? { x: W / 2, y: H * 0.55 } : { x: W * 0.68, y: H * 0.56 },
    /** 字幕条中心 y */
    captionY: portrait ? H * 0.9 : H - 100 * u,
  };
};

/** 震屏：[开始秒, 振幅 px, 时长秒]，二次衰减，x/y 频率不同 */
export type Shake = [number, number, number];
export const shakeAt = (t: number, shakes: Shake[], u = 1) => {
  let dx = 0;
  let dy = 0;
  for (const [t0, a, d] of shakes) {
    if (t >= t0 && t < t0 + d) {
      const k = 1 - (t - t0) / d;
      dx += a * u * k * k * Math.sin(t * 91 + t0);
      dy += a * u * k * k * Math.cos(t * 77 + t0 * 3);
    }
  }
  return { dx, dy };
};
/** 鼓点脉冲：每 beat 秒放大 0.6% 再衰减（只在"律动"段落用） */
export const beatPulse = (t: number, beat = 0.5, amt = 0.006) => 1 + amt * Math.exp(-((t % beat) / 0.07));

/** 夜景、秘密场景判断用的默认深墨 */
export const DARK_BG = [C.night, C.navy] as string[];
