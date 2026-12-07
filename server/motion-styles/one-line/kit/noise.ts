// 确定性的一维值噪声（0～1）：同一输入永远同一输出，画面只由帧决定。
const hash = (i: number) => {
  let h = (i | 0) * 374761393 + 668265263;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 100000) / 100000;
};
/** 平滑值噪声，周期无关，输出 0～1 */
export const vnoise = (x: number) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
};
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** smoothstep 0～1 */
export const ss = (u: number) => {
  const x = clamp(u);
  return x * x * (3 - 2 * x);
};
