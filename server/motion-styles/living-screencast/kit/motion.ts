// 帧驱动的时间工具和缓动。全部是纯函数：同一帧永远得到同一画面。
import { useCurrentFrame, useVideoConfig } from "remotion";
import { REF } from "./theme";

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** t 在 [a, b] 里的进度 0～1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a || 1e-6));
/** 带种子的伪随机 0～1（确定性） */
export const hash = (n: number) => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

export const EASE = {
  linear: (x: number) => clamp(x),
  /** easeOutCubic */
  out: (x: number) => 1 - Math.pow(1 - clamp(x), 3),
  /** easeInCubic */
  in: (x: number) => Math.pow(clamp(x), 3),
  /** easeInOutCubic：推拉镜头、光标移动 */
  inOut: (x: number) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
  /** smoothstep：慢推、走路 */
  smooth: (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); },
  /** easeOutBack：按键 HUD、片尾词的回弹 */
  back: (x: number) => { x = clamp(x); const c = 1.70158; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
  /** 甩镜：五次方 in-out，起止极慢、中段极快（配方向模糊） */
  whip: (x: number) => { x = clamp(x); return x < 0.5 ? 16 * Math.pow(x, 5) : 1 - Math.pow(-2 * x + 2, 5) / 2; },
  /** 阻尼弹簧 */
  spring: (x: number) => { x = clamp(x); return 1 - Math.exp(-6 * x) * Math.cos(x * 9.5) * (1 - x); },
};
export type EaseName = keyof typeof EASE;

/** 淡入淡出包络：t0 起 fin 秒淡入，t1 前 fout 秒淡出 */
export const envelope = (t: number, t0: number, t1: number, fin = 0.15, fout = 0.2) =>
  Math.min(seg(t, t0, t0 + fin), 1 - seg(t, t1 - fout, t1));

/** 打字：人手节奏（确定性抖动）。返回每个字出现的时刻（秒） */
export function typingTimes(t0: number, text: string, cps = 14, seed = 1): number[] {
  const out: number[] = []; let t = t0; const chars = Array.from(text);
  chars.forEach((ch, i) => {
    const r = hash(seed * 31 + i * 7.3);
    t += (1 / cps) * (0.55 + r * 0.9) + (ch === " " ? 0.03 : 0) + ("，。,.".includes(chars[i - 1] || "") ? 0.12 : 0);
    out.push(t);
  });
  return out;
}
/** 打字到 t 秒时已经出现的文字 */
export const typedAt = (times: number[], text: string, t: number) => {
  let n = 0; while (n < times.length && times[n] <= t) n++;
  return Array.from(text).slice(0, n).join("");
};

/** 镜头内时间和尺寸：t 秒、f 帧、W/H 世界尺寸（横屏 1920×1080，竖屏 1080×1920）、u 世界单位→像素 */
export function useShot() {
  const f = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const u = Math.min(width, height) / REF;
  return { f, t: f / fps, fps, u, W: width / u, H: height / u, portrait: height > width, dur: durationInFrames / fps };
}
