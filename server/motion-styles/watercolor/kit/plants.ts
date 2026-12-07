// 植物和道具生成器：局部坐标，原点 = 根部落地点，y 向上为负；sc 是缩放（1 = 横屏主层的大小，再乘 u）。
// 每个都返回 { S: 笔触[] …}，消耗随机数：一定在 withSeed 里调用（见 usePainted / defineWorld）。
import { clamp, clump, drawS, edgeOf, mk, pick, polar, qcurve, qctrl, rnd, type Pt, type Stroke } from "./engine";
import { INK, INK2, PLANT } from "./theme";

export type Painted = { S: Stroke[]; [k: string]: unknown };
export type Generator = (sc: number, ...args: never[]) => Painted;

/** 圆丘状硬草（一团穹顶 + 放射细叶） */
export function hummockGrass(sc: number): Painted {
  const S: Stroke[] = [], r = rnd(45, 75) * sc, hh = r * rnd(0.5, 0.62);
  S.push(mk(qcurve(-r * 1.05, 2, r * 1.05, 2, -hh * 1.1, 12), hh * 0.9, "#c9a15e", { prof: "leaf", a: 0.32, nb: 5 }));
  const N = Math.round(46 * sc + 16);
  for (let i = 0; i < N; i++) {
    const u = rnd(-1, 1), a = Math.PI + ((u + 1) / 2) * Math.PI;
    const bx = Math.cos(a) * r * 0.55, by = Math.sin(a) * hh * 0.45, ang = a + rnd(-0.25, 0.25), len = r * rnd(0.4, 0.62);
    S.push(mk(polar(bx, by, ang, len, rnd(-0.18, 0.18) * len, 6), rnd(2.2, 3.4) * sc, pick(PLANT.straw), { prof: "tip", nb: 0, a: rnd(0.75, 0.95) }));
  }
  for (let i = 0; i < 7; i++) { const a = Math.PI + rnd(0.15, 0.85) * Math.PI; S.push(mk(polar(Math.cos(a) * r * 0.4, Math.sin(a) * hh * 0.3, a + rnd(-0.2, 0.2), r * rnd(0.45, 0.65), rnd(-6, 6), 6), 1.6 * sc, INK, { prof: "tip", nb: 0, a: 0.5 })); }
  return { S };
}

/** 针叶树（细墨干 + 下垂针叶） */
export function needleTree(sc: number): Painted {
  const S: Stroke[] = [], Hh = rnd(170, 240) * sc, tx = rnd(-10, 10) * sc;
  S.push(mk(qcurve(0, 0, tx, -Hh * 0.8, rnd(-8, 8) * sc, 12), 8 * sc, INK, { prof: "tip", nb: 3 }));
  for (let i = 0; i < 4; i++) { const y = -Hh * rnd(0.5, 0.75), sx = tx * (-y / Hh / 0.8); S.push(mk(polar(sx, y, -Math.PI / 2 + rnd(-0.9, 0.9), rnd(30, 55) * sc, rnd(-6, 6), 6), 3 * sc, INK, { prof: "tip", nb: 0 })); }
  const N = Math.round(34 * sc + 8);
  for (let i = 0; i < N; i++) {
    const a = rnd(0, Math.PI * 2), rr = Math.sqrt(rnd());
    const x = tx + Math.cos(a) * rr * Hh * 0.3, y = -Hh * 0.86 + Math.sin(a) * rr * Hh * 0.16;
    S.push(mk(polar(x, y, Math.PI / 2 + rnd(-0.25, 0.25), rnd(25, 60) * sc, rnd(-6, 6) * sc, 6), rnd(2, 3.4) * sc, pick(["#56604c", "#6c735a", "#4b5343"]), { prof: "tip", nb: 0, a: rnd(0.7, 0.95) }));
  }
  return { S };
}

