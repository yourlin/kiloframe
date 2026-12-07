// 示范 D2（讲解）：沿山坡横移的一张连续风景。区块卡、海拔量表、标本标注跟着画面走，右边进来的植物边走边画出来。
import React from "react";
import {
  WatercolorShot, PaintCanvas, useWorld, useFrameInfo, drawWorld, itemScreen, drawSeal, monotone,
  ZoneCard, Gauge, Note, ZONES, PLANT, gumTree, tussock, vaseShrub, needleTree, farTree, roundBush, treeFern, groundFern,
  rnd, type WorldItem,
} from "../../kit/watercolor";

const camXf = monotone([[0, 420], [3.4, 980], [7, 1560]]);

export default function D2() {
  const F = useFrameInfo();
  const world = useWorld(3, () => {
    const items: WorldItem[] = [
      { id: "hero", layer: "main", x: 1080, make: (sc) => gumTree(sc), scale: 1.0, dy: 8, sway: 0.006 },
      { layer: "main", x: 760, make: (sc) => gumTree(sc), scale: 1.0, dy: 2, sway: 0.006 },
      { layer: "main", x: 1500, make: (sc) => gumTree(sc, 1.1), scale: 1.05, dy: 4, sway: 0.006 },
    ];
    for (let x = -900; x < 3400; x += rnd(160, 260)) {
      if (Math.abs(x - 1080) < 130 || Math.abs(x - 760) < 110) continue;
      if (x < 1700) items.push({ layer: "main", x, make: (sc) => (rnd() < 0.5 ? vaseShrub(sc) : gumTree(sc, 0.8)), scale: rnd(0.7, 1), sway: 0.008 });
      else items.push({ layer: "main", x, make: (sc) => (rnd() < 0.5 ? treeFern(sc) : needleTree(sc)), scale: rnd(0.8, 1.1), sway: 0.01 });
      items.push({ layer: "main", x: x + rnd(30, 120), make: (sc) => (x < 1700 ? tussock(sc) : groundFern(sc)), scale: rnd(0.8, 1.2), sway: 0.03 });
    }
    for (let x = -900; x < 3400; x += rnd(140, 220)) items.push({ layer: "mid", x, make: (sc) => (x < 1700 ? gumTree(sc, 0.9) : needleTree(sc)), scale: rnd(0.55, 0.8) });
    for (let x = -1200; x < 3600; x += rnd(120, 260)) items.push({ layer: "far", x, make: (sc) => farTree(sc, x < 1400 ? PLANT.gum : PLANT.ash, x < 1400 ? 1 : 1.6), scale: rnd(0.8, 1.2), dy: rnd(-40, 0) });
    for (let x = -600; x < 3400; x += rnd(700, 1000)) items.push({ layer: "fg", x, make: (sc) => roundBush(sc, PLANT.sage), scale: rnd(0.8, 1.2), sway: 0.02, dy: rnd(0, 40) });
    return {
      seed: 11,
      zones: [
        { name: "scrub", from: -1600, to: 500, pal: ZONES.mulga, farAmp: 55, midAmp: 22, texture: "dry" },
        { name: "slope", from: 500, to: 1900, pal: ZONES.wood, farAmp: 50, midAmp: 26, texture: "grass" },
        { name: "cloud", from: 1900, to: 3800, pal: ZONES.wet, farAmp: 180, midAmp: 50, texture: "leaf" },
      ],
      items,
      clouds: [{ x: 300, y: 140, scale: 1.1 }, { x: 1500, y: 230, scale: 0.9 }, { x: 3000, y: 170, scale: 1.2, col: "#9aa9ae" }],
    };
  });
  const camX = camXf(F.t);
  const [hx, hy] = itemScreen(world, "hero", camX);
  const fork = world.byId.hero.g.fork as [number, number];
  const alt = 520 + (camX - 420) * 0.45;
  return (
    <WatercolorShot>
      <PaintCanvas draw={(c, f) => drawWorld(c, world, {
        t: f.t, camX, haze: Math.min(1, Math.max(0, (camX - 1500) / 600)),
        behind: (cc) => drawSeal(cc, f.Wd * 0.77 - camX * 0.02, 250, 58, 1),
      })} />
      <ZoneCard a={0.2} b={6.8} num="03" total="05" name="东坡疏林" sub="向阳、干燥、稀疏" color="#b3b07a" />
      <Gauge a={0} b={7.2} label="海拔  ALTITUDE" value={alt} text={`≈ ${Math.round(alt / 10) * 10} m`} min={0} max={2000} log={false} ticks={[[500, "500"], [1000, "1k"], [1500, "1.5k"], [2000, "2k"]]} color="#3f7fa8" />
      <Note t0={1.4} t1={6.6} ax={hx + fork[0] * 0.6} ay={hy + fork[1] * 0.6} lx={hx + 110} ly={hy + fork[1] - 120} text="栓皮栎 · 耐旱的厚树皮" />
    </WatercolorShot>
  );
}
