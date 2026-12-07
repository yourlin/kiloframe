// 象形运动图形：调色板、颜色工具、字体、方格网。
// 一套 = 五个色系 + 一个暗色中性；每个色系五个色阶 t[0] 最深 → t[4] 最浅，t[2] 是基色。
import { useVideoConfig } from "remotion";

export type Hue = {
  key: string;
  /** 自己起的名字（章节卡上会印出来），不要借用任何真实活动的色名 */
  name: string;
  /** 五个色阶：t[0] 最深 → t[4] 最浅，t[2] 基色 */
  t: [string, string, string, string, string];
  /** 前景色（字 + 人形）：深色系用米白，浅色系用深色 */
  fg: string;
  /** 次要字 */
  dim: string;
  /** 比 t[0] 更深的一档（浅色系的点缀色、跑道） */
  deep: string;
  /** 只有暗色中性有：它的点缀色（一个暖色） */
  accent?: string;
};

export const CREAM = "#fbf6ec";
export const INK = "#15111c";

const h = (key: string, name: string, t: Hue["t"], fg: string, dim: string, deep: string, accent?: string): Hue => ({ key, name, t, fg, dim, deep, accent });

/** 默认的一套：暖色节庆（朱红、鸢尾紫、森林绿、金、赭）+ 墨 */
export const PAL = {
  red: h("red", "Vermilion", ["#c21d15", "#d22419", "#e83220", "#ec5a26", "#f07a45"], CREAM, "#f6c7ae", "#8e150f"),
  purple: h("purple", "Iris", ["#231a6e", "#2c2084", "#4e3a93", "#644d9d", "#7a62a9"], CREAM, "#c9bde6", "#170f4c"),
  green: h("green", "Forest", ["#006d35", "#008440", "#079a3e", "#2da547", "#68b15d"], CREAM, "#c3e6c4", "#004d25"),
  gold: h("gold", "Gold Leaf", ["#b48900", "#c69b00", "#d5b102", "#debc2f", "#e7d16c"], "#211904", "#6d5500", "#8a6a00"),
  ochre: h("ochre", "Clay", ["#946a2e", "#ac7d38", "#c18e46", "#d2a55c", "#e0bf84"], "#1e1409", "#5e4221", "#6e4d1f"),
  ink: h("ink", "Ink", ["#0f0c15", "#16121d", "#1e1a27", "#2a2535", "#3a3447"], CREAM, "#9a93a8", "#08060b", "#d5b102"),
};
/** 多色章节、片头图案按这个顺序轮换 */
export const CYCLE: Hue[] = [PAL.red, PAL.purple, PAL.green, PAL.gold, PAL.ochre];

// ───────── 颜色工具 ─────────
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
/** a → b 混合 t（0..1） */
export const mix = (a: string, b: string, t: number) => {
  const A = hex(a), B = hex(b);
  return toHex(A.map((v, i) => v + (B[i] - v) * t));
};
export const rgba = (c: string, a: number) => {
  const [r, g, b] = hex(c);
  return `rgba(${r},${g},${b},${a})`;
};

/**
 * 从一个基色生成一个色系（给别的题材换一套色时用）。
 * dark = true 表示浅色系（金、沙、面粉色…）：字和人形用深色。
 */
export const makeHue = (key: string, name: string, base: string, dark = false): Hue => {
  const t: Hue["t"] = [mix(base, "#000000", 0.2), mix(base, "#000000", 0.1), base, mix(base, "#ffffff", 0.14), mix(base, "#ffffff", 0.3)];
  const fg = dark ? mix(base, "#000000", 0.86) : CREAM;
  return { key, name, t, fg, dim: dark ? mix(base, "#000000", 0.55) : mix(base, "#ffffff", 0.7), deep: mix(base, "#000000", 0.38) };
};

/** 另外两套示例（推断的）：换题材时照这个写法自己配一套 */
export const PRESETS = {
  festival: [PAL.red, PAL.purple, PAL.green, PAL.gold, PAL.ochre],
  coastal: [makeHue("navy", "Harbor", "#1f3f86"), makeHue("teal", "Lagoon", "#0f8c8a"), makeHue("coral", "Coral", "#ec6a4c"), makeHue("sand", "Dune", "#e2c68e", true), makeHue("sky", "Breeze", "#6fb6de", true)],
  kitchen: [makeHue("tomato", "Tomato", "#d8392b"), makeHue("basil", "Basil", "#2f8a3d"), makeHue("saffron", "Saffron", "#eab21c", true), makeHue("aubergine", "Aubergine", "#5a2e64"), makeHue("flour", "Flour", "#ead9b8", true)],
};

/** 前景是米白（深色系）吗 */
export const creamFg = (hu: Hue) => hu.fg === CREAM;
/** 太阳盘颜色：深色系用 t[1]，浅色系用更浅的 t[4]，墨色用 t[3]（否则会看不见） */
export const discColor = (hu: Hue) => (hu.key === "ink" ? hu.t[3] : creamFg(hu) ? hu.t[1] : hu.t[4]);
/** 实色面板 / 章节色带：深色系用 t[0]，浅色系用 t[4] */
export const panelColor = (hu: Hue) => (creamFg(hu) ? hu.t[0] : hu.t[4]);

export type FigColors = { fg: string; far: string; far2: string; acc: string; bg: string; line: string };
/** 人形和道具的颜色：近侧 fg，远侧往背景混 42%，第二个人 60%，细线 55% */
export const colorsFor = (hu: Hue, bg?: string): FigColors => {
  const b = bg ?? hu.t[2];
  return {
    fg: hu.fg,
    bg: b,
    far: mix(hu.fg, b, 0.42),
    far2: mix(hu.fg, b, 0.6),
    acc: hu.accent ?? (creamFg(hu) ? hu.t[4] : hu.deep),
    line: mix(hu.fg, b, 0.55),
  };
};

// ───────── 字体 ─────────
// 只用系统的 Noto Sans CJK SC：标题 900（Black），第二语言 900/700，元信息 500 + 等宽数字 + 宽字距。
export const FONT = {
  family: '"Noto Sans CJK SC", sans-serif',
};
/** 元信息（编号、角标、HUD）的样式：等宽数字、全大写、宽字距 */
export const META_STYLE = {
  fontFamily: FONT.family,
  fontWeight: 500,
  fontVariantNumeric: "tabular-nums",
  textTransform: "uppercase",
} as const;

// ───────── 方格网 ─────────
/**
 * 全片只有一张方格网：格边 S = 短边 / 6（1080p 横屏 180 px）。
 * k = 短边 / 1080：所有以 1080p 写的像素值都乘 k。
 */
export const useGrid = () => {
  const { width: W, height: H } = useVideoConfig();
  const short = Math.min(W, H);
  return { W, H, S: short / 6, k: short / 1080, portrait: H > W };
};
