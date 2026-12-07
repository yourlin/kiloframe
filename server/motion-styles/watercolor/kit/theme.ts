// 水彩笔刷的颜色、字体和版面常量。尺寸一律按 u = min(宽, 高) / 1080 缩放（横屏 1920×1080 时 u = 1）。

/** 纸色就是"白"：亮处是没画的纸，不画纯白 */
export const PAPER = "#f1e9da";
/** 墨：线、字、树干边 */
export const INK = "#2b2520";
/** 浅墨：枝条、茎 */
export const INK2 = "#3d3129";
/** 点睛色：每支片子只挑一个，留给一个反复出现的元素 */
export const ACCENT = { vermilion: "#cf4f2c", vermilionDark: "#b8401f", rain: "#3f7fa8" } as const;

/** 区块调色（sky 天、far2 最远山、far 远山、mid 中景地、ground 主层地面）：颜色可以承载数据，按位置或时间混合 */
export type ZonePalette = { sky: string; far2: string; far: string; mid: string; ground: string };
export const ZONES: Record<"desert" | "mulga" | "wood" | "wet" | "rain", ZonePalette> = {
  desert: { sky: "#f0d6b8", far2: "#e6c6ab", far: "#dcae8e", mid: "#dba47e", ground: "#dda27a" },
  mulga: { sky: "#efdcc6", far2: "#d9b8ab", far: "#c89b8c", mid: "#d0ae80", ground: "#dbb584" },
  wood: { sky: "#ece2cd", far2: "#d3cfb6", far: "#bdb99c", mid: "#cbc28f", ground: "#dccb92" },
  wet: { sky: "#dfe3dc", far2: "#bfcbcf", far: "#9fb1b8", mid: "#98aa8a", ground: "#a7b48e" },
  rain: { sky: "#dbe3d8", far2: "#bccbbe", far: "#9ab19f", mid: "#6f8d6d", ground: "#6e8b69" },
};
/** 另外几套示例调色（推断，供非自然题材参考） */
export const MOODS: Record<"harbour" | "garden" | "dusk", ZonePalette & { accent: string }> = {
  harbour: { sky: "#f3e2c8", far2: "#d6dcdc", far: "#b9c6cc", mid: "#9fb4c4", ground: "#8ea2b0", accent: "#c8442a" },
  garden: { sky: "#efe6cf", far2: "#d8dcc0", far: "#b9c39a", mid: "#a3b47a", ground: "#e8e0c0", accent: "#d9632e" },
  dusk: { sky: "#f0d9c8", far2: "#d9c2c4", far: "#b9a3b0", mid: "#9c8f9a", ground: "#c8b49a", accent: "#cf4f2c" },
};

/** 植物色组（每组 3～5 个相近色，叶团从里面随机取） */
export const PLANT = {
  straw: ["#b59a55", "#a38d4b", "#8c8446", "#c2a864"],
  sage: ["#8a9577", "#77866a", "#9aa487", "#6c7a60"],
  salt: ["#9aa7a0", "#8b9a93", "#aab4ab"],
  gum: ["#7f9677", "#6b8466", "#93a88a", "#5f7a5c"],
  gold: ["#c9b06a", "#b19c5a", "#d4bd78", "#a8a061"],
  ash: ["#5d6f55", "#6f8163", "#4f6249"],
  fern: ["#4f7a46", "#5f8a52", "#3f6a3e", "#6c9658"],
  rain: ["#2f5a45", "#3f6f4f", "#56845a", "#244a39", "#4a7a57"],
  rainLite: ["#56845a", "#6a9565", "#4a7a57", "#7aa06c"],
  palm: ["#3f7a55", "#4e8a5e", "#357050"],
  wattle: ["#e0ae35", "#ecc24a", "#d69f2c"],
  shoots: ["#8fbf5a", "#a3cc66", "#7fb24f"],
  bark: ["#d3c6ae", "#c8b99f"],
} as const;

/** 数据色带（干 → 湿），地图和量表用，地图上量化成 5 档 */
export const RAMP: [number, string][] = [[150, "#cf7c4f"], [300, "#cda35f"], [650, "#b3b07a"], [1150, "#7f9a6c"], [2000, "#46705a"], [4000, "#2f5a45"]];

/** 字体：平台只有 Noto Sans CJK SC。标题用细体（300）加字距、副题和字幕用斜体、标注用细体斜体略倾、数值标签用常规体加大字距 */
export const FONT = {
  family: '"Noto Sans CJK SC", sans-serif',
} as const;

/** 版面（按 u 缩放的 px，横屏基准 1920×1080） */
export const LAYOUT = {
  margin: 82,          // 左右边距（区块卡 x 82，量表右缘 W-84）
  cardTop: 84,         // 区块卡色票的 y
  subBase: 1000,       // 字幕单行基线（双行 962 / 1000）
  subSize: 36,         // 字幕字号
  sub2Size: 24,        // 第二语言行字号，基线 1042
} as const;

/** 视差层：par 视差、gy 地平线（占画面高度）、sc 植物缩放、alpha 透明度。远 = 小、浅、灰 */
export const LAYERS = {
  far: { par: 0.25, gy: 640 / 1080, sc: 0.38, alpha: 0.5 },
  mid: { par: 0.55, gy: 690 / 1080, sc: 0.62, alpha: 0.78 },
  main: { par: 1.0, gy: 745 / 1080, sc: 1.0, alpha: 1.0 },
  fg: { par: 1.55, gy: 1115 / 1080, sc: 1.75, alpha: 0.95 },
} as const;
export type LayerName = keyof typeof LAYERS;
