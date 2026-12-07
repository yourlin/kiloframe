// 示范 D1（开场情境）：舞台 + 照片底板（左暗右亮）+ 群聊卡：升级消息 → Leader 琥珀气泡 → 打字点 → 绿色胶囊；底部进度条。
// 做片时 Plate 的 src 用 staticFile("gen/p_leader.jpg")；示范里没有图，用一块渐变占位。
import React from "react";
import { DarkShot, Stage, Plate, Progress, ChatCard, GreenPill, CamLayer, useSlowPush, useShotTime, useStage } from "../../kit/exec-dark";

export default function D1() {
  const T = useShotTime();
  const { W, H, u } = useStage();
  const cam = useSlowPush(1, 1.02, { x: W * 0.6, y: H * 0.5 });
  return (
    <DarkShot accent="#F5A524">
      <Stage>
        <Plate src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='192' height='108'><defs><linearGradient id='g' x1='0' x2='1'><stop offset='0' stop-color='%234a5a70'/><stop offset='1' stop-color='%23b07a30'/></linearGradient></defs><rect width='192' height='108' fill='url(%23g)'/></svg>" t={T.t} dur={T.dur} brightness={0.6} shade="left" kx={["2%", "-1%"]} />
        <CamLayer cam={cam}>
          <ChatCard
            channel="# 客户A-支持群 · 24 人"
            items={[
              { kind: "alert", text: "【升级】客户 A 的问题，今天第二次出现", at: 0.3 },
              { kind: "typing", who: "Leader", at: 0.9, until: 1.6 },
              { kind: "msg", who: "Leader", text: "转给 @Mia 吧，这样更快。", at: 1.6, hi: true },
            ]}
            x={W * 0.42} y={170 * u} w={1000 * u} t={T.t} t0={0}
          />
          <GreenPill text="专业的人办专业的事 → 充分授权" x={W * 0.42} y={H * 0.72} t={T.t} t0={4.2} />
        </CamLayer>
      </Stage>
      <Progress at={2.8} total={120} t={T.t} marks={[21.3, 65.1]} />
    </DarkShot>
  );
}
