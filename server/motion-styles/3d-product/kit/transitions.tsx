// 跨镜转场（平台在 Root 的 TransitionSeries 里插入）。画风自带：光扫揭幕 / 百叶窗，默认用这两种；平台通用转场（dipWhite、slide 等，见 formats.md）只在制作模式要求节奏时在分镜里指定。镜头代码里不自己叠化、不插黑帧。
// 转场期间上一镜停在最后一帧、下一镜从第 0 帧开始播，下一镜叠在上一镜之上；这里只决定两镜各自怎么露出。
import React from "react";
import { AbsoluteFill } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { clamp, eio, seg } from "./motion";
import { useStage } from "./theme";

/** 标准转场长度：18 帧（0.6 s @30fps） */
export const TRANSITION_FRAMES = 18;
type Empty = Record<string, never>;
/** 用 mask-image 裁出已露出的部分（含 WebGL canvas 的层上 clip-path 在无头 Chrome 里渲出过黑帧，mask-image 实测正常）。退场组件在 progress 0 时必须什么都不画（见舞台 kit 的 DimCut 注释） */
const mask = (img: string): React.CSSProperties => ({ maskImage: img, WebkitMaskImage: img } as React.CSSProperties);

/**
 * 光扫：一道柔亮的斜光带从左往右扫过，带前沿是下一镜、带后面上一镜随之压暗；没有普通叠化。
 * 退场层：被扫过的部分变暗（不是透明）；进场层：只露出光带前沿左边的部分，带本身叠一层白光。
 */
const LightSweep: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { W, H } = useStage();
  const p = eio(presentationProgress);
  const band = 0.22 * W, skew = 0.18 * W; // 光带宽、斜度
  const x = -band - skew + p * (W + band * 2 + skew); // 光带左缘
  if (presentationDirection === "exiting") {
    const dim = 0.1 + 0.9 * (1 - clamp(seg(presentationProgress, 0.15, 1)));
    return <AbsoluteFill style={{ filter: `brightness(${dim.toFixed(3)})` }}>{children}</AbsoluteFill>;
  }
  // 进场：左缘 x 以左全部可见（光带已经扫过），光带内从亮到正常。斜边 = 一条和光带同角度的渐变遮罩（硬边）
  const angDeg = 90 - (Math.atan2(skew, H) * 180) / Math.PI;
  const along = (x + skew / 2) * Math.cos((Math.atan2(skew, H))); // 斜边在遮罩渐变方向上的位置
  const reveal = `linear-gradient(${angDeg}deg, #000 ${along.toFixed(1)}px, transparent ${along.toFixed(1)}px)`;
  const glow = `linear-gradient(${90 - (Math.atan2(skew, H) * 180) / Math.PI}deg, transparent ${Math.max(0, x - band * 0.6)}px, rgba(255,255,255,0.0) ${Math.max(0, x - band * 0.3)}px, rgba(255,255,255,0.55) ${x + skew * 0.5}px, rgba(255,255,255,0.0) ${x + skew * 0.5 + band * 0.9}px)`;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={mask(reveal)}>{children}</AbsoluteFill>
      <AbsoluteFill style={{ background: glow, mixBlendMode: "screen", opacity: 1 - clamp(seg(presentationProgress, 0.85, 1)) }} />
    </AbsoluteFill>
  );
};
export const lightSweep = (): TransitionPresentation<Empty> => ({ component: LightSweep, props: {} as Empty });

/** 百叶窗：8 条横向叶片，下一镜从每条叶片的上缘往下展开露出；上一镜不动直到被盖完 */
const Shutter: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { W, H } = useStage();
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  const n = 8, bh = H / n;
  // 8 条叶片各自从上缘往下展开：每条一段渐变遮罩（硬边），拼成一张 mask-image
  const stops: string[] = [];
  for (let i = 0; i < n; i++) {
    const q = eio(seg(presentationProgress, i * 0.04, 0.72 + i * 0.04)); // 从上到下微微错开
    const y0 = i * bh, y1 = y0 + Math.min(bh, bh * q);
    stops.push(`transparent ${y0.toFixed(1)}px, #000 ${y0.toFixed(1)}px, #000 ${y1.toFixed(1)}px, transparent ${y1.toFixed(1)}px`);
  }
  void W;
  return <AbsoluteFill style={mask(`linear-gradient(180deg, ${stops.join(", ")}, transparent ${H}px)`)}>{children}</AbsoluteFill>;
};
export const shutter = (): TransitionPresentation<Empty> => ({ component: Shutter, props: {} as Empty });

/** 平台用的转场表（键 = kit.json `transitions.kinds` 的键） */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  /** 光扫（默认）：一道柔光带扫过，带后面上一镜压暗、带前面露出下一镜 */
  lightSweep: () => lightSweep(),
  /** 百叶窗：横向叶片逐条展开露出下一镜 */
  shutter: () => shutter(),
};
