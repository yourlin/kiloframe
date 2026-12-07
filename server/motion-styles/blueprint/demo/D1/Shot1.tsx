// 示范镜头 1：FIG. 1 总图。线稿按制图顺序画出 → 慢慢环绕 → 引线标注 → 总长尺寸线。
import React from "react";
import {
  BlueprintCaptions,
  BlueprintShot,
  BlueprintStage,
  camTrack,
  Dimension,
  EASE,
  FigTag,
  focusBox,
  orbit,
  PartCallouts,
  SheetFrame,
  SheetHeader,
  useBlueprint,
  useShotTime,
} from "../../kit/blueprint";
import { M01 } from "./models/m01";

export const Shot1: React.FC = () => {
  const T = useShotTime();
  const bp = useBlueprint(M01, {
    pose: { draw: T.p(0.1, 1.6, EASE.out) },
    camera: (rig) => {
      const a = focusBox(rig.assembledBox, { az: 26, el: 22, fill: 0.56 });
      const b = orbit({ ...a, dist: a.dist * 0.92 }, 18, -4);
      return camTrack(T.f, [
        [0, a],
        [T.s(5), b],
      ], EASE.smooth);
    },
  });
  const B = bp.rig.assembledBox;
  return (
    <BlueprintShot>
      <BlueprintStage bp={bp} />
      <SheetFrame />
      <SheetHeader title="拆开一台四缸发动机" subtitle="直列四缸汽油机 · DOHC 16 气门 · 分解说明图" start={T.s(0.2)} />
      <FigTag fig="FIG. 1" name="总图" />
      <PartCallouts
        bp={bp}
        items={[
          { id: "valve-cover", n: 1, sub: "顶部四个点火线圈", side: "right", y: 300, start: T.s(1.9) },
          { id: "intake-manifold", n: 2, sub: "把空气分给四个缸", side: "left", y: 470, start: T.s(2.3) },
          { id: "flywheel", n: 3, sub: "带齿圈，接起动机", side: "right", y: 640, start: T.s(2.7) },
        ]}
      />
      <Dimension
        a={bp.project([B.max.x, B.min.y, B.min.z])}
        b={bp.project([B.max.x, B.max.y, B.min.z])}
        offset={-40}
        text="630"
        start={T.s(3.2)}
      />
      <BlueprintCaptions
        note={1}
        captions={[
          { text: "这是一台直列四缸汽油发动机。", startMs: 300, endMs: 2300, timestampMs: 1300, confidence: null },
          { text: "先看整体，再按维修顺序一步步拆开。", startMs: 2500, endMs: 4600, timestampMs: 3500, confidence: null },
        ]}
      />
    </BlueprintShot>
  );
};
