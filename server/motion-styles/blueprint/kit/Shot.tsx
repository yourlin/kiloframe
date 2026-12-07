// 镜头外壳：桌布底色 + 一层层叠放的内容。镜头里的顺序固定为：
//   <BlueprintStage>（纸、地面、模型，一个画布）→ 图框 / 页眉 / 图号 → 标注 → 字幕
import React from "react";
import { AbsoluteFill } from "remotion";
import { BP, FONT } from "./theme";

export const BlueprintShot: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: BP.desk, fontFamily: FONT.hand, color: BP.line, overflow: "hidden" }}>
    {children}
  </AbsoluteFill>
);
