// 暗色科技发布：配色、字体、尺寸常量。数字照旧版引擎（engine.js 的 PAL / FONT）。
import React, { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";

export const PAL = {
  bg0: "#0A0B0F", // 舞台底
  bg1: "#151822", // 上中部提亮
  surf: "#12151C", // 面板
  surf2: "#1A1E28", // 抬起一层
  surf3: "#222734", // 抬起两层
  line: "rgba(255,255,255,0.08)", // 1px 描边
  hi: "rgba(255,255,255,0.07)", // 顶边内高光
  text: "#E8EAF0",
  dim: "#8A90A0",
  mute: "#5C6272",
  red: "#FF5A5F", // 问题色：只在问题段
  cool: "#3B4CCA", // 右上冷光
  ink: "#0A0B0F", // 强调色上的深色字
} as const;

/** 可选的强调色（一支片只选一种） */
export const ACCENTS = { lime: "#B7F34A", violet: "#8B7CFF", orange: "#FF7A1A" } as const;
/** 三股流向色（只在运动中：归位光尾、分类流） */
export const FLOW = ["#C9D3E6", "#F2A65A", "#7E95FF"] as const;

/** 字体：平台只有 Noto Sans CJK SC。等宽标签用 tabular-nums + 宽字距 */
export const FONT = {
  ui: '"Noto Sans CJK SC", sans-serif',
  disp: '"Noto Sans CJK SC", sans-serif',
  mono: '"Noto Sans CJK SC", sans-serif',
} as const;
/** 等宽标签的样式（大写、宽字距、等宽数字） */
export const monoStyle = (px: number, weight = 600, tracking = 0.15): React.CSSProperties => ({
  fontFamily: FONT.mono,
  fontSize: px,
  fontWeight: weight,
  letterSpacing: px * tracking,
  fontVariantNumeric: "tabular-nums",
  textTransform: "uppercase",
});

export const GRID = { module: 48, major: 4, minorA: 0.032, majorA: 0.06 } as const;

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

// ---------- 强调色（唯一彩色），由 <KeynoteShot accent> 提供 ----------
export const AccentContext = createContext<string>(ACCENTS.lime);
export const useAccent = () => useContext(AccentContext);

// ---------- 画面尺寸 ----------
/**
 * 当前画面的尺寸。u = 短边 / 1080：旧版所有像素数字都是 1080p 横屏的，乘 u 就能用在任何分辨率和竖屏上。
 */
export const useStage = () => {
  const { width: W, height: H } = useVideoConfig();
  const portrait = H > W;
  const u = Math.min(W, H) / 1080;
  return { W, H, u, portrait, cx: W / 2, cy: H / 2 };
};
export type StageInfo = ReturnType<typeof useStage>;
