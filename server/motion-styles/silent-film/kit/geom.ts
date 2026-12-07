// 几何工具：点列、样条、椭圆、墨线轮廓（变宽、收尖、背光一侧更粗、按重描键抖动）、排线。
// 全部返回 SVG path 字符串，坐标是胶片坐标（1440×1080）。
import { hash, vnoise } from "./motion";
import { LIGHT } from "./theme";

export type Pt = [number, number];

export const catmull = (pts: Pt[], closed = true, n = 8): Pt[] => {
  const out: Pt[] = [];
  const L = pts.length;
  const cnt = closed ? L : L - 1;
  for (let i = 0; i < cnt; i++) {
    const p0 = pts[closed ? (i - 1 + L) % L : Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % L];
    const p3 = pts[closed ? (i + 2) % L : Math.min(L - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!closed) out.push([pts[L - 1][0], pts[L - 1][1]]);
  return out;
};

export const ellipsePts = (cx: number, cy: number, rx: number, ry: number, rot = 0, n = 36): Pt[] => {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const o: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    o.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return o;
};

export const rectPts = (x: number, y: number, w: number, h: number): Pt[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

/** 把点列绕 (ox, oy) 旋转 a 弧度后平移 */
export const xform = (pts: Pt[], a: number, ox = 0, oy = 0, dx = 0, dy = 0): Pt[] => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return pts.map(([x, y]) => [ox + (x - ox) * c - (y - oy) * s + dx, oy + (x - ox) * s + (y - oy) * c + dy]);
};

export const bbox = (pts: Pt[]): [number, number, number, number] => {
  let a = 1e9;
  let b = 1e9;
  let c = -1e9;
  let d = -1e9;
  for (const [x, y] of pts) {
    if (x < a) a = x;
    if (y < b) b = y;
    if (x > c) c = x;
    if (y > d) d = y;
  }
  return [a, b, c, d];
};

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

export const pathD = (pts: Pt[], closed = true): string => {
  if (!pts.length) return "";
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) d += `L${f1(pts[i][0])} ${f1(pts[i][1])}`;
  return closed ? d + "Z" : d;
};

const resample = (pts: Pt[], closed: boolean, step: number): Pt[] => {
  const P = closed ? pts.concat([pts[0]]) : pts;
  const out: Pt[] = [P[0]];
  let acc = 0;
  for (let i = 1; i < P.length; i++) {
    const [x0, y0] = P[i - 1];
    const [x1, y1] = P[i];
    const d = Math.hypot(x1 - x0, y1 - y0);
    let s = step - acc;
    while (s <= d) {
      const t = s / d;
      out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      s += step;
    }
    acc = d - (s - step);
  }
  if (!closed) {
    const l = P[P.length - 1];
    const o = out[out.length - 1];
    if (Math.hypot(l[0] - o[0], l[1] - o[1]) > step * 0.3) out.push(l);
  } else if (out.length > 2) {
    const o = out[out.length - 1];
    if (Math.hypot(P[0][0] - o[0], P[0][1] - o[1]) < step * 0.3) out.pop();
  }
  return out;
};

export type InkOpts = {
  /** 线宽（胶片像素） */
  w?: number;
  closed?: boolean;
  /** 两端收细占全长的比例（开放线默认 0.18） */
  taper?: number;
  /** 背光一侧加粗的程度 0～1（默认 0.55） */
  light?: number;
  seed?: number;
  /** 干笔断线 0～1 */
  dry?: number;
  /** 重描抖动幅度（像素，默认 0.6） */
  boil?: number;
};

/**
 * 墨线：返回一个可填充的 SVG path（闭合线用 evenodd 填充）。
 * boilKey 每秒变 12 次（useShotTime().boil），线条低频抖动，像逐帧重描。
 */
export const inkD = (pts: Pt[], o: InkOpts = {}, boilKey = 0): string => {
  if (!pts || pts.length < 2) return "";
  const closed = !!o.closed;
  const w = o.w ?? 2.5;
  const seed = o.seed ?? 1;
  const step = Math.max(1.2, Math.min(6, w * 1.1));
  let P = resample(pts, closed, step);
  const n = P.length;
  if (n < 2) return "";
  const bamp = o.boil ?? 0.6;
  if (bamp > 0) {
    P = P.map((p, i) => {
      const u = (i * step) / 40;
      return [
        p[0] + (vnoise(u + seed * 7.1 + boilKey * 13.7) - 0.5) * 2 * bamp,
        p[1] + (vnoise(u + seed * 3.3 + boilKey * 9.1 + 50) - 0.5) * 2 * bamp,
      ];
    });
  }
  const [lx, ly] = LIGHT;
  const L: Pt[] = [];
  const R: Pt[] = [];
  const lightK = o.light ?? 0.55;
  const taper = o.taper ?? (closed ? 0 : 0.18);
  for (let i = 0; i < n; i++) {
    const a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const nx = ty;
    const ny = -tx;
    let wk = 1;
    if (lightK) {
      const d = -(nx * lx + ny * ly);
      wk *= 1 - lightK * 0.5 + lightK * Math.max(0, d);
    }
    if (!closed && taper > 0) {
      const u = i / (n - 1);
      const e = Math.min(u, 1 - u) / taper;
      wk *= Math.min(1, 0.25 + 0.75 * Math.sqrt(Math.min(1, e)));
    }
    wk *= 0.82 + 0.36 * vnoise((i * step) / 55 + seed * 5.7);
    if (o.dry) {
      const d = vnoise((i * step) / 18 + seed * 11.3);
      if (d < o.dry * 0.55) wk *= Math.max(0, (d / (o.dry * 0.55)) * 1.4 - 0.4);
    }
    const hw = w * wk * 0.5;
    const p = P[i];
    L.push([p[0] + nx * hw, p[1] + ny * hw]);
    R.push([p[0] - nx * hw, p[1] - ny * hw]);
  }
  if (closed) return pathD(L, true) + pathD(R.slice().reverse(), true);
  return pathD(L.concat(R.slice().reverse()), true);
};

/** 排线：覆盖 bbox 的一组平行线（之后用形体裁切），angle 默认 -45°，gap 线距 */
export const hatchD = (pts: Pt[], angle = -Math.PI / 4, gap = 6, seed = 3, off = 0): string => {
  const [x0, y0, x1, y1] = bbox(pts);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const r = Math.hypot(x1 - x0, y1 - y0) * 0.5 + 2;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  let d = "";
  for (let k = -r; k <= r; k += gap) {
    const j = (hash(k * 0.37 + seed + off) - 0.5) * gap * 0.15;
    const jj = (hash(k * 0.71 + seed * 2 + off) - 0.5) * 0.06;
    const px = cx - s * (k + j);
    const py = cy + c * (k + j);
    d += `M${f1(px - c * r)} ${f1(py - s * r - jj * r)}L${f1(px + c * r)} ${f1(py + s * r + jj * r)}`;
  }
  return d;
};

/** 平移点列 */
export const shift = (pts: Pt[], dx: number, dy: number): Pt[] => pts.map(([x, y]) => [x + dx, y + dy]);

/** 四角星（示例形状）：外半径 r */
export const sparkPts = (cx: number, cy: number, r: number): Pt[] => {
  const pts: Pt[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.28 : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return catmull(pts, true, 4);
};