/** 花瓶形灌木（几根向上张开的枝 + 枝梢叶团）。stems 是每根枝的中心线（雨滴沿它滑下来用） */
export function vaseShrub(sc: number, cols: readonly string[] = PLANT.sage): Painted & { stems: Pt[][]; top: number } {
  const S: Stroke[] = [], Hh = rnd(120, 170) * sc, n = 4 + Math.floor(rnd(0, 3)), stems: Pt[][] = [], tips: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const bx = rnd(-5, 5) * sc, ang = -Math.PI / 2 + (i - (n - 1) / 2) * 0.27 + rnd(-0.08, 0.08), len = Hh * rnd(0.62, 0.8);
    const pts = polar(bx, 0, ang, len, rnd(-8, 8) * sc, 8);
    S.push(mk(pts, rnd(4, 6) * sc, INK2, { prof: "tip", nb: 3 })); stems.push(pts);
    const e = pts[pts.length - 1];
    for (const da of [-0.35, 0.3]) { const t = polar(e[0], e[1], ang + da, len * 0.28, 0, 4); S.push(mk(t, 2.2 * sc, INK2, { prof: "tip", nb: 0 })); tips.push(t[t.length - 1]); }
  }
  for (const [x, y] of tips) clump(S, x, y - 6 * sc, 20 * sc, 12, cols, { dir: -Math.PI / 2, spread: 0.5, l0: 10 * sc, l1: 20 * sc, w0: 4 * sc, w1: 7 * sc, sx: 1.4, sy: 0.6 });
  return { S, stems, top: -Hh };
}

/** 矮圆灌丛（一团点叶） */
export function roundBush(sc: number, cols: readonly string[] = PLANT.salt): Painted {
  const S: Stroke[] = [];
  clump(S, 0, -12 * sc, 22 * sc, 14, cols, { l0: 6 * sc, l1: 12 * sc, w0: 6 * sc, w1: 10 * sc, sx: 1.5, sy: 0.6 });
  return { S };
}

/** 开花灌木（细枝 + 绿叶 + 圆点花），默认金黄花 */
export function flowerBush(sc: number, flowers: readonly string[] = PLANT.wattle): Painted {
  const S: Stroke[] = [], Hh = rnd(70, 100) * sc;
  for (let i = 0; i < 4; i++) S.push(mk(polar(rnd(-4, 4), 0, -Math.PI / 2 + rnd(-0.5, 0.5), Hh * rnd(0.6, 0.9), rnd(-6, 6), 6), 2.5 * sc, INK2, { prof: "tip", nb: 0 }));
  clump(S, 0, -Hh * 0.75, Hh * 0.35, 18, ["#7d8f5c", "#6e8052"], { l0: 8 * sc, l1: 15 * sc, w0: 3 * sc, w1: 5 * sc, sy: 0.9 });
  for (let i = 0; i < 26; i++) { const a = rnd(0, 6.28), r = Hh * 0.45 * Math.sqrt(rnd()), x = Math.cos(a) * r * 1.2, y = -Hh * 0.75 + Math.sin(a) * r * 0.9; S.push(mk(qcurve(x, y, x + 2, y + 1, 0, 3), rnd(6, 9) * sc, pick(flowers), { prof: "leaf", nb: 0, a: 0.92 })); }
  return { S };
}

/** 草丛（n 根弯叶），cols 默认干草金 */
export function tussock(sc: number, cols: readonly string[] = PLANT.gold, n = 14): Painted {
  const S: Stroke[] = [];
  for (let i = 0; i < n; i++) {
    const side = rnd(-1, 1), ang = -Math.PI / 2 + side * 0.95, len = rnd(28, 58) * sc;
    S.push(mk(polar(side * 6 * sc, 0, ang, len, side * len * 0.25, 6), rnd(2, 3.2) * sc, pick(cols), { prof: "tip", nb: 0, a: rnd(0.7, 0.92) }));
  }
  return { S };
}

/** 阔叶乔木（浅色树干 + 深色边笔 + 弯折枝 + 下垂叶团，稀疏透光）。
 *  woody 木质部、leaves 叶、shoots 火后新芽（另画）、fork 分叉点（挂标注、放小动物） */
