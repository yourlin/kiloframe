// 3D 产品展示：配色、字体、尺度。两种摄影棚：深色渐变棚（默认）和白色无缝棚；一支片只用一种强调色。
import { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";
import { HERO, type CameraState } from "./three/camera";

export type Variant = "dark" | "white";
/** 默认强调色（可换成产品的品牌色） */
export const ACCENT = "#4F8CFF";

export const PAL = {
  dark: {
    bg0: "#07080c", // 棚底（近黑）
    bg1: "#12151f", // 中部渐变
    bg2: "#1f2535", // 产品背后的提亮
    floor: "#0d1018", // 3D 无缝背景（开 backdrop 时）
    text: "#EEF1F7",
    dim: "#9AA3B8",
    mute: "#5F6880",
    line: "rgba(255,255,255,0.14)",
    panel: "rgba(12,14,20,0.70)", // 标注卡、字幕底
    shadow: "#000000",
  },
  white: {
    bg0: "#d9dce3",
    bg1: "#eceef2",
    bg2: "#ffffff",
    floor: "#e6e8ee",
    text: "#14171F",
    dim: "#5A6070",
    mute: "#8D93A3",
    line: "rgba(0,0,0,0.12)",
    panel: "rgba(255,255,255,0.80)",
    shadow: "#1a1d26",
  },
} as const;
export type Pal = (typeof PAL)["dark"] | (typeof PAL)["white"];
/** 灯色：主光微暖、轮廓光冷 */
export const LIGHT = { key: "#FFF3E4", fill: "#DDE6FF", rim: "#7FB4FF" } as const;

/** 字体：平台只有 Noto Sans CJK SC */
export const FONT = '"Noto Sans CJK SC", sans-serif';
/** 字号阶梯（1080p 像素，乘 u） */
export const TYPE = { title: 72, sub: 30, label: 24, sublabel: 18, chip: 24, spec: 26, big: 220, unit: 56, caption: 40 } as const;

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

// ---------- 镜头上下文：棚的变体、强调色、当前相机（DOM 层标注靠它投影） ----------
export type ShotCtx = { variant: Variant; accent: string; camera: CameraState };
export const ShotContext = createContext<ShotCtx>({ variant: "dark", accent: ACCENT, camera: HERO });
export const useShot = () => useContext(ShotContext);
export const usePal = (): Pal => PAL[useShot().variant];
export const useAccent = () => useShot().accent;

// ---------- 画面尺寸 ----------
/** u = 短边 / 1080：所有像素数字都是 1080p 横屏的，乘 u 就能用在任何分辨率和竖屏上 */
export const useStage = () => {
  const { width: W, height: H } = useVideoConfig();
  const portrait = H > W;
  const u = Math.min(W, H) / 1080;
  return { W, H, u, portrait, cx: W / 2, cy: H / 2 };
};
export type StageInfo = ReturnType<typeof useStage>;
