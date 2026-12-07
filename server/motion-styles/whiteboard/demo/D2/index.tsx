// 示范 D2（讲解）：两支笔同时画——地面的钟和轨道上的钟，两条刻度尺按各自的节拍打刻度，越走越错开。
import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { Camera, INK, Pen, Timeline, WhiteBoard, buildBoard, circle, ghostMarks, line, text, Shape } from "../../kit/whiteboard";

const OX = 5600, OY = 420; // 放在白板右上那片区域
const clock = (cx: number, cy: number, label: string): Shape => [
  circle(cx, cy, 150, { w: 10 }),
  ...[0, 1, 2, 3].map((k) => {
    const a = (k * Math.PI) / 2;
    return line(cx + Math.cos(a) * 118, cy + Math.sin(a) * 118, cx + Math.cos(a) * 138, cy + Math.sin(a) * 138, { w: 7 });
  }),
  line(cx, cy, cx, cy - 96, { w: 10 }),
  line(cx, cy, cx + 64, cy + 24, { w: 10 }),
  text(label, cx, cy + 232, { h: 50, w: 8, align: "center" }),
];

export default function D2() {
  const board = useMemo(
    () =>
      buildBoard(() => {
        const tl = new Timeline();
        const K = new Pen("k", INK.black, { park: [2200, 1320] });
        const O = new Pen("o", INK.orange, { park: [2350, 1150] });
        tl.draw(K, clock(OX + 560, OY + 300, "ground"), 0.3, { by: 1.8 });
        tl.draw(O, clock(OX + 1360, OY + 300, "orbit"), 0.45, { by: 1.95 });
        const x0 = OX + 440, n = 11, sg = 128, so = 119;
        tl.draw(K, [line(x0 - 30, OY + 690, x0 + sg * n + 30, OY + 690, { w: 8, bow: 0.003 }), text("地面", x0 - 60, OY + 712, { h: 40, align: "right" })], 1.95, { by: 2.45 });
        tl.draw(O, [line(x0 - 30, OY + 860, x0 + sg * n + 30, OY + 860, { w: 8, bow: 0.003 }), text("卫星", x0 - 60, OY + 882, { h: 40, align: "right" })], 2.05, { by: 2.55 });
        // 二重奏：每个刻度落在自己那只钟的节拍上，卫星那条尺越走越靠前
        for (let i = 0; i <= n; i++) {
          const tg = 2.7 + i * 0.27, to = 2.7 + (i * 0.27 * so) / sg;
          tl.draw(K, line(x0 + i * sg, OY + 650, x0 + i * sg, OY + 730, { w: 8, bow: 0 }), tg - 0.07, { by: tg + 0.04 });
          tl.draw(O, line(x0 + i * so, OY + 820, x0 + i * so, OY + 900, { w: 8, bow: 0 }), to - 0.07, { by: to + 0.04 });
        }
        const cam = new Camera([
          [0, OX + 1000, OY + 520, 1.0],
          [2.2, OX + 1000, OY + 550, 0.94],
          [6, OX + 1020, OY + 560, 0.96, 0, "l"],
        ]);
        return { tl, cam, ghosts: ghostMarks([OX - 400, OY - 300, 2800, 1700], 8, 7) };
      }),
    [],
  );
  return (
    <AbsoluteFill>
      <WhiteBoard board={board} />
    </AbsoluteFill>
  );
}
