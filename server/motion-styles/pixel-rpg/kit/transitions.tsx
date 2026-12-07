// 跨镜转场（平台在 Root 的 TransitionSeries 里插入）。画风：一律不用透明度，一切按整块像素走；所以 kit.json 里 transitions.generic=false，平台通用转场（fade 等带透明度的）在这个画风里不提供。
// 两种：blockWipe（方块按对角线顺序换成下一镜）、pixelDissolve（方块按种子随机顺序换）。
// 方块 = 10 个原生像素（横屏 320×180 → 32×18 块；竖屏 180×320 → 18×32 块），屏幕上 10 × 放大倍数 px，和 PixelStage 的像素网格对齐。
// 转场期间上一镜停在最后一帧、下一镜从第 0 帧开始播；下一镜叠在上面，只裁出已经换过来的方块，上一镜原样不动。
import React, { useId } from "react";
import { AbsoluteFill, random, useVideoConfig } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";

/** 默认转场长度：24 帧（0.8 s @30fps，SKILL.md 的转场时长） */
export const TRANSITION_FRAMES = 24;
/** 一块 = 多少个原生像素 */
const BLOCK_PX = 10;
type Empty = Record<string, never>;

/** 当前画幅的方块网格：放大倍数 S（1080p = 6）、块边长、块数 */
function useGrid() {
  const { width, height } = useVideoConfig();
  const S = Math.max(1, Math.round(Math.min(width, height) / 180));
  const b = BLOCK_PX * S;
  return { b, nx: Math.ceil(width / b), ny: Math.ceil(height / b) };
}

/**
 * 下一镜只露出 order(i, j) < progress 的方块。order 返回 0～1（块的"轮到它"的时刻），进度量化到块，没有半块。
 * 用 SVG clipPath（一条 path 里 n 个矩形子路径）裁，比几百个 DOM 节点便宜。
 */
const BlockReveal: React.FC<TransitionPresentationComponentProps<Empty> & { order: (i: number, j: number, nx: number, ny: number) => number }> = ({ children, presentationDirection, presentationProgress, order }) => {
  const { b, nx, ny } = useGrid();
  const id = "pxw" + useId().replace(/[^a-zA-Z0-9]/g, "");
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  if (presentationProgress >= 1) return <AbsoluteFill>{children}</AbsoluteFill>;
  let d = "";
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (order(i, j, nx, ny) < presentationProgress) d += `M${i * b} ${j * b}h${b}v${b}h${-b}z`;
  if (!d) return null;
  return (
    <AbsoluteFill style={{ clipPath: `url(#${id})` }}>
      <svg width={0} height={0} style={{ position: "absolute" }}>
        <defs><clipPath id={id} clipPathUnits="userSpaceOnUse"><path d={d} /></clipPath></defs>
      </svg>
      {children}
    </AbsoluteFill>
  );
};

/** 对角线顺序：左上先换、右下最后，同一条对角线上的块一起换 */
const diagOrder = (i: number, j: number, nx: number, ny: number) => (i + j) / (nx + ny - 1);
/** 种子随机顺序：每块一个固定的 0～1（remotion random，渲染每帧都一样） */
const hashOrder = (i: number, j: number) => random(`px-dissolve-${i}-${j}`);

// nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
const BlockWipe: React.FC<TransitionPresentationComponentProps<Empty>> = (props) => <BlockReveal {...props} order={diagOrder} />;
// nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
const PixelDissolve: React.FC<TransitionPresentationComponentProps<Empty>> = (props) => <BlockReveal {...props} order={hashOrder} />;

export const blockWipe = (): TransitionPresentation<Empty> => ({ component: BlockWipe, props: {} as Empty });
export const pixelDissolve = (): TransitionPresentation<Empty> => ({ component: PixelDissolve, props: {} as Empty });

/** 平台用的转场表（键 = kit.json `transitions.kinds` 的键） */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  /** 方块对角线扫过（默认） */
  blockWipe: () => blockWipe(),
  /** 方块随机换（像老游戏的马赛克溶解） */
  pixelDissolve: () => pixelDissolve(),
};
