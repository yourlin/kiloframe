// 镜头之间的转场。画风规则：同一舞台优先用相机连续推进（上一镜结尾构图 = 下一镜开头构图）；
// 换舞台用 creamFade（经米色过渡，地面常驻）或 isoPush（推进 / 拉远，等同对数变焦）。
// 不用闪白、旋转、模糊、滑动转场。
// 跨镜转场由平台在 Root 的 TransitionSeries 里插入：按分镜 `transition` 从 PRESENTATIONS 取工厂，时长 TRANSITION_FRAMES。
// 转场期间上一镜停在最后一帧、下一镜从第 0 帧开始播，两镜都由 Remotion 渲染，这里只决定各自怎么显示。
import React from "react";
import { AbsoluteFill } from "remotion";
import { linearTiming, type TransitionPresentation, type TransitionPresentationComponentProps } from "@remotion/transitions";
import { EASE, clamp } from "./motion";
import { PAL } from "./theme";

/** 标准转场长度：18 帧（0.6 s @30fps） */
export const TRANSITION_FRAMES = 18;
export const isoTiming = (durationInFrames = TRANSITION_FRAMES) => linearTiming({ durationInFrames });

type Empty = Record<string, never>;
const CreamFade: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  // 上一镜先淡到地面色，下一镜随后升起；两镜只在中点附近极短地重叠（上一镜已几乎透明），不做叠化（会出现半透明“幽灵”）
  // 整片里转场下面没有别的东西：退场层罩一层渐显的米色，淡到的是米色不是黑。
  // 注意 TransitionSeries 把"退场"组件套在整镜外面、下一个转场开始前 progress 一直是 0，所以 progress 0 时必须什么都不画
  // （不能垫不透明底色，否则本镜入场转场期间会把上一镜整个盖掉）
  const p = presentationProgress;
  if (presentationDirection === "exiting") {
    const a = 1 - EASE.inOut(clamp(p / 0.55));
    return <AbsoluteFill>{children}<AbsoluteFill style={{ background: PAL.cream[1], opacity: 1 - a }} /></AbsoluteFill>;
  }
  const q = EASE.out(clamp((p - 0.45) / 0.55));
  return <AbsoluteFill style={{ opacity: q, translate: `0px ${(1 - q) * 24}px` }}>{children}</AbsoluteFill>;
};
/** 经米色过渡：上一镜先淡到地面色，下一镜从下方 24px 升起。地面（IsoFrame）不动 */
export const creamFade = (): TransitionPresentation<Empty> => ({ component: CreamFade, props: {} as Empty });

type PushProps = { direction: "in" | "out" };
const IsoPush: React.FC<TransitionPresentationComponentProps<PushProps>> = ({ children, presentationDirection, presentationProgress, passedProps }) => {
  // 前一半：上一镜按对数缩放推走并淡出；后一半：下一镜从相反方向缩放落定。两镜不叠化
  const p = presentationProgress;
  const sign = passedProps.direction === "in" ? 1 : -1;
  if (presentationDirection === "exiting") {
    const q = EASE.inOut(clamp(p / 0.55));
    return <AbsoluteFill><AbsoluteFill style={{ scale: String(Math.exp(sign * 0.3 * q)) }}>{children}</AbsoluteFill><AbsoluteFill style={{ background: PAL.cream[1], opacity: q }} /></AbsoluteFill>;
  }
  const q = EASE.out(clamp((p - 0.45) / 0.55));
  return <AbsoluteFill style={{ opacity: q, scale: String(Math.exp(-sign * 0.18 * (1 - q))) }}>{children}</AbsoluteFill>;
};
/** 推进（in）/ 拉远（out）：上一镜按对数缩放推走，下一镜从相反方向落定 */
export const isoPush = (direction: "in" | "out" = "in"): TransitionPresentation<PushProps> => ({ component: IsoPush, props: { direction } });

/**
 * 平台用的转场表（kit.json `transitions.kinds` 的键 = 这里的键）：无参工厂，Root 里
 * `<TransitionSeries.Transition presentation={PRESENTATIONS[kind]()} timing={linearTiming({ durationInFrames })} />`
 */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  /** 经米色过渡：上一镜淡到地面色，下一镜从下方升起（默认） */
  creamFade: () => creamFade(),
  /** 推进：上一镜放大推走，下一镜从远处落定 */
  isoPush: () => isoPush("in"),
  /** 拉远：上一镜缩小退走，下一镜从近处落定 */
  isoPull: () => isoPush("out"),
};
