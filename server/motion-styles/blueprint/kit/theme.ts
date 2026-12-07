// 机械蓝图画风的设计常量：颜色、字体、线宽、版面（安全区、字幕区、标注栏）。
// 所有组件都从这里取值；镜头代码不要自己写颜色和坐标常量。

/** 颜色：只有蓝和白；印章红整片只用一次 */
export const BP = {
  desk: "#0D1116", // 纸外的绘图桌布
  paperDark: "#18336B",
  paperLight: "#2A58A6",
  line: "#E7F0F9", // 白线（偏蓝的白），只变粗细和透明度，不变色相
  lineSoft: "rgba(231,240,249,0.62)",
  lineFaint: "rgba(231,240,249,0.32)",
  // 3D 零件平涂：比纸稍亮，分三档（按原材质明暗映射）
  fillDark: "#1f448c",
  fillMid: "#27519f",
  fillLight: "#2f5dae",
  fillHi: "#3f74c4", // 高亮时平涂提亮到这里
  boxBg: "rgba(12,28,62,0.58)", // 注释框、字幕框底色
  boxBgStrong: "rgba(12,28,62,0.78)",
  stamp: "#C23B2E", // 印章红：一部片子只用一次
} as const;

/** 字体：系统里的思源黑体（中文）+ Liberation Sans（西文、数字） */
export const FONT = {
  hand: '"Noto Sans CJK SC", "Liberation Sans", sans-serif', // 标题、标注、注释、字幕
  tech: '"Liberation Sans", "Noto Sans CJK SC", sans-serif', // 标题栏字段、FIG 编号、尺寸数字
} as const;

/** 画面尺寸与版面（1920×1080，单位像素） */
export const FRAME = { W: 1920, H: 1080 } as const;

/** 安全区：四周 5%。所有文字、标注、主体都放在里面 */
export const SAFE = {
  x: 96,
  y: 54,
  left: 96,
  right: 1920 - 96,
  top: 54,
  bottom: 1080 - 54,
} as const;

/** 版面分区（像素）。主体放 STAGE 区；字幕区只放字幕 */
export const LAYOUT = {
  /** 页眉：左边标题，右边 FIG 图号框 */
  header: { top: 54, bottom: 190 },
  /** 主体区：3D 模型取景、标注引线都在这里 */
  stage: { top: 200, bottom: 870, left: 96, right: 1824 },
  /** 字幕区：底部 15%，只放字幕框 */
  caption: { top: 900, bottom: 1026, width: 1240 },
  /** 标注栏：左栏文字右对齐到 leftX，右栏文字左对齐从 rightX 开始 */
  callout: { leftX: 470, rightX: 1450, top: 220, bottom: 860, gap: 84 },
  /** 图框（双线框）离画面边缘的距离，在安全区外侧的装饰带里 */
  frameInset: 30,
} as const;

/** 线宽（像素，1080p 下）。屏幕线宽 = 基础线宽 × 缩放^0.65，近景不变粗棍、远景不消失 */
export const LW = {
  outline: 3.2,
  detail: 2.0,
  thin: 1.25,
  hair: 0.9,
  /** 3D 折边线基础宽度 */
  edge: 1.7,
} as const;

/** 制图虚线（像素） */
export const DASH = {
  center: "34 7 6 7", // 中心线：长-短
  hidden: "11 7", // 隐藏线：短虚线
  phantom: "30 6 5 6 5 6", // 假想线 / 剖切线：长-短-短
} as const;

/** 文字微微晕开（晒图的线不是绝对锐利） */
export const INK_GLOW = "0 0 6px rgba(190,215,255,0.35)";