export function gumTree(sc: number, hm = 1, leafCols: readonly string[] = PLANT.gum): Painted & { woody: Stroke[]; leaves: Stroke[]; shoots: Stroke[]; fork: Pt } {
  const woody: Stroke[] = [], leaves: Stroke[] = [], tips: Pt[] = [], shoots: Stroke[] = [];
  const Hh = rnd(300, 400) * sc * hm, lean = rnd(-0.1, 0.1), tx = lean * Hh * 0.55, ty = -Hh * rnd(0.45, 0.55);
  const trunkPts = qcurve(0, 0, tx, ty, rnd(-14, 14) * sc, 12), tw = rnd(15, 22) * sc;
  const trunk = mk(trunkPts, tw, "#d8cdb9", { prof: "trunk", nb: 0, a: 1, rib: 1, rough: 0.12 });
  woody.push(trunk, edgeOf(trunk, 1, 2.6 * sc, INK), edgeOf(trunk, -1, 1.4 * sc, "#8c7d68", 0.7));
  for (let i = 0; i < 4; i++) { const k = Math.floor(rnd(2, 10)), p = trunkPts[k]; woody.push(mk(qcurve(p[0] - 3, p[1], p[0] + 3, p[1] - rnd(8, 18) * sc, 2, 3), rnd(4, 7) * sc, pick(["#b3a58e", "#a6977f", "#c2b39b"]), { prof: "leaf", nb: 0, a: 0.7 })); }
  const segs: Pt[][] = [trunkPts];
  const limb = (x: number, y: number, ang: number, len: number, w: number, depth: number) => {
    const pts = polar(x, y, ang, len, rnd(-0.28, 0.28) * len, 8);
    const s = mk(pts, w, pick(PLANT.bark), { prof: "tip", nb: 0, a: 1, rib: 1 });
    woody.push(s, edgeOf(s, 1, Math.max(1.1, w * 0.16), INK, 0.8)); segs.push(pts);
    const e = pts[pts.length - 1];
    if (depth <= 0 || len < 26 * sc) { tips.push(e); return; }
    const nk = rnd() < 0.4 ? 3 : 2;
    for (let k = 0; k < nk; k++) limb(e[0], e[1], ang + (k - (nk - 1) / 2) * 0.6 + rnd(-0.3, 0.3), len * rnd(0.6, 0.78), w * 0.62, depth - 1);
  };
  const nl = rnd() < 0.5 ? 3 : 2;
  for (let k = 0; k < nl; k++) limb(tx, ty, -Math.PI / 2 + (k - (nl - 1) / 2) * 0.62 + rnd(-0.2, 0.2), Hh * rnd(0.26, 0.34), tw * 0.6, 2);
  for (const [x, y] of tips) clump(leaves, x, y + 4 * sc, rnd(26, 40) * sc, Math.round(16 * Math.min(1.2, sc + 0.3)), leafCols, { dir: Math.PI / 2, spread: 0.55, l0: 10 * sc, l1: 20 * sc, w0: 4 * sc, w1: 7.5 * sc, sx: 1.2, sy: 0.75 });
  for (const pts of segs.slice(0, 6)) for (let i = 1; i < pts.length - 1; i += 2) {
    const [x, y] = pts[i];
    if (rnd() < 0.25) continue;
    clump(shoots, x + rnd(-3, 3), y, 7 * sc, 4, PLANT.shoots, { l0: 5 * sc, l1: 11 * sc, w0: 3.5 * sc, w1: 6 * sc, sx: 1.4, sy: 1 });
  }
  return { S: woody.concat(leaves), woody, leaves, shoots, fork: [tx, ty] };
}

/** 参天大树（高 1500～1720×sc 的白干，竖向上摇量高度用）。top 树顶 y，tx 树顶 x */
export function tallTree(sc: number): Painted & { top: number; tx: number } {
  const S: Stroke[] = [], Hh = rnd(1500, 1720) * sc, tx = rnd(-20, 20) * sc, top = -Hh * 0.9;
  const trunkPts = qcurve(0, 0, tx, top, rnd(-22, 22) * sc, 34);
  const trunk = mk(trunkPts, 36 * sc, "#ddd6c6", { prof: "trunk", nb: 0, a: 1, rib: 1, rough: 0.08 });
  S.push(trunk, edgeOf(trunk, 1, 3 * sc, INK), edgeOf(trunk, -1, 1.6 * sc, "#8c8373", 0.8));
  for (let i = 0; i < 16; i++) { const k = Math.floor(rnd(1, 12)), p = trunkPts[k]; S.push(mk(qcurve(p[0] + rnd(-8, 8) * sc, p[1], p[0] + rnd(-8, 8) * sc, p[1] + rnd(40, 110) * sc, rnd(-5, 5), 6), rnd(3, 6) * sc, pick(["#7a6a57", "#8d7c66", "#5e5144"]), { prof: "tip", nb: 0, a: 0.8 })); }
  const tips: Pt[] = [];
  for (let k = 0; k < 6; k++) {
    const y = top + k * 28 * sc, x = tx * (y / top);
    const pts = polar(x, y, -Math.PI / 2 + (k % 2 ? 1 : -1) * rnd(0.4, 1.1), rnd(110, 190) * sc, rnd(-20, 20), 8);
    S.push(mk(pts, rnd(5, 8) * sc, "#cfc6b3", { prof: "tip", nb: 0, a: 1 }), mk(pts, 1.5 * sc, INK, { prof: "tip", nb: 0, a: 0.7 }));
    tips.push(pts[pts.length - 1], pts[5]);
  }
  for (const [x, y] of tips) clump(S, x, y, rnd(30, 46) * sc, 16, PLANT.ash, { dir: Math.PI / 2, spread: 0.6, l0: 12 * sc, l1: 22 * sc, w0: 5 * sc, w1: 8 * sc });
  return { S, top: top - 200 * sc, tx };
}

