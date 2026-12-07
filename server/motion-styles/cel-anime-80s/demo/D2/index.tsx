// 示范镜头 2（片名 + 动势）：透过光片名卡（12 fps 闪两下点亮、白光扫过、星芒，慢推 4.5%）→ 夜雨霓虹街的侧面跟拍，四层视差、尾灯光轨、霓虹光带扫过车身。
import React from "react";
import { Sequence, useVideoConfig } from "remotion";
import { CelFrame, beatGrid } from "../../kit/cel-anime-80s";
import { title, side } from "./old";

const DEMO_STORY = { bar: beatGrid(116).at };   // 旧示范片 116 BPM 的小节网格

const TITLE = 3.1;
export default function D2() {
  const { fps, durationInFrames } = useVideoConfig();
  const cut = Math.round(TITLE * fps);
  return (
    <>
      <Sequence durationInFrames={cut} layout="none">
        <CelFrame t0={DEMO_STORY.bar(5)} dur={TITLE} draw={title} />
      </Sequence>
      <Sequence from={cut} durationInFrames={durationInFrames - cut} layout="none">
        <CelFrame t0={DEMO_STORY.bar(7)} draw={(S) => side(S, "night")} />
      </Sequence>
    </>
  );
}
