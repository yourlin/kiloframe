// D1 · 线稿里唯一的颜色：公园从两个人身边向外一笔笔画出来，只有草帽是彩色的；角落写上日期和天气，然后颜色从他们身边洇开。
import React, { useMemo } from "react";
import {
  SketchShot, buildPage, arrivalField, camPath, figure, hat, drawPrims, inkProgress, bloomClip, groundShadow, handwrite,
  sit, LOOKS, eo, clamp, seg, ss, PALETTES, Prims,
} from "../../kit/urban-sketch";
import { buildPark, PW, PH, COUPLE, FIG_H, depthS, HORIZON } from "./park";

export default function D1() {
  const page = useMemo(() => buildPage({ id: "demo-park", W: PW, H: PH, windows: [[-0.4, 3.2], [-1, 0.5]], build: (b) => buildPark(b, { startA: -0.35 }) }), []);
  const arrival = useMemo(
    () => arrivalField(PW, PH, [
      { x: 2220, y: 1760, t: 3.1, v: 950, R: 2600, sy: 1.25, mask: (_x, y) => y > HORIZON - 40 },
      { x: 2000, y: 700, t: 3.9, v: 1100, R: 2400, mask: (_x, y) => y <= HORIZON - 40 },
    ], { amp: 200 }),
    [],
  );
  const camera = useMemo(
    () => camPath([
      [0, { cx: 2232, cy: 1640, z: 1.45 }],
      [2.6, { cx: 2226, cy: 1630, z: 1.55 }],
      [5.6, { cx: 2120, cy: 1500, z: 0.98 }],
    ]),
    [],
  );
  const herS = FIG_H * depthS(COUPLE.her.y) * 1.25, himS = FIG_H * depthS(COUPLE.him.y) * 1.25;
  return (
    <SketchShot
      page={page}
      arrival={arrival}
      camera={camera}
      draw={(ctx, t, { boil }) => {
        const col = arrival.colorAt(2220, 1760, t);
        const clip = col < 1 ? bloomClip(2220, 1700, 330 * eo(col), 3) : null;
        const herP = sit({ side: -0.12, headSide: -0.1, hairBlow: 0.15 * Math.sin(t * 1.3) });
        const her: Prims = figure(LOOKS.sundress, herP, { x: COUPLE.her.x, y: COUPLE.her.y, S: herS, yaw: -0.1 }, { seed: 50, boil: col > 0 ? boil : 0 });
        const him: Prims = figure(LOOKS.curly, sit({ side: 0.06, headYaw: -0.25 + 0.2 * ss(seg(t, 2.0, 2.6)) }), { x: COUPLE.him.x, y: COUPLE.him.y, S: himS, yaw: 0.12 }, { seed: 70, boil: col > 0 ? boil : 0 });
        groundShadow(ctx, COUPLE.her.x, COUPLE.her.y, herS * 1.4, 0.32 * col, PALETTES.park.shadow);
        drawPrims(ctx, her, { color: col, ink: inkProgress(her, t, 0, 0.9), clip });
        groundShadow(ctx, COUPLE.him.x, COUPLE.him.y, himS * 1.4, 0.3 * col, PALETTES.park.shadow);
        drawPrims(ctx, him, { color: col, ink: inkProgress(him, t, 0.25, 1.2), clip });
        // 唯一的颜色：她头上的草帽
        const h = her.head!;
        const hc: [number, number] = [h.c[0] - 3, h.c[1] - h.r * 0.62];
        const hp = hat(hc, h.r * 2.05, [0.12, 0, -0.08], { seed: 9 });
        const hatCol = clamp((t - 1.0) / 0.35);
        drawPrims(ctx, hp, { color: hatCol, ink: inkProgress(hp, t, 0.6, 1.0), clip: hatCol < 1 ? bloomClip(hc[0], hc[1], h.r * 2.8 * eo(hatCol), 9) : null });
        // 角落的手写注记
        handwrite(ctx, "周日 下午3:40 · 有风", 2300, 1540, 44, eo(seg(t, 1.3, 2.1)), { weight: 300, rot: -0.03, alpha: 0.9 });
      }}
    />
  );
}
