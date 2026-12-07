// 等距绘图引擎（SVG 输出）：真等距投影（30°），每个面按法线取三色调之一，立体物不描边。
// 世界坐标：x → 屏幕右下，y → 屏幕左下，z → 上；离观众越近 x + y + z 越大。
// 图元先排队，flush() 时排序后输出 SVG 元素：带包围盒的图元用“分离轴”拓扑排序（高物在矮物后面也不会穿帮），
// 其余按深度值排序。引擎本身不读时间：画面完全由调用方传入的参数决定。
import React from "react";
import { C30, S30, TAU, W as FW, H as FH, ColorInput, RGB, Tri, css, desaturate, mix, rgb, toTri } from "./theme";

export type V3 = [number, number, number];
export type V2 = [number, number];

/** 相机：cx/cy/cz 是放在画面中心（或 anchor）的世界点，k = 每个世界单位多少像素 */
export type IsoCamera = { x: number; y: number; z: number; k: number };

type Tf = { ox: number; oy: number; oz: number; c: number; s: number; sx: number; sy: number; sz: number; parent: Tf | null };
type BB = { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
type Item = { d: number; l: number; s: number; el: React.ReactNode; bb?: BB; sb?: [number, number, number, number] };

export type LocalTransform = { x?: number; y?: number; z?: number; rot?: number; s?: number; sx?: number; sy?: number; sz?: number };

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();
export const pstr = (pts: number[][]) => pts.map((p) => f1(p[0]) + "," + f1(p[1])).join(" ");

/** Newell 法线 */
export function normal(Wp: V3[]): V3 {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < Wp.length; i++) {
    const a = Wp[i], b = Wp[(i + 1) % Wp.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

export type FaceOpts = { out?: V3; both?: boolean; color?: string };

export class IsoEngine {
  cam: IsoCamera;
  /** 画面中心（相机对准的屏幕点） */
  cx: number;
  cy: number;
  /** 0..1：除 keep 的图元外都褪成暖灰 */
  desat = 0;
  /** 当前绘制的图元是否保留颜色（focus + context 的“这一个”） */
  keep = false;
  defs: React.ReactNode[] = [];
  private items: Item[] = [];
  private T: Tf | null = null;
  private stack: (Tf | null)[] = [];
  private seq = 0;
  private uid = 0;
  constructor(cam: IsoCamera, public id = "iso", opts: { cx?: number; cy?: number; width?: number; height?: number } = {}) {
    this.cam = cam;
    this.cx = opts.cx ?? (opts.width ?? FW) / 2;
    this.cy = opts.cy ?? (opts.height ?? FH) / 2;
    this.width = opts.width ?? FW;
    this.height = opts.height ?? FH;
  }
  width: number;
  height: number;
  nid(p = "u") {
    return `${this.id}-${p}${this.uid++}`;
  }
  key() {
    return this.uid++;
  }

  // ---------- 局部坐标系 ----------
  push(t: LocalTransform = {}) {
    this.stack.push(this.T);
    const s = t.s ?? 1;
    this.T = { ox: t.x ?? 0, oy: t.y ?? 0, oz: t.z ?? 0, c: Math.cos(t.rot ?? 0), s: Math.sin(t.rot ?? 0), sx: s * (t.sx ?? 1), sy: s * (t.sy ?? 1), sz: s * (t.sz ?? 1), parent: this.T };
  }
  pop() {
    this.T = this.stack.pop() ?? null;
  }
  /** 局部 → 世界 */
  w(x: number, y: number, z: number): V3 {
    let T = this.T;
    while (T) {
      const lx = x * T.sx, ly = y * T.sy;
      const X = lx * T.c - ly * T.s + T.ox, Y = lx * T.s + ly * T.c + T.oy;
      z = z * T.sz + T.oz;
      x = X;
      y = Y;
      T = T.parent;
    }
    return [x, y, z];
  }
  wn(nx: number, ny: number, nz: number): V3 {
    let T = this.T;
    while (T) {
      const X = nx * T.c - ny * T.s, Y = nx * T.s + ny * T.c;
      nx = X;
      ny = Y;
      T = T.parent;
    }
    return [nx, ny, nz];
  }
  /** 当前局部坐标系的平均缩放 */
  scale() {
    let k = 1, T = this.T;
    while (T) {
      k *= Math.cbrt(Math.abs(T.sx * T.sy * T.sz)) || 0;
      T = T.parent;
    }
    return k;
  }
  /** 世界 → 屏幕 */
  P(x: number, y: number, z: number): V2 {
    const c = this.cam, k = c.k, X = x - c.x, Y = y - c.y;
    return [this.cx + (X - Y) * C30 * k, this.cy + ((X + Y) * S30 - (z - c.z)) * k];
  }
  /** 局部 → 屏幕 */
  L(x: number, y: number, z: number): V2 {
    const p = this.w(x, y, z);
    return this.P(p[0], p[1], p[2]);
  }
  /** 屏幕 → 世界（落在高度 z 的平面上） */
  unP(sx: number, sy: number, z = 0): V2 {
    const c = this.cam, k = c.k;
    const u = (sx - this.cx) / (C30 * k), v = (sy - this.cy) / k + (z - c.z);
    return [v + u / 2 + c.x, v - u / 2 + c.y];
  }
  /** 颜色管线：desat 时除 keep 外都褪成暖灰 */
  col(c: string | RGB, a = 1) {
    const r = this.desat > 0 && !this.keep ? desaturate(c, this.desat) : rgb(c);
    return css(r, a);
  }
  shadeN(t3: Tri, n: V3): RGB {
    const wt = Math.max(n[2], 0), wl = Math.max(n[1], 0), wr = Math.max(n[0], 0), s = wt + wl + wr || 1;
    const A = rgb(t3[0]), B = rgb(t3[1]), C = rgb(t3[2]);
    return [(A[0] * wt + B[0] * wl + C[0] * wr) / s, (A[1] * wt + B[1] * wl + C[1] * wr) / s, (A[2] * wt + B[2] * wl + C[2] * wr) / s];
  }

  // ---------- 队列 ----------
  /** 加入一个已画好的元素。bb 为世界包围盒（有就参与拓扑排序） */
  add(depth: number, el: React.ReactNode, layer = 1, bb?: BB) {
    let sb: Item["sb"];
    if (bb) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const X of [bb.x0, bb.x1]) for (const Y of [bb.y0, bb.y1]) for (const Z of [bb.z0, bb.z1]) {
        const p = this.P(X, Y, Z);
        x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
      }
      sb = [x0, x1, y0, y1];
    }
    this.items.push({ d: depth, l: layer, s: this.seq++, el, bb, sb });
  }
  /** 局部包围盒 → 世界包围盒 */
  bbOf(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): BB {
    const out: BB = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 };
    for (const X of [x0, x1]) for (const Y of [y0, y1]) for (const Z of [z0, z1]) {
      const p = this.w(X, Y, Z);
      out.x0 = Math.min(out.x0, p[0]); out.x1 = Math.max(out.x1, p[0]);
      out.y0 = Math.min(out.y0, p[1]); out.y1 = Math.max(out.y1, p[1]);
      out.z0 = Math.min(out.z0, p[2]); out.z1 = Math.max(out.z1, p[2]);
    }
    return out;
  }
  /** 一个包围盒是否在画面里（粗略） */
  visible(bb: BB) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const X of [bb.x0, bb.x1]) for (const Y of [bb.y0, bb.y1]) for (const Z of [bb.z0, bb.z1]) {
      const p = this.P(X, Y, Z);
      x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
    }
    return x1 > -40 && x0 < this.width + 40 && y1 > -40 && y0 < this.height + 40;
  }
  /** 一个局部 3D 多边形 → SVG polygon（按法线取色，背面剔除） */
  face(pts: V3[], t3: Tri, o: FaceOpts = {}): React.ReactElement | null {
    const Wp = pts.map((p) => this.w(p[0], p[1], p[2]));
    let n = normal(Wp);
    if (o.out) {
      const q = this.wn(o.out[0], o.out[1], o.out[2]);
      if (n[0] * q[0] + n[1] * q[1] + n[2] * q[2] < 0) n = [-n[0], -n[1], -n[2]];
    }
    if (!o.both && n[0] + n[1] + n[2] <= 1e-6) return null;
    const nn: V3 = n[0] + n[1] + n[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
    const fill = o.color ? this.col(o.color) : this.col(this.shadeN(t3, nn));
    return <polygon key={this.key()} points={pstr(Wp.map((p) => this.P(p[0], p[1], p[2])))} fill={fill} stroke={fill} strokeWidth={0.8} strokeLinejoin="round" />;
  }
  private depthOf(x: number, y: number, z: number) {
    const p = this.w(x, y, z);
    return p[0] + p[1] + p[2];
  }

  // ---------- 图元 ----------
  /** 轴对齐方块。x,y,z 是左后下角，w×d×h 是尺寸。decal(box) 在面上加细节（窗户、刻线），画在方块之后 */
  box(x: number, y: number, z: number, w: number, d: number, h: number, color: ColorInput, o: { layer?: number; skip?: number[]; faceColor?: (string | undefined)[]; decal?: (e: IsoEngine) => React.ReactNode; bias?: number; opacity?: number } = {}) {
    if (w <= 0 || d <= 0 || h <= 0) return;
    const tt = toTri(color);
    const bb = this.bbOf(x, y, z, x + w, y + d, z + h);
    if (!this.visible(bb)) return;
    const X = x + w, Y = y + d, Z = z + h;
    const F: V3[][] = [
      [[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]],
      [[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]],
      [[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]],
      [[x, y, z], [x, y, Z], [X, y, Z], [X, y, z]],
      [[x, y, z], [x, Y, z], [x, Y, Z], [x, y, Z]],
      [[x, y, z], [X, y, z], [X, Y, z], [x, Y, z]],
    ];
    const OUT: V3[] = [[0, 0, 1], [0, 1, 0], [1, 0, 0], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
    const els: React.ReactNode[] = [];
    for (let i = 0; i < 6; i++) {
      if (o.skip?.includes(i)) continue;
      const e = this.face(F[i], tt, { out: OUT[i], color: o.faceColor?.[i] });
      if (e) els.push(e);
    }
    if (o.decal) els.push(<React.Fragment key={this.key()}>{o.decal(this)}</React.Fragment>);
    this.add(this.depthOf(x + w / 2, y + d / 2, z + h / 2) + (o.bias ?? 0), <g key={this.key()} opacity={o.opacity}>{els}</g>, o.layer ?? 1, o.bias ? undefined : bb);
  }
  /** 竖直挤出任意脚印多边形（局部 xy），从 z 到 z+h */
  prism(pts: number[][], z: number, h: number, color: ColorInput, o: { layer?: number; topColor?: string; top?: boolean; bias?: number; noBB?: boolean } = {}) {
    const tt = toTri(color);
    let cx = 0, cy = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    pts.forEach((p) => { cx += p[0] / pts.length; cy += p[1] / pts.length; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
    const bb = this.bbOf(x0, y0, z, x1, y1, z + Math.max(h, 0.001));
    if (!this.visible(bb)) return;
    const n = pts.length, Z = z + h, sides: [number, V3[], V3][] = [];
    let area = 0;
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const sg = area >= 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const f: V3[] = [[a[0], a[1], z], [b[0], b[1], z], [b[0], b[1], Z], [a[0], a[1], Z]];
      const m = this.w((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
      sides.push([m[0] + m[1], f, [(b[1] - a[1]) * sg, -(b[0] - a[0]) * sg, 0]]);
    }
    sides.sort((A, B) => A[0] - B[0]);
    const els: React.ReactNode[] = [];
    if (h > 0) for (const [, f, out] of sides) { const e = this.face(f, tt, { out }); if (e) els.push(e); }
    if (o.top !== false) { const e = this.face(pts.map((p) => [p[0], p[1], Z] as V3), tt, { both: true, color: o.topColor }); if (e) els.push(e); }
    this.add(this.depthOf(cx, cy, z + h / 2) + (o.bias ?? 0), <g key={this.key()}>{els}</g>, o.layer ?? 1, o.noBB || o.bias ? undefined : bb);
  }
  /** 竖立圆柱（底面圆心 x,y，底 z，半径 r，高 h） */
  cyl(x: number, y: number, z: number, r: number, h: number, color: ColorInput, o: { n?: number; layer?: number; topColor?: string; bias?: number } = {}) {
    const n = o.n ?? 36, pts: number[][] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); }
    this.prism(pts, z, h, color, o);
  }
  /** 横躺圆柱：轴沿 x 或 y；x,y,z 是起始端截面圆心，len 为长度 */
  cylH(x: number, y: number, z: number, r: number, len: number, color: ColorInput, o: { axis?: "x" | "y"; n?: number; layer?: number; capColor?: string; bias?: number } = {}) {
    const tt = toTri(color), n = o.n ?? 24, axis = o.axis ?? "x";
    const bb = axis === "x" ? this.bbOf(x, y - r, z - r, x + len, y + r, z + r) : this.bbOf(x - r, y, z - r, x + r, y + len, z + r);
    if (!this.visible(bb)) return;
    const ring: V3[] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, u = Math.cos(a) * r, v = Math.sin(a) * r; ring.push(axis === "x" ? [0, u, v] : [u, 0, v]); }
    const off: V3 = axis === "x" ? [len, 0, 0] : [0, len, 0];
    const A = ring.map((p) => [p[0] + x, p[1] + y, p[2] + z] as V3), B = A.map((p) => [p[0] + off[0], p[1] + off[1], p[2] + off[2]] as V3);
    const sides: [number, V3[], V3][] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const q = this.w((A[i][0] + B[j][0]) / 2, (A[i][1] + B[j][1]) / 2, (A[i][2] + B[j][2]) / 2);
      sides.push([q[0] + q[1] + q[2], [A[i], A[j], B[j], B[i]], ring[i].map((v, k) => v + ring[j][k]) as V3]);
    }
    sides.sort((P, Q) => P[0] - Q[0]);
    const ax: V3 = axis === "x" ? [1, 0, 0] : [0, 1, 0];
    const els: React.ReactNode[] = [];
    const e0 = this.face(A, tt, { out: [-ax[0], -ax[1], 0] }); if (e0) els.push(e0);
    for (const [, f, out] of sides) { const e = this.face(f, tt, { out }); if (e) els.push(e); }
    const e1 = this.face(B, tt, { out: ax, color: o.capColor }); if (e1) els.push(e1);
    this.add(this.depthOf(x + off[0] / 2, y + off[1] / 2, z) + (o.bias ?? 0), <g key={this.key()}>{els}</g>, o.layer ?? 1, o.bias ? undefined : bb);
  }
  /** 竖立圆锥 / 棱锥（n 边） */
  cone(x: number, y: number, z: number, r: number, h: number, color: ColorInput, o: { n?: number; layer?: number; rot?: number } = {}) {
    const tt = toTri(color), n = o.n ?? 24, fs: [number, V3[], V3][] = [];
    const bb = this.bbOf(x - r, y - r, z, x + r, y + r, z + h);
    if (!this.visible(bb)) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (o.rot ?? 0), b = ((i + 1) / n) * TAU + (o.rot ?? 0);
      const f: V3[] = [[x + Math.cos(a) * r, y + Math.sin(a) * r, z], [x + Math.cos(b) * r, y + Math.sin(b) * r, z], [x, y, z + h]];
      const m = this.w(x + Math.cos((a + b) / 2) * r, y + Math.sin((a + b) / 2) * r, z);
      fs.push([m[0] + m[1], f, [Math.cos((a + b) / 2), Math.sin((a + b) / 2), r / h]]);
    }
    fs.sort((A, B) => A[0] - B[0]);
    const els: React.ReactNode[] = [];
    for (const [, f, out] of fs) { const e = this.face(f, tt, { out }); if (e) els.push(e); }
    this.add(this.depthOf(x, y, z + h / 3), <g key={this.key()}>{els}</g>, o.layer ?? 1, bb);
  }
  /** 球：平涂圆盘 + 左上亮帽 + 右侧暗月牙 */
  sphere(x: number, y: number, z: number, r: number, color: ColorInput, o: { layer?: number; squash?: number } = {}) {
    const tt = toTri(color);
    const [sx, sy] = this.L(x, y, z), R = r * this.cam.k * this.scale(), q = o.squash ?? 1;
    if (R < 0.4) return;
    const id = this.nid("sp");
    const el = (
      <g key={this.key()}>
        <defs><clipPath id={id}><ellipse cx={sx} cy={sy} rx={R} ry={R * q} /></clipPath></defs>
        <ellipse cx={sx} cy={sy} rx={R} ry={R * q} fill={this.col(tt[1])} />
        <g clipPath={`url(#${id})`}>
          <ellipse cx={sx + R * 0.62} cy={sy + R * 0.28} rx={R * 1.02} ry={R * 1.1} fill={this.col(tt[2])} />
          <ellipse cx={sx - R * 0.28} cy={sy - R * 0.55} rx={R * 0.9} ry={R * 0.72} fill={this.col(tt[0])} />
        </g>
      </g>
    );
    const bb = this.bbOf(x - r, y - r, z - r, x + r, y + r, z + r);
    this.add(this.depthOf(x, y, z), el, o.layer ?? 1, bb);
  }
  /**
   * 把任意 2D 轮廓挤出成立体：plane 'xy' 平躺（u→+x, v→+y，向 +z 挤出），
   * 'xz' 立着面朝 +y（u→+x, v→+z，向 +y 挤出），'yz' 立着面朝 +x（u→+y, v→+z，向 +x 挤出）。
   */
  extrude(pts2d: number[][], plane: "xy" | "xz" | "yz", origin: V3, depth: number, color: ColorInput, o: { layer?: number; frontColor?: string } = {}) {
    const tt = toTri(color);
    const map = (u: number, v: number, e: number): V3 =>
      plane === "xy" ? [origin[0] + u, origin[1] + v, origin[2] + e] : plane === "xz" ? [origin[0] + u, origin[1] + e, origin[2] + v] : [origin[0] + e, origin[1] + u, origin[2] + v];
    const n = pts2d.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const a = pts2d[i], b = pts2d[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const sg = area >= 0 ? 1 : -1;
    const eAxis: V3 = plane === "xy" ? [0, 0, 1] : plane === "xz" ? [0, 1, 0] : [1, 0, 0];
    const els: [number, React.ReactElement | null][] = [];
    const sides: [number, V3[], V3][] = [];
    for (let i = 0; i < n; i++) {
      const a = pts2d[i], b = pts2d[(i + 1) % n];
      const f = [map(a[0], a[1], 0), map(b[0], b[1], 0), map(b[0], b[1], depth), map(a[0], a[1], depth)];
      const du = b[0] - a[0], dv = b[1] - a[1];
      const out2 = [dv * sg, -du * sg];
      const out = map(out2[0], out2[1], 0).map((v, k) => v - map(0, 0, 0)[k]) as V3;
      const m = f.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]);
      sides.push([this.depthOf(m[0], m[1], m[2]), f, out]);
    }
    sides.sort((A, B) => A[0] - B[0]);
    const back = this.face(pts2d.map((p) => map(p[0], p[1], 0)), tt, { out: [-eAxis[0], -eAxis[1], -eAxis[2]] });
    els.push([0, back]);
    for (const [d, f, out] of sides) els.push([d, this.face(f, tt, { out })]);
    els.push([0, this.face(pts2d.map((p) => map(p[0], p[1], depth)), tt, { out: eAxis, color: o.frontColor })]);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    pts2d.forEach((p) => { u0 = Math.min(u0, p[0]); u1 = Math.max(u1, p[0]); v0 = Math.min(v0, p[1]); v1 = Math.max(v1, p[1]); });
    const A = map(u0, v0, 0), B = map(u1, v1, depth);
    const bb = this.bbOf(Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.min(A[2], B[2]), Math.max(A[0], B[0]), Math.max(A[1], B[1]), Math.max(A[2], B[2]));
    if (!this.visible(bb)) return;
    const c = map((u0 + u1) / 2, (v0 + v1) / 2, depth / 2);
    this.add(this.depthOf(c[0], c[1], c[2]), <g key={this.key()}>{els.map((e) => e[1])}</g>, o.layer ?? 1, bb);
  }
  /** 平面多边形（贴在高度 z 的平面上）。默认 layer 0：在所有立体物之下（地面贴花、站台虚线框） */
  flat(pts: number[][], z: number, color: string | null, o: { layer?: number; depth?: number; stroke?: string; lw?: number; dash?: string; a?: number } = {}) {
    const sp = pts.map((p) => this.L(p[0], p[1], z));
    const el = <polygon key={this.key()} points={pstr(sp)} fill={color ? this.col(color, o.a ?? 1) : "none"} stroke={o.stroke ? this.col(o.stroke) : "none"} strokeWidth={o.lw ?? 2} strokeDasharray={o.dash} strokeLinejoin="round" />;
    this.add(o.depth ?? this.depthOf(pts[0][0], pts[0][1], z), el, o.layer ?? 0);
  }
  /** 3D 折线（屏幕线宽 lw px）。p = 画出进度 0..1 */
  line3(pts: V3[], color: string, lw = 2, o: { dash?: string; off?: number; p?: number; layer?: number; depth?: number; a?: number } = {}) {
    const sp = partial(pts.map((p) => this.L(p[0], p[1], p[2])), o.p ?? 1);
    if (sp.length < 2) return;
    const m = pts[pts.length >> 1];
    const el = <polyline key={this.key()} points={pstr(sp)} fill="none" stroke={this.col(color, o.a ?? 1)} strokeWidth={lw} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={o.dash} strokeDashoffset={o.off ?? 0} />;
    this.add(o.depth ?? this.depthOf(m[0], m[1], m[2]), el, o.layer ?? 2);
  }
  /** 屏幕空间元素挂在世界点上，参与深度排序；fn(sx, sy, k) 返回 SVG 元素 */
  at(x: number, y: number, z: number, fn: (sx: number, sy: number, k: number) => React.ReactNode, o: { layer?: number; r?: number } = {}) {
    const [sx, sy] = this.L(x, y, z);
    const r = o.r ?? 0.3;
    const bb = this.bbOf(x - r, y - r, z, x + r, y + r, z + r);
    this.add(this.depthOf(x, y, z), <g key={this.key()}>{fn(sx, sy, this.cam.k * this.scale())}</g>, o.layer ?? 1, bb);
  }
  /** 等距立体字：plane 'xy' 平躺、'xz' 立着面朝 +y、'yz' 立着面朝 +x；size 为世界单位字高，extrude 为挤出厚度 */
  text3(str: string, x: number, y: number, z: number, o: { plane?: "xy" | "xz" | "yz"; size?: number; extrude?: number; color?: ColorInput; weight?: number; font?: string; anchor?: "start" | "middle" | "end"; layer?: number; track?: number } = {}) {
    const k = this.cam.k * this.scale(), size = o.size ?? 2, plane = o.plane ?? "xz", ex = o.extrude ?? 0, t3 = toTri(o.color ?? "#CF5140");
    let u: number[], v: number[], e: number[];
    if (plane === "xy") { u = [C30, -S30]; v = [C30, S30]; e = [0, -1]; }
    else if (plane === "xz") { u = [C30, S30]; v = [0, 1]; e = [-C30, S30]; }
    else { u = [C30, -S30]; v = [0, 1]; e = [C30, S30]; }
    const [sx, sy] = this.L(x, y, z), sc = (size * k) / 100, steps = Math.max(1, Math.min(48, Math.ceil((ex * k) / 1.5)));
    const els: React.ReactNode[] = [];
    for (let i = 0; i <= steps; i++) {
      const f = (i / steps) * ex * k;
      const fill = this.col(i === steps ? t3[0] : i < steps * 0.5 ? t3[2] : t3[1]);
      els.push(
        <text key={i} transform={`matrix(${u[0] * sc},${u[1] * sc},${v[0] * sc},${v[1] * sc},${f1(sx + e[0] * f)},${f1(sy + e[1] * f)})`} fontFamily={o.font ?? '"Noto Sans CJK SC", sans-serif'} fontWeight={o.weight ?? 700} fontSize={100} textAnchor={o.anchor ?? "start"} letterSpacing={o.track ?? 0} fill={fill} stroke={i === steps ? "none" : fill} strokeWidth={i === steps ? 0 : 1.2}>
          {str}
        </text>,
      );
    }
    this.add(this.depthOf(x, y, z), <g key={this.key()}>{els}</g>, o.layer ?? 1);
  }

  // ---------- 输出 ----------
  /** 排序并输出 SVG 元素（同一引擎可以多次 flush，例如先画世界、再画前景） */
  flush(): React.ReactElement {
    const it = this.items;
    this.items = [];
    const order = sortItems(it);
    const d = this.defs;
    this.defs = [];
    return (
      <g key={this.nid("f")}>
        {d.length ? <defs>{d}</defs> : null}
        {order.map((i, n) => (
          <React.Fragment key={n}>{i.el}</React.Fragment>
        ))}
      </g>
    );
  }
}

