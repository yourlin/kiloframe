// 示范镜头 2：FIG. 2 分解图。按 asset.json 的 8 步依次拆开，正在拆的零件高亮，
// 编号气球跟着零件飞，气门室盖抬起的间距用活尺寸线量着。
// 镜头在零件往上飞之前就拉远到拆开后的包围盒（否则零件会撞进页眉）。
import React from "react";
import {
  activeStep,
  BlueprintCaptions,
  BlueprintShot,
  BlueprintStage,
  camTrack,
  Dimension,
  explodeTimeline,
  FigTag,
  focusBox,
  PartBalloons,
  SheetFrame,
  SheetHeader,
  StepNote,
  useBlueprint,
  useShotTime,
} from "../../kit/blueprint";
import { M01 } from "./models/m01";

export const Shot2: React.FC = () => {
  const T = useShotTime();
  const START = T.s(0.5);
  const STEP = T.s(0.8);
  const GAP = T.s(0.42);
  const bp = useBlueprint(M01, {
    pose: (rig) => {
      const ex = explodeTimeline(rig, T.f, { start: START, stepFrames: STEP, gapFrames: GAP });
      // 正在走的那一步高亮：从开始拆到停稳后一拍
      const highlight: Record<string, number> = {};
      rig.steps.forEach((s, i) => {
        const a = (START + i * GAP) / T.fps;
        for (const p of s.parts) highlight[p.id] = T.on(a, a + STEP / T.fps + 0.3);
      });
      return { explode: ex, highlight };
    },
    camera: (rig) => {
      const a = focusBox(rig.assembledBox, { az: 40, el: 18, fill: 0.56 });
      const b = focusBox(rig.explodedBox, { az: 32, el: 16, fill: 0.7, shiftY: 0.02 });
      return camTrack(T.f, [
        [0, a],
        [T.s(1.8), b],
        [T.s(5), { ...b, az: b.az - 4 }],
      ]);
    },
  });
  const step = activeStep(bp.pose.explode as number[]);
  const since = step >= 0 ? START + step * GAP : 0;
  const rig = bp.rig;
  // 活尺寸线：气门室盖抬起后与缸盖之间的间距（毫米，数字随零件移动变化）
  const vc = bp.box(["valve-cover"]);
  const head = bp.box(["cylinder-head"]);
  const x = rig.assembledBox.max.x + 0.03;
  const gapMm = Math.max(0, Math.round((vc.min.y - head.max.y) * 1000));
  const bal = (id: string, n: number, offset: [number, number], stepIdx: number) => ({
    id,
    n,
    offset,
    start: START + stepIdx * GAP + Math.round(STEP * 0.5),
  });
  return (
    <BlueprintShot>
      <BlueprintStage bp={bp} />
      <SheetFrame />
      <SheetHeader title="拆开一台四缸发动机" subtitle="直列四缸汽油机 · DOHC 16 气门 · 分解说明图" />
      <FigTag fig="FIG. 2" name="分解图" prev={{ fig: "FIG. 1", name: "总图" }} />
      <StepNote step={step} total={rig.steps.length} label={rig.steps[step]?.label ?? ""} prev={rig.steps[step - 1]?.label} since={since} />
      <PartBalloons
        bp={bp}
        items={[
          bal("intake-manifold", 1, [-70, -40], 0),
          bal("exhaust-manifold", 2, [70, -50], 0),
          bal("valve-cover", 3, [-80, -20], 1),
          bal("timing-cover", 4, [-60, -50], 2),
          bal("camshaft-intake", 5, [70, -30], 3),
          bal("cylinder-head", 6, [-90, 0], 4),
          bal("oil-pan", 7, [80, 30], 5),
          bal("piston-1", 8, [-70, -30], 6),
          bal("crankshaft", 9, [-80, 40], 7),
          bal("flywheel", 10, [70, 30], 7),
        ]}
      />
      <Dimension
        a={bp.project([x, head.max.y, 0])}
        b={bp.project([x, Math.max(head.max.y, vc.min.y), 0])}
        offset={-34}
        text={String(gapMm)}
        start={START + GAP + Math.round(STEP * 0.3)}
        end={T.s(3.3)}
      />
      <BlueprintCaptions
        note={2}
        captions={[
          { text: "按维修顺序，一共拆八步。", startMs: 300, endMs: 2000, timestampMs: 1100, confidence: null },
          { text: "先拆外部附件，再拆缸盖，最后是活塞和曲轴。", startMs: 2200, endMs: 4700, timestampMs: 3400, confidence: null },
        ]}
      />
    </BlueprintShot>
  );
};

