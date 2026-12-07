// 镜头外壳：把“设计画布”（横屏 1920×1080 / 竖屏 1080×1920）等比缩放到实际视频尺寸。
import React, { createContext, useContext } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { FONT, P } from "./theme";

export type Design = { W: number; H: number; portrait: boolean; scale: number };

/** 当前镜头的设计画布尺寸。横屏 W=1920 H=1080；竖屏 W=1080 H=1920 */
export const useDesign = (): Design => {
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  const W = portrait ? 1080 : 1920;
  const H = portrait ? 1920 : 1080;
  return { W, H, portrait, scale: width / W };
};

/** 镜头外壳：所有组件都放在它里面（坐标用设计画布像素） */
export const MicroShot: React.FC<{ bg?: string; children?: React.ReactNode }> = ({ bg = P.deep, children }) => {
  const { W, H, scale } = useDesign();
  return (
    <AbsoluteFill style={{ background: bg, overflow: "hidden", fontFamily: FONT.family }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: `scale(${scale})`, transformOrigin: "0 0", overflow: "hidden" }}>
        {children}
      </div>
    </AbsoluteFill>
  );
};

/** 一层全画布 SVG（设计画布坐标）。多层叠放时按书写顺序从下到上 */
export const Layer: React.FC<{ children?: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => {
  const { W, H } = useDesign();
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", ...style }}>
      {children}
    </svg>
  );
};

/** 一块全画布的 HTML 层（放媒介外框、文字） */
export const Box: React.FC<{ children?: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => {
  const { W, H } = useDesign();
  return <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, overflow: "hidden", ...style }}>{children}</div>;
};

/** 设计画布内的局部缩放（让描边线宽保持屏幕恒定）：角色、图标在 <Scaled s> 里画 */
const ScaleCtx = createContext(1);
export const useScale = () => useContext(ScaleCtx);
export const Scaled: React.FC<{ x?: number; y?: number; s?: number; rot?: number; flip?: boolean; children?: React.ReactNode }> = ({ x = 0, y = 0, s = 1, rot = 0, flip = false, children }) => {
  const parent = useScale();
  return (
    <g transform={`translate(${x} ${y}) scale(${s * (flip ? -1 : 1)} ${s}) rotate(${(rot * 180) / Math.PI})`}>
      <ScaleCtx.Provider value={parent * s}>{children}</ScaleCtx.Provider>
    </g>
  );
};
