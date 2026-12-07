// 示范 D1（开场陈述）：页眉 + Kicker 先落，三行衬线大字逐行升起，强调段带下划线扫过；整镜缓慢推进让画面一直在动。
import React from "react";
import { BriefShot, Paper, Folio, Kicker, Statement, Rule, CamLayer, useSlowPush, useShotTime, useStage, PAL, seg } from "../../kit/exec-brief";

export default function D1() {
  const T = useShotTime();
  const { W, H, u, m, col, span } = useStage();
  const cam = useSlowPush(1, 1.045, { x: W * 0.46, y: H * 0.5 });
  return (
    <BriefShot accent="#C8371E">
      <Paper>
        <CamLayer cam={cam}>
          <Folio text="授权之后 · 01 / 05" t={T.t} t0={0.1} />
          <Kicker text="开场" serial="00" x={m} y={H * 0.26} t={T.t} t0={0.2} />
          <Rule x={m} y={H * 0.26 + 48 * u} len={span(5)} p={seg(T.t, 0.35, 1.2)} color={PAL.ink} w={2 * u} />
          <Statement
            lines={["授权还是不授权，", "其实不是关键。", "关键是授权之后，", "leader 还能不能**对结果负责**。"]}
            x={m} y={H * 0.26 + 84 * u} px={84 * u} t={T.t} t0={0.9} gap={0.36} maxW={span(10)} underlineAt={0.9}
          />
          {/* nosemgrep: jsx-not-internationalized -- on-screen text of a video frame (the scene's content), not UI copy */}
          <div style={{ position: "absolute", left: col(8), top: H * 0.86, fontFamily: "Noto Sans CJK SC", fontSize: 18 * u, letterSpacing: 3 * u, color: PAL.mute, opacity: seg(T.t, 3.6, 4.4) }}>FIELD LEADERSHIP · 2026</div>
        </CamLayer>
      </Paper>
    </BriefShot>
  );
}
