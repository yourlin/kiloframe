// 示范 D3（里程碑）：一条时间轴从左到右点亮，相机跟着横移；每个节点亮起时引线标注年份；右上角大数字计数。
import React from "react";
import {
  StageShot, Stage3D, Timeline3D, timelineNodes, Podium, Pillar, Beam, Dust, Callout, BigNumber, Kicker, StageCaptions,
  cameraKeys, useShotTime, useStage, PAL, seg, eio, ss, clamp,
} from "../../kit/stage-3d";
import { captionsOf } from "../../slate/captions";

const TL = { position: [0, 1.7, 0] as [number, number, number], count: 5, gap: 2.6 };
const MILESTONES = [
  { year: "2019", what: "公司成立" },
  { year: "2021", what: "A 轮融资" },
  { year: "2022", what: "服务出海" },
  { year: "2024", what: "第 1000 家客户" },
  { year: "2026", what: "今天" },
];

export default function D3() {
  const T = useShotTime();
  const { W, H, u } = useStage();
  const t = T.t;
  // 时间轴 0.5 秒起 4.3 秒点亮到底；相机沿 x 跟着亮段横移（同一条缓动，所以亮点始终在画面中部偏右）
  const p = eio(seg(t, 0.5, 4.8));
  const cam = cameraKeys(T.f, T.fps, [
    [0.5, { position: [-5.6, 3.4, 9.6], target: [-4.2, 1.6, 0], fov: 36 }],
    [4.8, { position: [5.0, 3.6, 9.8], target: [3.8, 1.6, 0], fov: 36 }],
  ]);
  const nodes = timelineNodes(TL);
  return (
    <StageShot>
      <Stage3D camera={cam}>
        <Podium position={[0, 0, 0]} size={[14, 0.3, 3.2]} />
        <Pillar position={[-7.6, 0, -2.6]} />
        <Pillar position={[7.6, 0, -2.6]} />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <Timeline3D {...TL} progress={p} />
        <Beam position={[-4, 11, -2.5]} height={11.5} bottom={4} intensity={0.75 * ss(seg(t, 0, 1.2))} lean={0.08} />
        <Beam position={[4, 11, -2.5]} height={11.5} bottom={4} intensity={0.75 * ss(seg(t, 0.3, 1.5))} lean={-0.08} />
        <Dust count={220} center={[0, 4, 0]} box={[22, 9, 10]} />
      </Stage3D>
      {nodes.map((n, i) => {
        const lit = clamp((p * (TL.count - 1) - i) * 2 + 1);
        return <Callout key={i} anchor={n} camera={cam} text={MILESTONES[i].what} sub={MILESTONES[i].year} dx={70} dy={i % 2 ? 150 : -130} a={seg(lit, 0.2, 1)} />;
      })}
      <div style={{ position: "absolute", left: W * 0.06, top: H * 0.09 }}>
        <Kicker text="星澜科技 · 七年" />
        <BigNumber value={1200} t={t} start={2.6} dur={1.8} unit="家客户" label="累计服务" size={200 * u} />
      </div>
      <StageCaptions captions={captionsOf("D3")} />
    </StageShot>
  );
}
