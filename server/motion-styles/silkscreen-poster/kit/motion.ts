// 丝印旅行海报 · 时间和缓动。一拍 = 0.6 s（100 BPM），每刮一块墨落在一拍上
import { useCurrentFrame, useVideoConfig } from "remotion";
import { clamp } from "./theme";

export const BEAT = 0.6;
/** t 在 [a,b] 里的进度 0..1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const EASE = {
  linear: (t: number) => clamp(t),
  /** smoothstep：相机缓推、网版抬起 */
  ss: (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); },
  /** easeInOutCubic：摇、推、拉到信息带 */
  inOut: (t: number) => { const x = clamp(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
  /** easeOutCubic：网版抬起时的快速拉开 */
  out: (t: number) => 1 - Math.pow(1 - clamp(t), 3),
  in: (t: number) => Math.pow(clamp(t), 3),
};
/** 阅读规则：字数/12 + 1 秒，最少 1.5 秒（有旁白时 ≥ max(1.8, 语音 + 0.6)） */
export const readTime = (s: string) => Math.max(1.5, String(s).length / 12 + 1);

/** 镜头内时间：t 秒、f 帧、s(秒)→帧、p(a,b,ease) 区间进度、dur 本镜秒数 */
export function useShotTime() {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = f / fps;
  return {
    f, t, fps, dur: durationInFrames / fps,
    s: (sec: number) => Math.round(sec * fps),
    p: (a: number, b: number, ease: (x: number) => number = EASE.linear) => ease(seg(t, a, b)),
  };
}
