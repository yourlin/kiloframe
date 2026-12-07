// D1 片名卡卷帘 → 厨房全景（定机位，群演随拍呼吸，杯子醒来尝一口）→ 硬切面部特写："苦！"
import React from "react";
import {
  RubberHoseShot, Stage, kitchenSet, kitchenCast, KITCHEN_POS, cupChar, titleCard,
  seg, eio, hop, pulse, CupOpts,
} from "../../kit/rubber-hose";

const SETS = { kitchen: kitchenSet };
const CY = 706;
const ARMS = { armL: { x: -128, y: -34, hand: "open" as const, bend: 14 }, armR: { x: 128, y: -34, hand: "open" as const, bend: -14 } };

const draw = (s: Stage) => {
  const { t, tq, T } = s;
  const CUT = 4.6;
  if (t < CUT) {
    s.camera("kitchen", { x: 720, y: 515, z: 1.3 });
    kitchenCast(T, tq, s.b, s.beats, { look: 0.4 });
    const p: CupOpts = { x: KITCHEN_POS.cup, y: CY + 6, t: tq, ...ARMS, eyes: { type: "shut" }, mouth: { type: "flat" }, steam: "lazy", sy: 1 + s.b * 0.03 };
    const WAKE = 3.9;
    if (tq < WAKE) { const k = Math.sin(tq * Math.PI * 1.2); p.sy = 1 + k * 0.03; p.sx = 1 - k * 0.02; p.mouth = { type: "o", open: 0.5 + k * 0.3 }; }
    else if (tq < WAKE + 0.34) {
      const u = seg(tq, WAKE, WAKE + 0.34);
      p.y += hop(u, 44); p.sy = 1.18 - u * 0.18; p.sx = 0.9 + u * 0.1;
      Object.assign(p, { eyes: { type: "wide" }, brows: "up", steam: "up", mouth: { type: "o", open: 1 }, armL: { x: -170, y: -250, hand: "open" }, armR: { x: 170, y: -250, hand: "open" } });
    } else Object.assign(p, { eyes: { lid: 0.2, lx: -0.2, ly: 0.4 }, mouth: { type: "o", open: 0.7 }, armR: { x: 40, y: -116, hand: "point", rot: Math.PI, front: true, bend: -40 } });
    cupChar(T, p);
    s.screen();
    titleCard(T, { VW: s.VW, VH: s.VH, t, beats: s.beats, breath: s.b, title: ["咖啡杯", "大追击"], sub: "橡 皮 管 卡 通", roll: eio(seg(t, 3.0, 3.8)) });
  } else {
    // 硬切近景：反应就是笑点
    s.camera("kitchen", { x: KITCHEN_POS.cup, y: 560, z: 2.4 });
    kitchenCast(T, tq, s.b, s.beats);
    const tc = tq - CUT;
    let sh = 0, sq = 0;
    for (const w of [0.1, 0.52, 0.94]) { sh += pulse(tc, w, 5) * 7; sq += pulse(tc, w, 7); }
    cupChar(T, { x: KITCHEN_POS.cup, y: CY + 6, t: tq, shake: sh, sy: 1 - sq * 0.08, sx: 1 + sq * 0.05, eyes: { type: "squeeze" }, brows: "angry", mouth: { type: tc > 0.94 ? "bleh" : "pucker", w: 66 }, steam: "bitter", armL: { x: -150, y: -260, hand: "open", bend: 20 }, armR: { x: 150, y: -260, hand: "open", bend: -20 } });
  }
};

const D1: React.FC = () => <RubberHoseShot sets={SETS} draw={draw} seed={1} />;
export default D1;
