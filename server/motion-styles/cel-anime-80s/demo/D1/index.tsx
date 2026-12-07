// 示范镜头 1（宣传片开场）：显像管开机 → 插入镜头：戴手套的手托着磁带，霓虹散景，塑料上滑过高光 → 切眼睛大特写，三张画睁眼，脸上扫过青色光带。
import React from "react";
import { Sequence, useVideoConfig } from "remotion";
import { CelFrame, beatGrid, powerOn } from "../../kit/cel-anime-80s";
import { tape, eyes } from "./old";

const DEMO_STORY = { bar: beatGrid(116).at };   // 旧示范片 116 BPM 的小节网格

const TAPE = 3.1;   // 剪在小节线上（116 BPM，1.5 小节）
export default function D1() {
  const { fps, durationInFrames } = useVideoConfig();
  const cut = Math.round(TAPE * fps);
  return (
    <>
      <Sequence durationInFrames={cut} layout="none">
        <CelFrame t0={DEMO_STORY.bar(2)} dur={TAPE} draw={tape} post={(S) => ({ power: powerOn(S.lt, .6) })} />
      </Sequence>
      <Sequence from={cut} durationInFrames={durationInFrames - cut} layout="none">
        <CelFrame t0={7.24} dur={durationInFrames / fps - TAPE} draw={eyes} />
      </Sequence>
    </>
  );
}
