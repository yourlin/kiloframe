// D3 讲解类示范：略俯一镜到底——漩涡把方糖往排水口卷，杯子的橡皮管胳膊绕过水槽一路伸过去把它捞回来；最后 iris 收拢在方糖上，被一只手套拉上
import React from "react";
import {
  RubberHoseShot, Stage, SetDef, wash, tiles, faucetProp, cupChar, boxChar, glove, ribbon, spline, ell, rect,
  BG, P, seg, eio, ei, eo, lerp, iris, irisFull, TAU, Pt,
} from "../../kit/rubber-hose";

const BASIN = { x: 800, y: 1840, rx: 440, ry: 300 };
const sinkSet: SetDef = {
  x0: -200, y0: 1060, x1: 1640, y1: 2400, seed: 38,
  paint: (T, raw) => {
    tiles(T, raw, -210, 1060, 1860, 450, { seed: 37 });
    wash(T, rect(-210, 1500, 1860, 910), BG.counter, { seed: 38, edge: 0.06 });
    raw((g) => { for (let y = 1530; y < 2400; y += 70) { g.strokeStyle = "rgba(40,38,34,.12)"; g.lineWidth = 2; g.beginPath(); g.moveTo(-200, y); g.lineTo(1640, y); g.stroke(); } });
    wash(T, ell(BASIN.x, BASIN.y, BASIN.rx + 34, BASIN.ry + 30, 90), "#8E8B83", { seed: 39 });
    wash(T, ell(BASIN.x, BASIN.y + 10, BASIN.rx, BASIN.ry, 90), BG.trim, { seed: 40, edge: 0.3 });
  },
};
const SETS = { sink: sinkSet };
const DRAIN: Pt = [BASIN.x + 40, BASIN.y + 60];
const MUG = { x: -60, y: 1720 };
const ARM = spline([[MUG.x + 96, MUG.y - 156], [MUG.x + 230, MUG.y - 300], [420, 1500], [640, 1530], [980, 1600], [1180, 1760], [1100, 1960], [DRAIN[0] + 30, DRAIN[1] - 10]], false, 10);

const draw = (s: Stage) => {
  const { t, tq, T } = s;
  s.camera("sink", { x: 720, y: 1690, z: 1.0 });
  // 水面 + 漩涡：白色粗线螺旋往排水口收
  const W = (BASIN.rx - 20), H = (BASIN.ry - 20);
  T.shape(ell(BASIN.x, BASIN.y + 14, W, H, 90), { fill: "#9C9991", lw: T.lw * 0.6, boil: 0.3 });
  for (let k = 0; k < 5; k++) {
    const pts: Pt[] = [];
    for (let i = 0; i <= 30; i++) { const v = i / 30, a = -tq * 2.4 + (k / 5) * TAU + v * 5.2, r = lerp(0.92, 0.12, v); pts.push([lerp(BASIN.x, DRAIN[0], v) + Math.cos(a) * W * r, lerp(BASIN.y + 14, DRAIN[1], v) + Math.sin(a) * H * r]); }
    T.line(pts, 7, { line: P.white, boil: 0.5 });
  }
  T.shape(ell(DRAIN[0], DRAIN[1], 46, 26, 40), { fill: P.ink, lw: T.lw * 0.8 });
  faucetProp(T, 860, 1520, 1.1, s.b, { drip: (tq * 40) % 40, ly: 0.6, lx: 0.2, mouth: "o" });
  // 胳膊伸出去（0.6→2.4 秒），抓住（2.4），拉回（3.0→4.2）
  const reach = eio(seg(tq, 0.6, 2.4)) * (1 - eio(seg(tq, 3.0, 4.2)) * 0.62);
  const n = Math.max(2, Math.round(reach * (ARM.length - 1)));
  const path = ARM.slice(0, n + 1), hand = path[path.length - 1], grabbed = tq >= 2.4;
  // 方糖：被漩涡带着绕排水口打转，抓住后跟着手走
  const swirl = -tq * 2.4, rr0 = lerp(170, 60, seg(tq, 0, 2.4));
  const cubeP: Pt = grabbed ? [hand[0] - 10, hand[1] + 70] : [DRAIN[0] + Math.cos(swirl) * rr0, DRAIN[1] - 20 + Math.sin(swirl) * rr0 * 0.55];
  boxChar(T, { x: cubeP[0], y: cubeP[1], k: 1.3, turn: grabbed ? 0 : Math.sin(swirl) * 30, eyes: { type: grabbed ? "open" : "wide", ly: -0.6, lx: -0.4 }, mouth: { type: grabbed ? "o" : "wavy" }, sweat: grabbed ? undefined : [[-50, -100, 6], [52, -110, 5]], armL: { x: -48, y: -130, hand: "open" }, armR: { x: 50, y: -136, hand: "open" } });
  cupChar(T, { x: MUG.x, y: MUG.y, t: tq, turn: 25, eyes: { lx: 1, ly: 0.4 }, brows: grabbed ? undefined : "up", mouth: { type: grabbed ? "grin" : "o", open: 0.7 }, steam: grabbed ? "lazy" : "up", sy: 1 + s.b * 0.03 });
  if (path.length > 2) {
    T.shape(ribbon(path, 13, 13), { fill: P.ink, lw: T.lw * 0.8 });
    const q = path[path.length - 3];
    glove(T, hand[0], hand[1], Math.atan2(hand[1] - q[1], hand[0] - q[0]), grabbed ? "grab" : "open", 1.05);
  }
  // iris：收拢在方糖上
  s.screen();
  const [ix, iy] = s.toScreen(cubeP[0], cubeP[1] - 70);
  if (t > 4.4) {
    const full = irisFull(s.VW, s.VH);
    const r = t < 5.3 ? lerp(full, 150, eio(seg(t, 4.4, 5.3))) : 150 * (1 - ei(seg(t, 5.55, 5.9)));
    iris(T, ix, iy, r, s.VW, s.VH);
    if (t > 5.2 && t < 5.92) { const k = eo(seg(t, 5.2, 5.5)); const a = -0.75, hx = ix + Math.cos(a) * (r - 30 + k * 34), hy = iy + Math.sin(a) * (r - 30 + k * 34); T.shape(ribbon([[ix + Math.cos(a) * r * 0.35, iy + Math.sin(a) * r * 0.35], [hx, hy]], 22, 22), { fill: P.ink, lw: T.lw * 0.8 }); glove(T, hx, hy, a, t < 5.5 ? "open" : "grab", 2.3); }
  }
};

const D3: React.FC = () => (
  <RubberHoseShot sets={SETS} draw={draw} seed={3} captionPos="top" captions={[{ text: "当心，排水口！", from: 0.3, to: 2.6 }, { text: "伸长胳膊，一把捞回来", from: 2.7, to: 4.4 }]} />
);
export default D3;
