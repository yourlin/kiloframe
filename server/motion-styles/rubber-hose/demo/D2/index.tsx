// D2 跟跑横移：方糖在前面逃、杯子在后面追，机位缓起缓停地跟着跑，速度线；→ 硬切橱柜中景：方糖抬头看一级级盘子台阶
import React from "react";
import {
  RubberHoseShot, Stage, SetDef, kitchenSet, kitchenCast, cupChar, boxChar, plateProp, speedLines, runPose, wash,
  rect, rr, BG, seg, eio, tw, P,
} from "../../kit/rubber-hose";

const cupboardSet: SetDef = {
  x0: 0, y0: -200, x1: 1440, y1: 1500, seed: 31,
  paint: (T, raw) => {
    wash(T, rect(-10, -210, 1460, 1720), BG.wall, { line: false, seed: 31, edge: 0 });
    raw((g) => { for (let x = 0; x < 1440; x += 64) { g.fillStyle = "rgba(255,253,245,.07)"; g.fillRect(x, -200, 22, 1700); } });
    wash(T, rr(90, -160, 1260, 1330, 16), BG.trim, { seed: 32 });
    wash(T, rr(140, -110, 1160, 1220, 10), "#55534E", { seed: 33, edge: 0.25 });
    raw((g) => { for (let y = -110; y < 1110; y += 60) { g.strokeStyle = "rgba(20,18,16,.25)"; g.lineWidth = 2; g.beginPath(); g.moveTo(140, y); g.lineTo(1300, y + 4); g.stroke(); } });
    for (const y of [380, 1100]) wash(T, rect(140, y, 1160, 24), "#8E8B83", { seed: y });
    for (const [x, y] of PLATES) wash(T, rr(x - 22, y + 4, 44, 16, 4), BG.edge, { seed: x });
    wash(T, [[90, -150], [10, -110], [10, 1130], [90, 1170]], "#6E6B64", { seed: 35 });
    wash(T, [[1350, -150], [1430, -110], [1430, 1130], [1350, 1170]], "#6E6B64", { seed: 36 });
    wash(T, rect(-10, 1180, 1460, 330), BG.tile, { line: false, seed: 37, edge: 0.06 });
  },
};
const PLATES = Array.from({ length: 6 }, (_, i) => [330 + i * 105, 1030 - i * 115] as [number, number]);
const SETS = { kitchen: kitchenSet, cupboard: cupboardSet };
const CY = 706;

const draw = (s: Stage) => {
  const { t, tq, T } = s;
  const CUT = 4.2;
  if (t < CUT) {
    const camX = tw(t, 0.2, 4.0, 760, 1960);
    s.camera("kitchen", { x: camX, y: 540, z: 1.45 });
    kitchenCast(T, tq, s.b, s.beats, { look: 0.9, skipJar: true });
    const cx = tw(tq, 0.2, 4.0, 980, 2240), r = runPose(tq * 7, 18);
    speedLines(T, cx - 60, CY - 60, 3, 60, 18);
    boxChar(T, { x: cx, y: CY + 4 + r.bob, k: 1.25, turn: 30, lean: -0.15, legL: { ...r.legL, x: r.legL.x * 0.45, y: r.legL.y * 0.45 }, legR: { ...r.legR, x: r.legR.x * 0.45, y: r.legR.y * 0.45 }, eyes: { type: "wide", lx: -1 }, mouth: { type: "wavy" }, armL: { x: -50, y: -80, hand: "open" }, armR: { x: 52, y: -96, hand: "open" }, sweat: [[-48, -110, 6]] });
    const mx = cx - 330, m = runPose(tq * 7 + 0.5, 40);
    speedLines(T, mx - 120, CY - 220, 3, 110, 30);
    cupChar(T, { x: mx, y: CY + 6 + m.bob * 0.4, t: tq, turn: 40, lean: -0.24, legL: m.legL, legR: m.legR, eyes: { lx: 1, lid: 0.2 }, brows: "angry", mouth: { type: "grin" }, steam: "blown", armL: { x: -170, y: -90, hand: "fist" }, armR: { x: -60, y: -40, hand: "fist" } });
  } else {
    s.camera("cupboard", { x: 520, y: 840, z: 1.55 }, { fill: "#55534E" });
    const tc = tq - CUT;
    PLATES.forEach(([x, y], i) => plateProp(T, x, y, 1, { rot: Math.sin(s.beats * Math.PI * 2 + i) * 0.015 }));
    const look = seg(tc, 0.3, 0.6);
    boxChar(T, { x: 420, y: 1100, k: 1.6, turn: 10, sy: 1 + s.b * 0.03, eyes: { type: "open", lx: 0.5 * look, ly: -1 * look }, mouth: { type: "o", open: 0.8 }, armL: { x: -70, y: -150, hand: "open" }, armR: { x: 74, y: -160, hand: "open" } });
    cupChar(T, { x: 150, y: 1100, k: 0.9, t: tq, turn: 20, eyes: { lx: 0.6, ly: -0.8 }, brows: "up", mouth: { type: "o", open: 0.6 }, steam: "up", armL: { x: -128, y: -34, hand: "open", bend: 14 }, armR: { x: 60, y: -330 - eio(seg(tc, 0.6, 1.2)) * 40, hand: "point", bend: -30, front: true } });
  }
};

const D2: React.FC = () => (
  <RubberHoseShot sets={SETS} draw={draw} seed={2} captions={[{ text: "开跑啦！", from: 0.4, to: 2.0 }]} />
);
export default D2;
