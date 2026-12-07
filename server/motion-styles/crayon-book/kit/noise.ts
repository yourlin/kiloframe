// 确定性的哈希和值噪声（同样的输入永远得到同样的值）
export const fract = (x: number) => x - Math.floor(x);
export const hash = (x: number) => fract(Math.sin(x * 127.1 + 311.7) * 43758.5453123);
const smooth = (t: number) => t * t * (3 - 2 * t);
/** 1D 值噪声，输出 0..1 */
export const vnoise = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  return hash(i) + (hash(i + 1) - hash(i)) * smooth(f);
};
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** 带种子的伪随机序列 */
export const mulberry = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
