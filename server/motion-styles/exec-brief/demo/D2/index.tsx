// 示范 D2（数据与分工）：左边一个大数字计数（一个人带 23 个 SA），右边流程图四个节点逐个升起、细线连接；leader 节点带强调色边。
import React from "react";
import { BriefShot, Paper, Folio, Kicker, Stat, Flow, Statement, CamLayer, useSlowPush, useShotTime, useStage, useAccent } from "../../kit/exec-brief";

export default function D2() {
  const T = useShotTime();
  const { W, H, u, m, col, span } = useStage();
  const cam = useSlowPush(1, 1.04, { x: W * 0.55, y: H * 0.55 });
  return (
    <BriefShot accent="#C8371E">
      <Paper>
        <CamLayer cam={cam}>
          <Folio text="原因分析 · 02 / 05" t={T.t} t0={0.1} />
          <Kicker text="事实依据" serial="01" x={m} y={H * 0.16} t={T.t} t0={0.2} />
          <Stat value={23} unit="位 SA" label="一位 leader 直接带的人数" x={m} y={H * 0.22} px={200 * u} t={T.t} t0={0.6} />
          <Statement lines={["授权是必然的，", "问题是**转交之后心里没底**。"]} x={col(6)} y={H * 0.26} px={48 * u} t={T.t} t0={1.6} gap={0.3} maxW={span(6)} serif />
          <Kicker text="人和 AI 如何分工" serial="02" x={m} y={H * 0.58} t={T.t} t0={2.8} />
          <Flow
            nodes={[
              { title: "团队成员", sub: "写清事实、进展、风险" },
              { title: "周报", sub: "统一模板" },
              { title: "AI 检查", sub: "数据有没有、结论清不清、风险露没露" },
              { title: "Leader", sub: "只做判断和决策", accent: true },
            ]}
            x={m} y={H * 0.65} w={span(12)} h={170 * u} t={T.t} t0={3.2} gap={0.6}
          />
        </CamLayer>
      </Paper>
    </BriefShot>
  );
}
