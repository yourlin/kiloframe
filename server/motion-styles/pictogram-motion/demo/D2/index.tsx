// 示范 2（讲解类 / 数据）：三个数字一小节一个（数字从下方猛地升起并滚到目标值），最后一张口令卡。
import React from "react";
import { CardSeries, CountCard, CueCard, PictoShot, PAL, CYCLE } from "../../kit/pictogram-motion";

const D2: React.FC = () => (
  <PictoShot>
    <CardSeries
      shots={[
        { beats: 4, node: <CountCard hue={PAL.purple} n={24} label="SPORTS" second="个项目" third="ALL OPEN TO EVERYONE" seed={41} /> },
        { beats: 4, node: <CountCard hue={PAL.red} n={318} label="MATCHES" second="场比赛" third="IN 12 PARKS" seed={42} /> },
        { beats: 4, node: <CountCard hue={PAL.green} n={7} label="DAYS" second="天  ·  5.3 — 5.9" third="ONE WEEK" seed={43} /> },
        { beats: 3, node: <CueCard hues={CYCLE} lines={[{ b: 0, text: "READY", second: "预备", px: 200 }, { b: 2, text: "GO", second: "开始", px: 260 }]} /> },
      ]}
    />
  </PictoShot>
);
export default D2;
