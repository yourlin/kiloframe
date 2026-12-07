// 示范 D1（宣传）：手写标题、蓝笔画杯子、磁铁落下；旧价被板擦擦掉（留下淡淡旧痕），橙笔写新价再圈两圈。
import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import {
  Camera, DiscMagnet, INK, Pen, Timeline, WhiteBoard, buildBoard, circle, curve, dropKeys, ghostMarks, line, magnetAt, roundRect, text, zigzag,
} from "../../kit/whiteboard";

const OX = 2400, OY = 1500;
const MAG = dropKeys(2.5, OX + 1430, OY + 330);

export default function D1() {
  const board = useMemo(
    () =>
      buildBoard(() => {
        const tl = new Timeline();
        const K = new Pen("k", INK.black, { park: [2200, 1320] });
        const B = new Pen("b", INK.blue, { park: [2100, 1420] });
        const O = new Pen("o", INK.orange, { park: [2350, 1150] });
        // 标题：一个词一个词写完
        tl.draw(K, text("冷萃 12 小时", OX + 300, OY + 300, { h: 96 }), 0.2, { by: 1.9 });
        tl.draw(K, line(OX + 290, OY + 350, OX + 1020, OY + 342, { w: 9, over: 14 }), 1.95, { by: 2.25 });
        // 杯子
        tl.draw(B, [
          roundRect(OX + 1260, OY + 360, 340, 400, 40, { w: 9 }),
          curve([[OX + 1600, OY + 450], [OX + 1700, OY + 470], [OX + 1700, OY + 580], [OX + 1600, OY + 620]], { w: 9 }),
          curve([[OX + 1290, OY + 470], [OX + 1430, OY + 445], [OX + 1570, OY + 470]], { w: 6 }),
        ], 0.5, { by: 2.2 });
        // 旧价 → 擦掉 → 新价
        tl.draw(K, text("¥ 39", OX + 340, OY + 560, { h: 80 }), 2.2, { by: 2.8 });
        tl.erase(zigzag(OX + 320, OY + 470, 300, 110, 4), 3.0, 0.7, { width: 120 });
        tl.draw(O, text("¥ 29", OX + 340, OY + 560, { h: 90, w: 11 }), 3.85, { by: 4.5 });
        tl.draw(O, [circle(OX + 470, OY + 525, 200, { w: 9, ry: 105, a0: -2.6 }), circle(OX + 470, OY + 528, 210, { w: 8, ry: 112, a0: -2.2, lap: 0.1 })], 4.6, { by: 5.4 });
        tl.draw(K, text("更顺口", OX + 1260, OY + 880, { h: 46 }), 4.0, { by: 4.9 });
        const cam = new Camera([
          [0, OX + 1000, OY + 520, 1.0],
          [3.3, OX + 900, OY + 540, 1.08],
          [6, OX + 860, OY + 540, 1.12, 0.008, "l"],
        ]);
        return { tl, cam, ghosts: ghostMarks([OX - 400, OY - 300, 2800, 1700], 7, 21, ["作业 3", "周五", "x + 1", "ok!"]) };
      }),
    [],
  );
  return (
    <AbsoluteFill>
      <WhiteBoard
        board={board}
        objects={(v) => {
          if (v.t < MAG[0][0]) return null;
          const m = magnetAt(MAG, v.t);
          return <DiscMagnet v={v} x={m.x} y={m.y} lift={m.lift} r={44} color={INK.orange} />;
        }}
      />
    </AbsoluteFill>
  );
}
