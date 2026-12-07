// 深色管理简报：配色、字体、尺寸常量。近黑底 + 暖白字 + 唯一强调色琥珀；标题用衬线，正文、标签、数字用无衬线等宽数字。
import React, { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";

export const PAL = {
  bg: "#0E1116", // 舞台底色（近黑）
  bg2: "#1B212C", // 径向渐变中心略亮
  bg3: "#0A0C10", // 四角更深
  text: "#F2EFE9", // 主文字（暖白）
  text2: "#D8D3CA", // 副题、说明
  mute: "#9AA1AD", // 次要文字、Kicker 章名、标签
  card: "rgba(16,19,25,0.58)", // 玻璃卡面
  cardBorder: "rgba(255,255,255,0.12)", // 玻璃卡 1px 边
  rule: "rgba(255,255,255,0.22)", // 细线
  rule2: "rgba(255,255,255,0.08)", // 更淡的细线、进度条底
  shadow: "rgba(0,0,0,0.35)", // 卡片柔影
  red: "#E5484D", // 风险 / 问题：只在批注里
  green: "#30A46C", // 解决 / 通过：只在批注里
  white: "#FFFFFF",
} as const;

/** 可选的强调色（一支片只选一种）：琥珀（默认，原片色）、金、珊瑚、青 */
export const ACCENTS = { amber: "#F5A524", gold: "#D9A441", coral: "#FF7A59", cyan: "#5FD4FF" } as const;

/** 字体：标题 / 片名 / 金句 / 引语用衬线，正文、标签、数字用无衬线（渲染端系统里都有） */
export const FONT = {
  serif: '"Noto Serif CJK SC", "Noto Serif SC", serif',
  sans: '"Noto Sans CJK SC", sans-serif',
} as const;
/** 标签样式：小字、宽字距、等宽数字 */
export const labelStyle = (px: number, weight = 600, tracking = 0.16): React.CSSProperties => ({
  fontFamily: FONT.sans, fontSize: px, fontWeight: weight, letterSpacing: px * tracking, fontVariantNumeric: "tabular-nums",
});
/** 数字样式：等宽数字、略收字距 */
export const numStyle = (px: number, weight = 800): React.CSSProperties => ({
  fontFamily: FONT.sans, fontSize: px, fontWeight: weight, letterSpacing: -px * 0.02, fontVariantNumeric: "tabular-nums", lineHeight: 1,
});
/** 玻璃卡的 CSS：深色半透明面 + 1px 白边 + 22u 圆角 + 背景模糊 + 大柔影 */
export const glassStyle = (u: number, borderColor: string = PAL.cardBorder): React.CSSProperties => ({
  background: PAL.card, border: `1px solid ${borderColor}`, borderRadius: 22 * u, backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)",
  boxShadow: `0 ${30 * u}px ${80 * u}px ${PAL.shadow}`, boxSizing: "border-box",
});

/** 版式：页边距 96u（Kicker 左边缘）、内容区上 150u / 下 190u（字幕区之上），1080p 横屏基准 */
export const LAYOUT = { margin: 96, gutter: 32, cols: 12, top: 150, bottom: 190, kickerTop: 72, progress: 5 } as const;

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

// ---------- 强调色（唯一彩色），由 <DarkShot accent> 提供 ----------
export const AccentContext = createContext<string>(ACCENTS.amber);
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
  /** 内容区（Kicker 之下、字幕区之上）的 top / bottom / 高度 */
  const top = LAYOUT.top * u, bottom = H - LAYOUT.bottom * u;
  return { W, H, u, portrait, cx: W / 2, cy: (top + bottom) / 2, m, col, span, colW, top, bottom, innerH: bottom - top };
};
export type StageInfo = ReturnType<typeof useStage>;
