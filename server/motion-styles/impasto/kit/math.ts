// 时间、缓动、仿射变换、画参考图用的路径和渐变。全部是纯函数，按帧算。

export type Pt = [number, number];
/** 仿射 [a,b,c,d,e,f]：x' = a x + c y + e，y' = b x + d y + f */
export type Affine = [number, number, number, number, number, number];
type Ctx = CanvasRenderingContext2D;

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/** smoothstep 0～1 */
export const ss = (t: number) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
/** t 在 [a,b] 里的进度 0～1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** easeOutCubic */
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
/** easeInOutCubic */
export const eio = (t: number) => {
  t = clamp(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
/** easeOutBack（弹开、POP），s 越大过冲越大 */
export const back = (t: number, s = 1.7) => {
  t = clamp(t) - 1;
  return 1 + t * t * ((s + 1) * t + s);
};
/** 确定性的 0～1 哈希（固定种子用） */
export const hash = (n: number) => {
  n = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
};
export const lin1 = (x: number) => x;

/** 关键帧：[[时间, 值, 缓动?], …]，值可以是数或数组；默认缓动 eio */
export function key<V extends number | number[]>(t: number, ks: [number, V, ((x: number) => number)?][]): V {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 0; i < ks.length - 1; i++) {
    const [t0, v0, e] = ks[i];
    const [t1, v1] = ks[i + 1];
    if (t < t1) {
      const k = (e || eio)((t - t0) / (t1 - t0));
      if (Array.isArray(v0)) return (v0 as number[]).map((v, j) => lerp(v, (v1 as number[])[j], k)) as V;
      return lerp(v0 as number, v1 as number, k) as V;
    }
  }
  return ks[ks.length - 1][1];
}

/** 三次贝塞尔上的点 */
export const bez = (a: Pt, b: Pt, c: Pt, d: Pt, u: number): Pt => {
  const v = 1 - u;
  return [
    v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u * u * u * d[0],
    v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u * u * u * d[1],
  ];
};

// ---- 仿射
export const mul = (A: Affine, B: Affine): Affine => [
  A[0] * B[0] + A[2] * B[1],
  A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3],
  A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4],
  A[1] * B[4] + A[3] * B[5] + A[5],
];
export const ID: Affine = [1, 0, 0, 1, 0, 0];
export const TR = (x: number, y: number): Affine => [1, 0, 0, 1, x, y];
export const SC = (s: number): Affine => [s, 0, 0, s, 0, 0];
export const RO = (a: number): Affine => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
/** 绕 (px,py) 转 a 弧度 */
export const about = (px: number, py: number, a: number): Affine => mul(TR(px, py), mul(RO(a), TR(-px, -py)));

// ---- 画参考图用的路径（传给 Ref.fill / Ref.line）
export type PathFn = (c: Ctx) => void;
export type FillFn = (c: Ctx) => string | CanvasGradient;
/** 多边形 */
export const P = (pts: Pt[]): PathFn => (c) => {
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.closePath();
};
/** 椭圆 */
export const E = (x: number, y: number, rx: number, ry: number, rot = 0): PathFn => (c) => c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
/** 圆角矩形 */
export const RR = (x: number, y: number, w: number, h: number, r: number): PathFn => (c) => c.roundRect(x, y, w, h, r);
/** 线性渐变（参考图里用；画成笔触后变成一笔接一笔的色阶） */
export const lin = (x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): FillFn => (c) => {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
};
/** 径向渐变（灯和窗的光晕） */
export const rad = (x: number, y: number, r0: number, r1: number, stops: [number, string][]): FillFn => (c) => {
  const g = c.createRadialGradient(x, y, r0, x, y, r1);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  return g;
};
/** 四边形 [左上, 右上, 右下, 左下] 上 (u,v) 处的点（双线性） */
export const quadPt = (q: Pt[], u: number, v: number): Pt => {
  const [a, b, c, d] = q;
  const top: Pt = [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  const bot: Pt = [lerp(d[0], c[0], u), lerp(d[1], c[1], u)];
  return [lerp(top[0], bot[0], v), lerp(top[1], bot[1], v)];
};
export const subQuad = (q: Pt[], u0: number, v0: number, u1: number, v1: number): Pt[] => [quadPt(q, u0, v0), quadPt(q, u1, v0), quadPt(q, u1, v1), quadPt(q, u0, v1)];
/** 透视正确的纵深四边形 [近上, 远上, 远下, 近下] 上的点（街墙、拱廊） */
export function persPt(q: Pt[], u: number, v: number): Pt {
  const [a, b, c, d] = q;
  const hn = d[1] - a[1];
  const hf = c[1] - b[1];
  const l = (u * hn) / (u * hn + (1 - u) * hf);
  const top: Pt = [lerp(a[0], b[0], l), lerp(a[1], b[1], l)];
  const bot: Pt = [lerp(d[0], c[0], l), lerp(d[1], c[1], l)];
  return [lerp(top[0], bot[0], v), lerp(top[1], bot[1], v)];
}
export const persQuad = (q: Pt[], u0: number, v0: number, u1: number, v1: number): Pt[] => [persPt(q, u0, v0), persPt(q, u1, v0), persPt(q, u1, v1), persPt(q, u0, v1)];
