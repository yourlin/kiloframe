// 综艺节奏扁平：颜色、字体、线宽、布景预设。所有组件都从这里取值。

/** 调色板：墨 + 白 + 奶油 + 八种糖果色 + 深色布景 */
export const K = {
  ol: "#1B1B1B", // 墨色：描边、硬阴影、名牌
  white: "#FFFFFF",
  cream: "#FFF6E5", // 卡片、成绩单、纸道具
  yellow: "#FFD23F",
  orange: "#FF8C42",
  red: "#FF5A5F",
  pink: "#FF8FB1",
  green: "#5BD68A",
  lime: "#C6F16D",
  sky: "#8ED1FC",
  blue: "#4D7CFE",
  purple: "#6B4FBB",
  purpleD: "#46318F",
  teal: "#3FB8AF",
  tealD: "#2B8F88",
  navy: "#26264A",
  dblue: "#2B59C3",
  // 道具色
  wood: "#C98A52",
  woodD: "#8E5530",
  gray: "#C3CAD9",
  chalk: "#2F5D50",
  skin: "#FFD1A8",
} as const;

/** 描边宽度：角色和道具 8，小件 5～7 */
export const OW = 8;
/** 硬偏移阴影：横幅、贴纸 10，卡片 14 */
export const SHADOW = { banner: 10, card: 14 } as const;

/**
 * 字体：平台只用系统里的思源黑体。中文、西文、数字都用 Black（900）。
 * round 留给西文和数字（原版是圆体，这一版同样落到思源黑体）。
 */
export const FONT = {
  sans: '"Noto Sans CJK SC", sans-serif',
  round: '"Noto Sans CJK SC", sans-serif',
} as const;

/** SVG 描边属性（圆角圆头） */
export const SO = {
  stroke: K.ol,
  strokeWidth: OW,
  strokeLinejoin: "round" as const,
  strokeLinecap: "round" as const,
};

export type SetPattern = "stripes" | "dots" | "rays";
/** 一个布景：底色、同色浅一档的图案色、地面带颜色 */
export type SetLook = { bg: string; pattern: string; floor: string; kind: SetPattern };

/**
 * 布景预设：一镜一色相，相邻两镜不要用同一个。
 * 圆点类的 pattern 是半透明白；条纹、放射是同色相浅一档（或深一档）。
 */
export const SETS = {
  tangerine: { bg: "#FFB870", pattern: "#FFA85A", floor: "#E08A4A", kind: "stripes" },
  sun: { bg: K.yellow, pattern: "#FFE37A", floor: "#E8B42A", kind: "rays" },
  ocean: { bg: K.blue, pattern: "#5F8BFF", floor: "#3A63D6", kind: "stripes" },
  bubble: { bg: K.pink, pattern: "rgba(255,255,255,0.22)", floor: "#E86F95", kind: "dots" },
  mint: { bg: K.teal, pattern: "rgba(255,255,255,0.2)", floor: K.tealD, kind: "dots" },
  grape: { bg: K.purple, pattern: "#7A5FCB", floor: K.purpleD, kind: "stripes" },
  lime: { bg: K.green, pattern: "#6FE09A", floor: "#3FB06C", kind: "stripes" },
  cherry: { bg: K.red, pattern: "#FF7378", floor: "#D9454A", kind: "rays" },
  sky: { bg: K.sky, pattern: "rgba(255,255,255,0.3)", floor: "#5EB2E6", kind: "dots" },
  night: { bg: K.navy, pattern: "#30305A", floor: "#1A1A36", kind: "rays" },
  royal: { bg: "#2F5FE0", pattern: "#3A6BEE", floor: "#2449B8", kind: "rays" },
} as const satisfies Record<string, SetLook>;
export type SetName = keyof typeof SETS;

/** 角色体色（和布景色相错开：角色不能和脚下的布景同色相） */
export const BODY = {
  mint: { color: "#19B388", belly: "#8BE3C4" },
  coral: { color: "#D97757", belly: "#F6D3BE" },
  sea: { color: "#3AA0FF", belly: "#C9E6FF" },
  violet: { color: "#7B5CFF", belly: "#D7CCFF" },
  tang: { color: "#FF7A1A", belly: "#FFD2A8" },
  pearl: { color: "#DADDE8", belly: "#FFFFFF" },
  slate: { color: "#4B505C", belly: "#8A90A0" },
  honey: { color: "#FFB84D", belly: "#FFE2B0" },
  rose: { color: "#FF6FA8", belly: "#FFD0E2" },
  cornflower: { color: "#6C8CFF", belly: "#D2DCFF" },
  cloud: { color: "#8ED1FC", belly: "#FFFFFF" },
  snow: { color: "#FFFFFF", belly: "#F3F3F3" },
} as const;
export type BodyName = keyof typeof BODY;
