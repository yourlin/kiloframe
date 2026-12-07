// 跨镜转场（平台在 Root 的 TransitionSeries 里插入，镜头代码不用管）。画风：一张纸不切，不叠化（kit.json transitions.generic=false，平台通用转场不提供），
// 换画面靠雾洗和刷边。转场期间上一镜停在最后一帧、下一镜从第 0 帧开始播；这里只决定两镜各自怎么露出来。
import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import type { TransitionPresentation, TransitionPresentationComponentProps } from "@remotion/transitions";
import { eio, fbm, lerp } from "./engine";
import { useFrameInfo } from "./Canvas";
import { PAPER } from "./theme";

/** 默认转场长度：36 帧（1.2 s @30fps）。雾和刷边都是慢动作，短了像硬切 */
export const TRANSITION_FRAMES = 36;

type Empty = Record<string, never>;

/** 一层纸（纸色 + 棉纸贴图），clip 决定露出哪一部分 */
const PaperLayer: React.FC<{ clip: string; opacity?: number }> = ({ clip, opacity = 1 }) => (
  <AbsoluteFill style={{ clipPath: clip, opacity, backgroundColor: PAPER }}>
    <Img src={staticFile("watercolor/paper.webp")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
  </AbsoluteFill>
);

/** 波浪上沿在 top 的那块"雾"：每 40 单位一个点、±80 起伏（和 MistErase 一样），覆盖 top 以下到画面底 */
const belowWave = (top: number, W: number, H: number, salt: number) => {
  const pts: string[] = [];
  for (let x = -10; x <= W + 40; x += 40 * (W / 1920)) pts.push(`${x}px ${top + (fbm(x * 0.006 * (1920 / W) + salt) - 0.5) * 160 * (H / 1080)}px`);
  return `polygon(-10px ${H + 20}px, ${pts.join(", ")}, ${W + 10}px ${H + 20}px)`;
};

/**
 * 雾洗：两层纸雾（55% 和 100%）从底部升起盖住上一镜，升到顶后继续上行，从底部把下一镜露出来。
 * 前半：上一镜 + 雾上沿上升；后半：下一镜只在雾下沿以下露出。中点整幅是纸。
 */
const FogWash: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { W, H } = useFrameInfo();
  const p = presentationProgress;
  if (presentationDirection === "exiting") {
    if (p <= 0) return <AbsoluteFill>{children}</AbsoluteFill>; // 退场组件整镜都挂着、progress 0 时必须什么都不画（否则纸雾的波浪边会露在上一镜的入场转场里）
    const c = eio(p / 0.55); // 0.55 处雾顶过画面上沿
    return (
      <AbsoluteFill>
        {children}
        <PaperLayer clip={belowWave((1180 - c * 1400 - 120) * (H / 1080), W, H, 120)} opacity={0.55} />
        <PaperLayer clip={belowWave((1180 - c * 1400) * (H / 1080), W, H, 0)} />
      </AbsoluteFill>
    );
  }
  // 雾的下沿从画面底部上行：下沿以下露出下一镜，以上仍是纸（纸垫在下面，下一镜裁成波浪下沿以下）
  if (p < 0.45) return null; // 雾还没盖满上一镜，下一镜这边什么都不画
  const c = eio((p - 0.45) / 0.55);
  const bottom = (1180 - c * 1400) * (H / 1080);
  return (
    <AbsoluteFill>
      <PaperLayer clip="none" />
      <AbsoluteFill style={{ clipPath: belowWave(bottom, W, H, 7) }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};
export const fogWash = (): TransitionPresentation<Empty> => ({ component: FogWash, props: {} as Empty });

/**
 * 刷边画入：一条竖向波浪刷边从左往右扫过，扫过的地方是下一镜；上一镜留在原处直到被盖住。
 */
const PaintIn: React.FC<TransitionPresentationComponentProps<Empty>> = ({ children, presentationDirection, presentationProgress }) => {
  const { W, H } = useFrameInfo();
  if (presentationDirection === "exiting") return <AbsoluteFill>{children}</AbsoluteFill>;
  const p = eio(presentationProgress);
  const R = lerp(-150, W + 180, p);
  const pts: string[] = [];
  for (let y = -10; y <= H + 40; y += 40) pts.push(`${R + (fbm(y * 0.02) - 0.5) * 160 * (W / 1920)}px ${y}px`);
  return <AbsoluteFill style={{ clipPath: `polygon(-10px -10px, ${pts.join(", ")}, -10px ${H + 10}px)` }}>{children}</AbsoluteFill>;
};
export const paintIn = (): TransitionPresentation<Empty> => ({ component: PaintIn, props: {} as Empty });

/** 平台用的转场表（键 = kit.json `transitions.kinds` 的键） */
export const PRESENTATIONS: Record<string, () => TransitionPresentation<any>> = {
  /** 雾洗：洗回白纸再画出下一镜（默认，换地方 / 换话题） */
  fogWash: () => fogWash(),
  /** 刷边画入：下一镜像一笔刷过来盖住上一镜（同一张纸上接着画） */
  paintIn: () => paintIn(),
};
