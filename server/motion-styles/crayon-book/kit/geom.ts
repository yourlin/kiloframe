// 形状工具（世界坐标，单位：页面像素）。返回点列 [x, y][]。
import { hash, lerp } from "./noise";

export type Pt = [number, number];

export const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 48, a0 = 0, a1 = Math.PI * 2, rot = 0): Pt[] => {
  const out: Pt[] = [];
  const c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    out.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return out;
};

/** 手画圆：首尾错开一点（over），带一点歪 */
export const handCircle = (cx: number, cy: number, r: number, seed = 1, over = 0.12, n = 56): Pt[] => {
  const out: Pt[] = [];
  const a0 = hash(seed) * 6.28;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const a = a0 + u * Math.PI * 2 * (1 + over);
    const rr = r * (1 + 0.035 * Math.sin(a * 2 + seed) + (u > 1 - over && over > 0 ? (0.04 * (u - (1 - over))) / over : 0));
    out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return out;
};

/** 三次贝塞尔链：[p0, c1, c2, p1, c3, c4, p2, ...] */
export const bez = (c: Pt[], n = 16): Pt[] => {
  const out: Pt[] = [c[0]];
  for (let i = 0; i + 3 < c.length; i += 3) {
    const [a, b, d, e] = [c[i], c[i + 1], c[i + 2], c[i + 3]];
    for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      out.push([
        u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * d[0] + t * t * t * e[0],
        u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * d[1] + t * t * t * e[1],
      ]);
    }
  }
  return out;
};

/** Catmull-Rom 平滑曲线 */
export const smooth = (pts: Pt[], n = 8, closed = true): Pt[] => {
  const out: Pt[] = [];
  const m = pts.length;
  const N = closed ? m : m - 1;
  for (let i = 0; i < N; i++) {
    const p0 = pts[(i - 1 + m) % m], p1 = pts[i], p2 = pts[(i + 1) % m], p3 = pts[(i + 2) % m];
    const P0 = closed || i > 0 ? p0 : p1, P3 = closed || i + 2 < m ? p3 : p2;
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-P0[0] + p2[0]) * t + (2 * P0[0] - 5 * p1[0] + 4 * p2[0] - P3[0]) * t2 + (-P0[0] + 3 * p1[0] - 3 * p2[0] + P3[0]) * t3),
        0.5 * (2 * p1[1] + (-P0[1] + p2[1]) * t + (2 * P0[1] - 5 * p1[1] + 4 * p2[1] - P3[1]) * t2 + (-P0[1] + 3 * p1[1] - 3 * p2[1] + P3[1]) * t3),
      ]);
    }
  }
  if (!closed) out.push(pts[m - 1]);
  else out.push(out[0]);
  return out;
};

/** 平移、旋转、缩放一组点（绕 ox, oy） */
export const xf = (
  pts: Pt[],
  { x = 0, y = 0, r = 0, s = 1, sx = 1, sy = 1, ox = 0, oy = 0 }: { x?: number; y?: number; r?: number; s?: number; sx?: number; sy?: number; ox?: number; oy?: number } = {},
): Pt[] => {
  const c = Math.cos(r), sn = Math.sin(r);
  return pts.map(([px, py]) => {
    const X = (px - ox) * s * sx, Y = (py - oy) * s * sy;
    return [x + ox + X * c - Y * sn, y + oy + X * sn + Y * c] as Pt;
  });
};

/** 肢体管：沿折线两侧偏移 + 圆头，返回闭合多边形（w0 起点粗、w1 终点粗） */
export const tube = (pts: Pt[], w0: number, w1 = w0): Pt[] => {
  const n = pts.length;
  const L: Pt[] = [], R: Pt[] = [], dirs: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    dirs.push([dx, dy]);
    const w = (w0 + ((w1 - w0) * i) / Math.max(1, n - 1)) / 2;
    L.push([pts[i][0] - dy * w, pts[i][1] + dx * w]);
    R.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
  }
  const cap = (c: Pt, d: Pt, w: number, from: number) => {
    const out: Pt[] = [];
    const a0 = Math.atan2(d[1], d[0]);
    for (let k = 1; k < 8; k++) {
      const a = a0 + from + (Math.PI * k) / 8;
      out.push([c[0] + Math.cos(a) * w, c[1] + Math.sin(a) * w]);
    }
    return out;
  };
  return [...L, ...cap(pts[n - 1], dirs[n - 1], w1 / 2, Math.PI / 2), ...R.reverse(), ...cap(pts[0], dirs[0], w0 / 2, -Math.PI / 2)];
};

/** 二次细分平滑折线（不闭合） */
export const curve = (pts: Pt[], n = 6): Pt[] => {
  if (pts.length < 3) return pts;
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = mid(pts[i - 1], pts[i]), b = mid(pts[i], pts[i + 1]);
    for (let k = 0; k <= n; k++) {
      const t = k / n, u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * pts[i][0] + t * t * b[0], u * u * a[1] + 2 * u * t * pts[i][1] + t * t * b[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
};

/** 两点插值 */
export const lerp2 = (a: Pt, b: Pt, u: number): Pt => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];

/** 五角星（外半径 r，内半径 r*inner） */
export const starPts = (cx: number, cy: number, r: number, rot = 0, inner = 0.45): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + rot + (i * Math.PI) / 5;
    const rr = i % 2 ? r * inner : r;
    out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  out.push(out[0]);
  return out;
};

/** 矩形（左上 x,y） */
export const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];

/** 扇贝边的团（云、树冠、羊毛）：bumps 个鼓包 */
export const scallop = (cx: number, cy: number, rx: number, ry: number, bumps = 9, depth = 0.09, n = 90): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = 1 + depth * Math.abs(Math.sin((a * bumps) / 2));
    out.push([cx + Math.cos(a) * rx * b, cy + Math.sin(a) * ry * b]);
  }
  return out;
};
