// 钢笔淡彩：基础数学、确定性噪声、颜色常量。全部确定性（同样的 seed → 同样的笔触）。
export type Pt = [number, number];
export type RGB = [number, number, number];
export type Poly = Pt[];

export const INK: RGB = [43, 37, 32]; // 深褐墨 #2b2520，全片只有这一种墨色
export const PAPER: RGB = [245, 238, 222]; // 冷压水彩纸 #f5eede
export const TAU = Math.PI * 2;

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** smoothstep 0..1 */
export const ss = (t: number) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
/** easeInOutCubic（设计好的镜头运动都用它） */
export const eio = (t: number) => {
  t = clamp(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
/** easeOutCubic */
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
/** easeInCubic */
export const ei = (t: number) => Math.pow(clamp(t), 3);
/** t 在 [a,b] 里的进度 0..1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

// ---------- 随机与噪声（带种子） ----------
export function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function h2(x: number, y: number, s: number) {
  const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return n - Math.floor(n);
}
/** 值噪声 0..1 */
export function n2(x: number, y: number, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi, s), b = h2(xi + 1, yi, s), c = h2(xi, yi + 1, s), d = h2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** 分形噪声 0..1 */
export function fbm(x: number, y: number, s = 0, o = 4) {
  let a = 0, w = 0.5, f = 1, n = 0;
  for (let i = 0; i < o; i++) {
    a += w * n2(x * f, y * f, s + i * 13);
    n += w;
    w *= 0.5;
    f *= 2.03;
  }
  return a / n;
}
export const rgba = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const mix3 = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// ---------- 调色 ----------
/** 共用的冷紫灰：所有阴影都是"固有色 × 它" */
export const SHADE: RGB = hex("#5a5f82");
/** 人物背光面的紫 */
export const SHADE_FIG: RGB = hex("#464873");
/** 远景的雾色：远处的楼 50% 混向它 */
export const HAZE: RGB = hex("#b9c0cc");
/** 背光面 = 固有色混 45% 冷紫灰 */
export const shade = (c: RGB, k = 0.45) => mix3(c, SHADE, k);
/** 远景 = 固有色混 50% 雾色 */
export const haze = (c: RGB, k = 0.5) => mix3(c, HAZE, k);
/** 树叶五级：受光黄绿 → 背光深绿 */
export const LEAF = { sun: hex("#d6d56f"), light: hex("#aabf57"), mid: hex("#7fa04a"), dark: hex("#56793c"), deep: hex("#3f5d36") };
export type LeafPalette = typeof LEAF;
export const FAR_LEAF: LeafPalette = { sun: hex("#c9cf86"), light: hex("#a6b775"), mid: hex("#85a068"), dark: hex("#6b8a66"), deep: hex("#5a7662") };
/** 示范用的三套地点配色（可以按题材另配，原则见说明书第 3 节） */
export const PALETTES = {
  park: {
    sky: hex("#9fbcd6"), skyDeep: hex("#86a6c8"), cloud: hex("#b7b3c9"), lawn: hex("#c3c96f"), lawnLit: hex("#dcd98b"), lawnFar: hex("#a3b466"),
    lawnShade: hex("#7f9c52"), shadow: hex("#6f8a55"), path: hex("#d8ccb1"), limestone: hex("#d8c6a0"), ochre: hex("#cfaa72"), glass: hex("#98b1c8"),
    brick: hex("#c49a7a"), stone: hex("#c7b396"), bark: hex("#8a735e"), barkD: hex("#5d4c40"), water: hex("#8fb2ae"), waterD: hex("#5d8280"), lamp: hex("#3c4640"),
  },
  harbour: { sea: hex("#7fa6b8"), hull: hex("#c9573f"), rope: hex("#c8a86b"), sky: hex("#bcd0dc") },
  winter: { roof: hex("#8b93a6"), lights: hex("#e2b04a"), awning: hex("#b8483e") },
};

// ---------- 路径工具 ----------
/** 按弧长重采样 */
export function resample(pts: Poly, step: number): Poly {
  const out: Poly = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L === 0) continue;
    let d = step - carry;
    while (d <= L) {
      out.push([x0 + ((x1 - x0) * d) / L, y0 + ((y1 - y0) * d) / L]);
      d += step;
    }
    carry = L - (d - step);
  }
  const last = pts[pts.length - 1], pl = out[out.length - 1];
  if (Math.hypot(last[0] - pl[0], last[1] - pl[1]) > step * 0.3) out.push(last);
  return out;
}
/** Catmull-Rom 平滑 */
export function spline(pts: Poly, n = 8, closed = false): Poly {
  const P = pts, out: Poly = [], N = P.length;
  if (N < 3) return P.slice();
  const g = (i: number) => (closed ? P[(i + N) % N] : P[clamp(i, 0, N - 1)]);
  const segs = closed ? N : N - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (j: number) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(P[N - 1]);
  return out;
}
export const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 28, a0 = 0): Poly =>
  [...Array(n)].map((_, i) => {
    const a = a0 + (i / n) * TAU;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as Pt;
  });
/** 闭合多边形的边加噪声（水彩的毛边） */
export function rough(poly: Poly, amp: number, seed: number, step = 9, freq = 0.02): Poly {
  const P = resample([...poly, poly[0]], step);
  P.pop();
  const n = P.length, out: Poly = [];
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n], b = P[(i + 1) % n], [x, y] = P[i];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const d = (fbm(x * freq, y * freq, seed, 3) - 0.5) * 2 * amp + (n2(x * 0.15, y * 0.15, seed + 9) - 0.5) * amp * 0.35;
    out.push([x + nx * d, y + ny * d]);
  }
  return out;
}
export function pathPoly(ctx: CanvasRenderingContext2D, poly: Poly) {
  if (!poly || poly.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(poly[0][0], poly[0][1]);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
  ctx.closePath();
}
export function convexHull(pts: Poly): Poly {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (P.length < 3) return P;
  const cr = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Poly = [], up: Poly = [];
  for (const p of P) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  for (const p of P.slice().reverse()) {
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
    up.push(p);
  }
  up.pop();
  lo.pop();
  return lo.concat(up);
}
export function inPoly(poly: Poly, x: number, y: number) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** 四角星多边形 */
export function sparkle(cx: number, cy: number, r: number, k = 0.22): Poly {
  const P: Poly = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - Math.PI / 2, rr = i % 2 ? r * k : r;
    P.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return P;
}
/** 圆角矩形（左上 x,y，宽 w 高 h）多边形，给卡片、窗、招牌用 */
export function rect(x: number, y: number, w: number, h: number): Poly {
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}
/** 按时间的 Hermite 曲线：keys = [[秒, [x,y]], …]，给物体轨迹和跟拍目标用 */
export function curve(keys: [number, Pt][]): (t: number) => Pt {
  const n = keys.length, T = keys.map((k) => k[0]);
  const m = keys.map((_, i) => {
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)];
    const dt = b[0] - a[0] || 1;
    return [(b[1][0] - a[1][0]) / dt, (b[1][1] - a[1][1]) / dt];
  });
  return (t: number): Pt => {
    if (t <= T[0]) return [keys[0][1][0], keys[0][1][1]];
    if (t >= T[n - 1]) return [keys[n - 1][1][0], keys[n - 1][1][1]];
    let i = 0;
    while (t > T[i + 1]) i++;
    const h = T[i + 1] - T[i], u = (t - T[i]) / h, u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const f = (j: number) => h00 * keys[i][1][j] + h10 * h * m[i][j] + h01 * keys[i + 1][1][j] + h11 * h * m[i + 1][j];
    return [f(0), f(1)];
  };
}
