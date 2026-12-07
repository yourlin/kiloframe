// 画布和外壳：纸、Canvas 2D 绘制层、镜头时间、构建缓存。
import React, { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { sprite, withSeed, type Sprite, type Stroke } from "./engine";
import { defineWorld, type World, type WorldSpec } from "./world";
import { FONT, INK, PAPER } from "./theme";
import type { Painted } from "./plants";

/** 一帧的绘制上下文：t 秒、f 帧、W×H px、u = min(W,H)/1080、Wd×Hd 设计单位 */
export type Frame = { t: number; f: number; fps: number; W: number; H: number; u: number; Wd: number; Hd: number; portrait: boolean };

/** 镜头时间和尺寸（组件里用） */
export function useFrameInfo(): Frame {
  const f = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const u = Math.min(W, H) / 1080;
  return { t: f / fps, f, fps, W, H, u, Wd: W / u, Hd: H / u, portrait: H > W };
}

/** 纸：每帧最先画。也是"橡皮"（MistErase 用同一张纸） */
export const Paper: React.FC<{ style?: React.CSSProperties }> = ({ style }) => (
  <AbsoluteFill style={{ backgroundColor: PAPER }}>
    <Img src={staticFile("watercolor/paper.webp")} style={{ width: "100%", height: "100%", objectFit: "cover", ...style }} />
  </AbsoluteFill>
);

/** 镜头外壳：纸 + 默认字体和墨色。所有图层放在它里面 */
export const WatercolorShot: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ fontFamily: FONT.family, color: INK, overflow: "hidden" }}>
    <Paper />
    {children}
  </AbsoluteFill>
);

/**
 * Canvas 2D 绘制层（全屏，透明底）。draw(c, F) 每帧调用一次，c 是 px 坐标；
 * 画笔触前常用 c.scale(F.u, F.u) 换到设计单位。draw 里不要建笔触（建好的放 usePainted / useWorld / useStrokes）。
 */
export const PaintCanvas: React.FC<{ draw: (c: CanvasRenderingContext2D, F: Frame) => void; style?: React.CSSProperties }> = ({ draw, style }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const F = useFrameInfo();
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const c = cv.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, cv.width, cv.height);
    c.save(); draw(c, F); c.restore();
  });
  return <canvas ref={ref} width={F.W} height={F.H} style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", ...style }} />;
};

/** 建一株（一个生成器的结果）并缓存成精灵：{ ...结果, spr }。seed 固定随机数 */
export function usePainted<T extends Painted>(seed: number, make: () => T): T & { spr: Sprite } {
  const { width, height } = useVideoConfig();
  const u = Math.min(width, height) / 1080;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => withSeed(seed, () => { const g = make(); return { ...g, spr: sprite(g.S, null, u) }; }), [seed, u]);
}

/** 建一组任意笔触（地平线、海岸线、刷出的标题下划线……），只建一次 */
export function useStrokes<T>(seed: number, make: () => T): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => withSeed(seed, make), [seed]);
}

/** 建整片风景（见 world.ts），只建一次。spec() 在固定种子 seed 下运行，里面可以用 rnd/pick 随机撒植物 */
export function useWorld(seed: number, spec: () => WorldSpec): World {
  const { width, height } = useVideoConfig();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => defineWorld(withSeed(seed, spec), width, height), [width, height, seed]);
}
export type { Stroke };
