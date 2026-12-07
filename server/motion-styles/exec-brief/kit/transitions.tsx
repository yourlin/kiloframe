// 跨镜转场（平台在 Root 的 TransitionSeries 里插入）。本画风：翻页般的横向推入（paperSlide，默认）和一条细线扫过揭开（ruleWipe）。
// 转场期间上一镜停在最后一帧、下一镜从第 0 帧开始播，下一镜叠在上一镜之上；这里只决定两镜各自露出哪一块。
import React from "react";
import { AbsoluteFill } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { eio, eo } from "./motion";
import { PAL, useStage } from "./theme";

export const TRANSITION_FRAMES = 12;
type Empty = Record<string, never>;

/** 翻页推入：下一镜从右侧整页推进来，左边缘带一道柔影；上一镜略向左退 12% 并压暗一点 */
const PaperSlide: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { W } = useStage();
  const p = eio(presentationProgress);
  if (presentationDirection === "exiting") {
    return (
      <AbsoluteFill style={{ transform: `translateX(${(-0.12 * W * p).toFixed(2)}px)` }}>
        {children}
        <AbsoluteFill style={{ background: `rgba(30,26,18,${(0.18 * p).toFixed(3)})` }} />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ transform: `translateX(${(W * (1 - p)).toFixed(2)}px)`, boxShadow: `-${Math.round(40 * (1 - p) + 4)}px 0 ${Math.round(80 * (1 - p) + 10)}px rgba(30,26,18,${(0.35 * (1 - p) + 0.05).toFixed(3)})` }}>
      {children}
    </AbsoluteFill>
  );
};
export const paperSlide = (): TransitionPresentation<Empty> => ({ component: PaperSlide, props: {} as Empty });

/** 细线揭开：一条墨色竖细线从左到右扫过画面，扫过的地方露出下一镜；上一镜原地不动直到被盖住 */
const RuleWipe: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { W, H, u } = useStage();
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  const p = eo(presentationProgress);
  const x = W * p;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ clipPath: `inset(0 ${(W - x).toFixed(2)}px 0 0)` }}>{children}</AbsoluteFill>
      {p < 1 ? <div style={{ position: "absolute", left: x - 1 * u, top: 0, width: 2 * u, height: H, background: PAL.ink, opacity: 0.9 }} /> : null}
    </AbsoluteFill>
  );
};
export const ruleWipe = (): TransitionPresentation<Empty> => ({ component: RuleWipe, props: {} as Empty });

/** 平台用的转场表（键 = kit.json `transitions.kinds` 的键） */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  paperSlide: () => paperSlide(),
  ruleWipe: () => ruleWipe(),
};
