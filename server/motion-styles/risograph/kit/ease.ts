// 时间工具：所有动画都从 t = frame / fps 算出来（确定性）。
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** t 在 [a, b] 里的进度 0..1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** smoothstep */
export const ss = (k: number) => k * k * (3 - 2 * k);
/** easeInOutCubic */
export const eio = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
/** easeOutCubic */
export const eo = (k: number) => 1 - Math.pow(1 - k, 3);
/** easeInCubic */
export const ei = (k: number) => k * k * k;
/** 带回弹的 easeOutBack */
export const back = (k: number, s = 1.70158) => 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2);
/** 0..1 的确定性哈希 */
export const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};
/** 带种子的随机数发生器（每次调用返回 0..1） */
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
/** 角色表演 on twos：把时间量化到 12 fps（镜头运动不要用它） */
export const onTwos = (t: number) => Math.floor(t * 12) / 12;
/** 印张序号：每 1/12 秒换一张纸（墨粒沸腾用） */
export const printSeed = (t: number) => Math.floor(t * 12);
