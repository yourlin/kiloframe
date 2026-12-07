// 示范 D2（事实依据）：章节卡压暗 + 大标题缩回左上角成 Kicker；“field team 越来越扁平”，琥珀大数字计数到 20+；两张玻璃卡：一万个点的点阵、23 个琥珀圆点。
import React from "react";
import { DarkShot, Stage, Progress, Kicker, ChapterCard, Statement, Stat, Card, CardTitle, DotMatrix, DotRow, CamLayer, useSlowPush, useShotTime, useStage, FONT, PAL, useAccent } from "../../kit/exec-dark";

export default function D2() {
  const T = useShotTime();
  const { W, H, u, cx } = useStage();
  const acc = useAccent();
  const cam = useSlowPush(1, 1.02, { x: W * 0.5, y: H * 0.5 });
  const cardW = 700 * u, gap = 56 * u, left = cx - cardW - gap / 2;
  return (
    <DarkShot accent="#F5A524">
      <Stage>
        <CamLayer cam={cam}>
          <Statement lines={["field team 越来越扁平"]} x={0} y={H * 0.2} px={36 * u} serif={false} weight={400} color={PAL.text2} align="center" maxW={W} t={T.t} t0={1.6} />
          <Stat value={20} suffix="+" unit="direct reports / leader" x={cx - 520 * u} y={H * 0.27} px={124 * u} t={T.t} t0={2.3} />
          <Card x={left} y={H * 0.52} w={cardW} h={300 * u} t={T.t} t0={3.6} pad={34 * u}>
            <CardTitle text="GB 团队 · Sara 的 team" px={30 * u} />
            <div style={{ fontFamily: FONT.sans, fontSize: 64 * u, fontWeight: 800, color: PAL.text, marginTop: -8 * u }}>上万个<span style={{ fontSize: 40 * u }}> 客户</span></div>
            <DotMatrix n={10000} x={0} y={120 * u} w={cardW - 80 * u} h={120 * u} t={T.t} t0={3.9} />
          </Card>
          <Card x={left + cardW + gap} y={H * 0.52} w={cardW} h={300 * u} t={T.t} t0={4.2} pad={34 * u}>
            <CardTitle text="SA 团队 · Sijie" px={30 * u} />
            <div style={{ fontFamily: FONT.sans, fontSize: 64 * u, fontWeight: 800, color: PAL.text, marginTop: -8 * u }}><span style={{ color: acc }}>23</span><span style={{ fontSize: 40 * u }}> 个 SA</span></div>
            <DotRow n={23} x={30 * u} y={150 * u} cols={12} t={T.t} t0={4.6} />
          </Card>
        </CamLayer>
        <Kicker no="01" chapter="原因分析" section="事实依据" t={T.t} t0={1.3} />
        <ChapterCard no="01" title="原因分析" t={T.t} t0={0} />
      </Stage>
      <Progress at={30} total={120} t={T.t} marks={[21.3, 65.1]} />
    </DarkShot>
  );
}
