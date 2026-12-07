// 色板和常量（数字来自旧版合成器和说明书）
export const PAPER = {
  /** 宣纸底色 */ hex: "#F2ECDE",
  rgb: [0.95, 0.925, 0.87] as [number, number, number],
};
export const INK = {
  /** 墨色两端：低密度冷灰 → 高密度暖黑（合成器按密度 smoothstep(0,.85) 混合） */
  cool: "#8C8C94", warm: "#131110",
  /** DOM 上的墨色（字幕、标题） */ text: "#1A1714",
};
export const VERMILION = "#B02E22";
