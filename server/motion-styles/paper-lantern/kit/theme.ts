// 纸雕灯影：色阶、点缀色、字体、灯盒尺寸、确定性小工具（时间都用秒）。
import { random } from "remotion";

/** 一套色阶：从最后层（亮、透）到最前层（暗、实）。sky 是天幕渐变（上 → 下）。 */
export type Ladder = {
  sky: string[];
  back: string; // 最后一层（云、远景），trans ≈ .9
  far: string; // 远山 / 远景，trans ≈ .7
  mid: string; // 中景，trans ≈ .45
  story: string; // 故事层（房子、人物所在层）墙面，trans ≈ .25
  storyDark: string; // 故事层的瓦、门、轮廓
  near: string; // 近景（树、桥），trans ≈ .12
  front: string; // 最前层（岸、草），trans ≈ .05，几乎是黑
  water: string;
  waterLine: string;
  light: string; // 背光颜色
  window: string; // 亮窗颜色
  trail: string; // 月光倒影
  amb: string; // 环境色（给人物剪影、远处窗框）
};

/** 预设色阶（旧版说明书原值；desert / winter 只在旧说明书里给了四个色，其余是推断） */
export const LADDERS: Record<"night" | "interior" | "city" | "desert" | "winter", Ladder> = {
  night: {
    sky: ["#0a1330", "#172a58", "#2e4478", "#43598a"],
    back: "#c3cbe8", far: "#6a86c2", mid: "#3f5a92", story: "#5a70a6", storyDark: "#1b284f",
    near: "#17224a", front: "#0e1532", water: "#22325e", waterLine: "#34487a",
    light: "#ffe2ae", window: "#ffb862", trail: "#e9cf96", amb: "#7d90c8",
  },
  interior: {
    sky: ["#5a3420", "#7a4a2c", "#946038", "#a87448"],
    back: "#d8b48a", far: "#b08058", mid: "#8a5a38", story: "#6e3b1f", storyDark: "#3a1d10",
    near: "#3e2212", front: "#2e170d", water: "#5a3420", waterLine: "#7a4a2c",
    light: "#ffd6a0", window: "#ffc878", trail: "#f0d098", amb: "#c89a70",
  },
  city: {
    sky: ["#0c0a24", "#1a1640", "#2c2658", "#3e3670"],
    back: "#b8b0dc", far: "#6a62a8", mid: "#433c80", story: "#2a2456", storyDark: "#1d1a3e",
    near: "#231e4a", front: "#120f2a", water: "#221e4a", waterLine: "#352f68",
    light: "#ffe6bc", window: "#e8cc90", trail: "#e8d4a0", amb: "#8a80c0",
  },
  desert: {
    sky: ["#6a3a50", "#c07868", "#e8a878", "#f0c890"],
    back: "#f0d8b0", far: "#c07850", mid: "#8a4a2c", story: "#6a3020", storyDark: "#3a180c",
    near: "#2e140a", front: "#1e0e08", water: "#5a2c1a", waterLine: "#7a4028",
    light: "#ffe0a8", window: "#ffd080", trail: "#ffe0a0", amb: "#c08070",
  },
  winter: {
    sky: ["#7a8aa4", "#a8b8cc", "#c8d4e0", "#dfe6ee"],
    back: "#dfe6ee", far: "#9aaec4", mid: "#6a8098", story: "#4a6078", storyDark: "#24303e",
    near: "#18222e", front: "#101820", water: "#4a6078", waterLine: "#6a8098",
    light: "#fff0d8", window: "#ffd28a", trail: "#f6e6c4", amb: "#a0b0c8",
  },
};

/** 点缀色：一支片子只用一个（两方的故事最多两个，一方一个） */
export const ACCENT = {
  seal: "#b3302a", // 印章红
  goldPaper: "#f1dbac", // 金色题签纸
  goldPaper2: "#f3d998",
  boxRed: "#9e2a20",
  blue: "#2a4f7a",
  lantern: "#c8352a",
  lanternGlow: "#ff8a48",
  osmanthus: "#d9a24a",
  moonCore: "#fffaf0",
  moonMid: "#fff0cf",
  moonEdge: "#f7dca4",
};

/** 每层的透光（trans）参考值：远 → 前 */
export const TRANS = { back: 0.9, far: 0.7, mid: 0.45, story: 0.25, water: 0.3, near: 0.12, front: 0.05 };

/** 每层的 z（米）参考值：天 −.14 → 前 0 */
export const DEPTH = {
  sky: -0.135, moon: -0.125, back: -0.112, far: -0.098, mid: -0.08, story: -0.062, water: -0.046,
  near: -0.03, front: -0.014, hang: 0.004,
};

export const FONT = {
  /** 纸条标题（旧版是毛笔字，平台只允许 Noto Sans CJK SC，用 900） */
  title: '"Noto Sans CJK SC", sans-serif',
  /** 字幕和小字 */
  body: '"Noto Sans CJK SC", sans-serif',
};

/** 灯盒内腔（米）。竖屏时竖放：w .33、h .56 */
export const BOX = { w: 0.56, h: 0.33, d: 0.16, front: 0.014, border: 0.035 };
export const boxFor = (width: number, height: number) =>
  height > width ? { ...BOX, w: 0.33, h: 0.56 } : BOX;

// —— 确定性小工具（和旧引擎 lib.js 同名同义） ——
export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** t 在 [a,b] 里的进度 0..1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** smoothstep */
export const ss = (t: number) => {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
};
/** easeInOutCubic */
export const eio = (t: number) => {
  const u = clamp(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
/** easeOutCubic */
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
/** easeInCubic */
export const ei = (t: number) => Math.pow(clamp(t), 3);
/** 在 [a,b] 间 0→1→0 的包络 */
export const env = (t: number, a: number, b: number, fi = 0.3, fo = 0.3) =>
  Math.min(seg(t, a, a + fi), 1 - seg(t, b - fo, b));
/** 灯火闪烁：1 + .06·sin(7.3t)·sin(3.1t) */
export const flicker = (t: number, amp = 0.06) => 1 + amp * Math.sin(t * 7.3) * Math.sin(t * 3.1);

/** 带种子的随机数序列（0..1），同一种子每次一样 */
export const rng = (seed: number | string) => {
  let i = 0;
  return () => random(`pl-${seed}-${i++}`);
};
const hash = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** 一维值噪声 0..1 */
export const vnoise = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash(i), hash(i + 1), u);
};

/** mulberry32：带种子的伪随机（和旧引擎一样，图案和旧版一致） */
export function mulberry(seed: number) {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
