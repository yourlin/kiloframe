// 跨镜转场（平台在 Root 的 TransitionSeries 里插入）。画风：青色光带扫过揭开下一镜，或暗到夜色再升起；没有叠化、没有黑帧。
// 转场期间上一镜停在最后一帧、下一镜从第 0 帧开始播，下一镜叠在上一镜之上；这里只决定两镜各自怎么显示。
import React from "react";
import { AbsoluteFill } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { clamp, eio, eo, seg } from "./motion";
import { PAL, rgba, useStage } from "./theme";

/** 默认转场长度：18 帧（0.6 s @30fps） */
export const TRANSITION_FRAMES = 18;
type Empty = Record<string, never>;
const mask = (img: string): React.CSSProperties => ({ maskImage: img, WebkitMaskImage: img } as React.CSSProperties);

/** 青色光带扫过：一道竖的青色亮带从左扫到右，带过的地方露出下一镜；上一镜原地不动直到被盖住。没有叠化 */
const CyanSweep: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { W, H, u } = useStage();
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  const q = eio(presentationProgress);
  const band = 200 * u;
  const x = -band + (W + band * 2) * q;
  const edge = Math.max(0, x);
  const glow = 1 - Math.pow(Math.abs(q * 2 - 1), 3);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={mask(`linear-gradient(90deg, #000 ${edge.toFixed(1)}px, transparent ${edge.toFixed(1)}px)`)}>{children}</AbsoluteFill>
      <div style={{ position: "absolute", top: 0, height: H, left: x - band / 2, width: band, opacity: 0.95 * glow,
        background: `linear-gradient(90deg, ${rgba(PAL.route, 0)} 0%, ${rgba(PAL.route, 0.35)} 40%, #FFFFFF 50%, ${rgba(PAL.route, 0.35)} 60%, ${rgba(PAL.route, 0)} 100%)`, mixBlendMode: "screen" }} />
      <div style={{ position: "absolute", top: 0, height: H, left: x - band * 2.5, width: band * 5, opacity: 0.3 * glow,
        background: `radial-gradient(ellipse 50% 60% at 50% 50%, ${rgba(PAL.route, 0.55)} 0%, ${rgba(PAL.route, 0)} 70%)`, mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};
export const cyanSweep = (): TransitionPresentation<Empty> => ({ component: CyanSweep, props: {} as Empty });

/** 暗到夜色：上一镜灭到夜空底色（前 55%），下一镜从下方升起并带一瞬顶部暖光（后 55%）；两镜几乎不重叠 */
const NightDip: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { u } = useStage();
  const p = presentationProgress;
  if (presentationDirection === "exiting") {
    const a = 1 - eio(clamp(p / 0.55));
    return <AbsoluteFill>{children}<AbsoluteFill style={{ background: PAL.bg, opacity: 1 - a }} /></AbsoluteFill>;
  }
  const q = eo(clamp((p - 0.45) / 0.55));
  const glow = 1 - clamp(seg(p, 0.55, 1));
  return (
    <AbsoluteFill style={{ opacity: q, translate: `0px ${(1 - q) * 24 * u}px` }}>
      {children}
      <AbsoluteFill style={{ opacity: 0.45 * glow * q, background: `radial-gradient(ellipse 60% 40% at 50% 0%, ${rgba(PAL.windowWarm, 0.5)} 0%, ${rgba(PAL.windowWarm, 0)} 70%)`, mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};
export const nightDip = (): TransitionPresentation<Empty> => ({ component: NightDip, props: {} as Empty });

/** 平台用的转场表（键 = kit.json `transitions.kinds` 的键） */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  /** 青色光带扫过（默认）：亮带从左到右揭开下一镜 */
  cyanSweep: () => cyanSweep(),
  /** 暗到夜色：上一镜灭到夜空底色，下一镜从下方升起 */
  nightDip: () => nightDip(),
};
