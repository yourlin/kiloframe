// 民间剪纸纹样库：每个函数返回一段 SVG path d（要剪掉的形状）。
// 用法：<Piece …><Add d={外形}/><Cut d={sawRow(…)}/></Piece>。坐标就是片自己的坐标。
import { Pt, TAU, curve, circleD, toD } from "./geom";

type Samp = { x: number; y: number; nx: number; ny: number; tx: number; ty: number; s: number };
const r2 = (v: number) => Math.round(v * 100) / 100;
/** 折线按弧长重采样（法线指向行进方向左侧） */
export function along(pts: Pt[], step: number): Samp[] {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1], n = Math.max(1, Math.round(tot / step)), out: Samp[] = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = (tot * k) / n;
    while (j < pts.length - 2 && L[j + 1] < s) j++;
    const u = (s - L[j]) / (L[j + 1] - L[j] || 1), a = pts[j], b = pts[j + 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    out.push({ x: a[0] + dx * u, y: a[1] + dy * u, nx: dy / l, ny: -dx / l, tx: dx / l, ty: dy / l, s });
  }
  return out;
}
/** 锯齿纹：沿线剪一排细长三角孔（尖朝 side 侧），留下一根根红色细齿。h 齿高，sp 间距 */
export function sawRow(pts: Pt[], h = 10, sp = 6, side = 1, gapFrac = 0.78): string {
  const S = along(pts, sp);
  let d = "";
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i], b = S[i + 1], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, hw = gapFrac / 2;
    d += toD([[a.x + (b.x - a.x) * (0.5 - hw), a.y + (b.y - a.y) * (0.5 - hw)], [a.x + (b.x - a.x) * (0.5 + hw), a.y + (b.y - a.y) * (0.5 + hw)], [mx + a.nx * h * side, my + a.ny * h * side]]);
  }
  return d;
}
/** 锯齿边：把一条边变成锯齿轮廓（返回折线，拼进外轮廓用）。jit = 齿高的随机起伏 */
export function sawEdge(pts: Pt[], h = 12, sp = 14, side = 1, jit = 0, seed = 0): Pt[] {
  return along(pts, sp / 2).map((p, i) => {
    const k = i % 2 ? h * side * (1 + jit * (Math.sin(i * 12.9898 + seed) * 0.5)) : 0;
    return [p.x + p.nx * k, p.y + p.ny * k] as Pt;
  });
}
/** 月牙孔的轮廓点：圆心 c、半径 r、弧段 a0..a1、最大厚度 t（中间厚两头尖） */
export function crescentPts(cx: number, cy: number, r: number, a0: number, a1: number, t: number, n = 18): Pt[] {
  const o: Pt[] = [], ins: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = a0 + (a1 - a0) * u, k = Math.sin(Math.PI * u);
    o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    ins.push([cx + Math.cos(a) * (r - t * k), cy + Math.sin(a) * (r - t * k)]);
  }
  return o.concat(ins.reverse());
}
export const crescent = (cx: number, cy: number, r: number, a0: number, a1: number, t: number) => toD(crescentPts(cx, cy, r, a0, a1, t));
/** 月牙纹（鳞片、被面）：错位排列的月牙孔，铺满 x0..x1 × y0..y1（外面用 clip 或外形限定） */
export function crescentRows(x0: number, y0: number, x1: number, y1: number, r = 12, t = 4, rot = 0, span = 0.7): string {
  const c = Math.cos(rot), s = Math.sin(rot);
  let d = "", row = 0;
  for (let y = y0 - r; y < y1 + r * 2; y += r * 1.05, row++)
    for (let x = x0 - r * 2 + (row % 2) * r; x < x1 + r * 2; x += r * 2)
      d += toD(crescentPts(0, 0, r, Math.PI * (0.5 - span / 2), Math.PI * (0.5 + span / 2), t, 12).map(([u, v]) => [x + u * c - v * s, y + u * s + v * c] as Pt));
  return d;
}
/** 锥形刻线：两头尖的细缝（剪纸刻线的典型形状）。closed = 等宽 */
export function taperD(pts: Pt[], w: number, closed = false): string {
  const n = pts.length;
  if (n < 2) return "";
  const L: Pt[] = [], R: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const k = closed ? 1 : Math.sin(Math.PI * (i / (n - 1))) * 0.92 + 0.08, ww = (w * k) / 2;
    L.push([pts[i][0] - (dy / l) * ww, pts[i][1] + (dx / l) * ww]);
    R.push([pts[i][0] + (dy / l) * ww, pts[i][1] - (dx / l) * ww]);
  }
  return toD(L.concat(R.reverse()));
}
/** 平滑后再刻的锥形刻线（给几个控制点） */
export const taper = (pts: Pt[], w: number) => taperD(curve(pts, false, 2), w);
/** 旋涡纹：渐细的螺线刻线 + 末端小圆孔。turns 圈数，dir = ±1 */
export function swirl(cx: number, cy: number, r: number, turns = 2.2, w = 4, rot = 0, dir = 1): string {
  const pts: Pt[] = [], n = Math.ceil(turns * 36);
  for (let i = 0; i <= n; i++) { const u = i / n, a = rot + dir * u * turns * TAU, rr = r * (1 - u * 0.92); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
  const e = pts[pts.length - 1];
  return taperD(pts, w) + circleD(e[0], e[1], w * 0.7);
}
/** 双旋（动物关节的"涡"）：S 形双螺线 */
export function doubleSwirl(cx: number, cy: number, r: number, w = 5, rot = 0): string {
  return swirl(cx + Math.cos(rot) * r * 0.5, cy + Math.sin(rot) * r * 0.5, r * 0.5, 1.6, w, rot + Math.PI, 1) + swirl(cx - Math.cos(rot) * r * 0.5, cy - Math.sin(rot) * r * 0.5, r * 0.5, 1.6, w, rot, 1);
}
/** 云纹：一个主卷 + 一个反向小卷 */
export function cloudCut(cx: number, cy: number, r: number, w = 3, rot = 0, flip = 1): string {
  return swirl(cx, cy, r, 1.4, w, rot, flip) + swirl(cx + Math.cos(rot + flip * 2.2) * r * 1.25, cy + Math.sin(rot + flip * 2.2) * r * 1.25, r * 0.55, 1.2, w * 0.8, rot + Math.PI, -flip);
}
/** 梅花孔：五瓣圆 */
export function plum(cx: number, cy: number, r: number, rot = -Math.PI / 2): string {
  let d = "";
  for (let k = 0; k < 5; k++) { const a = rot + (k * TAU) / 5; d += circleD(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62, r * 0.42); }
  return d;
}
/** 花瓣团：n 片水滴形花瓣孔 + 中心孔（腮红、胸前团花、横批端头） */
export function rosette(cx: number, cy: number, r: number, n = 6, rot = 0, core = 0.18): string {
  let d = "";
  for (let k = 0; k < n; k++) {
    const a = rot + (k * TAU) / n, ca = Math.cos(a), sa = Math.sin(a), r0 = r * (core + 0.08), r1 = r, wd = r * Math.sin(Math.PI / n) * 0.72;
    const Q = (u: number, v: number) => `${r2(cx + ca * u - sa * v)} ${r2(cy + sa * u + ca * v)}`;
    d += `M${Q(r0, 0)}Q${Q((r0 + r1) * 0.5, wd * 1.25)} ${Q(r1, 0)}Q${Q((r0 + r1) * 0.5, -wd * 1.25)} ${Q(r0, 0)}Z`;
  }
  return d + circleD(cx, cy, r * core * 0.55);
}
/** 铜钱孔：圆孔里留方形。返回 {cut, keep}：先 <Cut d={cut}/> 再 <Add d={keep}/> */
export const coin = (cx: number, cy: number, r: number) => ({ cut: circleD(cx, cy, r), keep: `M${r2(cx - r * 0.4)} ${r2(cy - r * 0.4)}h${r2(r * 0.8)}v${r2(r * 0.8)}h${r2(-r * 0.8)}Z` });
/** 一排小圆孔 */
export const dots = (pts: Pt[], r: number) => pts.map(([x, y]) => circleD(x, y, r)).join("");
/** 平行刻线（头发丝、衣褶）：沿 base 曲线偏移 n 条 */
export function strands(base: Pt[], n: number, gap: number, w: number, len0 = 0, len1 = 1): string {
  let d = "";
  for (let k = 0; k < n; k++) {
    const pts = base.map(([x, y], i) => { const a = base[Math.max(0, i - 1)], b = base[Math.min(base.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [x + (dy / l) * gap * k, y - (dx / l) * gap * k] as Pt; });
    d += taperD(pts.slice(Math.floor(pts.length * len0), Math.ceil(pts.length * len1)), w);
  }
  return d;
}
