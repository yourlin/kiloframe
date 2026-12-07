// 示范镜头 3：FIG. 3 曲柄连杆机构。零件一组组装回去 → 外壳虚化成隐藏线 → 聚焦曲轴和活塞，
// 曲轴转起来，标注跟着活塞走 → 标题栏盖章收尾。
import React from "react";
import {
  BlueprintCaptions,
  BlueprintShot,
  BlueprintStage,
  camTrack,
  EASE,
  explodeTimeline,
  FigTag,
  focusBox,
  partsBoxAt,
  PartCallouts,
  SheetFrame,
  SheetHeader,
  TitleBlock,
  useBlueprint,
  useShotTime,
} from "../../kit/blueprint";
import { M01 } from "./models/m01";
import { crankTransforms } from "./models/m01/kinematics";

// 缸体、缸盖虚化成隐藏线；外部附件淡出，免得挡住里面
const SHELL = ["block", "cylinder-head", "oil-pan"];
const OUTER = ["valve-cover", "intake-manifold", "exhaust-manifold", "timing-cover", "timing-belt", "camshaft-intake", "camshaft-exhaust"];
const TRAIN = ["crankshaft", "piston-1", "piston-2", "piston-3", "piston-4", "rod-cap-1", "rod-cap-2", "rod-cap-3", "rod-cap-4"];

export const Shot3: React.FC = () => {
  const T = useShotTime();
  // 曲轴：2.1 秒起缓缓转起来（转角是时间的函数，不累加）
  const spin = (t: number) => {
    const t0 = 2.1;
    const ramp = 0.8;
    if (t <= t0) return 0;
    const w = Math.PI * 1.6; // 稳定后的角速度（弧度/秒）
    return t < t0 + ramp ? (w * (t - t0) ** 2) / (2 * ramp) : w * (ramp / 2 + (t - t0 - ramp));
  };
  const th = spin(T.t);
  const ghost = T.p(1.6, 0.6, EASE.inOut);
  const bp = useBlueprint(M01, {
    pose: (rig) => {
      const g: Record<string, number> = {};
      SHELL.forEach((id) => (g[id] = ghost));
      const vis: Record<string, number> = {};
      OUTER.forEach((id) => (vis[id] = 1 - ghost));
      const hi: Record<string, number> = {};
      TRAIN.forEach((id) => (hi[id] = T.on(2.3) * 0.8));
      hi["piston-1"] = T.on(2.3);
      return {
        explode: explodeTimeline(rig, T.f, { start: 0, stepFrames: T.s(0.5), gapFrames: T.s(0.16), mode: "close" }),
        ghost: g,
        visible: vis,
        highlight: hi,
        transforms: crankTransforms(th),
      };
    },
    camera: (rig) => {
      const a = focusBox(rig.explodedBox, { az: 28, el: 16, fill: 0.7, shiftY: 0.02 });
      const b = focusBox(partsBoxAt(rig, TRAIN, 0), { az: 24, el: 14, fill: 0.38, shiftX: 0.1, shiftY: -0.03 });
      return camTrack(T.f, [
        [0, a],
        [T.s(1.2), a],
        [T.s(3.2), b],
        [T.s(5), { ...b, az: b.az + 6, dist: b.dist * 0.95 }],
      ]);
    },
  });
  return (
    <BlueprintShot>
      <BlueprintStage bp={bp} />
      <SheetFrame />
      <SheetHeader title="拆开一台四缸发动机" subtitle="直列四缸汽油机 · DOHC 16 气门 · 分解说明图" />
      <FigTag fig="FIG. 3" name="曲柄连杆" prev={{ fig: "FIG. 2", name: "分解图" }} />
      <PartCallouts
        bp={bp}
        items={[
          { id: "crankshaft", n: 9, sub: "往复运动变成旋转", side: "left", y: 620, start: T.s(2.6) },
          { id: "piston-1", n: 8, anchor: "top", sub: "上下往复，行程 80", side: "left", y: 380, start: T.s(2.9) },
        ]}
      />
      <TitleBlock
        title="四缸发动机分解说明"
        fields={[
          { label: "图号", value: "BP-M01" },
          { label: "比例", value: "1 : 4" },
          { label: "张次", value: "3 / 3" },
        ]}
        status="已审核"
        stamp={{ text: "合格", start: T.s(4.1) }}
      />
      <BlueprintCaptions
        note={3}
        captions={[
          { text: "装回去，再透过缸体看里面。", startMs: 200, endMs: 2000, timestampMs: 1100, confidence: null },
          { text: "活塞上下往复，曲轴把它变成旋转。", startMs: 2300, endMs: 4500, timestampMs: 3400, confidence: null },
        ]}
      />
    </BlueprintShot>
  );
};
