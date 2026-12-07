// 跨镜转场（平台在 Root 的 TransitionSeries 里插入）。画风：转场 = 界面展开 / 收起，没有淡入淡出和黑帧。
// 转场期间上一镜停在最后一帧、下一镜从第 0 帧开始播，下一镜叠在上一镜之上；这里只决定两镜各自露出哪一块。
import React from "react";
import { AbsoluteFill } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { clamp, ei, eo, seg, ss } from "./motion";
import { useStage } from "./theme";
import { crtOff } from "./fx";

/** 默认转场长度：15 帧（0.5 s = 一拍 @120 BPM） */
export const TRANSITION_FRAMES = 15;
type Empty = Record<string, never>;

/** 界面展开：下一镜从画面中心一个小圆角矩形（像一个元件）快出地展开成整幅；上一镜原地不动直到被盖住 */
const IrisExpand: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { W, H, u } = useStage();
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  const q = eo(presentationProgress); // 快出：节拍那一帧已经开到约 80%
  const w0 = 0.14 * W, h0 = 0.14 * H; // 起始元件大小
  const ix = ((W - w0) / 2) * (1 - q), iy = ((H - h0) / 2) * (1 - q);
  const r = 16 * u * (1 - q);
  return <AbsoluteFill style={{ clipPath: `inset(${iy.toFixed(2)}px ${ix.toFixed(2)}px round ${r.toFixed(2)}px)` }}>{children}</AbsoluteFill>;
};
export const irisExpand = (): TransitionPresentation<Empty> => ({ component: IrisExpand, props: {} as Empty });

/** 老电视关机：上一镜先竖向压成一条亮线、再缩成一点（crtOff，缓入）；下一镜在它周围露出来 */
const CollapseOut: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { W, H } = useStage();
  const p = seg(presentationProgress, 0, 0.7); // 前 70% 收完，剩下的帧让下一镜站稳
  const o = crtOff(p);
  if (presentationDirection === "exiting") {
    if (o.opacity <= 0) return null;
    return <AbsoluteFill style={{ transform: o.transform, filter: o.filter }}>{children}</AbsoluteFill>;
  }
  if (p >= 1) return <AbsoluteFill>{children}</AbsoluteFill>;
  // 上一镜此刻还盖着的那块（绕中心按 crtOff 的 sx, sy 缩放），下一镜裁掉它
  const q = ei(clamp(p));
  const sy = Math.max(0.004, 1 - seg(q, 0, 0.6) * 0.996), sx = 1 - ss(seg(q, 0.55, 1)) * 0.995;
  const hw = (W * sx) / 2, hh = Math.max(1, (H * sy) / 2), cx = W / 2, cy = H / 2;
  const outer = `-10px -10px, ${W + 10}px -10px, ${W + 10}px ${H + 10}px, -10px ${H + 10}px`;
  const inner = `${(cx - hw).toFixed(1)}px ${(cy - hh).toFixed(1)}px, ${(cx + hw).toFixed(1)}px ${(cy - hh).toFixed(1)}px, ${(cx + hw).toFixed(1)}px ${(cy + hh).toFixed(1)}px, ${(cx - hw).toFixed(1)}px ${(cy + hh).toFixed(1)}px`;
  return <AbsoluteFill style={{ clipPath: `polygon(evenodd, ${outer}, ${inner})` }}>{children}</AbsoluteFill>;
};
export const collapseOut = (): TransitionPresentation<Empty> => ({ component: CollapseOut, props: {} as Empty });

/** 平台用的转场表（键 = kit.json `transitions.kinds` 的键） */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  /** 界面展开（默认）：下一镜从中心一个元件展开成整幅 */
  irisExpand: () => irisExpand(),
  /** 老电视关机：上一镜压成一条线再缩成一点，露出下一镜 */
  collapseOut: () => collapseOut(),
};
