// HD-2D 的界面配色、字体和尺寸单位。
import { useVideoConfig } from "remotion";

export const FONT = '"Noto Sans CJK SC", sans-serif';
/** 界面颜色【测：原版 ui.js】 */
export const UI = {
  gold: "#d8c28e",
  goldHi: "#e2c989",
  goldLine: "#c9a863",
  goldDeep: "#a8803e",
  goldPale: "#fff3cf",
  name: "#e8d5a4",
  paper: "#f3ead6",
  paper2: "#f6f0e2",
  text: "#f4efe4",
  border: "rgba(214,190,130,.9)",
  borderIn: "rgba(214,190,130,.35)",
  plateTop: "rgba(14,18,34,.86)",
  plateBot: "rgba(6,8,18,.9)",
  nameplate: "rgba(10,12,24,.95)",
  cardIn: "#11172a",
  cardOut: "#020308",
  ink: "#1a1016",
  ember: "rgba(255,220,150,1)",
};
/** 尺寸单位：1 = 1080p 横屏里的 1 像素（按短边缩放，竖屏同样适用） */
export const useUnit = () => {
  const { width, height } = useVideoConfig();
  return { u: Math.min(width, height) / 1080, width, height, portrait: width < height };
};