/** 一片羽状叶（蕨叶）：主脉 + 两侧小叶，推进 S */
export function frond(S: Stroke[], x: number, y: number, ang: number, len: number, sc: number, cols: readonly string[], droop = 0.35) {
  const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len * 0.55 + len * droop;
  const cx = x + Math.cos(ang) * len * 0.55, cy = y + Math.sin(ang) * len * 0.55 - len * 0.12;
  const pts = qctrl(x, y, cx, cy, ex, ey, 10);
  S.push(mk(pts, 3 * sc, "#3a5a36", { prof: "tip", nb: 0 }));
  for (let i = 1; i < pts.length - 1; i++) {
    const s = i / (pts.length - 1), [px, py] = pts[i], d = Math.atan2(pts[i + 1][1] - py, pts[i + 1][0] - px), L = 17 * sc * (1 - s * 0.7);
    for (const side of [-1, 1]) S.push(mk(polar(px, py, d + side * 1.15, L, side * 2, 3), 3.2 * sc * (1 - s * 0.4), pick(cols), { prof: "tip", nb: 0, a: 0.88 }));
  }
}
/** 树蕨（深褐干 + 11 片蕨叶伞） */
export function treeFern(sc: number): Painted {
  const S: Stroke[] = [], h = rnd(140, 240) * sc, tx = rnd(-15, 15) * sc;
  S.push(mk(qcurve(0, 0, tx, -h, rnd(-10, 10) * sc, 10), 12 * sc, "#4a3a2e", { prof: "even", nb: 3 }));
  const N = 11;
  for (let i = 0; i < N; i++) { const ang = -Math.PI / 2 + (i / (N - 1) - 0.5) * 2.9 + rnd(-0.1, 0.1); frond(S, tx, -h, ang, rnd(100, 150) * sc, sc, PLANT.fern, 0.3); }
  return { S };
}
/** 地面蕨 */
export function groundFern(sc: number): Painted {
  const S: Stroke[] = [];
  for (let i = 0; i < 6; i++) frond(S, rnd(-6, 6) * sc, 0, -Math.PI / 2 + (i / 5 - 0.5) * 2.6, rnd(40, 70) * sc, sc * 0.7, PLANT.fern, 0.15);
  return { S };
}

