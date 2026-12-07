// 镜头外框：底色 + 字体 + （可选）极轻的胶片颗粒。每个镜头最外层包它。
import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { FONT, useGrid } from "./theme";

/** 极轻的颗粒（旧版在合成时加 noise=4；这里每帧换种子） */
export const Grain: React.FC<{ amount?: number }> = ({ amount = 0.03 }) => {
  const f = useCurrentFrame();
  const { W, H } = useGrid();
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "overlay", opacity: amount * 4 }}>
      <svg width={W} height={H}>
        <filter id={`pm-grain-${f % 8}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={f % 8} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width={W} height={H} filter={`url(#pm-grain-${f % 8})`} opacity={0.5} />
      </svg>
    </AbsoluteFill>
  );
};

export const PictoShot: React.FC<{ bg?: string; grain?: boolean; children: React.ReactNode }> = ({ bg = "#15111c", grain = true, children }) => (
  <AbsoluteFill style={{ background: bg, fontFamily: FONT.family, overflow: "hidden" }}>
    {children}
    {grain ? <Grain /> : null}
  </AbsoluteFill>
);
