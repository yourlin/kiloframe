// 分版画布绘制工具（旧版 draw.js 的搬迁）。
// 画版是一张 RGB 画布：R = 版1 浓度，G = 版2，B = 版3。颜色写成浓度 [b, y, p]（0..1）。
// 普通绘制 = 挖空（后画的形状在三个版上都盖住先画的）；over() 里的绘制 = 只往对应版上加墨（叠印）。
// 这些函数只能在 <RisoPrint draw={...}> 的 draw 回调里调用（回调执行时 g 指向当前画版）。
import type { Dens } from "./theme";

type Ctx = CanvasRenderingContext2D;
export type Pt = number[];
export type InkLike = Dens | string;

/** 当前画版的 2D 上下文（draw 回调里直接用 g.beginPath()… 也可以） */
export let g: Ctx = null as unknown as Ctx;
/** 画版宽高（像素，= 视频宽高） */
export let W = 1920;
export let H = 1080;
let layerC: HTMLCanvasElement | null = null;
let LG: Ctx | null = null;

/** 由 RisoPrint 调用：切换当前画版 */
export function _bind(ctx: Ctx, w: number, h: number) {
  g = ctx; W = w; H = h;
  if (!layerC || layerC.width !== w || layerC.height !== h) {
    layerC = document.createElement("canvas");
    layerC.width = w; layerC.height = h;
    LG = layerC.getContext("2d");
  }
}

/** 全局版遮罩：[1,1,1] 全开；设成 [1,0,0] 时所有 ink() 只剩版1（"逐版演示"、旧印张用） */
export const S = { mask: [1, 1, 1] as Dens };
const c255 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
/** 浓度 → 画版颜色字符串 */
export const ink = (b = 0, y = 0, p = 0) => `rgb(${c255(b * S.mask[0])},${c255(y * S.mask[1])},${c255(p * S.mask[2])})`;
export const inkA = (a: Dens) => ink(a[0], a[1], a[2]);
const st = (c: InkLike) => (Array.isArray(c) ? inkA(c) : c);
/** 零墨 = 纸白（挖空用） */
export const PAPERINK: Dens = [0, 0, 0];

/** 整版铺一种浓度（默认全纸白），并复位变换 */
export function clear(c: Dens = [0, 0, 0]) {
  g.globalCompositeOperation = "source-over"; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = inkA(c); g.fillRect(0, 0, W, H);
}
/** 叠印：fn 里的绘制只加墨、不挖空（粉圆叠在蓝天上 → 紫） */
export function over(fn: () => void) {
  const o = g.globalCompositeOperation; g.globalCompositeOperation = "lighter"; fn(); g.globalCompositeOperation = o;
}
/** 角色层：先把 fn 画到透明层，再在画版上压一圈纸白挖空描边（halo px，12 个印），最后盖上。套色错位时描边会带出彩边，像真的陷印 */
export function layer(fn: () => void, halo = 5) {
  const L = LG as Ctx;
  L.setTransform(1, 0, 0, 1, 0, 0); L.globalCompositeOperation = "source-over"; L.clearRect(0, 0, W, H);
  const prev = g; L.setTransform(prev.getTransform()); g = L;
  try { fn(); } finally { g = prev; }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  if (halo > 0) {
    g.filter = "brightness(0)";
    const n = 12;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; g.drawImage(layerC as HTMLCanvasElement, Math.cos(a) * halo, Math.sin(a) * halo); }
    g.filter = "none";
  }
  g.drawImage(layerC as HTMLCanvasElement, 0, 0);
  g.restore();
}
/** 镜头推拉：以 (px, py) 为中心缩放 z，再平移 (dx, dy)。用完 g.setTransform(1,0,0,1,0,0) 复位 */
export const cam = (z: number, px: number, py: number, dx = 0, dy = 0) => g.setTransform(z, 0, 0, z, px * (1 - z) + dx, py * (1 - z) + dy);

