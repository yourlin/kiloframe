// 卡通矢量引擎：自己维护仿射矩阵，形状先变换到屏幕坐标、按弧长重采样、做 line boil，再填色描边。
// 所以任何景别下墨线宽度都恒定（特写不会变粗、远景不会变细）。
import { P, LW } from "./theme";
import { TAU, clamp, hash, lerp, vnoise } from "./lib";

export type Pt = [number, number];
export type Mat = [number, number, number, number, number, number];
export type ShapeOpts = {
  /** 填色（闭合形状才填） */
  fill?: string;
  /** false：不描边 */
  stroke?: boolean;
  /** 线宽（1080p 像素，自动乘 u）；默认 6 */
  lw?: number;
  /** 线色，默认墨色 */
  line?: string;
  /** false：开放折线 */
  closed?: boolean;
  /** line boil 强度倍数（0 = 不抖；背景一律 0） */
  boil?: number;
  alpha?: number;
  /** 在形状内部（裁剪里）再画东西：硬边阴影带、花纹 */
  shade?: () => void;
};

/**
 * 一帧的画笔。g 是 2D 画布，base 是"世界 → 输出像素"的矩阵（机位），
 * u 是 1080p 到输出的缩放（线宽、boil 都乘它），t 用来选 boil 的那一张（12 张/秒、3 张循环）。
 */
