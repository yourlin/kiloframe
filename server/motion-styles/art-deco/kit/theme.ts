// 装饰艺术组件库 · 调色板、缓动和小工具（数字照搬旧引擎 deco.js）。
export const TAU = Math.PI * 2;

export const C = {
  ink: "#060504", // 最深的漆黑
  black: "#0d0b09", // 暖黑底色
  night: "#0a0e16", // 夜空
  horizon: "#10231f", // 地平线祖母绿
  gold0: "#6f5220", // 金·暗部
  gold1: "#c9a24b", // 金·基色
  gold2: "#f3d98b", // 金·亮部
  goldHi: "#fff4d2", // 金·高光
  ivory: "#f2e8d5",
  ivoryD: "#cbbd9f",
  emerald: "#1d6b57",
  emeraldD: "#0c3a2f",
  emeraldL: "#3f9a7f",
  burg: "#8e1b2e",
  burgD: "#4a0c17",
  burgL: "#c23a4e",
  plum: "#2b2130",
  plumL: "#51405a",
  skin: "#eebd92",
  skinD: "#c48762",
  skinL: "#fbd8b4",
  bulb: "#ffe6a3",
  bulbCore: "#fffaf0",
  glowWarm: "#ffcf7a",
} as const;

export const FONT_CJK = '"Noto Sans CJK SC", "Noto Sans SC", sans-serif';

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** t 在 [a,b] 里的进度 0..1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** smoothstep */
export const ss = (t: number) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
/** easeInOutCubic：门、表针、条幅展开（机械感） */
export const eio = (t: number) => {
  t = clamp(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
/** easeOutCubic */
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
/** easeInCubic */
export const ei = (t: number) => Math.pow(clamp(t), 3);
/** easeOutBack：两翼、扇形、徽章弹出（s=1.7） */
export const back = (t: number, s = 1.7) => {
  t = clamp(t) - 1;
  return 1 + t * t * ((s + 1) * t + s);
};
/** 机械停稳：强缓入缓出后 4% 的小回摆，0.85 之后收住 */
export const settle = (t: number) => {
  t = clamp(t);
  const k = eio(seg(t, 0, 0.85));
  return k + Math.sin(seg(t, 0.7, 1) * Math.PI) * 0.03;
};
/** 一拍二：把秒数量化到 12 fps（角色动作用） */
export const onTwos = (t: number, fps = 12) => Math.floor(t * fps) / fps;

export function mulberry(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (n: number) => {
  n = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
};

const hx = (h: string) => {
  let s = h.slice(1);
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  return parseInt(s, 16);
};
/** 六位 hex → rgba() 字符串 */
export function rgba(hex: string, a: number) {
  const n = hx(hex);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
/** 两个 hex 混色（t=0 取 h1） */
export function mix(h1: string, h2: string, t: number) {
  const a = hx(h1),
    b = hx(h2);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t)),
    g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t)),
    bb = Math.round(lerp(a & 255, b & 255, t));
  return "#" + ((1 << 24) | (r << 16) | (g << 8) | bb).toString(16).slice(1);
}
