// 跨镜转场（平台在 Root 的 TransitionSeries 里插入）。画风：光束扫过揭开下一镜，或灭灯换景；没有叠化、没有黑帧。
// 转场期间上一镜停在最后一帧、下一镜从第 0 帧开始播，下一镜叠在上一镜之上；这里只决定两镜各自怎么显示。
import React from "react";
import { AbsoluteFill } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { clamp, eio, eo, seg } from "./motion";
import { PAL, rgba, useStage } from "./theme";

/** 默认转场长度：18 帧（0.6 s @30fps） */
export const TRANSITION_FRAMES = 18;
type Empty = Record<string, never>;
/** mask-image 的两种写法一起给（无头 Chrome 认标准写法，保险起见带前缀） */
const mask = (img: string): React.CSSProperties => ({ maskImage: img, WebkitMaskImage: img } as React.CSSProperties);

/** 光束扫过：一道竖的亮光带从左扫到右，带过的地方露出下一镜；上一镜原地不动直到被盖住。没有叠化 */
const BeamWipe: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { W, H, u } = useStage();
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  const q = eio(presentationProgress);
  const band = 220 * u;
  const x = -band + (W + band * 2) * q; // 光带中心从画外左到画外右
  const edge = Math.max(0, x);
  const glow = 1 - Math.pow(Math.abs(q * 2 - 1), 3); // 中段最亮
  return (
    <AbsoluteFill>
      {/* 用 mask-image 裁出已扫过的部分（含 WebGL canvas 的层上 clip-path 在无头 Chrome 里渲出过黑帧，mask-image 实测正常） */}
      <AbsoluteFill style={mask(`linear-gradient(90deg, #000 ${edge.toFixed(1)}px, transparent ${edge.toFixed(1)}px)`)}>{children}</AbsoluteFill>
      <div style={{ position: "absolute", top: 0, height: H, left: x - band / 2, width: band, opacity: 0.95 * glow,
        background: `linear-gradient(90deg, ${rgba(PAL.key, 0)} 0%, ${rgba(PAL.key, 0.35)} 40%, #FFFFFF 50%, ${rgba(PAL.key, 0.35)} 60%, ${rgba(PAL.key, 0)} 100%)`, mixBlendMode: "screen" }} />
      <div style={{ position: "absolute", top: 0, height: H, left: x - band * 2.5, width: band * 5, opacity: 0.35 * glow,
        background: `radial-gradient(ellipse 50% 60% at 50% 50%, ${rgba(PAL.key, 0.6)} 0%, ${rgba(PAL.key, 0)} 70%)`, mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};
export const beamWipe = (): TransitionPresentation<Empty> => ({ component: BeamWipe, props: {} as Empty });

/** 灭灯换景：上一镜灭到舞台底色（前 55%），下一镜从下方 24u 升起并带一瞬顶部柔光（后 55%）；两镜几乎不重叠 */
const DimCut: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { u } = useStage();
  const p = presentationProgress;
  if (presentationDirection === "exiting") {
    const a = 1 - eio(clamp(p / 0.55));
    // 注意：TransitionSeries 把"退场"组件套在整镜外面、下一个转场开始前 progress 一直是 0；所以 progress 0 时必须什么都不画
    // （不能垫一层不透明底色，否则本镜入场转场期间会把上一镜整个盖掉——2026-11-02 线上"接缝黑屏"就是这个原因）。灭灯用一层渐显的底色罩
    return <AbsoluteFill>{children}<AbsoluteFill style={{ background: PAL.bg, opacity: 1 - a }} /></AbsoluteFill>;
  }
  const q = eo(clamp((p - 0.45) / 0.55));
  const glow = 1 - clamp(seg(p, 0.55, 1));
  return (
    <AbsoluteFill style={{ opacity: q, translate: `0px ${(1 - q) * 24 * u}px` }}>
      {children}
      <AbsoluteFill style={{ opacity: 0.5 * glow * q, background: `radial-gradient(ellipse 60% 40% at 50% 0%, ${rgba(PAL.key, 0.7)} 0%, ${rgba(PAL.key, 0)} 70%)`, mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};
export const dimCut = (): TransitionPresentation<Empty> => ({ component: DimCut, props: {} as Empty });

/** 平台用的转场表（键 = kit.json `transitions.kinds` 的键） */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  /** 光束扫过（默认）：亮光带从左到右揭开下一镜 */
  beamWipe: () => beamWipe(),
  /** 灭灯换景：上一镜灭到底色，下一镜从下方升起 */
  dimCut: () => dimCut(),
};
