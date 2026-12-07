// 路径工具：确定性随机、手剪抖动、平滑、折线 → SVG path d
export type Pt = [number, number];
export type Mat = [number, number, number, number, number, number];
export const TAU = Math.PI * 2;

const h2 = (x: number, y: number, s = 0) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
/** 确定性随机 0..1（同一 k、s 永远同一个数） */
export const rnd = (k: number, s = 0) => h2(k * 1.37 + 0.5, s * 2.11 + 0.3, 9.1);
export const pol = (r: number, a: number): Pt => [Math.cos(a) * r, Math.sin(a) * r];

/** 过中点的二次曲线平滑 → 折线 */
export function curve(pts: Pt[], closed = true, step = 3): Pt[] {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const out: Pt[] = [];
  const m = (i: number): Pt => { const a = pts[(i + n) % n], b = pts[(i + 1 + n) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  if (!closed) out.push(pts[0]);
  for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) {
    const s = closed ? m(i - 1) : i === 1 ? pts[0] : m(i - 1), c = pts[i], e = closed ? m(i) : i === n - 2 ? pts[n - 1] : m(i);
    const L = Math.hypot(c[0] - s[0], c[1] - s[1]) + Math.hypot(e[0] - c[0], e[1] - c[1]), k = Math.max(2, Math.ceil(L / step));
    for (let j = 0; j < k; j++) { const u = j / k, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), cc = u * u; out.push([a * s[0] + b * c[0] + cc * e[0], a * s[1] + b * c[1] + cc * e[1]]); }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}
/** 尖角折线加密（建筑、机器：直线段 + 抖动，不要平滑） */
export function densify(pts: Pt[], closed = true, step = 4): Pt[] {
  const o: Pt[] = [], n = pts.length, m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / step));
    for (let j = 0; j < k; j++) o.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  if (!closed) o.push(pts[n - 1]);
  return o;
}
/** 手剪的微小不齐：沿弧长的低频法向抖动（旧版 amp ≈ 0.35 单位） */
export function wob(poly: Pt[], amp = 0.35, seed = 1, freq = 0.09): Pt[] {
  let s = 0;
  return poly.map((p, i) => {
    if (i) s += Math.hypot(p[0] - poly[i - 1][0], p[1] - poly[i - 1][1]);
    const a = poly[Math.max(0, i - 1)], b = poly[Math.min(poly.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const x = s * freq, j = Math.floor(x), f = x - j, u = f * f * (3 - 2 * f);
    const nz = (rnd(j, seed) * (1 - u) + rnd(j + 1, seed) * u - 0.5) * 2 + (rnd(i, seed + 7) - 0.5) * 0.35;
    return [p[0] - (dy / l) * nz * amp, p[1] + (dx / l) * nz * amp] as Pt;
  });
}
/** 平滑 + 抖动（人物、动物、植物） */
export const P = (pts: Pt[], closed = true, amp = 0.35, seed = 1) => wob(curve(pts, closed), amp, seed);
/** 尖角 + 抖动（建筑） */
export const Pl = (pts: Pt[], closed = true, amp = 0.35, seed = 1) => wob(densify(pts, closed), amp, seed);

export function ellipsePoly(cx: number, cy: number, rx: number, ry: number, rot = 0, n = 40, a0 = 0, a1 = TAU): Pt[] {
  const o: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    o.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
  }
  return o;
}
const f = (v: number) => (Math.round(v * 100) / 100).toString();
/** 折线 → path d */
export function toD(poly: Pt[], closed = true): string {
  if (!poly.length) return "";
  let s = `M${f(poly[0][0])} ${f(poly[0][1])}`;
  for (let i = 1; i < poly.length; i++) s += `L${f(poly[i][0])} ${f(poly[i][1])}`;
  return closed ? s + "Z" : s;
}
export const circleD = (cx: number, cy: number, r: number) => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
export const rectD = (x: number, y: number, w: number, h: number) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`;
export const applyM = (M: Mat, p: Pt): Pt => [M[0] * p[0] + M[2] * p[1] + M[4], M[1] * p[0] + M[3] * p[1] + M[5]];
export const mul = (A: Mat, B: Mat): Mat => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
export const matStr = (M: Mat) => `matrix(${M.map(f).join(" ")})`;
