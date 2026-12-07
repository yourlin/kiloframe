// 示范 3（讲解类，140 BPM）：章节卡（全对比图案、两行高的色带、空心章节号）→ 整行错位转场 → 跑道长镜头，每站一个动作，切点上甩一整屏。
import React from "react";
import { CardSeries, ChapterCard, Hud, PAL, PictoShot, TrackTake, useBeat } from "../../kit/pictogram-motion";

const STATIONS = [
  { title: "SPRINT", second: "冲刺", meta: "RUNNING   01 / 03", pose: "sprint", spec: "100M", run: 1 },
  { title: "HURDLES", second: "跨栏", meta: "RUNNING   02 / 03", pose: "hurdles", spec: "110M H", run: 1 },
  { title: "LONG RUN", second: "长跑", meta: "RUNNING   03 / 03", pose: "jog", spec: "5 KM", run: 0.7 },
];

const D3: React.FC = () => {
  const { u } = useBeat(140);
  // 长镜头从第 6 拍开始，每站 2 拍
  const cur = u < 6 ? 0 : Math.min(3, Math.floor((u - 6) / 2) + 1);
  return (
  <PictoShot bg={PAL.red.t[2]}>
    <CardSeries
      bpm={140}
      shots={[
        { beats: 6, node: <ChapterCard hue={PAL.red} no="01" title="RUNNING" second="跑步" third="三种练法" label="CHAPTER 01   ·   VERMILION" bpm={140} /> },
        { beats: 6, trans: "rows", node: <TrackTake stations={STATIONS} beatsEach={2} bpm={140} /> },
      ]}
      hud={(i) => <Hud fg={PAL.red.fg} tl={["CITY GAMES WEEK", "RIVERSIDE 2027"]} tr={["CH.01  RUNNING", "5.3 — 5.9"]} total={3} current={i === 0 ? 0 : cur} />}
    />
  </PictoShot>
  );
};
export default D3;
