// 低多边形等距：配色、字体、节奏常量。数字照旧版（The Island That Grew 引擎 world.js / story.js / main.js）。

/** 世界配色（sRGB）。墙和屋顶是一小组颜色，在房子之间重复使用 */
export const PAL = {
  sandTop: "#f3dfab",
  sandSide: "#e2c68e",
  grassTop: "#93c96c",
  grassTop2: "#7fbd62",
  earth: "#c99c6e",
  earth2: "#b88a5e",
  rockTop: "#b4b8bd",
  rockSide: "#8f949c",
  stone: "#d9d5cc",
  walls: ["#fbf3e6", "#f5c2b0", "#b5dccb", "#a9cbe8", "#f7df8f", "#fbf3e6", "#e9c9e6", "#f5c2b0"],
  roofs: ["#d9644a", "#4f7fb8", "#e0874f", "#6a5a8e", "#c9504a", "#3f8f86", "#d9644a", "#4f7fb8"],
  pine: ["#3f8a5a", "#4f9c63"],
  leaf: ["#7fc36a", "#9ad06f", "#6fb35e"],
  trunk: "#8a5a3c",
  palmTrunk: "#b98b5e",
  win: "#4d5c74",
  warm: "#ffc676",
  wood: "#a8764e",
  wood2: "#b8845a",
  woodDark: "#7d5436",
  white: "#f6f2ea",
  red: "#d9544a",
  dark: "#3d4250",
  chimney: "#b0786a",
  flowers: ["#ffffff", "#ffd35c", "#ff8fa0", "#c9a8ff"],
} as const;

/** 地块类型 → 顶面 / 侧面颜色和默认高度（高度编码材质：沙最低，岩最高） */
export const TILE = {
  sand: { top: PAL.sandTop, side: PAL.sandSide, h: 0.39 },
  grass: { top: PAL.grassTop, side: PAL.earth, h: 0.8 },
  hill: { top: PAL.grassTop2, side: PAL.earth, h: 1.25 },
  rock: { top: PAL.rockTop, side: PAL.rockSide, h: 1.95 },
  stone: { top: PAL.stone, side: PAL.rockSide, h: 0.62 },
} as const;
export type TileType = keyof typeof TILE;

/** 字体：平台只有 Noto Sans CJK SC。标题宽字距大写，字幕暖白加深蓝投影 */
export const FONT = {
  family: '"Noto Sans CJK SC", sans-serif',
  title: { weight: 600, size: 78 / 1080, track: 16 / 78 },
  sub: { weight: 400, size: 34 / 1080, track: 5 / 34 },
  caption: { weight: 600, size: 44 / 1080, color: "#fffdf8", shadow: "rgba(15,25,45,.55)" },
} as const;

/** 节奏：96 BPM。生长事件落在这个网格上，一格只放一件 */
export const BPM = 96;
export const BEAT = 60 / BPM; // 0.625 s
export const BAR = BEAT * 4; // 2.5 s
export const S16 = BEAT / 4; // 0.156 s
