// 路径工具：平滑曲线、Catmull-Rom 加密、刻刀墨线（变宽收尖的填充线）、手刻抖动
import { clamp, vnoise } from "./theme";

export type Pt = [number, number];
const f = (n: number) => (Math.round(n * 10) / 10).toString();

/** 二次曲线串成的平滑路径（经过各点中点），closed 时闭合 */
export const smooth = (p: Pt[], closed = false): string => {
  const n = p.length;
  if (n < 2) return "";
  if (!closed) {
    let d = `M${f(p[0][0])} ${f(p[0][1])}`;
    for (let i = 1; i < n - 1; i++) d += `Q${f(p[i][0])} ${f(p[i][1])} ${f((p[i][0] + p[i + 1][0]) / 2)} ${f((p[i][1] + p[i + 1][1]) / 2)}`;
    return d + `L${f(p[n - 1][0])} ${f(p[n - 1][1])}`;
  }
  const m = (i: number): Pt => [(p[i % n][0] + p[(i + 1) % n][0]) / 2, (p[i % n][1] + p[(i + 1) % n][1]) / 2];
  const s = m(n - 1);
  let d = `M${f(s[0])} ${f(s[1])}`;
  for (let i = 0; i < n; i++) { const e = m(i); d += `Q${f(p[i][0])} ${f(p[i][1])} ${f(e[0])} ${f(e[1])}`; }
  return d + "Z";
};
/** 折线多边形 */
export const poly = (p: Pt[], closed = true): string =>
  p.map((q, i) => `${i ? "L" : "M"}${f(q[0])} ${f(q[1])}`).join("") + (closed ? "Z" : "");

/** Catmull-Rom 加密 */
export const dense = (p: Pt[], per = 8, closed = false): Pt[] => {
  const n = p.length, out: Pt[] = [], N = closed ? n : n - 1;
  const P = (i: number) => (closed ? p[(i + n) % n] : p[clamp(i, 0, n - 1)]);
  for (let i = 0; i < N; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
    for (let s = 0; s < per; s++) {
      const t = s / per, t2 = t * t, t3 = t2 * t;
      const k = (j: 0 | 1) => 0.5 * (2 * b[j] + (-a[j] + c[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * t3);
      out.push([k(0), k(1)]);
    }
  }
  if (!closed) out.push(p[n - 1]);
  return out;
};

export type CarveOpts = { taper?: [number, number]; seed?: number; jit?: number; closed?: boolean; per?: number };
/** 刻刀墨线：变宽填充线，两端收尖（taper 为两端收尖的长度比例），带低频粗细抖动（jit ±比例）。返回 path d，用 fill 画 */
export const carve = (pts: Pt[], w: number, o: CarveOpts = {}): string => {
  const { taper = [0.25, 0.25], seed = 1, jit = 0.22, closed = false, per = 6 } = o;
  const p = dense(pts, per, closed), n = p.length;
  if (n < 2) return "";
  const L = [0];
  for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const tot = L[n - 1] || 1, left: Pt[] = [], right: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const u = L[i] / tot;
    let prof = 1;
    if (!closed) {
      if (taper[0] > 0 && u < taper[0]) prof = Math.sin((u / taper[0]) * Math.PI / 2);
      if (taper[1] > 0 && u > 1 - taper[1]) prof = Math.min(prof, Math.sin(((1 - u) / taper[1]) * Math.PI / 2));
    }
    const ww = w * 0.5 * (0.25 + 0.75 * prof) * (1 + jit * (vnoise(L[i] * 0.035 + seed * 13.1) - 0.5) * 2);
    left.push([p[i][0] - dy * ww, p[i][1] + dx * ww]);
    right.push([p[i][0] + dy * ww, p[i][1] - dx * ww]);
  }
  return poly(left.concat(right.reverse()));
};
/** 手刻的轻微抖动（对点列做低频位移） */
export const wob = (pts: Pt[], amp = 2, seed = 1, fq = 0.02): Pt[] =>
  pts.map(([a, b]) => [
    a + (vnoise(a * fq + b * fq * 0.7 + seed * 7.3) - 0.5) * 2 * amp,
    b + (vnoise(b * fq + a * fq * 0.6 + seed * 3.1 + 50) - 0.5) * 2 * amp,
  ]);
/** 变宽肢体：折线 + 各点宽度 → 多边形点 */
export const limbPoly = (pts: Pt[], widths: number[]): Pt[] => {
  const L: Pt[] = [], R: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    L.push([pts[i][0] - (dy * widths[i]) / 2, pts[i][1] + (dx * widths[i]) / 2]);
    R.push([pts[i][0] + (dy * widths[i]) / 2, pts[i][1] - (dx * widths[i]) / 2]);
  }
  return L.concat(R.reverse());
};
/** 沿法线偏移一条曲线 */
export const offsetCurve = (pts: Pt[], d: number): Pt[] =>
  pts.map((p, i) => {
    const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)];
    const dx = q[0] - o[0], dy = q[1] - o[1], L = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / L) * d, p[1] + (dx / L) * d];
  });
