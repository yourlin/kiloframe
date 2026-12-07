// 跨镜转场（平台在 Root 的 TransitionSeries 里插入）。画风是一张纸上的连续镜头：默认硬切（kit.json default = "cut"），
// 相邻镜头靠相机和图表操作接续；实在接不上时只给一种"纸面平移"：两镜整块不透明地同向横移。没有淡入淡出和叠化。
import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { eio } from "./math";

/** 默认转场长度：15 帧（0.5 s @30fps） */
export const TRANSITION_FRAMES = 15;
type Empty = Record<string, never>;

/** 纸面平移：上一镜向左滑出、下一镜从右滑入，同一条运动，两镜都不透明 */
const PanPaper: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { width: W } = useVideoConfig();
  const p = eio(presentationProgress);
  const x = presentationDirection === "exiting" ? -p * W : (1 - p) * W;
  return <AbsoluteFill style={{ transform: `translateX(${x.toFixed(2)}px)` }}>{children}</AbsoluteFill>;
};
export const panPaper = (): TransitionPresentation<Empty> => ({ component: PanPaper, props: {} as Empty });

/** 平台用的转场表（键 = kit.json `transitions.kinds` 的键）。默认是 cut，这里只有可选的纸面平移 */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  panPaper: () => panPaper(),
};