/** 浓密树冠的乔木（深色干、板根、层层叶团）。emergent = 更高的露头树。top 冠顶 y，crown 冠心 */
export function canopyTree(sc: number, o: { emergent?: boolean; noButt?: boolean; cols?: readonly string[]; lite?: readonly string[] } = {}): Painted & { top: number; crown: Pt } {
  const S: Stroke[] = [], Hh = (o.emergent ? rnd(560, 640) : rnd(260, 360)) * sc, tx = rnd(-15, 15) * sc;
  const cols = o.cols ?? PLANT.rain, lite = o.lite ?? PLANT.rainLite;
  S.push(mk(qcurve(0, 0, tx, -Hh, rnd(-12, 12) * sc, 14), (o.emergent ? 22 : 17) * sc, "#3b3028", { prof: "trunk", nb: 4 }));
  if (!o.noButt && (o.emergent || rnd() < 0.35)) for (const side of [-1, 1, -1, 1]) S.push(mk(qcurve(side * 4 * sc, -rnd(50, 80) * sc, side * rnd(25, 45) * sc, 2, side * rnd(6, 12) * sc, 8), rnd(6, 9) * sc, INK2, { prof: "tip", nb: 3 }));
  const R = (o.emergent ? rnd(170, 210) : rnd(130, 180)) * sc, cy = -Hh, sy = o.emergent ? 0.45 : 0.75;
  for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k - 2) * 0.7; S.push(mk(polar(tx, cy + R * 0.3, a, R * 0.7, rnd(-10, 10), 6), 5 * sc, INK2, { prof: "tip", nb: 0 })); }
  const nC = o.emergent ? 9 : 8;
  for (let k = 0; k < nC; k++) {
    const a = Math.PI + (k / (nC - 1)) * Math.PI, rr = R * rnd(0.35, 0.75);
    const x = tx + Math.cos(a) * rr * 1.1, y = cy + Math.sin(a) * rr * sy + R * 0.15;
    clump(S, x, y, R * rnd(0.4, 0.55), 20, k < nC / 2 ? cols : cols.slice(1), { l0: 12 * sc, l1: 24 * sc, w0: 9 * sc, w1: 16 * sc, sx: 1.2, sy: 0.8, a0: 0.8, a1: 0.97 });
  }
  clump(S, tx, cy - R * 0.1, R * 0.6, 26, lite, { l0: 10 * sc, l1: 20 * sc, w0: 8 * sc, w1: 14 * sc, sx: 1.3, sy, a0: 0.75, a1: 0.95 });
  return { S, top: cy - R * sy, crown: [tx, cy] };
}

/** 扇叶棕榈 */
export function fanPalm(sc: number): Painted {
  const S: Stroke[] = [], h = rnd(160, 240) * sc, tx = rnd(-18, 18) * sc;
  S.push(mk(qcurve(0, 0, tx, -h, rnd(-12, 12) * sc, 10), 5 * sc, "#4a3d31", { prof: "even", nb: 0 }));
  const nf = 6;
  for (let f = 0; f < nf; f++) {
    const a = -Math.PI / 2 + (f / (nf - 1) - 0.5) * 2.4, d = rnd(40, 70) * sc;
    const cx = tx + Math.cos(a) * d, cy = -h + Math.sin(a) * d * 0.7;
    S.push(mk(qcurve(tx, -h, cx, cy, rnd(-6, 6), 5), 2.2 * sc, "#3a5a36", { prof: "even", nb: 0 }));
    const rf = rnd(38, 55) * sc, a0 = rnd(0, 6.28);
    for (let i = 0; i < 16; i++) { const aa = a0 + (i / 16) * Math.PI * 1.85; S.push(mk(polar(cx, cy, aa, rf, rnd(-2, 2), 4), 5.5 * sc, pick(PLANT.palm), { prof: "leaf", nb: 0, a: 0.85 })); }
  }
  return { S };
}

/** 垂藤（一根弧形藤 + 几条下垂的带叶细藤），挂在 y≈-300～-420×sc 处 */
export function vine(sc: number): Painted {
  const S: Stroke[] = [], w = rnd(120, 240) * sc, y0 = -rnd(300, 420) * sc;
  S.push(mk(qcurve(-w / 2, y0, w / 2, y0 + rnd(-40, 40) * sc, -rnd(60, 130) * sc, 18), 2.4 * sc, INK2, { prof: "even", nb: 0, a: 0.85 }));
  for (let i = 0; i < 4; i++) {
    const x = rnd(-w / 2, w / 2), L = rnd(90, 230) * sc, pts = qcurve(x, y0 + 20, x + rnd(-15, 15), y0 + 20 + L, rnd(-10, 10), 10);
    S.push(mk(pts, 1.8 * sc, INK2, { prof: "even", nb: 0, a: 0.8 }));
    for (let k = 2; k < pts.length; k += 2) S.push(mk(polar(pts[k][0], pts[k][1], rnd(0, 6.28), 9 * sc, 2, 3), 6 * sc, pick(PLANT.rainLite), { prof: "leaf", nb: 0 }));
  }
  return { S };
}

