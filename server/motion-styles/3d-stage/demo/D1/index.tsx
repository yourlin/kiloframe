// 示范 D1（开场）：黑舞台，三束光先后亮起，相机从远处推进到中央一块玻璃面板，面板升起、标题落在面板里；空气里有尘埃。
import React from "react";
import {
  StageShot, Stage3D, GlassPanel, Podium, Beam, Dust, PanelContent, Title, Kicker, StageCaptions,
  dollyCam, useShotTime, useStage, PanelSpec, PAL, back, seg, ss, eo,
} from "../../kit/stage-3d";
import { captionsOf } from "../../slate/captions";

export default function D1() {
  const T = useShotTime();
  const { u } = useStage();
  const t = T.t;
  // 相机：从远处（看见整座舞台和光束）推进到面板前，五次缓出，5.5 秒
  const cam = dollyCam(T.f, {
    fps: T.fps, seconds: 5.5,
    from: { position: [0, 4.6, 25], target: [0, 2.6, 0], fov: 34 },
    to: { position: [0, 3.1, 12.5], target: [0, 2.7, 0], fov: 34 },
  });
  // 面板：0.5 秒起 0.6 秒升起落位（快出小过冲），同一个 spec 同时给 3D 面板和 DOM 内容
  const rise = back(seg(t, 0.5, 1.1));
  const panel: PanelSpec = { position: [0, 2.3 + 0.6 * rise, 0], size: [7.2, 3.4] };
  const panelA = eo(seg(t, 0.45, 0.95));
  // 光束：三束错开亮起（每束 1.2 秒），之后缓慢摆动
  const beam = (i: number) => ({ on: ss(seg(t, 0.2 + i * 0.25, 1.4 + i * 0.25)), lean: Math.sin(t * 0.5 + i * 2.1) * 0.03 });
  return (
    <StageShot>
      <Stage3D camera={cam}>
        <Podium position={[0, 0, 0]} size={[9, 0.35, 5.5]} edge={PAL.edge} />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <GlassPanel {...panel} opacity={0.15 * panelA} edgeOpacity={0.85 * panelA} />
        <Beam position={[-5.5, 11.5, -3]} height={12} bottom={3.6} intensity={0.85 * beam(0).on} lean={0.14 + beam(0).lean} />
        <Beam position={[0, 12.5, -4]} height={13} bottom={4.2} intensity={0.7 * beam(1).on} lean={beam(1).lean} />
        <Beam position={[5.5, 11.5, -3]} height={12} bottom={3.6} intensity={0.85 * beam(2).on} lean={-0.14 + beam(2).lean} />
        <Dust count={240} center={[0, 4, 1]} box={[20, 9, 12]} />
      </Stage3D>
      {/* 面板内容：盒子 1440×680（面板 7.2×3.4 × 200），字号按盒子像素给 */}
      <PanelContent panel={panel} camera={cam} alpha={panelA} pad={96}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", height: "100%", gap: 34 }}>
          <Kicker text="2026 · 年度客户大会" size={28} style={{ opacity: eo(seg(t, 1.0, 1.4)) }} />
          <Title text="让每一次交付都有回响" size={118} a={seg(t, 1.1, 1.7)} />
          <div style={{ fontSize: 42, fontWeight: 500, color: PAL.dim, opacity: eo(seg(t, 1.5, 2.0)), translate: `0 ${(1 - eo(seg(t, 1.5, 2.0))) * 12}px` }}>星澜科技 · 客户案例集</div>
        </div>
      </PanelContent>
      <StageCaptions captions={captionsOf("D1")} />
    </StageShot>
  );
}