export class Toon {
  g: CanvasRenderingContext2D;
  base: Mat;
  M: Mat;
  private st: Mat[] = [];
  u: number;
  boilIdx: number;
  amp: number;
  lw: number = LW.ink;
  private sid = 0;
  constructor(g: CanvasRenderingContext2D, base: Mat, u: number, t: number, amp = 1.2) {
    this.g = g;
    this.base = base.slice() as Mat;
    this.M = base.slice() as Mat;
    this.u = u;
    this.boilIdx = Math.floor(t * 12 + 1e-6) % 3;
    this.amp = amp;
  }
  /** 换机位（并清空矩阵栈） */
  setBase(m: Mat) { this.base = m.slice() as Mat; this.M = m.slice() as Mat; this.st.length = 0; }
  reset() { this.M = this.base.slice() as Mat; this.st.length = 0; }
  push() { this.st.push(this.M.slice() as Mat); }
  pop() { const m = this.st.pop(); if (m) this.M = m; }
  transform(a: number, b: number, c: number, d: number, e: number, f: number) {
    const M = this.M;
    this.M = [M[0] * a + M[2] * b, M[1] * a + M[3] * b, M[0] * c + M[2] * d, M[1] * c + M[3] * d, M[0] * e + M[2] * f + M[4], M[1] * e + M[3] * f + M[5]];
  }
  translate(x: number, y: number) { const M = this.M; this.M = [M[0], M[1], M[2], M[3], M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; }
  rotate(a: number) { const c = Math.cos(a), s = Math.sin(a), M = this.M; this.M = [M[0] * c + M[2] * s, M[1] * c + M[3] * s, -M[0] * s + M[2] * c, -M[1] * s + M[3] * c, M[4], M[5]]; }
  scale(sx: number, sy = sx) { const M = this.M; this.M = [M[0] * sx, M[1] * sx, M[2] * sy, M[3] * sy, M[4], M[5]]; }
  tx(x: number, y: number): Pt { const M = this.M; return [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; }
  zoom() { const M = this.M; return Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])); }
  mirrored() { const M = this.M; return M[0] * M[3] - M[1] * M[2] < 0; }

  // —— 变换 + 重采样 + boil ——
  private toScreen(pts: Pt[], closed: boolean): Pt[] {
    const s = pts.map((p) => this.tx(p[0], p[1]));
    const out: Pt[] = [s[0]], step = 7 * this.u;
    let acc = 0;
    const n = closed ? s.length : s.length - 1;
    for (let i = 0; i < n; i++) {
      const a = s[i], b = s[(i + 1) % s.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let pos = step - acc;
      while (pos < d) { const k = pos / d; out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); pos += step; }
      acc = d - (pos - step);
    }
    if (!closed) out.push(s[s.length - 1]);
    return out;
  }
  private boilPts(s: Pt[], closed: boolean, amp: number, seed: number): Pt[] {
    if (amp <= 0 || s.length < 3) return s;
    const n = s.length, L = n * 7, out: Pt[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const ia = closed ? s[(i - 1 + n) % n] : s[Math.max(0, i - 1)], ib = closed ? s[(i + 1) % n] : s[Math.min(n - 1, i + 1)];
      let nx = -(ib[1] - ia[1]), ny = ib[0] - ia[0];
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const x = (i * 7) / 38;
      let v = vnoise(x + seed) * 2 - 1;
      if (closed) v = lerp(v, vnoise(x - L / 38 + seed) * 2 - 1, i / n);
      const v2 = vnoise(x * 2.3 + seed * 1.7 + 50) * 2 - 1;
      const d = (v * 0.8 + v2 * 0.35) * amp * this.u;
      out[i] = [s[i][0] + nx * d, s[i][1] + ny * d];
    }
    return out;
  }
  private pathOf(s: Pt[], closed: boolean) {
    const p = new Path2D();
    p.moveTo(s[0][0], s[0][1]);
    for (let i = 1; i < s.length; i++) p.lineTo(s[i][0], s[i][1]);
    if (closed) p.closePath();
    return p;
  }
  /** 主绘制：填色 → 裁剪内阴影 → 描边。返回屏幕坐标的 Path2D */
  shape(pts: Pt[], o: ShapeOpts = {}): Path2D {
    const closed = o.closed !== false, id = this.sid++;
    const seed = hash(id * 1.37 + 3) * 90 + this.boilIdx * 23.7;
    let s = this.toScreen(pts, closed);
    s = this.boilPts(s, closed, (o.boil ?? 1) * this.amp, seed);
    const path = this.pathOf(s, closed), g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (o.alpha != null) g.globalAlpha = o.alpha;
    if (o.fill && closed) { g.fillStyle = o.fill; g.fill(path); }
    if (o.shade) { g.save(); g.clip(path); o.shade(); g.restore(); }
    if (o.stroke !== false) this.outline(path, o.lw ?? this.lw, o.line ?? P.ink);
    if (o.alpha != null) g.globalAlpha = 1;
    return path;
  }
  outline(path: Path2D, lw = this.lw, col: string = P.ink) {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.lineWidth = lw * this.u; g.lineJoin = "round"; g.lineCap = "round"; g.strokeStyle = col; g.stroke(path);
  }
  fillOnly(pts: Pt[], fill: string, o: ShapeOpts = {}) { return this.shape(pts, { ...o, fill, stroke: false }); }
  line(pts: Pt[], lw = this.lw, o: ShapeOpts = {}) { return this.shape(pts, { ...o, closed: false, lw }); }
  /** 在当前裁剪里平涂一块（不 boil、不描边）：用在 shade 回调里画硬边阴影 */
  fillLocal(pts: Pt[], col: string) {
    const s = pts.map((p) => this.tx(p[0], p[1])), g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = col; g.beginPath(); g.moveTo(s[0][0], s[0][1]);
    for (const q of s) g.lineTo(q[0], q[1]);
    g.closePath(); g.fill();
  }
  dot(x: number, y: number, r: number, col: string = P.ink) {
    const [a, b] = this.tx(x, y), g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = col; g.beginPath(); g.arc(a, b, Math.max(1.5, r * this.zoom()), 0, TAU); g.fill();
  }
  /** 世界坐标里写字（招牌、罐子上的标签），跟着机位缩放 */
  text(str: string, x: number, y: number, o: { size?: number; weight?: number; fill?: string; align?: CanvasTextAlign; rot?: number; outline?: number; outlineCol?: string } = {}) {
    const g = this.g, M = this.M;
    g.save(); g.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
    g.translate(x, y); if (o.rot) g.rotate(o.rot); if (this.mirrored()) g.scale(-1, 1);
    g.font = `${o.weight ?? 900} ${o.size ?? 40}px "Noto Sans CJK SC"`; g.textAlign = o.align ?? "center"; g.textBaseline = "middle";
    if (o.outline) { g.lineWidth = o.outline; g.lineJoin = "round"; g.strokeStyle = o.outlineCol ?? P.ink; g.strokeText(str, 0, 0); }
    g.fillStyle = o.fill ?? P.ink; g.fillText(str, 0, 0); g.restore();
  }
}

