// 时间工具：全部是纯函数，输入秒或 0~1 进度，输出 0~1。
export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** t 在 [a, b] 里的进度 0~1（线性、夹紧） */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** 三次缓出（目标框贴合、卡片展开） */
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
/** 三次缓入缓出（镜头移动、甩镜、拆开合上） */
export const eio = (t: number) => {
  t = clamp(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
/** 正弦缓入缓出（扫描面、慢环绕） */
export const sine = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t));
/** smoothstep */
export const ss = (t: number) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
/** 确定性伪随机 0~1（同一个输入永远同一个输出） */
export const hash = (n: number) => {
  n = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
};
/** 拍子：默认 120 BPM，一拍 0.5 秒，一小节 2 秒 */
export const BEAT = 0.5;
export const BAR = 2;
