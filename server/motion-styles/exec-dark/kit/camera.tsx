// 2.5D 摄影机：看向世界点 (x, y)，zoom 是纸面（z = 0）的放大倍数。本画风的镜头只做整镜缓慢推进（1 → 1.02～1.04）和照片层的 Ken Burns 慢推，
// 没有荷兰角、没有晃动。深度 z（朝镜头为正）→ 缩放 s = 1 / (1/zoom − z)。世界坐标 = 画面像素（W×H）。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { useStage } from "./theme";

export type CamSpec = { x?: number; y?: number; zoom?: number };
export type Cam = Required<CamSpec> & {
  W: number; H: number;
  scaleAt: (z?: number) => number;
  proj: (px: number, py: number, z?: number) => { x: number; y: number; s: number } | null;
};
export const makeCamera = (c: CamSpec, W: number, H: number): Cam => {
  const { x = W / 2, y = H / 2, zoom = 1 } = c;
  const inv = 1 / zoom;
  const scaleAt = (z = 0) => 1 / Math.max(inv - z, 0.02);
  const proj = (px: number, py: number, z = 0) => {
    const d = inv - z;
    if (d <= 0.02) return null;
    const s = 1 / d;
    return { x: W / 2 + (px - x) * s, y: H / 2 + (py - y) * s, s };
  };
  return { x, y, zoom, W, H, scaleAt, proj };
};
/** const cam = useCamera({ x, y, zoom }); 每帧算一次 */
export const useCamera = (c: CamSpec): Cam => {
  const { W, H } = useStage();
  return makeCamera(c, W, H);
};
/** 整镜缓慢推进：从 z0 到 z1（默认 1 → 1.05），整段时长；配 <CamLayer> 用，让画面永远在动 */
export const useSlowPush = (z0 = 1, z1 = 1.05, focus?: { x: number; y: number }) => {
  const { W, H } = useStage();
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const p = durationInFrames > 1 ? f / (durationInFrames - 1) : 0;
  const zoom = Math.exp(Math.log(z0) + (Math.log(z1) - Math.log(z0)) * p);
  // 看向 focus，但只在放大出来的余量里平移（k = 1 − 1/zoom）：zoom 为 1 时正对画面中心，纸边永远不会被推出画面
  const k = Math.max(0, 1 - 1 / zoom);
  return makeCamera({ x: W / 2 + ((focus?.x ?? W / 2) - W / 2) * k, y: H / 2 + ((focus?.y ?? H / 2) - H / 2) * k, zoom }, W, H);
};

export type CamLayerProps = { cam: Cam; z?: number; children?: React.ReactNode; style?: React.CSSProperties };
/** 把子元素放进深度 z 的世界平面里（子元素按世界坐标绝对定位）。z>0 朝镜头，视差更大 */
export const CamLayer: React.FC<CamLayerProps> = ({ cam, z = 0, children, style }) => {
  const s = cam.scaleAt(z);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: cam.W, height: cam.H, transformOrigin: "0 0",
      transform: `translate(${cam.W / 2}px, ${cam.H / 2}px) scale(${s}) translate(${-cam.x}px, ${-cam.y}px)`, ...style }}>
      {children}
    </div>
  );
};