export function fill(c: InkLike) { g.fillStyle = st(c); g.fill(); }
export function circle(x: number, y: number, r: number, c: InkLike) { g.beginPath(); g.arc(x, y, Math.max(0.01, r), 0, Math.PI * 2); fill(c); }
export function ellipse(x: number, y: number, rx: number, ry: number, rot: number, c: InkLike) { g.beginPath(); g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2); fill(c); }
export function rect(x: number, y: number, w: number, h: number, c: InkLike) { g.fillStyle = st(c); g.fillRect(x, y, w, h); }
export function rrect(x: number, y: number, w: number, h: number, r: number, c: InkLike) { g.beginPath(); g.roundRect(x, y, w, h, r); fill(c); }
export function poly(pts: Pt[], c: InkLike) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); fill(c); }
/** 平滑闭合形（二次曲线穿过各边中点） */
export function blobPath(pts: Pt[]) {
  const n = pts.length; g.beginPath();
  const m = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const s = m(pts[n - 1], pts[0]); g.moveTo(s[0], s[1]);
  for (let i = 0; i < n; i++) { const p = pts[i], q = m(p, pts[(i + 1) % n]); g.quadraticCurveTo(p[0], p[1], q[0], q[1]); }
  g.closePath();
}
export function blob(pts: Pt[], c: InkLike) { blobPath(pts); fill(c); }
export function line(pts: Pt[], w: number, c: InkLike, cap: CanvasLineCap = "round") {
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.lineWidth = w; g.lineCap = cap; g.lineJoin = "round"; g.strokeStyle = st(c); g.stroke();
}
/** 平滑开放曲线 */
export function curve(pts: Pt[], w: number, c: InkLike) {
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) { const q: Pt = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; g.quadraticCurveTo(pts[i][0], pts[i][1], q[0], q[1]); }
  const L = pts[pts.length - 1]; g.lineTo(L[0], L[1]);
  g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = st(c); g.stroke();
}
export function ring(x: number, y: number, r: number, w: number, c: InkLike) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.lineWidth = w; g.strokeStyle = st(c); g.stroke(); }
/** 胶囊段 a→b，宽 w；stripes = [颜色A, 颜色B, 条宽, 偏移] 时画垂直于段的条纹 */
export function limb(a: Pt, b: Pt, w: number, c: InkLike | null, stripes?: any[]) {
  if (!stripes) { line([a, b], w, c as InkLike); return; }
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx);
  g.save(); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]);
  g.lineWidth = w; g.lineCap = "round"; g.strokeStyle = inkA(stripes[0]); g.stroke();
  g.translate(a[0], a[1]); g.rotate(ang);
  g.beginPath(); g.arc(0, 0, w / 2, Math.PI / 2, Math.PI * 1.5); g.lineTo(L, -w / 2); g.arc(L, 0, w / 2, -Math.PI / 2, Math.PI / 2); g.closePath(); g.clip();
  g.fillStyle = inkA(stripes[1]);
  const sw = stripes[2], off = stripes[3] || 0;
  for (let x = -w + (off % (sw * 2)); x < L + w; x += sw * 2) g.fillRect(x, -w, sw, w * 2);
  g.restore();
}
/** 2 骨 IK：根 a、目标 t、段长 l1 l2、bend=+1/-1 弯向。返回 [关节, 末端] */
export function ik(a: Pt, t: Pt, l1: number, l2: number, bend = 1): [Pt, Pt] {
  const dx = t[0] - a[0], dy = t[1] - a[1]; let d = Math.hypot(dx, dy);
  const dmax = l1 + l2 - 0.01; if (d > dmax) d = dmax;
  const base = Math.atan2(dy, dx);
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const A = Math.acos(Math.max(-1, Math.min(1, cosA))) * bend;
  return [[a[0] + Math.cos(base + A) * l1, a[1] + Math.sin(base + A) * l1], [a[0] + Math.cos(base) * d, a[1] + Math.sin(base) * d]];
}
export const lerp2 = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const rot2 = (p: Pt, a: number): Pt => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];

/** 字体：只用系统的 Noto Sans CJK SC。weight 400/500/700/900 */
export const FONT = "'Noto Sans CJK SC', 'Noto Sans SC', sans-serif";
export const font = (weight: number, px: number) => `${weight} ${px}px ${FONT}`;
/** 在画版上写字（字是印在版上的，会跟着套色错位、带墨粒） */
export function text(s: string, x: number, y: number, f: string, c: InkLike, align: CanvasTextAlign = "left", base: CanvasTextBaseline = "alphabetic", track = 0) {
  g.font = f; g.fillStyle = st(c); g.textAlign = align; g.textBaseline = base;
  (g as Ctx & { letterSpacing: string }).letterSpacing = track ? `${track}px` : "0px";
  g.fillText(s, x, y);
  (g as Ctx & { letterSpacing: string }).letterSpacing = "0px";
}
/** 量字宽（同样的字体和字距） */
export function measure(s: string, f: string, track = 0) {
  g.font = f; (g as Ctx & { letterSpacing: string }).letterSpacing = track ? `${track}px` : "0px";
  const w = g.measureText(s).width; (g as Ctx & { letterSpacing: string }).letterSpacing = "0px"; return w;
}
/** 阶梯网点色带：从 y1（地平线）往上一层层铺 cols（riso 的"渐变"只有阶梯） */
export function bands(y0: number, y1: number, cols: Dens[], x0 = 0, w = W) {
  const n = cols.length, h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) rect(x0, y1 - (i + 1) * h - 1, w, h + 2, cols[i]);
}
