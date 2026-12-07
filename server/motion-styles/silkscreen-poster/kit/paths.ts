// 丝印旅行海报 · 形状工具。所有形状都是 SVG path 字符串（d），交给 <Ink> 印；单位随所在坐标系（海报单位 u）
import { hash, lerp, mulberry } from "./theme";

export type Pt = [number, number];
const n = (v: number) => (Math.round(v * 10) / 10).toString();

/** 拼路径用的小工具（对应 Canvas 的 Path2D） */
export class PathB {
  s: string[] = [];
  moveTo(x: number, y: number) { this.s.push(`M${n(x)} ${n(y)}`); return this; }
  lineTo(x: number, y: number) { this.s.push(`L${n(x)} ${n(y)}`); return this; }
  quadTo(cx: number, cy: number, x: number, y: number) { this.s.push(`Q${n(cx)} ${n(cy)} ${n(x)} ${n(y)}`); return this; }
  close() { this.s.push("Z"); return this; }
  rect(x: number, y: number, w: number, h: number) { return this.moveTo(x, y).lineTo(x + w, y).lineTo(x + w, y + h).lineTo(x, y + h).close(); }
  ellipse(cx: number, cy: number, rx: number, ry: number, ccw = false) {
    const sw = ccw ? 0 : 1;
    this.s.push(`M${n(cx + rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 ${sw} ${n(cx - rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 ${sw} ${n(cx + rx)} ${n(cy)}Z`);
    return this;
  }
  poly(pts: Pt[], closed = true) { pts.forEach((q, i) => (i ? this.lineTo(q[0], q[1]) : this.moveTo(q[0], q[1]))); if (closed) this.close(); return this; }
  add(d: string | PathB) { this.s.push(typeof d === "string" ? d : d.d); return this; }
  get d() { return this.s.join(""); }
}

export const rectPath = (x: number, y: number, w: number, h: number) => new PathB().rect(x, y, w, h).d;
export const polyPath = (pts: Pt[]) => new PathB().poly(pts).d;
export const circlePath = (x: number, y: number, r: number) => new PathB().ellipse(x, y, r, r).d;
export const ellipsePath = (x: number, y: number, rx: number, ry: number) => new PathB().ellipse(x, y, rx, ry).d;
/** 圆环（用 evenodd 填，或者当 knock 用） */
export const ringPath = (x: number, y: number, r0: number, r1: number) => new PathB().ellipse(x, y, r1, r1).ellipse(x, y, r0, r0, true).d;
export const unionPath = (list: string[]) => list.join("");

/** 中点位移山脊线（确定性）：a、b 端点，rough 起伏，depth 细分次数 */
export function ridgeLine(a: Pt, b: Pt, rough: number, depth: number, seed: number): Pt[] {
  let pts: Pt[] = [a, b]; const r = mulberry(seed);
  for (let d = 0; d < depth; d++) {
    const out: Pt[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      out.push([(p[0] + q[0]) / 2 + (r() - 0.5) * rough * 0.2, (p[1] + q[1]) / 2 + (r() - 0.5) * rough]); out.push(q);
    }
    pts = out; rough *= 0.52;
  }
  return pts;
}

/** 阶梯色带（渐变的替代品）：[y0,y1] 之间 n 条由粗到细的横条，返回叠在上一色上印的那块墨 */
export function bandSteps(x: number, w: number, y0: number, y1: number, nb = 5, curve = 0) {
  const p = new PathB(), H = y1 - y0;
  for (let i = 0; i < nb; i++) {
    const cell = H / nb, th = cell * (1 - (i + 0.5) / nb) * 0.95 + 1.2, top = y0 + cell * i, bot = top + th;
    p.moveTo(x, top);
    for (let k = 0; k <= 24; k++) p.lineTo(x + (w * k) / 24, top + curve * Math.sin((k / 24) * Math.PI));
    for (let k = 24; k >= 0; k--) p.lineTo(x + (w * k) / 24, bot + curve * Math.sin((k / 24) * Math.PI));
    p.close();
  }
  return p.d;
}

/** 刮板拉墨的前沿：返回"已经印上的区域"（clip 用）。dir 行进方向，p 0..1，tail 前沿参差拖尾长度 */
export type Dir = "down" | "up" | "right" | "left";
export type Box = [number, number, number, number];
export function wipeRegion(box: Box, dir: Dir, p: number, seed = 1, tail = 26, step = 5): string {
  const [x, y, w, h] = box;
  if (p >= 1) return rectPath(x - 4000, y - 4000, w + 8000, h + 8000);
  if (p <= 0) return "M0 0Z";
  const vert = dir === "down" || dir === "up";
  const along = vert ? h : w, across = vert ? w : h;
  const front = -tail + p * (along + tail * 2);
  const P = (a: number, b: number): Pt => dir === "down" ? [x + a, y + b] : dir === "up" ? [x + a, y + h - b] : dir === "right" ? [x + b, y + a] : [x + w - b, y + a];
  const path = new PathB(); let q = P(-8, -4000); path.moveTo(q[0], q[1]);
  for (let s = -8; s <= across + 8; s += step) {
    const n1 = hash(Math.floor(s / step) * 7.13 + seed * 31.7), n2 = hash(Math.floor(s / step / 3) * 3.7 + seed);
    q = P(s, front - tail * (n1 * 0.65 + n2 * 0.35)); path.lineTo(q[0], q[1]);
  }
  q = P(across + 8, -4000); path.lineTo(q[0], q[1]); path.close();
  return path.d;
}
/** 前沿的位置（沿行进方向的坐标），放刮板用 */
export function wipeFront(box: Box, dir: Dir, p: number, tail = 26) {
  const [x, y, w, h] = box, along = dir === "down" || dir === "up" ? h : w, f = -tail + p * (along + tail * 2);
  return dir === "down" ? y + f : dir === "up" ? y + h - f : dir === "right" ? x + f : x + w - f;
}

