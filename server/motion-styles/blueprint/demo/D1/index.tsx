// 示范片：3 个镜头、每个 5 秒，镜头之间硬切（配乐由成片节点另加）。
import React from "react";
import { Series, useVideoConfig } from "remotion";
import { BlueprintShot } from "../../kit/blueprint";
import { Shot1 } from "./Shot1";
import { Shot2 } from "./Shot2";
import { Shot3 } from "./Shot3";

const SHOTS: { name: string; sec: number; C: React.FC }[] = [
  { name: "镜头 1 · 总图", sec: 5, C: Shot1 },
  { name: "镜头 2 · 分解图", sec: 5, C: Shot2 },
  { name: "镜头 3 · 曲柄连杆", sec: 5, C: Shot3 },
];
export const DEMO_SECONDS = SHOTS.reduce((a, s) => a + s.sec, 0);

export default function D1() {
  const { fps } = useVideoConfig();
  return (
    <BlueprintShot>
      <Series>
        {SHOTS.map(({ name, sec, C }) => (
          <Series.Sequence key={name} name={name} durationInFrames={sec * fps}>
            <C />
          </Series.Sequence>
        ))}
      </Series>
    </BlueprintShot>
  );
}
