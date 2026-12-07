// D3 · 手工上色和定版：整版刻好后，水彩一块块晕开（2% 呼吸推镜），最后刻出号召语和刻版署名（6 秒，宣传类的收尾"海报"）
import React, { useCallback, useMemo } from "react";
import {
  PlateCanvas, View, RoundelSpec, Wash, borderInk, B, roundelAt, drawRoundel, drawLeader, roundelLabel,
  routeLeader, finished, applyCam, sheet, plateTitle, printVignette, engraveText, breathe, seg, wide,
} from "../../kit/engraving";
import { buildBee } from "../D1/subjects/bee";
import { buildDetail } from "../D1/subjects/details";

const COLOURS: [string, string][] = [
  ["abdomen", "#d9962a"], ["thorax", "#a8743e"], ["head", "#8a6242"], ["eyes", "#6e4a3c"], ["wings", "#a9c3cf"], ["legs", "#7a5a3c"], ["pollen", "#eaa21a"],
];
const C0 = 0.35, GAP = 0.42, CAPTION = 4.1;

const D3: React.FC = () => {
  const film = useMemo(() => {
    const bee = buildBee({ x: 960, y: 606, s: 1 });
    finished(bee.ink);
    const frame = new B.Ink(); borderInk(frame, [100, 72, 1820, 1008]); finished(frame);
    const f = bee.focus.eye, slot = { x: 300, y: 300, r: 120 };
    const spec: RoundelSpec = { from: f, to: slot, ring: [-9, -8.6], burn: [-9, -8.6], travel: [-8, -7] };   // 早已落位
    const art = buildDetail("eye"); finished(art.ink);
    const wp = routeLeader([f.x, f.y], slot, ["wings", "thorax", "abdomen"].flatMap((k) => bee.regions[k].polys), { sw: 1920, sh: 1080 });
    const wash = new Wash({ scale: 1.5 }), dWash = new Wash({ scale: 0.55 });
    COLOURS.forEach(([name, color], k) => {
      const r = bee.regions[name]; if (!r) return;
      const t0 = C0 + k * GAP, bb = r.bbox;
      const origin = name === "abdomen" ? [bb[0] + (bb[2] - bb[0]) * 0.35, bb[1] + (bb[3] - bb[1]) * 0.3] : null;
      wash.add({ path: r.path, polys: r.polys, color, alpha: name === "wings" ? 0.5 : name === "pollen" ? 0.95 : 0.72, origin, t0, dur: name === "wings" ? 1.6 : 1.25, seed: k + 1, spill: name === "pollen" ? 2.5 : 3.5, lift: name === "wings" ? 0.8 : 0.55 });
      const rr = art.regions[name];
      if (rr) dWash.add({ path: rr.path, polys: rr.polys, color, alpha: name === "head" ? 0.4 : 0.55, t0: t0 + 0.15, dur: 1.3, seed: k + 11, spill: 12, offset: [7, 5] });
    });
    return { bee, frame, spec, art, wp, wash, dWash, f };
  }, []);

  const draw = useCallback((ctx: CanvasRenderingContext2D, v: View) => {
    const { t } = v, cam = breathe({ ...wide(v), cx: 961, cy: 543 }, t, 0, 4.6, 0.02);
    applyCam(ctx, v, cam);
    sheet(ctx, v);
    film.wash.draw(ctx, t);                // 颜色在纸上、墨线下
    film.bee.ink.draw(ctx, t);
    film.frame.draw(ctx, t);
    plateTitle(ctx, v, t, "THE HONEYBEE.", "Apis mellifera", -5);
    engraveText(ctx, "PL. VII.", 1804, 116, { size: 22, weight: 600, track: 0.12, align: "right" });
    engraveText(ctx, "NATURAL HISTORY GALLERY · INSECTS OF THE GARDEN", 116, 112, { size: 13, weight: 500, track: 0.22, align: "left" });
    const r = roundelAt(film.spec, t)!;
    drawLeader(ctx, [film.f.x, film.f.y], r, { wp: film.wp, num: "1" });
    drawRoundel(ctx, v, r, (c) => { film.dWash.draw(c, t); film.art.ink.draw(c, t); });
    roundelLabel(ctx, 300, 420, t, { name: "FIG. 1  ·  COMPOUND EYE", latin: "oculus compositus", note: "Some six thousand facets, each one a lens.", at: -5 });
    // 原大：空槽位里放一只真实大小的标本（版宽约 20 cm，蜜蜂 13 mm ≈ 主图的 0.19）
    ctx.save(); ctx.translate(300, 694); ctx.scale(0.19, 0.19); ctx.translate(-960, -606);
    film.wash.draw(ctx, t); film.bee.ink.draw(ctx, t, { wScale: 2.1 }); ctx.restore();
    engraveText(ctx, "NATURAL SIZE", 300, 810, { size: 15, weight: 600, track: 0.2 });
    // 号召语和刻版署名：最后才刻上
    engraveText(ctx, "See the living hive in Gallery 4", 960, 988, { size: 22, italic: true, weight: 500, p: seg(t, CAPTION, CAPTION + 0.75) });
    engraveText(ctx, "Studio del.", 104, 1026, { size: 13, italic: true, align: "left", p: seg(t, CAPTION + 0.95, CAPTION + 1.35) });
    engraveText(ctx, "Atelier sculp.", 1816, 1026, { size: 13, italic: true, align: "right", p: seg(t, CAPTION + 1.15, CAPTION + 1.55) });
    printVignette(ctx, v);
  }, [film]);

  return <PlateCanvas draw={draw} />;
};
export default D3;
