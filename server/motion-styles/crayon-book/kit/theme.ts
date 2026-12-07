// 蜡笔儿童绘本：一盒 12 支蜡笔 + 一管水彩，以及纸、字号等常量。
export const PAPER = "#f4efe3"; // 暖白画纸

/** 一盒蜡笔（12 支）。轮廓和字一律用 ink，不用纯黑；white 是白蜡（防染） */
export const K = {
  ink: "#2d3263",
  yellow: "#f5c63c",
  orange: "#ec8a3c",
  red: "#d4483c",
  pink: "#ee8ea4",
  peach: "#f4c7a4",
  brown: "#7a4b31",
  ochre: "#e7b867",
  green: "#62a24c",
  sky: "#79acd9",
  violet: "#6a5aa6",
  white: "#fbfaf4",
} as const;
export type CrayonName = keyof typeof K;

/** 水彩（透射色，乘在纸上）。一支片子最多用一种 */
export const WASH = {
  ultramarine: "#263170", // 夜：旧版 (0.15, 0.19, 0.44)
  rose: "#d9798c", // 黎明【推】
  sapGreen: "#4f7d3a", // 雨【推】
  ochre: "#c99a45", // 傍晚【推】
} as const;

/** 线宽（1080p 屏幕像素，镜头缩放时按 s^0.45 轻微变化） */
export const LINE_W = { character: 7, building: 8, refined: 4.5, detail: 3.5 } as const;

/** 抖动倍数 */
export const BOIL_AMT = { character: 1, background: 0.6, still: 0, quiet: 0.5 } as const;

export const FONT = {
  hand: '"Noto Sans CJK SC", "Noto Sans SC", sans-serif',
};

/** 画出来的东西每秒几张（12 fps 步进） */
export const DRAW_FPS = 12;
