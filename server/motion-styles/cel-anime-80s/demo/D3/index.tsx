// 示范镜头 3（讲解式铺陈）：胸像定住、只有头发和光带在动（速度感不靠作画）→ 高架桥俯瞰夜湾的大远景，把目的地（对岸的火箭）"种"进画面。
import React from "react";
import { Sequence, useVideoConfig } from "remotion";
import { CelFrame, beatGrid } from "../../kit/cel-anime-80s";
import { bustShot, highway } from "./old";

const DEMO_STORY = { bar: beatGrid(116).at };   // 旧示范片 116 BPM 的小节网格

const BUST = 2.6;
export default function D3() {
  const { fps, durationInFrames } = useVideoConfig();
  const cut = Math.round(BUST * fps);
  return (
    <>
      <Sequence durationInFrames={cut} layout="none">
        <CelFrame t0={DEMO_STORY.bar(10)} dur={BUST} draw={(S) => bustShot(S)} />
      </Sequence>
      <Sequence from={cut} durationInFrames={durationInFrames - cut} layout="none">
        <CelFrame t0={DEMO_STORY.bar(12)} dur={durationInFrames / fps - BUST} draw={highway} />
      </Sequence>
    </>
  );
}
