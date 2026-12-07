// 2.5D 摄影机：看向世界点 (x, y)，zoom = 桌面平面（z = 0）的放大倍数，rot 荷兰角，sx/sy 手持抖动像素。
// 深度 z（朝镜头为正）→ 缩放 s = 1 / (1/zoom − z)：越靠近镜头越大、移动越快（视差）。世界坐标 = 画面像素（W×H）。
import React from "react";
import { useStage } from "./theme";
import { hash } from "./motion";

export type CamSpec = { x?: number; y?: number; zoom?: number; rot?: number; sx?: number; sy?: number };
export type Cam = Required<CamSpec> & {
  W: number;
  H: number;
  /** 深度 z 的缩放倍数 */
  scaleAt: (z?: number) => number;
  /** 世界点 → 屏幕位置和缩放；太靠近镜头（穿过镜头）返回 null */
  proj: (px: number, py: number, z?: number) => { x: number; y: number; s: number } | null;
};

export const makeCamera = (c: CamSpec, W: number, H: number): Cam => {
  const { x = W / 2, y = H / 2, zoom = 1, rot = 0, sx = 0, sy = 0 } = c;
  const inv = 1 / zoom;
  const scaleAt = (z = 0) => 1 / Math.max(inv - z, 0.02);
  const proj = (px: number, py: number, z = 0) => {
    const d = inv - z;
    if (d <= 0.02) return null;
    const s = 1 / d, X = (px - x) * s, Y = (py - y) * s, cr = Math.cos(rot), sr = Math.sin(rot);
    return { x: W / 2 + X * cr - Y * sr + sx, y: H / 2 + X * sr + Y * cr + sy, s };
  };
  return { x, y, zoom, rot, sx, sy, W, H, scaleAt, proj };
};
/** const cam = useCamera({ x, y, zoom }); 每帧算一次 */
export const useCamera = (c: CamSpec): Cam => {
  const { W, H } = useStage();
  return makeCamera(c, W, H);
};

/** 手持晃动（amp 像素，t 秒）。只用来表现混乱 */
export const shake = (t: number, amp: number) => {
  const k = t * 24;
  return {
    sx: amp * (Math.sin(k * 1.7) * 0.6 + Math.sin(k * 3.1 + 1) * 0.4),
    sy: amp * (Math.sin(k * 2.3 + 2) * 0.6 + Math.sin(k * 0.9) * 0.4 + (hash(Math.floor(k)) - 0.5) * 0.1),
  };
};

export type CamLayerProps = {
  cam: Cam;
  /** 深度（0 = 桌面；>0 朝镜头） */
  z?: number;
  /** 镜头前景虚化：按放大倍数自动虚化（近镜头的卡片），像素系数，0 关 */
  dof?: number;
  children?: React.ReactNode;
  style?: React.CSSProperties;
};
/** 把子元素放进深度 z 的世界平面里（子元素按世界坐标绝对定位） */
export const CamLayer: React.FC<CamLayerProps> = ({ cam, z = 0, dof = 0, children, style }) => {
  const s = cam.scaleAt(z);
  const blur = dof > 0 ? Math.max(0, (s / Math.max(cam.zoom, 1e-3) - 1.15) * dof) : 0;
  return (
    <div
      style={{
        position: "absolute", left: 0, top: 0, width: cam.W, height: cam.H, transformOrigin: "0 0",
        transform: `translate(${cam.W / 2 + cam.sx}px, ${cam.H / 2 + cam.sy}px) rotate(${cam.rot}rad) scale(${s}) translate(${-cam.x}px, ${-cam.y}px)`,
        filter: blur > 0.3 ? `blur(${blur / s}px)` : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
};
