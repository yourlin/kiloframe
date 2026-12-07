// 跨镜转场（平台在 Root 的 TransitionSeries 里插入）。画风是一镜到底：默认硬切（kit.json default = "cut"），
// 由镜头自己用 offset 接续同一块白板；实在要换地方时只给一种"甩镜"：两镜整块不透明地同向横移，像镜头甩到白板另一处。
import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";

/** 默认转场长度：15 帧（0.5 s @30fps）= 甩镜的下限 */
export const TRANSITION_FRAMES = 15;
type Empty = Record<string, never>;

const eio = (t: number) => { t = Math.min(1, Math.max(0, t)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

/** 甩镜：上一镜向左滑出、下一镜从右滑入，同一条运动，两镜都不透明，没有淡化 */
const PanLine: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { width: W } = useVideoConfig();
  const p = eio(presentationProgress);
  const x = presentationDirection === "exiting" ? -p * W : (1 - p) * W;
  return <AbsoluteFill style={{ transform: `translateX(${x.toFixed(2)}px)` }}>{children}</AbsoluteFill>;
};
export const panLine = (): TransitionPresentation<Empty> => ({ component: PanLine, props: {} as Empty });

/** 平台用的转场表（键 = kit.json `transitions.kinds` 的键）。默认是 cut，这里只有可选的甩镜 */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  panLine: () => panLine(),
};
