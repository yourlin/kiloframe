// 数学和时间小工具（全部是纯函数，画面只由时间决定）。
export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** t 在 [t0, t1] 里的进度 0..1 */
export const seg = (t: number, t0: number, t1: number) => clamp((t - t0) / (t1 - t0 || 1e-9));
export const eio = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2); // easeInOutQuad
export const eo = (u: number) => 1 - (1 - u) * (1 - u); // easeOutQuad
export const ei = (u: number) => u * u; // easeInQuad
export const ss = (u: number) => u * u * (3 - 2 * u); // smoothstep
/** easeOutBack：只用在"啪"地落定（过冲约 10%） */
export const back = (u: number, s = 1.70158) => 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2);
/** 0..1 的确定性哈希 */
export const hash = (x: number) => {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
};
/** 一维值噪声 0..1（平滑） */
export const vnoise = (x: number) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(hash(i), hash(i + 1), u);
};
/** 带种子的伪随机序列（背景水彩斑点用） */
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
/** a 到 b 的补间（带缓动） */
export const tw = (t: number, t0: number, t1: number, a: number, b: number, e: (u: number) => number = eio) => lerp(a, b, e(seg(t, t0, t1)));
/** 冲击后的指数衰减（t0 起从 1 衰减到 0） */
export const pulse = (t: number, t0: number, k = 6) => (t < t0 ? 0 : Math.exp(-(t - t0) * k));
/** 抛物线跳：u 0..1 → 0..-h..0 */
export const hop = (u: number, h: number) => -4 * h * u * (1 - u);

export type Tempo = {
  bpm: number;
  /** 1 拍的秒数 */
  beat: number;
  /** 1 小节（4 拍）的秒数 */
  bar: number;
  /** 拍两格：把秒取整到 12 张/秒 */
  q: (t: number) => number;
  /** 秒 → 拍数 */
  beats: (t: number) => number;
  /** 呼吸相位 −1..1：拍点 +1（拉长），反拍 −1（压扁），按拍两格取样 */
  breath: (t: number) => number;
  /** 第 b 小节第 beat 拍的秒数（都从 1 起算） */
  at: (b: number, beat?: number) => number;
  /** 每拍一次的"跳"：拍点 1，其余接近 0（pow 越大越尖） */
  kick: (t: number, pow?: number, phase?: number) => number;
};
export const makeTempo = (bpm = 144, animFps = 12): Tempo => {
  const beat = 60 / bpm, bar = beat * 4;
  const q = (t: number) => Math.floor(t * animFps + 1e-6) / animFps;
  const beats = (t: number) => t / beat;
  return {
    bpm, beat, bar, q, beats,
    breath: (t: number) => Math.cos(beats(q(t)) * TAU),
    at: (b: number, bt = 1) => (b - 1) * bar + (bt - 1) * beat,
    kick: (t: number, pow = 6, phase = 0) => Math.pow(Math.max(0, Math.cos((beats(q(t)) - phase) * Math.PI)), pow),
  };
};
