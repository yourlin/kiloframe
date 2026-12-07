// 白板讲解：颜色、字体、版式常量。
/** 马克笔墨色。一支片子最多三色：dark 物体和结构、signal 信号/测量/过程、accent 最要紧的那一个（每个区域一个） */
export const INK = {
  black: "#23262c",
  blue: "#2a5cb3",
  orange: "#d97757",
  red: "#c8413a",
  green: "#2e7a4d",
  navy: "#1f2a44",
  teal: "#1f8a8a",
  purple: "#7a4fb3",
} as const;

/** 推荐的三色组（同一支片子从头到尾不换含义） */
export const INK_SETS = {
  classic: { dark: INK.black, signal: INK.blue, accent: INK.orange },
  nature: { dark: INK.black, signal: INK.green, accent: INK.red },
  night: { dark: INK.navy, signal: INK.teal, accent: INK.purple },
} as const;

export const BOARD = {
  top: "#fbfbf9", // 白板渐变起点（左上）
  bottom: "#eeede9", // 渐变终点（右下）
  wall: "#d8d3ca", // 墙面（只在拉过白板边缘时看到）
  ghost: "#9aa0a8", // 旧痕：灰
  ghostBlue: "#8aa0c8", // 旧痕：浅蓝
  caption: "rgba(250,249,245,0.9)", // 字幕底
} as const;

export const FONT = {
  /** 中文和字幕：系统的思源黑体 */
  cjk: '"Noto Sans CJK SC", "Noto Sans SC", sans-serif',
} as const;

/** 墨水 */
export const INK_ALPHA = 0.94;

/** 参考画面高度：世界坐标 1 单位 = 画面短边 / 1080 像素（缩放 1 时） */
export const REF = 1080;

/** 画面底部留给字幕的比例 */
export const CAPTION_SAFE = 0.12;
