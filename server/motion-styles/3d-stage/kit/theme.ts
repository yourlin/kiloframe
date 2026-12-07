// 科技商务舞台：配色、字体、字号阶梯、画面尺寸。数字都是 1080p 横屏的像素，乘 useStage().u 用在任何画幅。
import React, { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";

export const PAL = {
  bg: "#06070b", // 舞台底 / 整片垫底色（CSS 背景、雾、地面远处都是它）
  floor: "#0b0d14", // 地面材质基色（被冷光打亮后约 #10131c）
  lift: "#0e1322", // 背景上中部的冷色提亮
  key: "#8FB4FF", // 冷色主光
  cool: "#3B4CCA", // 更深的冷蓝（背景光团、光束尾部）
  glass: "#9FB8FF", // 玻璃面板的底色（半透明）
  edge: "#D6E4FF", // 玻璃面板的亮边
  tile: "#121620", // Logo 墙格子、数据卡底
  podium: "#0d1017", // 讲台 / 基座
  text: "#E8EAF0", // 主文字
  dim: "#8A90A0", // 次要文字、单位
  mute: "#5C6272", // 标签
  line: "rgba(255,255,255,0.09)", // 1px 描边
  ink: "#06070b", // 强调色上的深色字
} as const;

/** 可选的暖色强调（一支片只选一种；也可直接传品牌色） */
export const ACCENTS = { amber: "#FFB347", coral: "#FF7A59", lime: "#B7F34A", cyan: "#5FD4FF" } as const;

/** 字体：平台只有 Noto Sans CJK SC */
export const FONT = { ui: '"Noto Sans CJK SC", sans-serif' } as const;

/** 字号阶梯（× u） */
export const TYPE = {
  kicker: 22, // 小标签：大写、宽字距
  title: 96, // 一屏一行的主标题
  h2: 60, // 面板标题
  body: 34, // 面板正文
  label: 24, // 数据卡标签
  value: 72, // 数据卡数值
  caption: 40, // 字幕
  big: 280, // 大数字
} as const;

/** 小标签样式：大写、宽字距、等宽数字 */
export const labelStyle = (px: number, weight = 600, tracking = 0.22): React.CSSProperties => ({
  fontFamily: FONT.ui,
  fontSize: px,
  fontWeight: weight,
  letterSpacing: px * tracking,
  fontVariantNumeric: "tabular-nums",
  textTransform: "uppercase",
});

// ---------- 颜色工具 ----------
export function rgba(hex: string, a: number): string {
  if (!hex.startsWith("#")) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
export function mix(h1: string, h2: string, t: number): string {
  const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
  const c = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}

// ---------- 强调色（唯一暖色），由 <StageShot accent> 提供 ----------
export const AccentContext = createContext<string>(ACCENTS.amber);
export const useAccent = () => useContext(AccentContext);

// ---------- 画面尺寸 ----------
/** 当前画面尺寸。u = 短边 / 1080：所有像素数字乘 u 就能用在任何分辨率和竖屏上 */
export const useStage = () => {
  const { width: W, height: H } = useVideoConfig();
  const portrait = H > W;
  const u = Math.min(W, H) / 1080;
  return { W, H, u, portrait, cx: W / 2, cy: H / 2 };
};
export type StageInfo = ReturnType<typeof useStage>;
