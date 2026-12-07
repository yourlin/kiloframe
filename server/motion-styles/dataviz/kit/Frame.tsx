// 画框：奶油纸（纤维贴图 + 点阵，固定在世界坐标里随镜头走）+ 世界层 + 屏幕层 + 字幕层。
// 一个镜头只放一个 DatavizFrame；children 是世界坐标里的 SVG 元素。
import React from "react";
import { AbsoluteFill, staticFile } from "remotion";
import { Cam, camTransform, useView, viewRect } from "./camera";
import { P, SIZE } from "./theme";

export type DatavizFrameProps = {
  cam: Cam;
  /** 点阵透明度 0..1（默认 0.9；镜头运动的参照，不要关掉） */
  dots?: number;
  /** 屏幕坐标（像素）的 SVG 层：冻结刻度、铅笔 */
  overlay?: React.ReactNode;
  /** 字幕层（DatavizCaptions） */
  caption?: React.ReactNode;
  children?: React.ReactNode;
};

/** 全局 SVG defs 的 id：石墨颗粒滤镜 url(#dv-grain) */
export const GRAIN = "url(#dv-grain)";

export const DatavizFrame: React.FC<DatavizFrameProps> = ({ cam, dots = 0.9, overlay, caption, children }) => {
  const v = useView();
  const [x0, y0, x1, y1] = viewRect(v, cam, 80);
  const step = SIZE.dotStep;
  const r = (1.1 / Math.sqrt(cam.zoom)) * 1.5;
  // 颗粒频率跟着缩放走，屏幕上的颗粒大小保持不变
  const gf = 0.9 * cam.zoom * v.k;
  return (
    <AbsoluteFill style={{ backgroundColor: P.paper, width: v.W, height: v.H }}>
      <svg width={v.W} height={v.H} viewBox={`0 0 ${v.W} ${v.H}`} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <pattern id="dv-paper" patternUnits="userSpaceOnUse" width={512} height={512}>
            <image href={staticFile("dataviz/paper.png")} width={512} height={512} />
          </pattern>
          <pattern id="dv-dots" patternUnits="userSpaceOnUse" x={-step / 2} y={-step / 2} width={step} height={step}>
            <rect x={step / 2 - r} y={step / 2 - r} width={2 * r} height={2 * r} fill={P.dotgrid} />
          </pattern>
          <filter id="dv-grain" x="-10%" y="-20%" width="120%" height="140%" colorInterpolationFilters="sRGB">
            {/* 细颗粒（剔除约 16% 的像素）× 低频深浅（笔压不匀）；边缘用细噪声轻微错位出毛边 */}
            <feTurbulence type="fractalNoise" baseFrequency={gf} numOctaves={1} seed={11} result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  7 0 0 0 -2.55" result="m" />
            <feTurbulence type="fractalNoise" baseFrequency={gf * 0.1} numOctaves={2} seed={5} result="n2" />
            <feColorMatrix in="n2" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.2 0 0 0 -0.35" result="m2" />
            <feComposite in="m" in2="m2" operator="arithmetic" k1={1} k2={0} k3={0} k4={0} result="mm" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={1.6 / cam.zoom} xChannelSelector="R" yChannelSelector="G" result="d" />
            <feComposite in="d" in2="mm" operator="in" />
          </filter>
        </defs>
        <g transform={camTransform(v, cam)}>
          <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="url(#dv-paper)" />
          {dots > 0 ? <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="url(#dv-dots)" opacity={dots} /> : null}
          {children}
        </g>
        {/* 字幕底带在铅笔下面，字幕字在铅笔上面 */}
        {React.isValidElement(caption) ? React.cloneElement(caption as React.ReactElement<{ part?: string }>, { part: "band" }) : null}
        {overlay}
        {React.isValidElement(caption) ? React.cloneElement(caption as React.ReactElement<{ part?: string }>, { part: "text" }) : caption}
      </svg>
    </AbsoluteFill>
  );
};
