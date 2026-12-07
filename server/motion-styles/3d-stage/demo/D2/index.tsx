// 示范 D2（客户案例）：三块玻璃面板从中间扇形展开，身后一面 Logo 墙逐格亮起，每块面板里一张客户案例卡；相机绕舞台缓慢环绕。
import React from "react";
import {
  StageShot, Stage3D, GlassPanel, LogoWall, Podium, Beam, Dust, PanelContent, CaseCard, StageCaptions,
  orbitCam, lerpV3, useShotTime, PanelSpec, back, seg, eo, ss,
} from "../../kit/stage-3d";
import { captionsOf } from "../../slate/captions";

const CASES = [
  { name: "北辰物流", logo: "#5FD4FF", line: "跨区域调度接入统一平台，时效可追溯", metric: "+38%", metricLabel: "准时交付率" },
  { name: "云岫医疗", logo: "#FFB347", line: "三十家分院的数据一夜之间汇成一张图", metric: "6 周", metricLabel: "完成全院上线" },
  { name: "拓界制造", logo: "#B7F34A", line: "产线告警从人工巡检变成自动预判", metric: "−52%", metricLabel: "非计划停机" },
];
// 占位色块（示范里不用用户图片；做片时换成 "images/i01.png" 这类路径）
const TILES = ["#5FD4FF", "#FFB347", "#B7F34A", "#8B7CFF", "#FF7A59", "#9FB8FF", "#4FD1A5", "#E8EAF0"].map((c) => ({ color: c }));

export default function D2() {
  const T = useShotTime();
  const t = T.t;
  // 相机：绕舞台中心缓慢环绕（−9° → +7°），看出面板的角度和地面反射在移动
  const cam = orbitCam(T.f, { fps: T.fps, center: [0, 2.3, 0], radius: 13.5, height: 3.6, startDeg: -9, degPerSec: 2.7, fov: 36, lookHeight: 2.4 });
  // 三块面板：0.4 秒起从中间扇形展开（0.8 秒，快出小过冲），同时从透明升到 0.14
  const f = back(seg(t, 0.4, 1.2));
  const a = eo(seg(t, 0.3, 0.9));
  const size: [number, number] = [3.6, 2.6];
  const panels: PanelSpec[] = [
    { position: lerpV3([0, 2.5, 0.8], [-4.5, 2.5, -0.2], f), rotation: [0, 0.46 * f, 0], size },
    { position: [0, 2.5, 1.0], size },
    { position: lerpV3([0, 2.5, 0.8], [4.5, 2.5, -0.2], f), rotation: [0, -0.46 * f, 0], size },
  ];
  const order = [1, 0, 2]; // 案例卡出场顺序：中、左、右
  return (
    <StageShot>
      <Stage3D camera={cam}>
        <Podium position={[0, 0, -0.6]} size={[13, 0.3, 7]} />
        <LogoWall position={[0, 3.4, -4.6]} cols={4} rows={2} tile={[2.0, 1.2]} gap={0.24} tiles={TILES} reveal={seg(t, 1.0, 3.4)} />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        {panels.map((p, i) => <GlassPanel key={i} {...p} opacity={0.14 * a} edgeOpacity={0.85 * a} />)}
        <Beam position={[0, 12, -3.5]} height={12} bottom={5} intensity={0.6 * ss(seg(t, 0, 1.2))} />
        <Dust count={200} center={[0, 4, 0]} box={[20, 9, 12]} />
      </Stage3D>
      {panels.map((p, i) => {
        const k = order.indexOf(i);
        return (
          <PanelContent key={i} panel={p} camera={cam} alpha={a} pad={56}>
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            <CaseCard {...CASES[i]} size={44} a={seg(t, 1.3 + k * 0.3, 1.9 + k * 0.3)} />
          </PanelContent>
        );
      })}
      <StageCaptions captions={captionsOf("D2")} />
    </StageShot>
  );
}
