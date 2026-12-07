// 2D 机位：作品（Artifact）的中心、缩放、旋转。只用精确缓动、只在拍上动。
import React from "react";
import { BEAT, track, TrackKey } from "./motion";

/** 机位：作品中心落在画面 (x, y)，缩放 s，旋转 r（度，负数逆时针） */
export type Cam = { x: number; y: number; s: number; r: number };
const toArr = (c: Cam) => [c.x, c.y, c.s, c.r];
/** 机位轨道：[[到达时刻, 机位, 时长?], …]，每段用精确缓动在到达时刻落位（默认一拍） */
export const camTrack = (keys: TrackKey<Cam>[]) => {
  const tr = track(keys.map(([t, c, d]) => [t, toArr(c), d ?? BEAT] as TrackKey<number[]>));
  return (t: number): Cam => {
    const [x, y, s, r] = tr(t);
    return { x, y, s, r };
  };
};

/** 作品局部坐标 (px, py) → 画面坐标（旋转后的直立标注用它定位） */
export const toScreen = (cam: Cam, w: number, h: number, px: number, py: number) => {
  const a = (cam.r * Math.PI) / 180;
  const dx = (px - w / 2) * cam.s;
  const dy = (py - h / 2) * cam.s;
  return { x: cam.x + dx * Math.cos(a) - dy * Math.sin(a), y: cam.y + dx * Math.sin(a) + dy * Math.cos(a) };
};

export type ArtifactProps = {
  /** 作品（纸）的宽高（局部像素） */
  w: number;
  h: number;
  cam: Cam;
  children: React.ReactNode;
};

/** 跟着机位动的一层。里面的坐标都是作品局部坐标，(0,0) 是纸的左上角，可以画到纸外（网格延伸、作品墙） */
export const Artifact: React.FC<ArtifactProps> = ({ w, h, cam, children }) => (
  <div
    style={{
      position: "absolute", left: cam.x - w / 2, top: cam.y - h / 2, width: w, height: h, overflow: "visible",
      transformOrigin: "50% 50%", transform: `rotate(${cam.r}deg) scale(${cam.s})`,
    }}
  >
    {children}
  </div>
);
