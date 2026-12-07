// 跨镜转场（平台在 Root 的 TransitionSeries 里插入）。本画风：镜间不走黑帧——softFade（0.3 秒叠化，默认）；章节开头用 chapterDip（压到近黑再出来，配章节卡）。
// 转场期间上一镜停在最后一帧、下一镜从第 0 帧开始播，下一镜叠在上一镜之上；这里只决定两镜各自露出多少。
import React from "react";
import { AbsoluteFill } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { eio } from "./motion";

export const TRANSITION_FRAMES = 9;
type Empty = Record<string, never>;

/** 叠化：下一镜在上一镜之上淡入；上一镜不动 */
const SoftFade: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  return <AbsoluteFill style={{ opacity: eio(presentationProgress) }}>{children}</AbsoluteFill>;
};
export const softFade = (): TransitionPresentation<Empty> => ({ component: SoftFade, props: {} as Empty });

/** 章节压暗：前半段上一镜压到 #0B0D11，后半段下一镜从近黑里出来（下一镜开头的 ChapterCard 接着把画面压着 1.5 秒） */
const ChapterDip: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const p = presentationProgress;
  if (presentationDirection === "exiting") {
    return <AbsoluteFill>{children}<AbsoluteFill style={{ background: "#0B0D11", opacity: eio(Math.min(1, p * 2)) }} /></AbsoluteFill>;
  }
  return <AbsoluteFill style={{ opacity: p < 0.5 ? 0 : 1 }}>{children}<AbsoluteFill style={{ background: "#0B0D11", opacity: 1 - eio(Math.max(0, (p - 0.5) * 2)) }} /></AbsoluteFill>;
};
export const chapterDip = (): TransitionPresentation<Empty> => ({ component: ChapterDip, props: {} as Empty });

/** 平台用的转场表（键 = kit.json `transitions.kinds` 的键） */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  softFade: () => softFade(),
  chapterDip: () => chapterDip(),
};
