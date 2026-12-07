// 浮世绘画风：颜料、版面尺寸、套色错位、时间常数和确定性的数学小工具
export const PAL = {
  paper: "#eee2c6", paperD: "#e2d3b0", mount: "#c9b690", mountD: "#b19d74", night: "#161a22",
  prus: "#1d3a66", prusD: "#13284a", prusL: "#4d6f98", trough: "#0f2344", ai: "#2f4f73", sky: "#8db0c6", skyL: "#bcd0d6",
  sumi: "#231f1c", sumiL: "#4a4540", grey: "#8b8a80", greyL: "#b3b0a2", greyD: "#5f5e58",
  beni: "#b8412f", beniL: "#e3a08a", beniP: "#efc4a8", ochre: "#cf9f4a", ochreL: "#e2c27e", straw: "#c9a45c",
  green: "#8aa152", greenD: "#50703c", greenL: "#b5c07a", pine: "#3e5a3a", skin: "#ecd6b2",
  wood: "#8a6a48", woodD: "#5e4631", woodL: "#b08d63", plaster: "#dfd2b2", white: "#f6efdc",
  cream: "#f3e7c6", indigo: "#2c4a70", indigoD: "#1f3656", gaiter: "#1d2c44",
} as const;
export type PalKey = keyof typeof PAL;

/** 版的编号：0 墨线版、1 蓝版、2 绿/次色版、3 红/人物版 */
export type BlockId = 0 | 1 | 2 | 3;
/** 套色错位（设计单位，1080 短边 = 1080） */
export const REG: [number, number][] = [[0, 0], [2.2, -1.3], [-1.8, 1.9], [1.5, 2.2]];
/** 吃墨显现时各版滑入对准的起始偏移 */
export const SHIFT: [number, number][] = [[4, -5], [-6, 4], [5, 5], [-5, -4]];
/** 每块版吃墨显现时长（秒） */
export const REVEAL_SEC = 0.34;
/** 印刷顺序的默认起点（秒）：墨线 → 蓝 → 绿 → 红 */
export const PRINT_ORDER = [0.35, 1.05, 1.7, 2.3];

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 把 t 映射到 [t0,t1] 内的 0～1 */
export const seg = (t: number, t0: number, t1: number) => clamp((t - t0) / (t1 - t0));
export const ss = (t: number) => { const u = clamp(t); return u * u * (3 - 2 * u); };
export const eio = (t: number) => { const u = clamp(t); return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; };
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
export const ei = (t: number) => Math.pow(clamp(t), 3);
export const TAU = Math.PI * 2;
/** 人物、自然按 8 格/秒跳动 */
export const q8 = (t: number) => Math.floor(t * 8) / 8;
/** 雨、快水按 12 格/秒跳动 */
export const q12 = (t: number) => Math.floor(t * 12) / 12;

/** 带种子的随机数序列（mulberry32） */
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
/** 0～1 的确定性哈希 */
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** 一维平滑值噪声，0～1 */
export const vnoise = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u); };

const hx = (s: string) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
export const rgba = (s: string, a = 1) => { const [r, g, b] = hx(s); return `rgba(${r},${g},${b},${a})`; };
export const mix = (s1: string, s2: string, t: number) => { const a = hx(s1), b = hx(s2); return "#" + a.map((v, i) => Math.round(lerp(v, b[i], t)).toString(16).padStart(2, "0")).join(""); };

export const FONT = '"Noto Sans CJK SC", "Noto Sans SC", sans-serif';