// ---------- 形状积木 ----------
/** 一棵程式化松树：层层下垂的枝盘 + 短树干，一条外轮廓 */
export function pine(p: PathB, x: number, base: number, h: number, w: number, tiers = 4) {
  const tw = Math.max(3, w * 0.06), trunkTop = base - h * 0.1;
  const R: Pt[] = [[x, base - h]];
  for (let i = 0; i < tiers; i++) {
    const t = (i + 1) / tiers, yb = base - h * 0.1 - h * 0.9 * (1 - t) * 0.98, hw = (w / 2) * (0.28 + 0.72 * t);
    R.push([x + hw, yb + h * 0.012]);
    if (i < tiers - 1) R.push([x + hw * 0.42, yb - h * 0.02]);
  }
  R.push([x + tw, trunkTop], [x + tw, base + 6]);
  const L = R.slice(1).reverse().map((q): Pt => [2 * x - q[0], q[1]]);
  p.poly(R.concat(L));
  return p;
}
/** 一排松林 + 实底 */
export function forestRow(x0: number, x1: number, base: number, hmin: number, hmax: number, seed: number, dense = 1, bottom = 1500) {
  const p = new PathB(), r = mulberry(seed);
  p.rect(x0 - 40, base, x1 - x0 + 80, bottom - base);
  let x = x0 - 20;
  while (x < x1 + 30) { const h = lerp(hmin, hmax, r()), w = h * (0.34 + r() * 0.12); pine(p, x, base + 4, h, w, 3 + ((r() * 3) | 0)); x += (w * (0.42 + r() * 0.35)) / dense; }
  return p.d;
}
/** 山脉剪影：peaks 峰顶点列 */
export function mountainRange(x0: number, x1: number, yBase: number, peaks: Pt[], seed: number, rough = 22) {
  const pts: Pt[] = [[x0 - 30, yBase], [x0 - 30, peaks[0][1] + 60]];
  let prev: Pt = [x0 - 30, peaks[0][1] + 60];
  peaks.forEach((pk, i) => { pts.push(...ridgeLine(prev, pk, rough, 3, seed + i).slice(1)); prev = pk; });
  const end: Pt = [x1 + 30, peaks[peaks.length - 1][1] + 80];
  pts.push(...ridgeLine(prev, end, rough, 3, seed + 99).slice(1)); pts.push([x1 + 30, yBase]);
  return polyPath(pts);
}
/** 受光面：每座峰从峰顶沿 side 一侧往下的锯齿块（两色山体） */
export function facets(peaks: Pt[], side: number, depth: number, seed: number, jag = 18) {
  const p = new PathB(), r = mulberry(seed);
  for (const [x, y] of peaks) {
    const d = depth * (0.8 + r() * 0.5), sx = side * d * 0.75, pts: Pt[] = [[x, y]];
    for (let i = 1; i <= 5; i++) { const t = i / 5; pts.push([x + sx * t + (r() - 0.5) * jag, y + d * t]); pts.push([x + sx * t * 0.45 + side * jag * 0.3, y + d * t + jag * 0.5]); }
    pts.push([x + side * 4, y + d * 1.05]); p.poly(pts);
  }
  return p.d;
}
/** 太阳：圆盘 + 镂空的同心圆环（knock 给天空用） */
export function sunParts(x: number, y: number, r: number, rings = 1) {
  const knock = new PathB().ellipse(x, y, r + 5, r + 5);
  for (let i = 0; i < rings; i++) knock.add(ringPath(x, y, r + 22 + i * 30, r + 32 + i * 30));
  return { knock: knock.d, disc: circlePath(x, y, r) };
}
/** 水面反光：横向短条 */
export function wavesPath(x0: number, x1: number, y0: number, y1: number, count: number, seed: number, len = 60) {
  const p = new PathB(), r = mulberry(seed);
  for (let i = 0; i < count; i++) {
    const y = lerp(y0, y1, Math.pow(r(), 1.3)), k = (y - y0) / (y1 - y0), l = len * (0.4 + r()) * (0.4 + k), x = lerp(x0, x1, r());
    p.rect(x, y, l, 2.5 + k * 5);
  }
  return p.d;
}
/** 虚线路线：沿折线把已露出（reveal 0..1）的部分切成一段段短划，返回描边用的 d */
export function dashPath(pts: Pt[], reveal = 1, dash = 16, gap = 12) {
  const p = new PathB(); let acc = 0; const per = dash + gap;
  const total = pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0), maxS = reveal * total;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = Math.ceil(acc / per) * per; s < acc + len && s < maxS; s += per) {
      const t0 = (s - acc) / len, t1 = Math.min(1, (Math.min(s + dash, maxS) - acc) / len);
      p.moveTo(lerp(a[0], b[0], t0), lerp(a[1], b[1], t0)).lineTo(lerp(a[0], b[0], t1), lerp(a[1], b[1], t1));
    }
    acc += len;
  }
  return p.d;
}
