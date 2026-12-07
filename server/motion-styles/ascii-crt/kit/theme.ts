// 磷光、第二色、CRT 参数（数字照旧版 crt.js）。颜色写 sRGB 0~1。
export type RGB = [number, number, number];
export type Phosphor = {
  /** 暗处（低亮度偏橙 / 偏深） */
  lo: RGB;
  /** 正常亮度 */
  mid: RGB;
  /** 过曝趋向的近白 */
  hi: RGB;
  /** 未激发的玻璃底色（不是纯黑） */
  glass: RGB;
};
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

export const PHOSPHOR: Record<"amber" | "green" | "white", Phosphor> = {
  /** P3 琥珀（默认）：#FF6605 → #FFB000 → #FFEBB8 */
  amber: { lo: [1.0, 0.4, 0.02], mid: [1.0, 0.69, 0.0], hi: [1.0, 0.92, 0.72], glass: [0.034, 0.024, 0.017] },
  /** P1 绿：#1E8C1E → #33FF66 → #D8FFE0 */
  green: { lo: hex("#1E8C1E"), mid: hex("#33FF66"), hi: hex("#D8FFE0"), glass: [0.016, 0.03, 0.02] },
  /** P4 白：#8C96A8 → #E8EEFF → #FFFFFF */
  white: { lo: hex("#8C96A8"), mid: hex("#E8EEFF"), hi: [1, 1, 1], glass: [0.024, 0.026, 0.032] },
};
/** 第二色（全片至多一种，只给一个"情感物"用）。例：琥珀屏上的冰蓝白、绿屏上的暖粉、白屏上的淡金 */
export const SECOND = { ice: hex("#B8E0FF"), pink: hex("#FFA8B8"), gold: hex("#FFE08A") } as const;
export const toRGB = hex;

export type CrtParams = {
  /** 桶形畸变（默认 .045） */
  curv: number;
  /** 画面缩放：<1 时屏幕缩小、露出机身边框（退到屏幕外） */
  zoom: number;
  /** 扫描线强度（默认 .3；周期 = 3 px @1080） */
  scan: number;
  /** 4 级辉光强度 .55 / 光晕 .22 */
  glow: number;
  halo: number;
  /** 横向电子束糊（像素） */
  beam: number;
  /** 信号噪声 .025、高压闪烁 .012 */
  noise: number;
  flick: number;
  /** 四角压暗 .55、左上玻璃反光 1 */
  corner: number;
  refl: number;
  /** 曝光：整体亮度乘数（开机前为 0） */
  expo: number;
  /** 第二色饱和度 0~1 */
  secondSat: number;
};
export const CRT_DEFAULT: CrtParams = {
  curv: 0.045,
  zoom: 1,
  scan: 0.3,
  glow: 0.55,
  halo: 0.22,
  beam: 0.8,
  noise: 0.025,
  flick: 0.012,
  corner: 0.55,
  refl: 1,
  expo: 1,
  secondSat: 1,
};
