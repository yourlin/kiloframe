// 剪刀毛边与基本形状。点都是 [x, y]（局部坐标，y 向下）。
// 剪边只由形状和种子决定：同一块纸片在每一帧都是同一条剪边，跟着纸片移动、旋转、缩放，不会"沸腾"。
export type Pt = [number, number];
export type Poly = Pt[];

const fract = (x: number) => x - Math.floor(x);
/** 确定性哈希 → [0,1) */
export const hash = (x: number) => fract(Math.sin(x * 127.1 + 311.7) * 43758.5453123);
/** 一维值噪声 → [0,1)，平滑插值 */
export const vnoise = (x: number) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
};

/**
 * 剪刀毛边：沿轮廓每 step 像素重采样，按弧长做低频法线摆动（幅度 amp 像素）+ 偶尔一个小豁口。
 * 角点不偏（剪刀在角上是准的）。大纸片 amp 用 1.8～2.2，小纸片 0.6～1.3。
 */
export function rough(pts: Poly, seed = 1, amp = 1.3, step = 10, closed = true): Poly {
  const n = pts.length, out: Poly = [];
  let s = 0;
  const E = closed ? n : n - 1;
  for (let i = 0; i < E; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-6;
    const nx = -dy / L, ny = dx / L;
    const k = Math.max(1, Math.round(L / step));
    for (let j = 0; j < k; j++) {
      const u = j / k, ss = s + u * L, w = j === 0 ? 0.25 : 1;
      let o = (vnoise(ss / (step * 2.3) + seed * 17.13) * 2 - 1) * amp * w;
      o += (vnoise(ss / (step * 0.55) + seed * 5.7) * 2 - 1) * amp * 0.35 * w;
      if (j > 0 && hash(Math.floor(ss / (step * 3)) + seed * 91.7) > 0.965) o -= amp * 1.6; // 小豁口
      out.push([a[0] + dx * u + nx * o, a[1] + dy * u + ny * o]);
    }
    s += L;
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

const cache = new Map<string, Poly>();
/** 缓存版剪边：形状不变的纸片用它（key 要唯一） */
export function roughC(key: string, fn: () => Poly, seed = 1, amp = 1.3, step = 10): Poly {
  let r = cache.get(key);
  if (!r) {
    r = rough(fn(), seed, amp, step);
    cache.set(key, r);
  }
  return r;
}

/** 多边形 → SVG path d（多个轮廓用 fillRule="evenodd" 镂空） */
export const toD = (polys: Poly | Poly[]): string => {
  const list = (Array.isArray(polys[0]?.[0]) ? polys : [polys]) as Poly[];
  return list
    .map((p) => "M" + p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L") + "Z")
    .join("");
};

export const rectP = (x: number, y: number, w: number, h: number): Poly => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
export const circP = (cx: number, cy: number, r: number, n = 0, a0 = 0): Poly => {
  n = n || Math.max(18, Math.round(r * 0.9));
  const o: Poly = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2;
    o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return o;
};
export const ellP = (cx: number, cy: number, rx: number, ry: number, n = 40, rot = 0): Poly => {
  const o: Poly = [], c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    o.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return o;
};
export const arcP = (cx: number, cy: number, r: number, a0: number, a1: number, n = 24): Poly => {
  const o: Poly = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return o;
};
/** Chaikin 平滑（剪纸也要有圆弧） */
export function smooth(pts: Poly, it = 2, closed = true): Poly {
  for (let k = 0; k < it; k++) {
    const o: Poly = [], n = pts.length, E = closed ? n : n - 1;
    if (!closed) o.push(pts[0]);
    for (let i = 0; i < E; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    if (!closed) o.push(pts[n - 1]);
    pts = o;
  }
  return pts;
}
/** 平移 / 缩放 / 旋转（弧度）一组点 */
export const xf = (pts: Poly, x = 0, y = 0, s = 1, r = 0): Poly => {
  const c = Math.cos(r), sn = Math.sin(r);
  return pts.map(([a, b]) => [x + (a * c - b * sn) * s, y + (a * sn + b * c) * s]);
};
export const shift = (pts: Poly, dx: number, dy: number): Poly => pts.map(([a, b]) => [a + dx, b + dy]);
