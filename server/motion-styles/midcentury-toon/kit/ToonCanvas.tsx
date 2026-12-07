// 画布外壳：一个 <canvas>，每帧按 useCurrentFrame() 从头画一遍（不累加跨帧状态）。
// 设计坐标：短边 = 1080（横屏 W=1920、H=1080；竖屏 W=1080、H=1920），引擎里的像素数字都按这个坐标写。
import React, { useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import { Ctx, setClock, paperFinish, textures, FONT } from "./toon";

export type ToonFrame = {
  /** 镜头内秒数 */ t: number;
  frame: number; fps: number;
  /** 设计坐标的画面宽高 */ W: number; H: number;
  /** 横屏还是竖屏 */ portrait: boolean;
  /** 本镜总秒数 */ dur: number;
};

let FONTS: Promise<unknown> | null = null;
/** 系统字体 Noto Sans CJK SC 的几个字重先载入（画布不会等字体） */
export const loadToonFonts = () => {
  if (!FONTS) FONTS = Promise.all([FONT.slab(80), FONT.sans(40), FONT.sans(40, 700)].map((f) => document.fonts.load(f, "字Aa1"))).catch(() => null);
  return FONTS;
};

export type ToonCanvasProps = {
  /** 每帧的画法：ctx 已经缩放到设计坐标 */
  draw: (ctx: Ctx, f: ToonFrame) => void;
  /** 纸纹 + 暖色暗角的强度（默认 1，0 关掉） */
  finish?: number;
  style?: React.CSSProperties;
};

export const ToonCanvas: React.FC<ToonCanvasProps> = ({ draw, finish = 1, style }) => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  const [handle] = useState(() => delayRender("toon-fonts"));
  const [ready, setReady] = useState(false);
  const done = useRef(false);
  useLayoutEffect(() => {
    let live = true;
    loadToonFonts().then(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, []);
  useLayoutEffect(() => {
    if (!ready) return;
    const c = ref.current;
    const ctx = c ? c.getContext("2d") : null;
    if (ctx) {
      const s = Math.min(width, height) / 1080, W = width / s, H = height / s, t = frame / fps;
      textures();
      setClock(t);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(s, 0, 0, s, 0, 0);
      ctx.save();
      draw(ctx, { t, frame, fps, W, H, portrait: H > W, dur: durationInFrames / fps });
      ctx.restore();
      if (finish > 0) paperFinish(ctx, W, H, finish);
    }
    if (!done.current) { done.current = true; continueRender(handle); }
  });
  return (
    <AbsoluteFill style={style}>
      <canvas ref={ref} width={width} height={height} style={{ width: "100%", height: "100%" }} />
    </AbsoluteFill>
  );
};
