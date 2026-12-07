// 数学、缓动、确定性噪声和 2D 仿射矩阵。所有函数只依赖参数，画面只由帧号决定。
export type Vec2 = [number, number];
/** 2D 仿射矩阵 [a, b, c, d, e, f]，和 canvas setTransform 的顺序一样 */
export type Mat = [number, number, number, number, number, number];

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** t 在 [a, b] 里的进度 0～1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** smoothstep */
export const ss = (u: number) => u * u * (3 - 2 * u);
/** easeInOutCubic */
export const eio = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
/** easeOutCubic */
export const eo = (u: number) => 1 - Math.pow(1 - u, 3);
/** easeInCubic */
export const ei = (u: number) => u * u * u;
/** easeOutBack（过冲，s 越大冲得越多） */
export const back = (u: number, s = 1.70158) => 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2);
/** 区间平滑进度：ss(seg(t, a, b)) */
export const E = (t: number, a: number, b: number) => ss(seg(t, a, b));

/** 确定性哈希 0～1 */
export const hash = (x: number) => {
  const n = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
};
/** 1D 值噪声 0～1（平滑） */
export const vnoise = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash(i), hash(i + 1), u);
};
/** 带种子的随机数发生器（mulberry32），返回 () => 0～1 */
export const mulberry = (seed: number) => {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// —— 矩阵 ——
export const mul = (A: Mat, B: Mat): Mat => [
  A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1],
  A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3],
  A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5],
];
export const T = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
export const R = (a: number): Mat => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, -s, c, 0, 0];
};
export const S = (k: number): Mat => [k, 0, 0, k, 0, 0];
export const ap = (M: Mat, x: number, y: number): Vec2 => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
export const setT = (g: CanvasRenderingContext2D, M: Mat) => g.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
export const IDENT: Mat = [1, 0, 0, 1, 0, 0];
/** 矩阵的缩放量（像素 / 幕布单位） */
export const scaleOf = (M: Mat) => Math.hypot(M[0], M[1]);