// —— 局部坐标下的形状点（纯函数）——
export function ell(cx: number, cy: number, rx: number, ry: number, n = 72, a0 = 0): Pt[] {
  const p: Pt[] = [];
  for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU; p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  return p;
}
export function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 24): Pt[] {
  const p: Pt[] = [];
  for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  return p;
}
/** Catmull-Rom 样条 */
export function spline(c: Pt[], closed = true, k = 8): Pt[] {
  const n = c.length, out: Pt[] = [], P_ = (i: number) => (closed ? c[(i + n) % n] : c[clamp(i, 0, n - 1)]);
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const p0 = P_(i - 1), p1 = P_(i), p2 = P_(i + 1), p3 = P_(i + 2);
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (d: 0 | 1) => 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(c[n - 1]);
  return out;
}
/** 圆角矩形 */
export function rr(x: number, y: number, w: number, h: number, r: number): Pt[] {
  r = Math.min(r, w / 2, h / 2);
  const p: Pt[] = [];
  const cs: [number, number, number][] = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]];
  for (const [cx, cy, a] of cs) for (let i = 0; i <= 6; i++) { const b = a + ((i / 6) * Math.PI) / 2; p.push([cx + Math.cos(b) * r, cy + Math.sin(b) * r]); }
  return p;
}
export const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
/** 二次曲线 a→b，控制点 c */
export function quad(a: Pt, c: Pt, b: Pt, n = 16): Pt[] {
  const p: Pt[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, v = 1 - t; p.push([v * v * a[0] + 2 * v * t * c[0] + t * t * b[0], v * v * a[1] + 2 * v * t * c[1] + t * t * b[1]]); }
  return p;
}
/** 面条肢体轮廓：a→b 二次曲线，bend 为垂直偏移，w0→w1 宽度，两端圆头 */
export function noodle(a: Pt, b: Pt, bend: number, w0: number, w1 = w0): Pt[] {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  const c: Pt = [(a[0] + b[0]) / 2 + nx * bend, (a[1] + b[1]) / 2 + ny * bend];
  const mid = quad(a, c, b, 14), L1: Pt[] = [], R1: Pt[] = [];
  for (let i = 0; i < mid.length; i++) {
    const p = mid[i], q2 = mid[Math.min(mid.length - 1, i + 1)], o = mid[Math.max(0, i - 1)];
    let tx = q2[0] - o[0], ty = q2[1] - o[1];
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const w = lerp(w0, w1, i / (mid.length - 1)) / 2;
    L1.push([p[0] - ty * w, p[1] + tx * w]); R1.push([p[0] + ty * w, p[1] - tx * w]);
  }
  const endA = Math.atan2(mid[mid.length - 1][1] - mid[mid.length - 2][1], mid[mid.length - 1][0] - mid[mid.length - 2][0]);
  const begA = Math.atan2(mid[1][1] - mid[0][1], mid[1][0] - mid[0][0]);
  const capB = arc(b[0], b[1], w1 / 2, w1 / 2, endA + Math.PI / 2, endA - Math.PI / 2, 8);
  const capA = arc(a[0], a[1], w0 / 2, w0 / 2, begA - Math.PI / 2, begA - Math.PI * 1.5, 8);
  return [...L1, ...capB, ...R1.reverse(), ...capA];
}
/** 沿中心线的带宽闭合轮廓（蒸汽、手指、长胳膊） */
export function ribbon(c: Pt[], w0: number, w1 = w0, caps = true): Pt[] {
  const n = c.length, L: Pt[] = [], R: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const w = lerp(w0, w1, i / (n - 1)) / 2;
    L.push([c[i][0] - dy * w, c[i][1] + dx * w]); R.push([c[i][0] + dy * w, c[i][1] - dx * w]);
  }
  if (!caps) return [...L, ...R.reverse()];
  const e = c[n - 1], e2 = c[n - 2], s0 = c[0], s1 = c[1];
  const aE = Math.atan2(e[1] - e2[1], e[0] - e2[0]), aS = Math.atan2(s1[1] - s0[1], s1[0] - s0[0]);
  return [...L, ...arc(e[0], e[1], w1 / 2, w1 / 2, aE + Math.PI / 2, aE - Math.PI / 2, 6), ...R.reverse(), ...arc(s0[0], s0[1], w0 / 2, w0 / 2, aS - Math.PI / 2, aS - Math.PI * 1.5, 6)];
}
/** 凸包 */
export function hull(ps: Pt[]): Pt[] {
  const p = ps.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [], up: Pt[] = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
/** 凸多边形圆角 */
export function roundPoly(pts: Pt[], r: number): Pt[] {
  const n = pts.length, out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const ra = Math.min(r, la * 0.45), rc = Math.min(r, lc * 0.45);
    const p0: Pt = [b[0] + ((a[0] - b[0]) / la) * ra, b[1] + ((a[1] - b[1]) / la) * ra], p1: Pt = [b[0] + ((c[0] - b[0]) / lc) * rc, b[1] + ((c[1] - b[1]) / lc) * rc];
    out.push(...quad(p0, b, p1, 5));
  }
  return out;
}
