// 示范 1（宣传类）：一场城市运动周的片头——心跳圆点和色弧标志，闪白后多色图案按行滑入，墨色带上猛砸标题。
import React from "react";
import { CardSeries, PictoShot, PulseOpen, TitleSlam, PAL } from "../../kit/pictogram-motion";

const D1: React.FC = () => (
  <PictoShot bg="#0f0c15">
    <CardSeries
      shots={[
        { beats: 8, node: <PulseOpen top="RIVERSIDE  ·  CITY GAMES WEEK" bottom="7 DAYS  ·  24 SPORTS  ·  ONE CITY" hues={[PAL.red, PAL.purple, PAL.gold, PAL.green]} len={8} /> },
        { beats: 8, node: <TitleSlam kicker="CITY GAMES WEEK" title="RIVERSIDE 2027" second="河岸城市运动周  ·  全城开跑" small="MAY 3 — MAY 9  ·  24 SPORTS" /> },
      ]}
    />
  </PictoShot>
);
export default D1;
