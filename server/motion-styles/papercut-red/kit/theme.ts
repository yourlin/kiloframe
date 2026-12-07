// 红色窗花剪纸：配色、纸族、字体、拍子。数字来自旧版引擎（1920×1080 下的像素）。
import { useVideoConfig } from "remotion";

export const PAL = {
  red: "#d2201f", // 中国红：主角 / 团花 / 窗花
  near: "#dc2a24", // 近处亮一档
  deep: "#b00f26", // 深一档：反派、重物
  far: "#8a0c20", // 暗一档：远处部件
  mid: "#9c1323",
  back: "#de3b30", // 红纸背面（折纸时露出）
  backPale: "#e98f86",
  sub: "#a8111f", // 字幕横批
  cream: "#fff1d6", // 横批上的字
  ink: "#5a1a12", // 印在纸上的墨字
  gold: "#d9a93f", // 金箔：只留给一刻
  rice: "#f2e8d0",
  indigo: "#1c2446",
  inkSky: "#0f142a",
  shadow: "rgba(52,6,10,.38)",
  rimLight: "rgba(255,190,170,.55)",
  rimDark: "rgba(60,0,8,.45)",
  transmit: "#b51d18", // 背光透射色
  light: ["#fff6d6", "#ffc46e", "#ec782e"] as const, // 背光光场：中心 → 中 → 边
};

/** 底纸（kit-public 里的贴图） */
export type Ground = "rice" | "indigo" | "ink" | "jade" | "black";
export const GROUND_COLOR: Record<Ground, string> = {
  rice: "#f2e8d0", indigo: "#1c2446", ink: "#0f142a", jade: "#285c50", black: "#1a1616",
};

/** 纸族：一组相邻一档的纸色（远 → 近）。底纸和主角永远不同纸族。 */
export const FAMILY = {
  /** 夜：靛蓝纸，只有关键物件用红 */
  night: { sky: "#0f142a", ground: "#1c2446", far: "#1f2a55", mid: "#29356e", near: "#35457f", tree: "#28346c", snow: "#7a88ba" },
  /** 昼：米色宣纸 + 红和浅红层 */
  day: { sky: "#f2e8d0", ground: "#f2e8d0", far: "#e0877f", mid: "#cf4f4a", near: "#d2201f", tree: "#b8191b", snow: "#ffffff" },
  /** 翡翠绿（不喜庆的故事）【推】 */
  jade: { sky: "#1d4038", ground: "#285c50", far: "#2f6b5c", mid: "#3a7d6a", near: "#4b917b", tree: "#2a5a4c", snow: "#c9e2d6" },
  /** 黑纸【推】 */
  black: { sky: "#141010", ground: "#1a1616", far: "#2a2222", mid: "#352b2a", near: "#433634", tree: "#2c2423", snow: "#b9aaa2" },
} as const;
export type FamilyName = keyof typeof FAMILY;

export const CN = '"Noto Sans CJK SC", "Noto Sans SC", sans-serif';

/** 示范片的拍子：120 BPM，一拍 0.5 s */
export const BEAT = 0.5;

/** 画面尺度：u = 短边 / 1080。旧版所有像素数字 × u */
export function useU() {
  const { width, height } = useVideoConfig();
  return { W: width, H: height, u: Math.min(width, height) / 1080, portrait: height > width };
}
