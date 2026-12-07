// 一笔画：配色、笔性（线的"声部"）、字体、版式常量。
export type RGB = [number, number, number];

export const PAPER: RGB = [244, 239, 228]; // #F4EFE4 暖白纸
export const INK: RGB = [29, 26, 23]; // #1D1A17 暖黑墨
export const ACCENT = {
  red: [179, 51, 43] as RGB, // #B3332B 爱、危险
  blue: [46, 92, 140] as RGB, // #2E5C8C 水、冷
  gold: [176, 132, 46] as RGB, // #B0842E 钱、奖
};
export const SHADOW = "rgb(64,52,40)"; // 笔影、手影
export const hex = (c: RGB) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
export const rgb = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

/**
 * 笔性（声部）：w 基准线宽（纸面单位），a 浓度（与纸色混成不透明色），
 * tremble 颤抖（0～1，老年 1）、dry 飞白（0～1）、wobble 孩子气的低频歪扭（0～1）。
 */
export type Voice = { w: number; a: number; tremble?: number; dry?: number; wobble?: number };
export const VOICES = {
  child: { w: 2.4, a: 0.82 },
  teen: { w: 2.5, a: 0.88 },
  adult: { w: 2.9, a: 0.96 },
  love: { w: 2.8, a: 0.96 },
  old: { w: 2.7, a: 0.93, tremble: 1, dry: 1 },
  kid: { w: 2.0, a: 0.76, wobble: 1 },
} satisfies Record<string, Voice>;
export type VoiceName = keyof typeof VOICES;

export const FONT = {
  family: '"Noto Sans CJK SC", "Noto Sans SC", sans-serif',
};

/** 画面单位换算：1080 短边时 z=1 每纸面单位 1.275 像素（按旧版定妆照的景别量出来的） */
export const BASE = 1.275;
/** 线宽用的最小缩放（相对 z）：拉远时线不再变细 */
export const MIN_WIDTH_Z = 1.53;
export const unitScale = (W: number, H: number) => Math.min(W, H) / 1080;
