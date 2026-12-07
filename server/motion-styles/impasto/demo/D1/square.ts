// 示范用的画板：雨中广场（单点透视，场景 2112×1188，地平线 y=540）。
// 一个机位三种状态：灰色（开场）、伞变彩色（中段）、全彩 + 太阳（终曲）。
import { Ref, Strokes, buildPlate, Plate, P, E, lin, rad, hash, persPt as pq, persQuad as sq, reflectionStack, Pt } from "../../kit/impasto";

export const WW = 2112;
export const WH = 1188;
export const HZ = 540;
/** 地面 y → 人物缩放（1 = 260 单位高） */
export const figScale = (y: number) => Math.max(0.05, (y - HZ) / (1100 - HZ));
/** 最近的拱门（drawSquare 里算出） */
export const ARCH = { x: 1930, y: 872, w: 200, top: 600 };

export function drawSquare(R: Ref) {
  // 天空
  R.fill(P([[0, 0], [WW, 0], [WW, HZ + 40], [0, HZ + 40]]), lin(0, 0, 0, HZ, [[0, "#34507e"], [0.35, "#6f7fa6"], [0.62, "#d99a78"], [0.85, "#f4c47c"], [1, "#f7dca0"]]), { dir: -6, fallback: -6, group: "sky", maxR: 44, jit: 0.07, detail: 2.4, aj: 0.3 });
  const cloud = (x: number, y: number, w: number, h: number, col: string, und: string) => {
    R.fill((c2) => { c2.ellipse(x, y, w, h, 0, 0, 7); c2.ellipse(x - w * 0.55, y + h * 0.25, w * 0.6, h * 0.7, 0, 0, 7); c2.ellipse(x + w * 0.6, y + h * 0.3, w * 0.55, h * 0.6, 0, 0, 7); }, lin(0, y - h, 0, y + h, [[0, col], [0.7, col], [1, und]]), { dir: -4, fallback: -4, group: "sky", maxR: 30, detail: 1.6, aj: 0.3 });
  };
  cloud(420, 120, 260, 55, "#6c6a8e", "#d98a7a"); cloud(1500, 90, 330, 60, "#5f6390", "#cf8c7c"); cloud(1020, 250, 220, 34, "#9a86a0", "#f0b080"); cloud(1900, 300, 200, 30, "#a48ca0", "#f2b884");
  // 湿石板地面：近处笔触大，远处小
  const gcol = lin(0, HZ, 0, WH, [[0, "#d6ab8c"], [0.1, "#a58a90"], [0.3, "#6a6076"], [0.65, "#453e50"], [1, "#2f2b38"]]);
  ([[HZ - 20, 575, 4], [575, 630, 7], [630, 720, 11], [720, 860, 17], [860, WH, 26]] as [number, number, number][]).forEach(([y0, y1, r]) => R.fill(P([[0, y0], [WW, y0], [WW, y1], [0, y1]]), gcol, { dir: 0, fallback: 0, group: "ground", maxR: r, aj: 0.3, jit: 0.09 }));
  { const c0 = R.ctx; c0.save(); c0.filter = "blur(38px)"; c0.globalCompositeOperation = "source-atop"; c0.beginPath(); P([[1100, HZ - 10], [1220, HZ - 10], [1560, WH + 60], [640, WH + 60]])(c0); c0.fillStyle = lin(0, HZ, 0, WH, [[0, "rgba(252,214,156,.95)"], [0.3, "rgba(232,168,136,.5)"], [1, "rgba(120,120,170,.1)"]])(c0); c0.fill(); c0.restore(); }
  // 远街和钟楼
  R.fill(P([[870, 437], [1085, 505], [1085, 548], [870, 574]]), lin(870, 0, 1085, 0, [[0, "#9a8aa0"], [1, "#a7a3bb"]]), { dir: 90, maxR: 6, group: "farL" });
  R.fill(P([[1330, 400], [1215, 490], [1215, 550], [1330, 562]]), lin(1215, 0, 1330, 0, [[0, "#a9a2b8"], [1, "#a39096"]]), { dir: 90, maxR: 6, group: "farR" });
  R.fill(P([[1085, 470], [1110, 452], [1135, 470], [1135, 548], [1085, 548]]), "#8f8fb0", { dir: 90, maxR: 4, group: "farC" });
  R.fill(P([[1135, 480], [1215, 466], [1215, 550], [1135, 548]]), "#9c98b4", { dir: 90, maxR: 4, group: "farC" });
  R.fill(P([[1150, 470], [1150, 330], [1165, 312], [1180, 330], [1180, 470]]), "#8184a8", { dir: 90, maxR: 4, group: "bel" });
  R.fill(P([[1144, 334], [1165, 262], [1186, 334]]), "#6c6f98", { dir: 90, maxR: 3, group: "bel" });
  R.fill(E(1165, 372, 7, 9), "#f4d49a", { maxR: 2, group: "belw" });
  ([[900, 470], [950, 485], [1000, 498], [1040, 508], [1250, 480], [1285, 460], [1230, 505]] as Pt[]).forEach(([x, y], i) => R.fill(P([[x, y], [x + 9, y], [x + 9, y + 12], [x, y + 12]]), i % 3 ? "#f2c878" : "#6a6488", { dir: 90, maxR: 2, group: "farw" + i }));
  // 左边的楼
  const L1: Pt[] = [[0, 30], [520, 272], [520, 679], [0, 865]];
  const L2: Pt[] = [[520, 318], [870, 437], [870, 574], [520, 679]];
  R.fill(P(L1), lin(0, 0, 0, 860, [[0, "#dca064"], [0.55, "#c08452"], [1, "#8e6048"]]), { dir: 90, fallback: 90, group: "L1", maxR: 34, detail: 1.6 });
  R.fill(P([[520, 272], [870, 400], [870, 437], [520, 318]]), "#b07a6c", { dir: 90, group: "L2" });
  R.fill(P(L2), lin(520, 0, 870, 0, [[0, "#c98d7e"], [1, "#a98690"]]), { dir: 90, fallback: 90, group: "L2", maxR: 20 });
  R.fill(P([[0, 0], [520, 250], [520, 272], [0, 30]]), "#433e55", { dir: 25, group: "roof" });
  R.fill(P([[0, 0], [300, 0], [520, 250]]), "#3a3650", { dir: 20, group: "roof" });
  R.fill(P([[520, 300], [870, 425], [870, 437], [520, 318]]), "#5a4a5a", { dir: 20, group: "L2" });
  const cols1 = [0.06, 0.27, 0.46, 0.63, 0.79];
  const rows1 = [0.07, 0.27, 0.47];
  cols1.forEach((u, i) => rows1.forEach((v, j) => {
    const lit = hash(i * 7 + j * 3) > 0.45;
    const w = sq(L1, u, v, u + 0.1, v + 0.13);
    R.fill(P(w), lit ? lin(0, w[0][1], 0, w[3][1], [[0, "#f9dc8e"], [1, "#e8953e"]]) : "#3b3448", { dir: 90, maxR: 9 });
    R.fill(P(sq(L1, u - 0.035, v, u - 0.005, v + 0.13)), "#3f7a6c", { dir: 90, maxR: 6 });
    R.fill(P(sq(L1, u + 0.105, v, u + 0.135, v + 0.13)), "#3f7a6c", { dir: 90, maxR: 6 });
    R.fill(P(sq(L1, u - 0.02, v + 0.135, u + 0.12, v + 0.155)), "#e8d6b0", { dir: 0, maxR: 5 });
  }));
  R.fill(P(sq(L1, 0.02, 0.7, 0.98, 0.76)), "#b8342a", { dir: 90, maxR: 14, group: "awn" });
  for (let k = 0; k < 8; k++) R.fill(P(sq(L1, 0.04 + k * 0.12, 0.7, 0.1 + k * 0.12, 0.76)), "#efe0c8", { dir: 90, maxR: 8, group: "awn" });
  R.fill(P(sq(L1, 0.05, 0.775, 0.9, 0.97)), lin(0, 700, 0, 860, [[0, "#ffd27a"], [1, "#e08a3c"]]), { dir: 90, maxR: 16 });
  cols1.forEach((u) => R.fill(P(sq(L1, u + 0.1, 0.775, u + 0.12, 0.97)), "#4a3a36", { dir: 90, maxR: 4 }));
  [0.1, 0.35, 0.6, 0.82].forEach((u, i) => [0.1, 0.38, 0.66].forEach((v, j) => R.fill(P(sq(L2, u, v, u + 0.1, v + 0.16)), hash(i + j * 5 + 2) > 0.5 ? "#f3c26a" : "#3e3650", { dir: 90, maxR: 5 })));
  // 右边带拱廊的楼
  const Rq: Pt[] = [[WW, -60], [1330, 400], [1330, 562], [WW, 905]];
  R.fill(P(Rq), lin(0, 0, 0, 900, [[0, "#ecc09a"], [0.5, "#d4a489"], [1, "#9c7a80"]]), { dir: 90, fallback: 90, group: "R", maxR: 34, detail: 1.7 });
  R.fill(P([[WW, -60], [1330, 400], [1330, 380], [WW, -120]]), "#4a4258", { dir: 20, group: "roof" });
  [0.08, 0.3, 0.5, 0.68].forEach((u, i) => [0.1, 0.3].forEach((v, j) => {
    R.fill(P(sq(Rq, u, v, u + 0.09, v + 0.12)), hash(i * 3 + j) > 0.4 ? lin(0, 0, 0, 900, [[0, "#f7d488"], [1, "#e89a48"]]) : "#3c3448", { dir: 90, maxR: 9 });
    R.fill(P(sq(Rq, u - 0.02, v + 0.125, u + 0.11, v + 0.145)), "#efe2c6", { dir: 0, maxR: 5 });
  }));
  ([[0.03, 0.26], [0.33, 0.52], [0.58, 0.73], [0.78, 0.9]] as Pt[]).forEach(([u0, u1], i) => {
    const vs = 0.5;
    const a = pq(Rq, u0, vs);
    const b = pq(Rq, u1, vs);
    const bb = pq(Rq, u1, 1);
    const ab = pq(Rq, u0, 1);
    const w = Math.abs(a[0] - b[0]);
    const rise = w * 0.5;
    const path = (cc: CanvasRenderingContext2D) => { cc.moveTo(ab[0], ab[1]); cc.lineTo(a[0], a[1]); cc.bezierCurveTo(a[0], a[1] - rise * 1.1, b[0], b[1] - rise * 1.1, b[0], b[1]); cc.lineTo(bb[0], bb[1]); };
    R.fill((cc) => { path(cc); cc.closePath(); }, i === 0 ? rad((a[0] + b[0]) / 2, a[1] + 40, 10, w * 0.8, [[0, "#b0703e"], [0.35, "#6a4034"], [1, "#2a2030"]]) : lin(0, a[1] - rise, 0, bb[1], [[0, "#2c2432"], [0.6, "#4a3436"], [1, "#6a4a3a"]]), { dir: 90, group: "arch" + i, maxR: i ? 10 : 20 });
    R.line(path, "#f0cfa8", Math.max(4, w * 0.06), { dir: "edge", group: "av" + i, maxR: 6 });
    if (i === 0) { ARCH.x = (a[0] + b[0]) / 2 + w * 0.06; ARCH.y = (ab[1] + bb[1]) / 2 - 8; ARCH.w = w; ARCH.top = a[1] - rise * 0.8; }
  });
  R.fill(E(ARCH.x - ARCH.w * 0.32, ARCH.top + 120, 12, 17), "#ffe6a8", { maxR: 4, group: "lampA" });
  R.tint(E(ARCH.x - ARCH.w * 0.32, ARCH.top + 120, 140, 140), rad(ARCH.x - ARCH.w * 0.32, ARCH.top + 120, 5, 140, [[0, "rgba(255,200,120,.6)"], [1, "rgba(255,200,120,0)"]]));
  // 路灯
  const lamp = (x: number, y: number, h: number, s: number) => {
    R.fill(P([[x - 5 * s, y], [x + 5 * s, y], [x + 3 * s, y - h], [x - 3 * s, y - h]]), "#262230", { dir: 90, maxR: 4, group: "post" + x });
    R.fill(P([[x - 16 * s, y - h - 44 * s], [x + 16 * s, y - h - 44 * s], [x + 11 * s, y - h], [x - 11 * s, y - h]]), "#ffe09a", { dir: 90, maxR: 4, group: "lamp" + x });
    R.fill(P([[x - 20 * s, y - h - 44 * s], [x + 20 * s, y - h - 44 * s], [x, y - h - 60 * s]]), "#262230", { dir: 0, maxR: 3, group: "post" + x });
    R.tint(E(x, y - h - 22 * s, 120 * s, 120 * s), rad(x, y - h - 22 * s, 10, 120 * s, [[0, "rgba(255,214,140,.55)"], [1, "rgba(255,214,140,0)"]]));
  };
  lamp(790, 760, 250, 1); lamp(1455, 720, 190, 0.8);
}

