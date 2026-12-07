// 微游戏快闪 组件库：颜色、字体、版面。所有坐标都在“设计画布”里：横屏 1920×1080，竖屏 1080×1920（见 Shot.tsx）。

/** 主舞台（“家”）调色板。成功绿、失败红只给盖章和生命板用 */
export const P = {
  ink: "#1a1030", mag: "#ff2e88", magD: "#c3136a", vio: "#6b2bd9", vioD: "#4a1aa6", deep: "#2a0f5c", ray: "#3d168f", night: "#170838",
  gold: "#ffc928", goldD: "#e08a00", goldL: "#fff0a0", dial: "#fff6de", dialD: "#f0dcb0",
  cyan: "#1fd1d1", cyanD: "#10a0b0", suit: "#f6f1e4", suitD: "#d9cdb6", orange: "#ff7a1a", orangeD: "#d9540a",
  skin: "#ffc9a3", skinD: "#f0a07c", hair: "#7a4128", hairD: "#552a18", blush: "#ff8a8a",
  white: "#ffffff", red: "#ff3b3b", redD: "#c41f2a", green: "#3bdc5a", greenD: "#1e9e3a", black: "#241a33",
  gray: "#8a84a3", grayD: "#5c5577", floor: "#3a1470", floorLine: "#4c1d8a", dark: "#0c0420",
} as const;

/** 各媒介自己的调色板（不要拿主舞台的颜色去染媒介） */
export const MEDIA = {
  crayon: { paper: "#f4efe3", ink: "#2d3263", yel: "#f5c63c", org: "#ec8a3c", red: "#d4483c", pink: "#ee8ea4", peach: "#f4c7a4", brown: "#7a4b31", ochre: "#e7b867", green: "#62a24c", sky: "#79acd9", violet: "#6a5aa6", white: "#fbfaf4" },
  ink: { paper: "#f2ecde", ink: "#13110f", mid: "#4a4744", wash: "#8a8a8c", seal: "#b02e22" },
  crt: { bg: "#090603", dim: "#ff6605", amber: "#ffb000", text: "#ffd27a", hot: "#ffebb8" },
  riso: { paper: "#f3eee3", blue: "#0078bf", yellow: "#ffe800", pink: "#ff48b0" },
  pixel: ["#0d0b21", "#1e1d4f", "#3e3d91", "#7d7ce0", "#f4f1e6", "#c7bfa8", "#ff7a1a", "#b4480c", "#45e0e0", "#1a8a9a", "#ffc9a3", "#7a4128", "#8c8aa3", "#55536b", "#ffd23f", "#ff3b3b", "#241f3d", "#ffffff", "#e0cfa0", "#8a4a2a"] as string[],
  blue: { paper0: "#18336b", paper1: "#2a58a6", line: "#e7f0f9", red: "#c23b2e" },
  swiss: { page: "#eae9e5", paper: "#ffffff", ink: "#111111", red: "#e30613", grid: "#cfcec9" },
} as const;

/** 字体：平台只有 Noto Sans CJK SC。Black 900 = 口令词/横幅，Bold 700 = 字幕牌/关卡牌 */
export const FONT = {
  family: '"Noto Sans CJK SC", sans-serif',
  display: 900,
  round: 700,
  body: 500,
} as const;

/** 描边线宽（设计画布像素），屏幕上恒定 */
export const LW = 7;
/** 硬阴影错位（设计画布像素）：亮面向左上挪这么多，右下露出阴影月牙 */
export const SH = 9;
