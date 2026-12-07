// 水彩：几层毛边半透明填充（乘法叠色）+ 干后积色的暗边；留白；叶片色点；整团树冠。
import { LEAF, LeafPalette, Poly, RGB, TAU, clamp, ellipse, fbm, mix3, pathPoly, rgba, rng, rough } from "./core";

export type WashOpts = {
  /** 浓度 0..1：0.4～0.65 是常用范围，大片天空 0.1～0.2 */
  a?: number;
  /** 边缘噪声幅度（像素），4～12 */
  j?: number;
  /** 叠几层（2～3） */
  layers?: number;
  /** 干后暗边的浓度（相对 a），0.3～0.4 */
  edge?: number;
  edgeW?: number;
  seed?: number;
  /** 和墨线错位（像素），约 0.7～1 × 线宽 */
  dx?: number;
  dy?: number;
  step?: number;
  freq?: number;
  op?: GlobalCompositeOperation;
};

export function wash(ctx: CanvasRenderingContext2D, poly: Poly, col: RGB, o: WashOpts = {}) {
  if (!poly || poly.length < 3) return;
  const a = o.a ?? 0.5, j = o.j ?? 6, L = o.layers ?? 3, seed = o.seed ?? 7, dx = o.dx ?? 0, dy = o.dy ?? 0;
  const P0 = dx || dy ? poly.map((p) => [p[0] + dx, p[1] + dy] as [number, number]) : poly;
  ctx.save();
  ctx.globalCompositeOperation = o.op ?? "multiply";
  let last: Poly = P0;
  for (let l = 0; l < L; l++) {
    last = rough(P0, j * (1 + l * 0.35), seed + l * 31, o.step ?? Math.max(5, j * 1.4), o.freq ?? 0.02);
    ctx.fillStyle = rgba(col, (a / L) * (1.25 - l * 0.15));
    pathPoly(ctx, last);
    ctx.fill();
  }
  const e = o.edge ?? 0.3;
  if (e > 0) {
    ctx.strokeStyle = rgba(mix3(col, [60, 50, 40], 0.15), a * e);
    ctx.lineWidth = o.edgeW ?? 1.8;
    ctx.lineJoin = "round";
    pathPoly(ctx, last);
    ctx.stroke();
  }
  ctx.restore();
}
/** 留白：把下面的颜色擦回纸色（高光、云、前景遮挡） */
export function reserve(ctx: CanvasRenderingContext2D, poly: Poly, a = 0.9, j = 4, seed = 3) {
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = `rgba(255,255,255,${a})`;
  pathPoly(ctx, j ? rough(poly, j, seed) : poly);
  ctx.fill();
  ctx.restore();
}
/** 一个叶片状色点（半径 r，角度 ang） */
export function dab(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, ang: number, col: RGB, a: number, seed: number) {
  const R = rng(seed), n = 5 + ((R() * 3) | 0), el = 1.15 + R() * 0.5, P: Poly = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU + R() * 0.5, rr = r * (0.6 + R() * 0.55);
    const lx = Math.cos(t) * rr * el, ly = Math.sin(t) * rr;
    P.push([x + lx * Math.cos(ang) - ly * Math.sin(ang), y + lx * Math.sin(ang) + ly * Math.cos(ang)]);
  }
  ctx.fillStyle = rgba(col, a);
  ctx.beginPath();
  ctx.moveTo(P[0][0], P[0][1]);
  for (let i = 0; i < n; i++) {
    const p = P[i], q = P[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.fill();
}
export type Crown = { x: number; y: number; r: number }[];
export function crownDepth(crown: Crown, x: number, y: number) {
  let k = -1;
  for (const c of crown) k = Math.max(k, 1 - Math.hypot(x - c.x, y - c.y) / c.r);
  return k;
}
export type FoliageOpts = { seed?: number; pal?: LeafPalette; dens?: number; scale?: number; base?: number };
/** 树冠：浅底色 → 受光/背光两大块 → 上千个按光向着色的叶片色点，边缘留透光的洞（光从左上来） */
export function foliage(ctx: CanvasRenderingContext2D, crown: Crown, o: FoliageOpts = {}) {
  const seed = o.seed ?? 11, R = rng(seed), pal = o.pal ?? LEAF, dens = o.dens ?? 1, sc = o.scale ?? 1, base = o.base ?? 1;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, area = 0;
  for (const c of crown) {
    x0 = Math.min(x0, c.x - c.r);
    y0 = Math.min(y0, c.y - c.r);
    x1 = Math.max(x1, c.x + c.r);
    y1 = Math.max(y1, c.y + c.r);
    area += Math.PI * c.r * c.r;
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rad = Math.max(x1 - x0, y1 - y0) / 2;
  ctx.save();
  for (const c of crown) wash(ctx, ellipse(c.x, c.y, c.r * 0.92, c.r * 0.88, 22), pal.sun, { a: 0.22 * base, j: c.r * 0.12, layers: 2, edge: 0, seed: (seed + c.x) | 0 });
  for (const c of crown) {
    wash(ctx, ellipse(c.x + c.r * 0.18, c.y + c.r * 0.22, c.r * 0.7, c.r * 0.55, 18), pal.mid, { a: 0.22 * base, j: c.r * 0.15, layers: 2, edge: 0.08, seed: (seed + 7 + c.y) | 0, freq: 0.012 });
    wash(ctx, ellipse(c.x + c.r * 0.3, c.y + c.r * 0.42, c.r * 0.5, c.r * 0.3, 16), pal.dark, { a: 0.2 * base, j: c.r * 0.12, layers: 2, edge: 0.1, seed: (seed + 9 + c.x) | 0, freq: 0.012 });
  }
  ctx.globalCompositeOperation = "multiply";
  const N = Math.round((area / (260 * sc * sc)) * dens);
  for (let i = 0; i < N; i++) {
    const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0), k = crownDepth(crown, x, y);
    if (k < 0) continue;
    const hole = fbm((x * 0.012) / sc, (y * 0.012) / sc, seed, 3);
    if (k < 0.5 && hole > 0.6 + k * 0.3) continue;
    if (R() > 0.35 + k * 1.6) continue;
    if (k > 0.45 && R() < 0.45) continue;
    const lx = (x - cx) / rad, ly = (y - cy) / rad, lit = clamp(0.5 - lx * 0.45 - ly * 0.6 + (R() - 0.5) * 0.5 + (hole - 0.5) * 0.6, 0, 1);
    const col = lit > 0.78 ? pal.sun : lit > 0.55 ? pal.light : lit > 0.33 ? pal.mid : lit > 0.16 ? pal.dark : pal.deep;
    dab(ctx, x, y, (4 + R() * R() * 16) * sc * (1.1 - k * 0.3), R() * TAU, col, 0.32 + R() * 0.38, i * 7 + seed);
  }
  ctx.restore();
}