const revAt = (x: number, y: number) => Math.hypot(x - ARCH.x, (y - ARCH.y) * 1.6) / 1500;

/** 湿石板上的倒影：每个光源下一串横向刀块 */
function reflections(st: Strokes) {
  const sc = (y: number) => figScale(y) * 0.6 + 0.5;
  const s = (x: number, y: number, len: number, w: number, col: [number, number, number], k = 1, a = 0.85) => reflectionStack(st, x, y, len, w, col, { k, alpha: a, scale: sc, rev: revAt });
  s(790, 770, 260, 30, [1, 0.86, 0.55]); s(1455, 726, 200, 24, [1, 0.86, 0.55]);
  s(230, 880, 280, 200, [0.98, 0.74, 0.4], 0.95); s(120, 870, 120, 110, [0.72, 0.22, 0.18], 1, 0.7);
  ([[60, 760], [175, 735], [300, 712], [405, 694]] as Pt[]).forEach(([x, y]) => s(x, y + 130, 120, 40, [0.95, 0.75, 0.42], 0.9, 0.55));
  s(ARCH.x - 20, ARCH.y + 30, 240, 90, [0.95, 0.7, 0.42], 1, 0.75); s(1700, 800, 120, 40, [0.8, 0.55, 0.4], 1, 0.5);
  s(1165, 560, 150, 110, [0.96, 0.8, 0.62], 1, 0.6);
}

/** 建广场画板（很慢，配合 usePlate("square", buildSquare) 只建一次） */
export function buildSquare(): Plate {
  return buildPlate(WW, WH, 1, drawSquare, {
    R: [44, 22, 11, 5.5, 3],
    T: 13,
    seed: 3,
    // 终和弦时颜色从拱门向外铺开
    rev: (x, y) => revAt(x, y) + hash(x * 0.13 + y) * 0.12,
    // 刮刀覆盖：从右向左扫入
    app: (x, _y, lv) => ((WW - x) / WW) * 0.3 + lv * 0.03,
    extra: (st) => reflections(st),
  });
}
