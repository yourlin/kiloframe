// 颜色、字体、画面网格。全部尺寸按 useVideoConfig() 的宽高算，横屏竖屏都能用。
import React, { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";

/** 调色：纸、墨、几种浅灰，加唯一一种信号色 */
export const SW = {
  page: "#EAE9E5", // 页面底色
  paper: "#FFFFFF", // 纸张（作品）
  ink: "#111111", // 墨：文字、色条
  signal: "#E30613", // 唯一信号色（默认红）
  grid: "#CFCEC9", // 页面上的网格线、网格延伸线
  gridBuild: "#C9C8C2", // 正在搭建时纸上的网格线
  gridPaper: "#E2E1DC", // 搭好之后纸上的网格线
  second: "#CFCEC9", // 次声部：垫在黑块下面的浅灰块
  mute: "#77766F", // 灰色导语、小字
  band: "#E2E1DC", // 开场的画面栏色带
  wall: "#DFDED9", // 作品墙的墙板
} as const;

/** 可选的信号色：按题材选一种，全片不再加第二种 */
export const SIGNALS = {
  red: "#E30613",
  orange: "#FF5A00",
  ultramarine: "#1F3FFF",
  green: "#00A651",
} as const;

/** 可选的整套底色（页面 / 墨），配对应的信号色 */
export const PALETTES = {
  red: { page: "#EAE9E5", ink: "#111111", signal: "#E30613" },
  orange: { page: "#F2F0EA", ink: "#141414", signal: "#FF5A00" },
  ultramarine: { page: "#E9ECEF", ink: "#0B0B0B", signal: "#1F3FFF" },
} as const;

/** 一种字体，多字重。系统的思源黑体 */
export const FONT = '"Noto Sans CJK SC", "Liberation Sans", sans-serif';

/** 精确的字体常量（相对 1080 的单位，乘 u 得像素） */
export const TYPE = {
  title: 120, // 片名，两行齐左
  statement: 76, // 陈述句
  lead: 30, // 灰色导语
  note: 19, // 注释行、技术注释
  label: 26, // 标注、读数
  caption: 40, // 常驻字幕
} as const;

type Theme = { page: string; ink: string; signal: string };
const ThemeCtx = createContext<Theme>({ page: SW.page, ink: SW.ink, signal: SW.signal });
export const SwissThemeProvider: React.FC<{ value: Theme; children: React.ReactNode }> = ({ value, children }) =>
  React.createElement(ThemeCtx.Provider, { value }, children);
/** 当前镜头的页面色、墨色、信号色（由 SwissShot 设定） */
export const useTheme = () => useContext(ThemeCtx);

export type SwissGrid = {
  W: number;
  H: number;
  /** 尺寸单位：min(宽, 高) / 1080。1920×1080 和 1080×1920 下都是 1 */
  u: number;
  portrait: boolean;
  /** 画面栏数：横屏 12、竖屏 6 */
  cols: number;
  margin: number;
  gutter: number;
  colW: number;
  /** 基线格 24u */
  baseline: number;
  /** 第 i 栏（从 0 起）的左边 x */
  x: (i: number) => number;
  /** 从第 i 栏起跨 n 栏的宽度 */
  span: (i: number, n: number) => number;
  /** 跨页：横屏左页 = 程序（第 0–5 栏），右页 = 作品（第 7–11 栏）；竖屏上半页 = 程序，下半页 = 作品 */
  pages: { program: Rect; artifact: Rect };
};
export type Rect = { x: number; y: number; w: number; h: number };

/** 画面网格：横屏 12 栏、边距 5% 宽（96px）、栏距 24、栏宽 122；竖屏 6 栏 */
export const useSwiss = (): SwissGrid => {
  const { width: W, height: H } = useVideoConfig();
  const u = Math.min(W, H) / 1080;
  const portrait = H > W;
  const cols = portrait ? 6 : 12;
  const margin = portrait ? 72 * u : W * 0.05;
  const gutter = 24 * u;
  const colW = (W - 2 * margin - (cols - 1) * gutter) / cols;
  const x = (i: number) => margin + i * (colW + gutter);
  const span = (i: number, n: number) => n * colW + (n - 1) * gutter + 0 * i;
  const pages = portrait
    ? {
        program: { x: margin, y: 54 * u, w: W - 2 * margin, h: H * 0.42 },
        artifact: { x: margin, y: H * 0.46, w: W - 2 * margin, h: H * 0.5 },
      }
    : {
        program: { x: x(0), y: 54 * u, w: span(0, 6), h: H - 108 * u },
        artifact: { x: x(7), y: 36 * u, w: span(7, 5), h: H - 72 * u },
      };
  return { W, H, u, portrait, cols, margin, gutter, colW, baseline: 24 * u, x, span, pages };
};
