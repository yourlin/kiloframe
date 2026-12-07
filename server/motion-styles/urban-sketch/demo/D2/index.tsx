// D2 · 先线后色（讲解）：风把草帽卷上天，镜头跟着升起来；天际线按笔顺一栋栋画出来，画完线的楼才上色，最后天空洇开。页边写着两步注记。
import React, { useMemo } from "react";
import {
  SketchShot, buildPage, arrivalField, buildingSources, insideBuilding, camPath, curve, crownDepth, hat, drawPrims, windCurl, leafTrail, paperHalo,
  handwrite, penStroke, drawPen, eo, seg, Pt, INK,
} from "../../kit/urban-sketch";
import { buildPark, PW, PH, BASE } from "../D1/park";

const hatPath = curve([[0, [1180, 1560]], [1.2, [1450, 1250]], [2.4, [1700, 880]], [3.6, [1900, 560]], [5, [2120, 380]], [6.2, [2230, 330]]]);

export default function D2() {
  const page = useMemo(() => buildPage({ id: "demo-skyline", W: PW, H: PH, windows: [[-10, 1], [0, 4]], build: (b) => buildPark(b, { startA: -9, skylineT0: 0.5 }) }), []);
  const arrival = useMemo(() => {
    const inAny = (x: number, y: number) => page.buildings.some((bd) => insideBuilding(bd, x, y, 6));
    const inCrown = (x: number, y: number) => page.trees.some((tr) => crownDepth(tr.crown, x, y) > 0.02);
    return arrivalField(PW, PH, [
      { x: 1900, y: 1700, t: -10, v: 1e5, mask: (x, y) => y > BASE - 10 || inCrown(x, y) },
      ...buildingSources(page.buildings, { delay: 0.5 }).map((s) => ({ ...s, mask: (x: number, y: number) => s.mask!(x, y) && !inCrown(x, y) })),
      { x: 1990, y: 260, t: 3.0, v: 1100, R: 2200, mask: (x, y) => y < BASE && !inAny(x, y) && !inCrown(x, y) },
    ], { amp: 220, cell: 3 });
  }, [page]);
  // 升镜头：从草地上的帽子升到天际线（三次缓动），最后缓缓推近一点
  const camera = useMemo(() => camPath([[0, { cx: 1480, cy: 1360, z: 1.2 }], [2.4, { cx: 1900, cy: 700, z: 0.85 }], [6, { cx: 2150, cy: 560, z: 0.95 }]]), []);
  return (
    <SketchShot
      page={page}
      arrival={arrival}
      camera={camera}
      draw={(ctx, t, { boil }) => {
        // 风：每 0.4 秒在帽子身后生一道风线（左右交替）
        for (let k = -2; k < 16; k++) {
          const tk = k * 0.4, age = t - tk;
          if (age < 0 || age > 1.3) continue;
          const base = hatPath(tk - 0.15), nx = hatPath(tk - 0.05);
          const dir: Pt = [nx[0] - base[0], nx[1] - base[1]], side = k % 2 ? 1 : -1, l = Math.hypot(dir[0], dir[1]) || 1;
          windCurl(ctx, [base[0] - (dir[0] / l) * 70 - (dir[1] / l) * side * 70, base[1] - (dir[1] / l) * 70 + (dir[0] / l) * side * 70], dir, age, { side, seed: k + 20 });
        }
        leafTrail(ctx, t, hatPath, { n: 10, boil });
        const c = hatPath(t);
        paperHalo(ctx, c, 76, boil);
        drawPrims(ctx, hat(c, 72, [0.5 + t * 1.3, t * 2.1, 0.5 * Math.sin(t * 2)], { seed: 9 + boil * 7 }), {});
        // 页边注记：两步
        const w1 = handwrite(ctx, "① 先画线", 2440, 300, 64, eo(seg(t, 1.9, 2.6)), { weight: 400, rot: -0.04 });
        drawPen(ctx, penStroke([[2430, 322], [2440 + w1 * 0.5, 314], [2450 + w1, 318]], { w: 2.4, wob: 1, seed: 5 }), eo(seg(t, 2.6, 2.9)), INK, 0.85);
        handwrite(ctx, "② 再上色", 2440, 410, 64, eo(seg(t, 3.4, 4.1)), { weight: 400, rot: -0.04, seed: 8 });
      }}
    />
  );
}
