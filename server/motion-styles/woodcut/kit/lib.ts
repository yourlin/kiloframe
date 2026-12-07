// 木刻版画组件库 · 基础数学：夹紧、插值、分段进度、缓动、带种子的随机数
export type Pt = [number, number];
export type Poly = Pt[];

export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
/** t 在 [a,b] 里的进度 0..1 */
export const seg = (t: number, a: number, b: number): number => clamp((t - a) / (b - a || 1e-9));
/** smoothstep */
export const ss = (u: number): number => { const x = clamp(u); return x * x * (3 - 2 * x); };
/** easeInOutCubic */
export const eio = (u: number): number => { const x = clamp(u); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
/** easeOutCubic */
export const eo = (u: number): number => 1 - Math.pow(1 - clamp(u), 3);
/** easeInCubic */
export const ei = (u: number): number => Math.pow(clamp(u), 3);
/** 0..1 的确定性哈希 */
export const hash = (x: number): number => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); };
/** 带种子的随机数发生器（mulberry32），返回 0..1 */
export function mulberry(seed: number): () => number {
  let a = (Math.floor(seed * 1000) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 新建一张离屏画布 → [canvas, ctx] */
export function canvas(w = 1920, h = 1080): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return [c, c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D];
}
