// 基础数学：确定性哈希和随机数、插值、分段进度、缓动、关键帧、8 fps 阶梯时间。
// 全部是纯函数，画面只由传进来的时间决定。

/** 0～1 的确定性哈希（同一个 x 永远得到同一个值） */
export const hash = (x: number): number => {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
};
/** 带种子的随机数发生器（mulberry32），每次调用返回 0～1 */
export const mulberry = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export const clamp = (x: number, a = 0, b = 1): number => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
/** t 在 [a, b] 里的进度，夹在 0～1 */
export const seg = (t: number, a: number, b: number): number => clamp((t - a) / (b - a || 1e-6));
/** smoothstep 缓动（easeInOut 的一种，S 形） */
export const ss = (x: number): number => {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
};
/** easeInOutCubic，关键帧的默认缓动 */
export const eio = (x: number): number => {
  const u = clamp(x);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
/** 玻璃人物按 8 fps 一格一格地动：把秒取整到 1/8 秒（光、镜头、光束、灰尘仍按 1 拍 1 帧走） */
export const step = (t: number, fps = 8): number => Math.floor(t * fps + 1e-6) / fps;
/** 阶梯化的 smoothstep 进度：人物动作用它 */
export const sp = (t: number, a: number, b: number): number => ss(seg(step(t), a, b));

export type Num = number | number[];
/** 关键帧：[[秒, 值, 缓动?], …]，值可以是数字或等长数组；缓动默认 eio，写在区间起点那一帧上 */
export type Keys<T extends Num> = [number, T, ((u: number) => number)?][];
export function key<T extends Num>(t: number, ks: Keys<T>): T {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 0; i < ks.length - 1; i++) {
    const [t0, v0, e] = ks[i];
    const [t1, v1] = ks[i + 1];
    if (t < t1) {
      const u = (e || eio)(seg(t, t0, t1));
      if (Array.isArray(v0)) return (v0 as number[]).map((x, j) => lerp(x, (v1 as number[])[j], u)) as T;
      return lerp(v0 as number, v1 as number, u) as T;
    }
  }
  return ks[ks.length - 1][1];
}
export type RGB = [number, number, number];
export const mixRGB = (a: RGB, b: RGB, u: number): RGB => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
