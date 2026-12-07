// 商务简报：配色、字体、尺寸常量。象牙白纸面 + 墨色 + 一种强调色；大字用衬线，数字和标签用无衬线等宽数字。
import React, { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";

export const PAL = {
  paper: "#F7F3EA", // 纸面底色（象牙白）
  paper2: "#EEE8DA", // 纸面下部略深
  card: "#FBF9F4", // 卡片（比纸面亮一点）
  ink: "#16181E", // 墨：主文字、大字
  ink2: "#3A3E47", // 正文
  graphite: "#5C616B", // 次要文字、说明
  mute: "#8E939C", // 标签、页码
  rule: "#CDC6B6", // 细线
  rule2: "#E2DCCD", // 更淡的细线、分隔
  shadow: "rgba(30,26,18,0.16)", // 卡片柔影
  white: "#FFFFFF",
} as const;

/** 可选的强调色（一支片只选一种）：朱砂（默认）、钴蓝、墨绿、金 */
export const ACCENTS = { vermilion: "#C8371E", cobalt: "#1F3DFF", forest: "#1E6B4B", gold: "#B8892B" } as const;

/** 字体：大字 / 标题 / 引语用衬线，正文、标签、数字用无衬线（都在渲染端系统里） */
export const FONT = {
  serif: '"Noto Serif CJK SC", "Noto Serif SC", serif',
  sans: '"Noto Sans CJK SC", sans-serif',
} as const;
/** 标签样式：小字、宽字距、等宽数字 */
export const labelStyle = (px: number, weight = 600, tracking = 0.18): React.CSSProperties => ({
  fontFamily: FONT.sans, fontSize: px, fontWeight: weight, letterSpacing: px * tracking, fontVariantNumeric: "tabular-nums", textTransform: "uppercase",
});
/** 数字样式：等宽数字、略收字距 */
export const numStyle = (px: number, weight = 600): React.CSSProperties => ({
  fontFamily: FONT.sans, fontSize: px, fontWeight: weight, letterSpacing: -px * 0.03, fontVariantNumeric: "tabular-nums", lineHeight: 1,
});

/** 版式网格：12 栏，页边距 120u，栏距 32u（1080p 横屏基准） */
export const LAYOUT = { margin: 120, gutter: 32, cols: 12, top: 110 } as const;

// ---------- 颜色工具 ----------
export function rgba(hex: string, a: number): string {
  if (!hex.startsWith("#")) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
export function mix(h1: string, h2: string, t: number): string {
  const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
  const c = (s: number) => Math.round(((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * t));
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}

// ---------- 强调色（唯一彩色），由 <BriefShot accent> 提供 ----------
export const AccentContext = createContext<string>(ACCENTS.vermilion);
export const useAccent = () => useContext(AccentContext);

// ---------- 画面尺寸 ----------
/** 当前画面尺寸。u = 短边 / 1080：所有像素数字都是 1080p 横屏的，乘 u 就能用在任何分辨率和竖屏上 */
export const useStage = () => {
  const { width: W, height: H } = useVideoConfig();
  const portrait = H > W;
  const u = Math.min(W, H) / 1080;
  const m = LAYOUT.margin * u;
  const colW = (W - 2 * m - (LAYOUT.cols - 1) * LAYOUT.gutter * u) / LAYOUT.cols;
  /** 第 c 栏（0 起）左边缘的 x */
  const col = (c: number) => m + c * (colW + LAYOUT.gutter * u);
  /** 跨 n 栏的宽度 */
  const span = (n: number) => n * colW + (n - 1) * LAYOUT.gutter * u;
  return { W, H, u, portrait, cx: W / 2, cy: H / 2, m, col, span, colW };
};
export type StageInfo = ReturnType<typeof useStage>;
