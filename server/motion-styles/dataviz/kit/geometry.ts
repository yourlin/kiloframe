// 路径几何：重采样、二次曲线、批注圈、涂鸦。点是 [x, y]（世界单位）。
export type Pt = [number, number];

/** 按步长重采样折线，返回点、累计长度和总长 */
export const resample = (pts: Pt[], step = 3) => {
  const out: Pt[] = [pts[0]], L = [0];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(d / step));
    for (let k = 1; k <= n; k++) { acc += d / n; out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]); L.push(acc); }
  }
  return { pts: out, len: L, total: acc };
};
/** 沿折线走到比例 u（0..1）处的点 */
export const pointAt = (pts: Pt[], u: number): Pt => {
  const R = resample(pts, 2), L = R.total * Math.min(1, Math.max(0, u));
  let j = 0;
  while (j < R.len.length - 1 && R.len[j] < L) j++;
  return R.pts[j];
};
export const quadPath = (a: Pt, c: Pt, b: Pt, n = 24): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]] as Pt; });
/** 批注引线：从 a（文字）到 b（数据点）的弯曲线，bend 0.22 */
export const leaderPath = (a: Pt, b: Pt, bend = 0.22): Pt[] => {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
  return quadPath(a, [mx - dy * bend, my + dx * bend], b);
};
/** 不闭合的手绘圈：1.12 圈，半径逐渐变大一点 */
export const ringPath = (x: number, y: number, r: number, seed = 1, turns = 1.12, a0 = -2.2): Pt[] => {
  const n = 48, out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = a0 + t * turns * Math.PI * 2, rr = r * (1 + 0.08 * Math.sin(t * 5 + seed) + t * 0.06);
    out.push([x + Math.cos(a) * rr * 1.08, y + Math.sin(a) * rr]);
  }
  return out;
};
/** 三卷小浪（大海、旅行） */
export const wavePath = (x: number, y: number, s = 1): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i <= 90; i++) { const t = i / 90, X = x + t * 66 * s, ph = t * Math.PI * 6; out.push([X + Math.sin(ph) * 3 * s, y - Math.abs(Math.sin(ph / 2)) * 9 * s + Math.cos(ph) * 2 * s]); }
  return out;
};
/** 空心小心（亲人、喜欢） */
export const heartPath = (x: number, y: number, s = 1): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i <= 60; i++) {
    const t = -Math.PI + (i / 60) * Math.PI * 2 + 0.15;
    out.push([x + 16 * Math.pow(Math.sin(t), 3) * s * 0.55, y - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s * 0.55]);
  }
  return out;
};
/** 花括号式下划括号（把一段数据括起来） */
export const bracketPath = (x0: number, x1: number, y: number, h = 14): Pt[] => {
  const m = (x0 + x1) / 2;
  return [[x0, y - h], ...quadPath([x0, y - h], [x0, y], [x0 + h, y], 6).slice(1), [m - h, y], ...quadPath([m - h, y], [m, y], [m, y + h], 6).slice(1),
    ...quadPath([m, y + h], [m, y], [m + h, y], 6).slice(1), [x1 - h, y], ...quadPath([x1 - h, y], [x1, y], [x1, y - h], 6).slice(1)];
};
/** 四角星（强调色火花） */
export const sparklePath = (cx: number, cy: number, r: number, k = 0.14, n = 96): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); out.push([cx + r * (k * c + (1 - k) * c * c * c), cy + r * (k * s + (1 - k) * s * s * s)]); }
  return out;
};
/** 矩形周长（闭合） */
export const rectPath = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
/** 折线 → SVG d */
export const toD = (pts: Pt[], close = false) =>
  pts.length ? "M" + pts.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join("L") + (close ? "Z" : "") : "";
