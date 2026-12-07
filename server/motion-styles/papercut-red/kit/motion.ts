// 时间：12 fps 步进（人物、纸片）、24 fps 顺滑（镜头、光、天气）、缓动和关键帧轨道
import { useCurrentFrame, useVideoConfig } from "remotion";

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** t 在 [a,b] 内的进度 0..1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const EASE = {
  linear: (u: number) => u,
  inOut: (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2), // easeInOutQuad（折纸）
  out: (u: number) => 1 - Math.pow(1 - u, 3), // easeOutCubic（展开的"啪"）
  in: (u: number) => u * u * u,
  outBack: (u: number) => { const c = 1.6; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); },
};
/** 12 fps 步进：把秒数量化到 1/12 s（人物、剪纸片、字幕、片名都这样走） */
export const step12 = (t: number) => Math.floor(t * 12 + 1e-6) / 12;
/** 一步弹出：出现的第一步放大到 k 倍（旧版 1.15～1.18），之后 1；未出现返回 0 */
export const pop = (t: number, t0: number, k = 1.15) => { const u = step12(t - t0); return t < t0 ? 0 : u < 1 / 12 ? k : 1; };
/** 多关键帧轨道：keys = [[秒, 值数组]…]，段间 easeInOut */
export function track(keys: [number, number[]][], ease = EASE.inOut) {
  return (t: number): number[] => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
      const [t0, a] = keys[i], [t1, b] = keys[i + 1];
      if (t <= t1) { const u = ease(seg(t, t0, t1)); return a.map((v, j) => lerp(v, b[j], u)); }
    }
    return keys[keys.length - 1][1];
  };
}
/** 镜头内时间：t 秒（24 格顺滑）、ts 秒（12 步）、dur 秒 */
export function usePaperTime() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  return { frame, fps, t, ts: step12(t), dur: durationInFrames / fps };
}
/** 重物落步的镜头震动（每步约 6 px × u，0.25 s 衰减） */
export function shake(t: number, hits: number[], amp = 6): [number, number] {
  let x = 0, y = 0;
  for (const h of hits) { const d = t - h; if (d >= 0 && d < 0.25) { const k = amp * (1 - d / 0.25); x += Math.sin(d * 90) * k * 0.4; y += Math.cos(d * 70) * k; } }
  return [x, y];
}
