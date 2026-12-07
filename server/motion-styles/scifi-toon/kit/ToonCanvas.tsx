// ToonCanvas：一镜的画布。每帧按 useCurrentFrame() 重画：begin() 重置矩阵和 boil 状态，再调用 draw(t)。
// 一镜可以叠多块画布（比如画面一块、字幕一块），后面的在上层。
import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { begin, screenRect } from "./toon";
import { drawCaptions, Caption, CaptionStyle } from "./overlay";

export type ToonCanvasProps = {
  /** 画这一帧。t = 镜头内秒数（frame / fps），frame = 镜头内帧号 */
  draw: (t: number, frame: number) => void;
  /** boil 振幅 px（默认 1.7；0 = 不抖） */
  amp?: number;
  /** 先铺一层底色（默认 null = 透明，叠在上层时用） */
  bg?: string | null;
};
export const ToonCanvas: React.FC<ToonCanvasProps> = ({ draw, amp = 1.7, bg = null }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    const t = frame / fps;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, width, height); ctx.globalAlpha = 1;
    begin(ctx, t, width, height, { amp });
    if (bg) screenRect(bg);
    draw(t, frame);
  }, [frame, fps, width, height, amp, bg, draw]);
  return <canvas ref={ref} width={width} height={height} style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }} />;
};

/** 镜头外壳：黑底 + 全屏容器 */
export const ToonShot: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ backgroundColor: "#000" }}>{children}</AbsoluteFill>
);

export type ToonCaptionsProps = CaptionStyle & {
  /** 字幕分句：[{ text, from, to, who }]（秒，相对镜头开头）。做片时一般由 captionsOf("NN") 转来 */
  captions: Caption[];
};
/** 字幕层（单独一块画布，放在最上层）。样式见 drawCaptions */
export const ToonCaptions: React.FC<ToonCaptionsProps> = ({ captions, colors, names }) => (
  <ToonCanvas draw={(t) => drawCaptions(t, captions, { colors, names })} />
);