// ---------- 排序：图层 → 分离轴拓扑 → 深度 ----------
const EPS = 1e-4;
function behind(a: BB, b: BB): -1 | 0 | 1 {
  // -1: a 在 b 后面（先画 a）；1: b 在 a 后面；0: 无法判断（相交）
  if (a.x1 <= b.x0 + EPS) return -1;
  if (b.x1 <= a.x0 + EPS) return 1;
  if (a.y1 <= b.y0 + EPS) return -1;
  if (b.y1 <= a.y0 + EPS) return 1;
  if (a.z1 <= b.z0 + EPS) return -1;
  if (b.z1 <= a.z0 + EPS) return 1;
  return 0;
}
function sortItems(items: Item[]): Item[] {
  const byLayer = new Map<number, Item[]>();
  for (const i of items) {
    if (!byLayer.has(i.l)) byLayer.set(i.l, []);
    byLayer.get(i.l)!.push(i);
  }
  const out: Item[] = [];
  for (const l of [...byLayer.keys()].sort((a, b) => a - b)) {
    const arr = byLayer.get(l)!.sort((a, b) => a.d - b.d || a.s - b.s);
    const n = arr.length;
    if (n < 2) { out.push(...arr); continue; }
    const indeg = new Array(n).fill(0), adj: number[][] = arr.map(() => []);
    for (let i = 0; i < n; i++) {
      const A = arr[i];
      if (!A.bb || !A.sb) continue;
      for (let j = i + 1; j < n; j++) {
        const B = arr[j];
        if (!B.bb || !B.sb) continue;
        if (A.sb[1] < B.sb[0] || B.sb[1] < A.sb[0] || A.sb[3] < B.sb[2] || B.sb[3] < A.sb[2]) continue;
        const r = behind(A.bb, B.bb);
        if (r === -1) { adj[i].push(j); indeg[j]++; }
        else if (r === 1) { adj[j].push(i); indeg[i]++; }
      }
    }
    // Kahn：在所有“可以画”的里面总是先画深度最小的；有环时取剩余中深度最小的打破
    const done = new Array(n).fill(false);
    let remaining = n;
    while (remaining > 0) {
      let pick = -1;
      for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0) { pick = i; break; }
      if (pick < 0) for (let i = 0; i < n; i++) if (!done[i]) { pick = i; break; }
      done[pick] = true;
      remaining--;
      out.push(arr[pick]);
      for (const j of adj[pick]) indeg[j]--;
    }
  }
  return out;
}

// ---------- 折线工具 ----------
/** 屏幕折线截取前 p 比例 */
export function partial(pts: number[][], p: number): number[][] {
  if (p >= 1) return pts;
  if (p <= 0) return [];
  let L = 0;
  const d: number[] = [];
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); d.push(l); L += l; }
  let rem = L * p;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (rem >= d[i - 1]) { out.push(pts[i]); rem -= d[i - 1]; continue; }
    const f = rem / (d[i - 1] || 1);
    out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]);
    break;
  }
  return out;
}
/** 沿 3D 折线取点（p = 0..1，按长度） */
export function along(pts: V3[], p: number): V3 {
  let L = 0;
  const d: number[] = [];
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); d.push(l); L += l; }
  let rem = L * Math.max(0, Math.min(1, p));
  for (let i = 1; i < pts.length; i++) {
    if (rem > d[i - 1] && i < pts.length - 1) { rem -= d[i - 1]; continue; }
    const f = Math.max(0, Math.min(1, rem / (d[i - 1] || 1)));
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f, pts[i - 1][2] + (pts[i][2] - pts[i - 1][2]) * f];
  }
  return pts[pts.length - 1];
}
export { mix };
