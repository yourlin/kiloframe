// D3 · 整页作画框（宣传片尾）：镜头一路拉远到整张速写页，页边碎成色点；有人骑车穿过小路；再移进左下角留白，手写片名和一句话。
import React, { useMemo } from "react";
import {
  SketchShot, buildPage, camPath, wholePage, figure, bike, cycle, walk, prone, hat, drawPrims, groundShadow, handwrite, penStroke, drawPen,
  LOOKS, hex, eo, seg, lerp, INK, PALETTES,
} from "../../kit/urban-sketch";
import { useVideoConfig } from "remotion";
import { buildPark, PW, PH, PATH_PTS, FIG_H, depthS } from "../D1/park";

export default function D3() {
  const { width, height } = useVideoConfig();
  const page = useMemo(
    () => buildPage({ id: "demo-park-page", W: PW, H: PH, edge: { margin: [null, 60, 70, 60], blank: [{ x: 520, y: 2190, rx: 1050, ry: 380 }] }, build: (b) => buildPark(b, { startA: -9 }) }),
    [],
  );
  const portrait = height > width;
  const camera = useMemo(() => {
    const all = wholePage(page, width, height);
    const title = portrait ? { cx: 900, cy: 1700, z: all.z * 1.5 } : { cx: 1250, cy: 1720, z: all.z * 1.45 };
    return camPath([[0, { cx: 2600, cy: 1690, z: 1.6 }], [0.6, { cx: 2590, cy: 1685, z: 1.55 }], [3.0, all], [3.5, all], [4.7, title]]);
  }, [page, width, height, portrait]);
  const along = (u: number) => {
    const a = PATH_PTS[2], b = PATH_PTS[4];
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)] as [number, number];
  };
  return (
    <SketchShot
      page={page}
      camera={camera}
      draw={(ctx, t, { boil }) => {
        // 骑车的人沿小路往远处去
        const [x, y] = along(0.15 + t * 0.12), S = FIG_H * depthS(y) * 1.05, ph = t * 7;
        const place = { x, y: y + 6, S, yaw: Math.PI / 2 - 0.35 };
        groundShadow(ctx, x, y + 6, S * 1.6, 0.28, PALETTES.park.shadow);
        drawPrims(ctx, [...bike(place, ph * 1.2, hex("#c9573f"), { seed: 3 }), ...figure(LOOKS.cyclist, cycle(ph), place, { seed: 11, boil })]);
        // 散步的人
        const wx = 2700 - t * 40, wy = 1560, wS = FIG_H * depthS(wy);
        groundShadow(ctx, wx, wy, wS, 0.28, PALETTES.park.shadow);
        drawPrims(ctx, figure(LOOKS.lilac, walk(t * 6), { x: wx, y: wy, S: wS, yaw: -Math.PI / 2 }, { seed: 21, boil }));
        // 趴在草地上、刚接住草帽的人（开场的近景）
        const pS = FIG_H * depthS(1790) * 1.2;
        groundShadow(ctx, 2560, 1790, pS, 0.3, PALETTES.park.shadow, 1);
        const pr = figure(LOOKS.curly, prone(0.3 + 0.1 * Math.sin(t * 2)), { x: 2560, y: 1790, S: pS, yaw: Math.PI / 2 }, { seed: 70, boil });
        drawPrims(ctx, pr);
        const hd = pr.hand!.R;
        drawPrims(ctx, hat([hd[0] + 30, hd[1] - 10], pS * 0.14, [0.35, 0.2, 0.15], { seed: 9 + boil * 7 }));
        // 左下角留白里的手写片名
        const w = handwrite(ctx, "城市漫步手记", 210, 1960, 150, eo(seg(t, 3.6, 4.9)), { weight: 500, rot: -0.02, seed: 4 });
        drawPen(ctx, penStroke([[200, 1995], [210 + w * 0.5, 1985], [230 + w, 1992]], { w: 3.2, wob: 1.2, seed: 6 }), eo(seg(t, 4.9, 5.2)), INK, 0.85);
        handwrite(ctx, "每个周日，画下一页。", 220, 2075, 64, eo(seg(t, 5.0, 5.7)), { weight: 300, seed: 9 });
      }}
    />
  );
}
