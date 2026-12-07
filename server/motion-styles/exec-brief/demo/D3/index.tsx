// 示范 D3（章节卡与时间轴）：章节卡落定后，30 天的时间轴从左到右点亮，每到一个刻度标签和说明升起。
import React from "react";
import { BriefShot, Paper, Folio, ChapterCard, Timeline, Body, CamLayer, useSlowPush, useShotTime, useStage } from "../../kit/exec-brief";

export default function D3() {
  const T = useShotTime();
  const { W, H, u, m, span } = useStage();
  const cam = useSlowPush(1, 1.05, { x: W * 0.5, y: H * 0.6 });
  return (
    <BriefShot accent="#C8371E">
      <Paper>
        <CamLayer cam={cam}>
          <Folio text="方案与行动 · 04 / 05" t={T.t} t0={0.1} />
          <ChapterCard no="02" title="30 天怎么启动" sub="统一模板、上线检查工具、逐周改进、复盘" t={T.t} t0={0.2} x={m} y={H * 0.12} />
          <Body text="第一周统一周报模板、上线检查工具；第二、三周按 AI 的反馈逐周改进；第四周复盘：决策是不是更快了，风险是不是暴露得更早了。" x={W * 0.52} y={H * 0.3} w={span(5)} t={T.t} t0={1.4} px={30 * u} />
          <Timeline
            steps={[
              { label: "第 1 周", text: "统一周报模板，上线检查工具" },
              { label: "第 2 周", text: "按 AI 反馈改进" },
              { label: "第 3 周", text: "继续改进，风险更早暴露" },
              { label: "第 4 周", text: "复盘：决策快了没有" },
            ]}
            x={m} y={H * 0.78} w={span(12)} t={T.t} t0={2.4} gap={0.8}
          />
        </CamLayer>
      </Paper>
    </BriefShot>
  );
}
