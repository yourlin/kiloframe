// 示范镜头 D4（3D 素材）：右页纸上一台发动机的线稿——按拍转到正面、停住；跟着节拍一步步拆开，正在拆的零件用信号色；最后合上。
// 左页照常是巨型数字和规则句。模型只是示范用的素材库模型（实际做片时在 src/models/<编号>/model.js）。
import React from "react";
import {
  Artifact, BEAT, CaptionRow, lin, MIN_MOVE, Notes, Numeral, Paper, snap, Statement, SwissShot, track, useSwiss, useT,
} from "../../kit/swiss-motion";
import { ModelPlate } from "../../kit/swiss-motion/Model";
// @ts-ignore 素材库的工厂函数是 JS
import { createInlineFourEngineModel } from "./model.js";

const PW = 706;
const PH = 1008;
// 拆解三步：每步落在拍上（2.5、3.5、4.5 秒），每步用一拍完成；5.75 秒开始合上
const STEPS = [2.5, 3.5, 4.5];
const PARTS = [["intake-manifold", "exhaust-manifold"], ["valve-cover"], ["timing-cover", "timing-belt"]];
const NAMES = ["进气 · 排气歧管", "气门室盖", "正时皮带罩"];

const D4: React.FC = () => {
  const g = useSwiss();
  const t = useT();
  const { u, H, portrait } = g;
  const A = g.pages.artifact;
  const k = Math.min(A.w / PW, A.h / PH);
  const cam = { x: A.x + A.w / 2, y: A.y + A.h / 2, s: k, r: 0 };
  const base = portrait ? g.pages.program.y + g.pages.program.h : 1044 * u;
  // 转台：线性慢转打底（每秒 6°），到第一步拆解前吸附到 −35°
  const yaw = -35 + 6 * Math.min(t, STEPS[0] - BEAT) * (1 - snap(t, STEPS[0] - BEAT, BEAT));
  // 拆解进度：每步在拍上完成；合上两拍
  const open = track([[0, 0], ...STEPS.map((s, i) => [s, i + 1, BEAT] as [number, number, number])])(t);
  const close = snap(t, 5.75 + BEAT * 2, BEAT * 2);
  const explode = open * (1 - close);
  let step = -1;
  for (let i = 0; i < STEPS.length; i++) if (t >= STEPS[i] - BEAT) step = i;
  // 正在拆的零件：这一步开始时 0.25 秒内变成信号色，下一步开始（或合上）时同样 0.25 秒退回纸白——不要一帧变色
  const hot = PARTS.flatMap((ids, i) => {
    const on = snap(t, STEPS[i] - BEAT + MIN_MOVE, MIN_MOVE);
    const off = snap(t, (i + 1 < STEPS.length ? STEPS[i + 1] - BEAT : 5.75) + MIN_MOVE, MIN_MOVE);
    return ids.map((id) => ({ id, mix: on * (1 - off) }));
  });
  return (
    <SwissShot>
      <CaptionRow items={["四缸发动机", "规则 04 / 04", "拆解"]} start={0.25} />
      <Numeral n="4" x={g.x(0)} base={base} height={portrait ? H * 0.2 : 700 * u} start={0.5} />
      <Statement lead="规则四" text="一步拆一层" y={portrait ? H * 0.08 : 168 * u} start={0.75} />
      <Notes lines={["零件 24 · 步骤 3", "线稿 1.5px", step >= 0 && t < 5.75 ? NAMES[step] : "装配完成"]} x={portrait ? g.x(3) : g.x(4)} y={portrait ? H * 0.3 : 962 * u}
        w={g.span(0, 2)} start={1.5} />
      <Artifact w={PW} h={PH} cam={cam}>
        <Paper w={PW} h={PH} at={0.5}>
          <ModelPlate model={createInlineFourEngineModel} x={0} y={0} w={PW} h={PH} yaw={yaw} pitch={22} zoom={1} fit="exploded" explode={explode} highlight={hot} />
          {/* 纸底的一条进度线：拆到第几步（线性，唯一一直在动的东西之一） */}
          <div style={{ position: "absolute", left: 34, top: PH - 40, width: (PW - 68) * lin(t, STEPS[0] - BEAT, STEPS[2]), height: 3, background: "#111" }} />
        </Paper>
      </Artifact>
    </SwissShot>
  );
};
export default D4;
