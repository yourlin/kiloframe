// 1930s 橡皮管卡通：灰阶色板、字体、线宽、节拍常量。
/** 6 级灰 + 角色白（暖纸灰）。角色独占最亮的白和最黑的墨，背景只用中间灰。 */
export const P = {
  white: "#FCFBF7", // 角色白（全片最亮）
  paper: "#F1EEE6", // 纸色（字幕字、标牌）
  pale: "#E2DFD6",
  light: "#C8C5BC", // 角色的硬边阴影带
  mid: "#9A978F",
  dmid: "#6B6963",
  dark: "#3B3A37",
  ink: "#0E0D0C", // 墨线（全片最黑）
} as const;

/** 背景常用灰（比角色低一档对比） */
export const BG = {
  wall: "#8C8981", // 墙面：中灰
  tile: "#A29F97", // 瓷砖
  cabinet: "#66635D", // 柜体
  panel: "#726F68",
  panelIn: "#7C7972",
  counter: "#C4C1B8", // 台面顶面（背景里最亮）
  edge: "#3F3E3A", // 台面前沿
  trim: "#4A4844", // 线脚、搁板
  shadow: "#3E3D3A", // 天花板
  frame: "#5E5C57",
  floor: "#8A877F",
  checker: "#34332F",
  bgLine: "#2A2927", // 背景细线
  sunA: "#8A877F", // 片名卡放射光芒两色
  sunB: "#C4C1B8",
  card: "#F4F1EA", // 片名卡牌面
} as const;

/** 字体：平台只用系统里的 Noto Sans CJK SC。片名用 Black（900），字幕用 Medium（500）。 */
export const FONT = {
  family: '"Noto Sans CJK SC"',
  title: 900,
  sub: 700,
  caption: 500,
} as const;

/** 线宽（1080p 下的像素，按 u 缩放；屏幕空间恒定，不随镜头推拉变化） */
export const LW = { ink: 6, bg: 3.2 } as const;

/** 节拍与拍两格 */
export const TEMPO = {
  /** 默认 144 BPM：1 拍 = 5/12 秒 = 5 张（12 张/秒） */
  bpm: 144,
  /** 角色和 line boil 的张数（拍两格） */
  animFps: 12,
} as const;
