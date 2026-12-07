// 3D 城市：配色、字体、字号阶梯、画面尺寸。数字都是 1080p 横屏的像素，乘 useStage().u 用在任何画幅。
// 色板只有两类信号色：路线青（全片不换，是这个画风的签名）+ 城市暖光（窗、路灯、尾灯，非强调，是背景氛围）。
import React, { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";

export const PAL = {
  bg: "#070a14", // 夜空底色：CSS 背景、雾、画布 alpha 透出的垫底色
  bgLift: "#0b1430", // 背景地平线附近的提亮（城市辉光）
  ground: "#04060b", // 地面 / 水面基色
  road: "#030408", // 沥青
  sidewalk: "#12141c", // 人行道、基座、讲台类道具
  facade: [
    "#121726", // 午夜蓝
    "#101c1d", // 深青
    "#241412", // 棕红砖
    "#1a1322", // 梅紫
    "#171a1f", // 炭灰
    "#141c15", // 橄榄
    "#241f18", // 砂岩
    "#0c0f1a", // 墨蓝（地标塔默认）
  ],
  windowWarm: "#FFC98A", // 暖窗光 / 路灯泡
  windowCool: "#8FD0FF", // 冷窗光（少数玻璃塔）
  beacon: "#FF4A3C", // 楼顶警示灯
  route: "#35D6FF", // 路线青：全片唯一不换的信号色（发光管、车头灯束、HUD 高亮默认也取它）
  text: "#EAF2FF", // 主文字
  dim: "#9FB0CC", // 次要文字、单位
  mute: "#657089", // 小标签、灰字
  line: "rgba(255,255,255,0.10)", // 1px 描边
  glass: "rgba(10,14,24,0.74)", // HUD / POI 卡片玻璃面
  glassBorder: "rgba(255,255,255,0.12)",
  ink: "#04060b", // 强调色上的深色字
} as const;

/** HUD / 标注可换的强调色（默认与路线同色，可换成品牌色；路线本身 PAL.route 不跟着换） */
export const ACCENTS = { cyan: "#35D6FF", amber: "#FFC98A", coral: "#FF6F6F", lime: "#8CF2A0" } as const;

/** 字体：平台只有 Noto Sans CJK SC */
export const FONT = { ui: '"Noto Sans CJK SC", sans-serif' } as const;

/** 字号阶梯（× u） */
export const TYPE = {
  kicker: 22,
  title: 88,
  h2: 52,
  body: 32,
  label: 24,
  value: 64,
  caption: 40,
  big: 220,
} as const;

export const labelStyle = (px: number, weight = 600, tracking = 0.2): React.CSSProperties => ({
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

// ---------- HUD / 标注的强调色，由镜头外壳提供 ----------
export const AccentContext = createContext<string>(ACCENTS.cyan);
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
