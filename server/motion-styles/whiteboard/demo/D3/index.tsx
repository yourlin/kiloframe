// 示范 D3（讲解）：左边写"一颗种子"，蓝笔画一条长长的生长线，镜头骑着笔尖走到右边"大树"那块区域；最后拉出整块白板，看到铝框和笔槽。
import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { Camera, CamKey, INK, Pen, Timeline, WhiteBoard, buildBoard, circle, curve, ghostMarks, line, rideKeys, text, Pt } from "../../kit/whiteboard";

export default function D3() {
  const board = useMemo(
    () =>
      buildBoard(() => {
        const tl = new Timeline();
        const K = new Pen("k", INK.black, { park: [2200, 1320] });
        const B = new Pen("b", INK.blue, { park: [2100, 1420] });
        const O = new Pen("o", INK.orange, { park: [2350, 1150] });
        // 区域一：种子
        tl.draw(K, [circle(700, 1100, 60, { w: 9, ry: 40 }), line(700, 1060, 712, 1010, { w: 7 })], 0.2, { by: 0.8 });
        tl.draw(K, text("一颗种子", 700, 1270, { h: 70, align: "center" }), 0.8, { by: 1.6 });
        // 生长线：笔领着镜头走
        const path: Pt[] = [[790, 1080], [1300, 900], [1900, 1150], [2500, 860], [3000, 780]];
        const g = curve(path, { w: 9 });
        const [ex, ey] = g.end, [qx, qy] = g.at(g.len - 30), a = Math.atan2(ey - qy, ex - qx);
        tl.draw(B, g, 1.7, { by: 3.6 });
        tl.draw(B, [line(ex + Math.cos(a + 2.6) * 34, ey + Math.sin(a + 2.6) * 34, ex, ey, { w: 9, bow: 0 }), line(ex, ey, ex + Math.cos(a - 2.6) * 34, ey + Math.sin(a - 2.6) * 34, { w: 9, bow: 0 })], 3.62, { by: 3.85 });
        tl.draw(B, text("40 年", 1900, 1080, { h: 60 }), 3.9, { by: 4.3 });
        // 区域二：大树
        tl.draw(K, [line(3150, 1250, 3160, 830, { w: 11 }), circle(3155, 700, 190, { w: 9, ry: 150 })], 3.7, { by: 4.6 });
        tl.draw(O, text("一棵大树", 3155, 1380, { h: 80, align: "center", w: 9 }), 4.4, { by: 5.2 });
        const ride = rideKeys([g], 1.9, 3.5, 0.9, { dx: 200, dy: 40 });
        const keys: CamKey[] = [
          [0, 900, 1120, 1.05],
          [1.7, 950, 1100, 0.95],
          ...ride.map((k) => [k[0], k[1], k[2], k[3], 0, "l"] as CamKey),
          [4.4, 3050, 950, 0.95, 0, "o"],
          [5.4, 3050, 950, 0.95],
          [6.8, 2200, 1150, 0.37, 0.0, "io"],
        ];
        return { tl, cam: new Camera(keys), ghosts: ghostMarks([200, 200, 4000, 1900], 11, 5), W: 4400, H: 2300 };
      }),
    [],
  );
  return (
    <AbsoluteFill>
      <WhiteBoard board={board} />
    </AbsoluteFill>
  );
}