/** 远景树剪影：一笔干 + 一团色（远景层用，配 LAYERS.far 的透明度） */
export function farTree(sc: number, cols: readonly string[] = PLANT.gum, tall = 1): Painted {
  const S: Stroke[] = [], Hh = rnd(60, 100) * sc * tall;
  S.push(mk(qcurve(0, 0, rnd(-3, 3), -Hh * 0.7, 2, 5), 3 * sc, INK2, { prof: "tip", nb: 0, a: 0.6 }));
  clump(S, 0, -Hh, Hh * 0.35, 10, cols, { l0: 8 * sc, l1: 16 * sc, w0: 6 * sc, w1: 11 * sc, sx: 1.2, sy: 0.7 });
  return { S };
}

/** 云：5 道横向干扫（leaf 轮廓、7 根毛、透明度 .18～.3） */
export function cloud(sc: number, col = "#aab8bd"): Painted {
  const S: Stroke[] = [], w = rnd(260, 520) * sc;
  for (let i = 0; i < 5; i++) { const y = rnd(-18, 18) * sc, x = rnd(-w * 0.2, w * 0.2); S.push(mk(qcurve(x - w / 2, y, x + w / 2, y + rnd(-8, 8), rnd(-14, 14) * sc, 14), rnd(18, 34) * sc, col, { prof: "leaf", nb: 7, a: rnd(0.18, 0.3) })); }
  return { S };
}

/** 灌木（几根枝 + 大叶团） */
export function shrub(sc: number, cols: readonly string[] = PLANT.rain): Painted {
  const S: Stroke[] = [], h = rnd(60, 130) * sc;
  for (let i = 0; i < 3; i++) S.push(mk(polar(rnd(-10, 10), 0, -Math.PI / 2 + rnd(-0.5, 0.5), h * 0.8, rnd(-8, 8), 5), 3 * sc, INK2, { prof: "tip", nb: 0 }));
  clump(S, 0, -h * 0.6, h * 0.55, 22, cols, { l0: 10 * sc, l1: 20 * sc, w0: 8 * sc, w1: 14 * sc, sx: 1.4, sy: 0.8 });
  return { S };
}

/** 岩丘：横向叠扫的色带（宽 w、高 h，px×sc），cols 默认赭红 */
export function mesa(sc: number, w = 560, h = 130, cols: readonly string[] = ["#c46a45", "#bd5f3c", "#ca7249"], edge = "#8e4028"): Painted {
  const S: Stroke[] = [], W_ = w * sc, H_ = h * sc, R = 16, sk = rnd(0, 10);
  const prof = (s: number) => Math.pow(clamp(Math.min(s, 1 - s) * 5.5), 0.55) * (1 - 0.06 * Math.sin(s * 11 + sk));
  for (let r = 0; r < R; r++) {
    const f = (r + 0.5) / R, y = -H_ * f;
    let a = 0, b = 1;
    while (prof(a) < f && a < 0.5) a += 0.004;
    while (prof(b) < f && b > 0.5) b -= 0.004;
    if (b - a < 0.02) continue;
    S.push(mk(qcurve(-W_ / 2 + a * W_, y, -W_ / 2 + b * W_, y + rnd(-1, 1), rnd(-2, 2), 10), (H_ / R) * 2.1, pick(cols), { prof: "even", nb: 6, a: 0.8, rough: 0.12 }));
  }
  for (let i = 0; i < 8; i++) { const x = rnd(-W_ * 0.36, W_ * 0.36); S.push(mk(qcurve(x, -H_ * 0.9, x + rnd(-8, 8), -H_ * 0.05, rnd(-6, 6), 6), 2.4 * sc, edge, { prof: "tip", nb: 0, a: 0.45 })); }
  S.push(mk(qcurve(-W_ * 0.5, 0, W_ * 0.5, 0, 0, 12), 6 * sc, edge, { prof: "even", nb: 3, a: 0.5 }));
  return { S };
}

