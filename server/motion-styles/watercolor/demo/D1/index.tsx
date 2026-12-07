// 示范 D1（讲解·片头）：空白纸 → 地平线墨笔从左刷到右 → 朱红太阳印盖下 → 标题刷出 → 标题淡去，刷边揭开一片河谷。
import React from "react";
import {
  WatercolorShot, PaintCanvas, useWorld, useFrameInfo, drawWorld, drawSeal, seg, ss,
  TitleBlock, ZONES, PLANT, gumTree, tussock, shrub, farTree, roundBush, rnd, type WorldItem,
} from "../../kit/watercolor";

export default function D1() {
  const F = useFrameInfo();
  const world = useWorld(1, () => {
    const items: WorldItem[] = [];
    for (let x = -200; x < 2400; x += rnd(150, 260)) {
      items.push({ layer: "main", x, make: (sc) => (rnd() < 0.55 ? shrub(sc, PLANT.gum) : gumTree(sc, 0.85)), scale: rnd(0.7, 1.05), sway: 0.008 });
      items.push({ layer: "main", x: x + rnd(40, 120), make: (sc) => tussock(sc, PLANT.sage), scale: rnd(0.8, 1.2), sway: 0.03 });
    }
    for (let x = -400; x < 2600; x += rnd(130, 220)) items.push({ layer: "mid", x, make: (sc) => shrub(sc, PLANT.gum), scale: rnd(0.6, 0.9) });
    for (let x = -800; x < 3000; x += rnd(110, 200)) items.push({ layer: "far", x, make: (sc) => farTree(sc, PLANT.ash), scale: rnd(0.8, 1.2), dy: rnd(-30, 0) });
    for (let x = -400; x < 2600; x += rnd(600, 900)) items.push({ layer: "fg", x, make: (sc) => roundBush(sc, PLANT.sage), scale: rnd(0.9, 1.3), sway: 0.02, dy: rnd(0, 40) });
    return {
      seed: 21,
      zones: [
        { name: "bank", from: -1200, to: 900, pal: ZONES.wood, farAmp: 70, midAmp: 24, texture: "grass" },
        { name: "valley", from: 900, to: 3000, pal: ZONES.wet, farAmp: 160, midAmp: 40, texture: "leaf" },
      ],
      items,
      clouds: [{ x: 600, y: 170, scale: 1 }, { x: 2200, y: 260, scale: 0.8 }],
    };
  });
  const { t } = F;
  const titleA = 1 - ss(seg(t, 3.9, 4.7));
  const camX = 960 + t * 30;
  return (
    <WatercolorShot>
      <PaintCanvas draw={(c, f) => drawWorld(c, world, {
        t: f.t, camX, reveal: seg(t, 4.0, 6.6), horizon: seg(t, 0.3, 2.3), sky: ss(seg(t, 4.0, 6.5)),
        behind: (cc) => drawSeal(cc, f.Wd * 0.77, 250, 58, seg(t, 1.2, 1.8)),
      })} />
      {titleA > 0 ? <TitleBlock t0={1.6} title="一条河的一生" kicker="从 源 头 到 入 海 口" second="水彩自然笔记 · 第一页" opacity={titleA} /> : null}
    </WatercolorShot>
  );
}
