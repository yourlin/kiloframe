// 装饰艺术组件库 · 路径工具（点列 → SVG 路径、偏移、描出、母题外形）。
import { lerp } from "./theme";

export type Pt = [number, number];

/** 点列 → SVG path d */
export function toD(pts: Pt[], closed = false): string {
  if (!pts.length) return "";
  let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) d += `L${pts[i][0].toFixed(2)} ${pts[i][1].toFixed(2)}`;
  return closed ? d + "Z" : d;
}
export function polyLen(pts: Pt[]) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}
/** 折线的前 f（0..1）部分：金线自己描出来 */
export function polyPart(pts: Pt[], f: number): Pt[] {
  if (f >= 1) return pts;
  if (f <= 0) return [pts[0]];
  const L = polyLen(pts) * f;
  let acc = 0;
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + d >= L) {
      const k = d ? (L - acc) / d : 0;
      out.push([lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)]);
      return out;
    }
    acc += d;
    out.push(pts[i]);
  }
  return out;
}
/** 斜接的平行偏移（d>0 在前进方向左侧） */
export function offsetPoly(pts: Pt[], d: number, closed = false): Pt[] {
  const n = pts.length,
    out: Pt[] = [];
  const nrm = (a: Pt, b: Pt): Pt => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      L = Math.hypot(dx, dy) || 1;
    return [-dy / L, dx / L];
  };
  for (let i = 0; i < n; i++) {
    const pv = i > 0 ? pts[i - 1] : closed ? pts[n - 2] : null;
    const nx = i < n - 1 ? pts[i + 1] : closed ? pts[1] : null;
    let m: Pt;
    if (pv && nx) {
      const a = nrm(pv, pts[i]),
        b = nrm(pts[i], nx);
      const s: Pt = [a[0] + b[0], a[1] + b[1]],
        L = Math.hypot(s[0], s[1]) || 1;
      const cos = (s[0] * a[0] + s[1] * a[1]) / L;
      m = [s[0] / L / Math.max(0.25, cos), s[1] / L / Math.max(0.25, cos)];
    } else m = pv ? nrm(pv, pts[i]) : nrm(pts[i], nx as Pt);
    out.push([pts[i][0] + m[0] * d, pts[i][1] + m[1] * d]);
  }
  return out;
}
export function arcPts(cx: number, cy: number, r: number, a0: number, a1: number, n = 48, ry = r): Pt[] {
  const o: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * ry]);
  }
  return o;
}
export const rectPts = (x: number, y: number, w: number, h: number): Pt[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
  [x, y],
];
export function bbox(pts: Pt[]): [number, number, number, number] {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}
/** 四角星（k = 腰部比例） */
export function starPts(cx: number, cy: number, r: number, k = 0.22, rot = 0, n = 4): Pt[] {
  const o: Pt[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = rot - Math.PI / 2 + (i * Math.PI) / n,
      rr = i % 2 ? r * k : r;
    o.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return o;
}
/** 阶梯拱（金字塔式退台）：base = 底边 y，w/h = 外宽高；返回闭合外形 */
export function stepArchPts(
  cx: number,
  base: number,
  w: number,
  h: number,
  { steps = 3, stepW = null as number | null, stepH = null as number | null, crown = "round" as "round" | "point" | "flat" } = {},
): Pt[] {
  const sw = stepW ?? w * 0.09,
    sh = stepH ?? h * 0.085;
  const pts: Pt[] = [];
  const half = w / 2;
  pts.push([cx - half, base]);
  let x = cx - half;
  let y = base - (h - steps * sh - (crown === "round" ? half - steps * sw : (half - steps * sw) * 0.9));
  pts.push([x, y]);
  for (let i = 0; i < steps; i++) {
    x += sw;
    pts.push([x, y]);
    y -= sh;
    pts.push([x, y]);
  }
  const r = cx - x;
  if (crown === "round") {
    for (let i = 1; i < 32; i++) {
      const a = Math.PI + (Math.PI * i) / 32;
      pts.push([cx + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
  } else if (crown === "point") pts.push([cx, y - r * 0.9]);
  else {
    pts.push([x, y - r * 0.25]);
    pts.push([cx + r, y - r * 0.25]);
  }
  const R: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) R.push([2 * cx - pts[i][0], pts[i][1]]);
  return pts.concat(crown === "point" ? R.slice(1) : R);
}
/** 牌匾外形：两短端像金字塔一样向外退两级（标题牌、字幕框用） */
export function plaquePts(cx: number, cy: number, w: number, h: number, step = 0.18): Pt[] {
  const hw = w / 2,
    hh = h / 2,
    s = h * step;
  return [
    [cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy - hh + s], [cx + hw + s, cy - hh + s], [cx + hw + s, cy - hh + 2 * s],
    [cx + hw + 2 * s, cy - hh + 2 * s], [cx + hw + 2 * s, cy + hh - 2 * s], [cx + hw + s, cy + hh - 2 * s], [cx + hw + s, cy + hh - s],
    [cx + hw, cy + hh - s], [cx + hw, cy + hh], [cx - hw, cy + hh], [cx - hw, cy + hh - s], [cx - hw - s, cy + hh - s],
    [cx - hw - s, cy + hh - 2 * s], [cx - hw - 2 * s, cy + hh - 2 * s], [cx - hw - 2 * s, cy - hh + 2 * s], [cx - hw - s, cy - hh + 2 * s],
    [cx - hw - s, cy - hh + s], [cx - hw, cy - hh + s], [cx - hw, cy - hh],
  ];
}
/** 八角形（时钟表圈） */
export function octPts(cx: number, cy: number, r: number): Pt[] {
  const o: Pt[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + Math.PI / 8 + (i * Math.PI * 2) / 8;
    o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return o;
}
