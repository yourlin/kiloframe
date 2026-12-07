// 确定性的数学和噪声（不用系统随机数）：同样的种子、同样的输入 → 同样的画面。
export type Pt = number[]; // [x, y] 或 [x, y, 笔压]

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** smoothstep 0..1 */
export const ss = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 3); // easeOutCubic
export const eio = (t: number) => { const x = clamp(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }; // easeInOutCubic

/** 带种子的伪随机序列（mulberry32），返回 () => [0,1) */
export function mulberry(seed: number) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (x: number) => { const n = Math.sin(x * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
/** 一维值噪声 [0,1] */
export function vnoise(x: number) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(hash(i), hash(i + 1), u);
}
export const fbm1 = (x: number) => vnoise(x) * 0.55 + vnoise(x * 2.1 + 17) * 0.28 + vnoise(x * 4.7 + 41) * 0.17;
const h2 = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
/** 二维值噪声 [0,1] */
export function vn2(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v);
}
export const fbm2 = (x: number, y: number) => vn2(x, y) * 0.5 + vn2(x * 2.07 + 5.1, y * 2.07 + 1.3) * 0.3 + vn2(x * 4.3 + 9, y * 4.3 + 3) * 0.2;
