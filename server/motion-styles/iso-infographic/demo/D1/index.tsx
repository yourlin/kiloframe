// 组件库示范：3 个镜头，每个 5 秒（转场中点算切点）。字幕轨在整片层，字幕框常驻（声音由平台合成，示范里不放 Bgm）。
import React from "react";
import { TransitionSeries } from "@remotion/transitions";
import { useVideoConfig } from "remotion";
import { IsoCaptions, IsoFrame, captionsFromLines, creamFade, isoPush, isoTiming, TRANSITION_FRAMES } from "../../kit/iso";
import { ShotChapter, ShotStation, ShotStats } from "./shots";

// 旁白（整片时间轴，秒）。实际项目里用配音对齐得到的逐字时间 captionsFromChars()
const LINES = [
  { text: "按下回车之后，一次搜索要走多远？", start: 0.4, end: 2.9 },
  { text: "我们跟着它走一趟。", start: 3.1, end: 4.6 },
  { text: "请求先到机房，一排排机柜同时开工。", start: 5.2, end: 7.9 },
  { text: "冷却水不停循环，把热量带走。", start: 8.1, end: 9.9 },
  { text: "整个过程，只要两百毫秒。", start: 10.4, end: 12.5 },
  { text: "背后是成千上万台服务器。", start: 12.7, end: 14.6 },
];
const CAPTIONS = captionsFromLines(LINES);

export const DEMO_SHOT_SECONDS = 5;
export const DEMO_TOTAL_FRAMES = 450;

export const Demo: React.FC = () => {
  const { fps } = useVideoConfig();
  const half = TRANSITION_FRAMES / 2;
  // 每镜 5 秒按“转场中点”计：第一、最后一镜多出半个转场，中间一镜多出一个转场
  const shot = DEMO_SHOT_SECONDS * fps;
  return (
    <IsoFrame>
      <TransitionSeries>
        <TransitionSeries.Sequence name="01 章节标题卡" durationInFrames={shot + half}>
          <ShotChapter />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={isoPush("in")} timing={isoTiming()} />
        <TransitionSeries.Sequence name="02 机房" durationInFrames={shot + 2 * half}>
          <ShotStation />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={creamFade()} timing={isoTiming()} />
        <TransitionSeries.Sequence name="03 两百毫秒" durationInFrames={shot + half}>
          <ShotStats />
        </TransitionSeries.Sequence>
      </TransitionSeries>
      <IsoCaptions captions={CAPTIONS} hold="end" />
    </IsoFrame>
  );
};
export default Demo;
