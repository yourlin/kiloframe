// 装饰艺术组件库 · 镜头外壳：一块和画面同大的 SVG 画布 + 漆面底 + 胶片颗粒；镜头时间工具。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { C, clamp, seg, ss } from "./theme";
import { DecoGround } from "./Ornaments";

/**
 * 镜头外壳。children 是 SVG 元素（坐标就是画面像素，0..W × 0..H）。
 * ground：lacquer = 暖黑漆面（默认），night = 夜空到地平线祖母绿，none = 自己画底。grain = 胶片颗粒强度（默认 0.05）。
 */
export const DecoShot: React.FC<{ children?: React.ReactNode; ground?: "lacquer" | "night" | "none"; horizon?: number; vignette?: number; grain?: number }> = ({
  children, ground = "lacquer", horizon = 0.9, vignette = 0.55, grain = 0.05,
}) => {
  const { width: W, height: H } = useVideoConfig();
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: C.black }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }}>
        {ground !== "none" && <DecoGround night={ground === "night"} horizon={horizon} vig={vignette} />}
        {children}
        {grain > 0 && (
          <>
            <defs>
              <filter id="deco-grain" x={0} y={0} width="100%" height="100%">
                <feTurbulence type="fractalNoise" baseFrequency={0.9} numOctaves={2} seed={frame % 97} />
                <feColorMatrix type="saturate" values="0" />
              </filter>
            </defs>
            <rect width={W} height={H} filter="url(#deco-grain)" opacity={grain} style={{ mixBlendMode: "overlay" }} />
          </>
        )}
      </svg>
    </AbsoluteFill>
  );
};

/** 镜头内时间：f 帧、t 秒、s(秒)→帧、p(a,b) = 秒 a→b 的平滑进度、on(秒) 是否已过、u = 画面高 / 1080（旧版像素数字乘它） */
export function useShotTime() {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  return {
    f: frame,
    t,
    fps,
    W: width,
    H: height,
    dur: durationInFrames / fps,
    u: height / 1080,
    portrait: height > width,
    s: (sec: number) => Math.round(sec * fps),
    /** 线性进度 0..1 */
    lin: (a: number, b: number) => seg(t, a, b),
    /** smoothstep 进度 0..1 */
    p: (a: number, b: number) => ss(seg(t, a, b)),
    on: (a: number) => t >= a,
    /** 在 a 秒开始的一次闪光（0→1→0，len 秒） */
    pulse: (a: number, len = 0.4) => clamp(1 - Math.abs((t - a) / len - 0.5) * 2),
  };
}
