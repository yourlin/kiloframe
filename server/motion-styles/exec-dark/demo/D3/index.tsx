// 示范 D3（方案与结尾）：前 5 秒——琥珀圆环嵌入 + “周报机制 = 控制点”，三栏玻璃卡逐条滑入（红点批注、绿勾）；后 3 秒——金句 + W1…W8 圆环逐个点亮。
// 做片时这是两镜；示范把两段放在一镜里只为展示组件，不要照搬。
import React from "react";
import { DarkShot, Stage, Progress, Kicker, Ring, Statement, Card, CardTitle, List, Rings, CamLayer, useSlowPush, useShotTime, useStage, seg } from "../../kit/exec-dark";

export default function D3() {
  const T = useShotTime();
  const { W, H, u, cx, m } = useStage();
  const cam = useSlowPush(1, 1.02, { x: W * 0.5, y: H * 0.5 });
  const partB = T.t >= 5;
  const w1 = 470 * u, w2 = 560 * u, g = 40 * u, x0 = cx - (w1 * 2 + w2 + g * 2) / 2;
  return (
    <DarkShot accent="#F5A524">
      <Stage>
        <CamLayer cam={cam}>
          {!partB ? (
            <>
              <Ring x={cx - 420 * u} y={H * 0.23} s={76 * u} t={T.t} t0={0.3} snap />
              <Statement lines={["周报机制 = **控制点**"]} x={cx - 360 * u} y={H * 0.23 - 36 * u} px={58 * u} serif={false} weight={800} t={T.t} t0={0.5} maxW={900 * u} />
              <Card x={x0} y={H * 0.36} w={w1} h={440 * u} t={T.t} t0={1.0} pad={36 * u}>
                <CardTitle text="团队成员 · 写清" px={34 * u} />
                <List items={["事实", "进展", "风险"]} x={0} y={70 * u} w={w1 - 72 * u} t={T.t} t0={1.2} gap={0.4} />
              </Card>
              <Card x={x0 + w1 + g} y={H * 0.36} w={w2} h={440 * u} t={T.t} t0={2.2} accentEdge pad={36 * u}>
                <CardTitle text="AI · 检查与提炼" accent px={34 * u} />
                <List items={["数据有没有？", "结论清不清楚？", "风险有没有暴露？", "汇总本周重点"]} marks={["red", "amber", "red", "green"]} x={0} y={70 * u} w={w2 - 72 * u} t={T.t} t0={2.5} gap={0.5} px={32 * u} />
              </Card>
              <Card x={x0 + w1 + w2 + 2 * g} y={H * 0.36} w={w1} h={440 * u} t={T.t} t0={4.0} pad={36 * u}>
                <CardTitle text="Leader · 专注" px={34 * u} />
                <List items={["判断", "决策"]} x={0} y={70 * u} w={w1 - 72 * u} t={T.t} t0={4.3} gap={0.4} accent />
              </Card>
            </>
          ) : (
            <>
              <Statement lines={["真正的主人翁精神，不是什么都自己做", "而是授权出去以后，依然对结果**有掌控力**"]} x={m} y={H * 0.22} px={66 * u} align="center" maxW={W - 2 * m} t={T.t} t0={5.1} gap={0.5} />
              <Rings n={8} x={cx - (8 * 96 + 7 * 44) * u / 2} y={H * 0.6} t={T.t} t0={5.8} step={0.25} />
            </>
          )}
        </CamLayer>
        {!partB ? <Kicker no="02" chapter="方案与行动" section="改变什么 · 人和 AI 如何分工" t={T.t} t0={0.1} /> : null}
      </Stage>
      <Progress at={65.1} total={120} t={T.t} marks={[21.3, 65.1]} />
    </DarkShot>
  );
}