/** 花茎（一根茎 + 两片叶 + 一朵 n 瓣的花），给植物学标本页用 */
export function flower(sc: number, petal = "#d9632e", n = 6): Painted & { head: Pt } {
  const S: Stroke[] = [], h = rnd(150, 200) * sc, tx = rnd(-14, 14) * sc;
  const stem = qcurve(0, 0, tx, -h, rnd(-16, 16) * sc, 12);
  S.push(mk(stem, 4 * sc, "#5d7a48", { prof: "tip", nb: 0 }));
  for (const [k, side] of [[4, -1], [7, 1]] as const) { const [x, y] = stem[k]; S.push(mk(polar(x, y, -Math.PI / 2 + side * 1.0, rnd(40, 60) * sc, side * 8 * sc, 6), 14 * sc, pick(PLANT.sage), { prof: "leaf", nb: 3 })); }
  const a0 = rnd(0, 6.28);
  for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2; S.push(mk(polar(tx, -h, a, rnd(26, 34) * sc, rnd(-4, 4), 5), 20 * sc, petal, { prof: "leaf", nb: 4, a: rnd(0.7, 0.85) })); }
  S.push(mk(qcurve(tx - 5 * sc, -h, tx + 5 * sc, -h, 0, 3), 12 * sc, "#6b4a2a", { prof: "leaf", nb: 0 }));
  return { S, head: [tx, -h] };
}

/** 人形比例尺（几笔墨线小人，高约 28px×sc），直接画（不用缓存） */
export function drawTinyHuman(c: CanvasRenderingContext2D, X: number, Y: number, sc = 1) {
  c.save(); c.translate(X, Y); c.scale(sc, sc); c.strokeStyle = INK; c.fillStyle = INK; c.lineWidth = 2.2; c.lineCap = "round";
  c.beginPath(); c.arc(0, -25, 3.4, 0, 7); c.fill();
  c.beginPath(); c.moveTo(0, -21); c.lineTo(0, -9); c.moveTo(0, -9); c.lineTo(-3, 0); c.moveTo(0, -9); c.lineTo(3, 0); c.moveTo(0, -18); c.lineTo(-4, -12); c.moveTo(0, -18); c.lineTo(4, -13); c.stroke();
  c.restore();
}

/** 一笔火焰（三层渐细的暖色笔，随 t 摆动），h 为高度 px */
export function drawFlame(c: CanvasRenderingContext2D, X: number, Y: number, h: number, t: number, i: number) {
  if (h < 2) return;
  for (const [col, wf, hf, a] of [["#d9542a", 1, 1, 0.78], ["#ee8a35", 0.62, 0.78, 0.85], ["#f7c75c", 0.3, 0.5, 0.9]] as const) {
    const pts: Pt[] = [];
    for (let k = 0; k <= 8; k++) { const s = k / 8; pts.push([X + Math.sin(s * 3 + t * 9 + i) * h * 0.16 * s + Math.sin(t * 17 + i * 3) * 2 * s, Y - h * hf * s]); }
    // 每帧形状不同，但随机数由调用方 withSeed 固定
    const st = mk(pts, h * 0.34 * wf, col, { prof: "tip", nb: 0, a });
    drawS(c, st);
  }
}


/** 一群小鸟（两笔翅膀 + 椭圆身体），cx,cy 群中心，n 只，t 秒 */
export function drawBirds(c: CanvasRenderingContext2D, cx: number, cy: number, t: number, n = 12, spread = 260, sc = 1, body = "#6fae4a", wing = "#4f8a3a") {
  for (let i = 0; i < n; i++) {
    const h1 = Math.sin(i * 127.1 + 311.7) * 43758.5453, h2 = Math.sin((i + 9) * 127.1 + 311.7) * 43758.5453;
    const X = cx + (h1 - Math.floor(h1) - 0.5) * spread + Math.sin(t * 1.7 + i) * 10, Y = cy + (h2 - Math.floor(h2) - 0.5) * spread * 0.42 + Math.sin(t * 2.3 + i * 2) * 8;
    const f = Math.sin(t * 19 + i * 1.7), s = sc * (1.2 + ((i * 0.37) % 0.5));
    c.save(); c.translate(X, Y); c.scale(s, s);
    c.strokeStyle = wing; c.globalAlpha = 0.9; c.lineWidth = 2.6; c.lineCap = "round";
    c.beginPath(); c.moveTo(-9, -f * 7); c.quadraticCurveTo(-4, -3, 0, 0); c.quadraticCurveTo(4, -3, 9, -f * 7); c.stroke();
    c.beginPath(); c.ellipse(0, 1, 5, 2.6, 0, 0, 7); c.fillStyle = body; c.globalAlpha = 0.95; c.fill();
    c.restore();
  }
}

