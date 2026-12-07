// 等距信息图 · 主题：配色（三色调）、字体、画幅与安全区。
// 所有尺寸默认按 1920×1080 设计；U = 短边 1%（10.8px）。
export const W = 1920;
export const H = 1080;
export const U = 10.8;

export const C30 = Math.cos(Math.PI / 6);
export const S30 = 0.5;
export const TAU = Math.PI * 2;

// ---------- 颜色工具 ----------
export type RGB = [number, number, number];
/** 一种材质的三个面色：[顶面（亮）, 左面 +y（中）, 右面 +x（暗）] */
export type Tri = readonly [string, string, string];
/** 颜色参数：三色调数组，或一个基色（自动用 tri() 生成三色调） */
export type ColorInput = Tri | string;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export function rgb(c: string | RGB): RGB {
  if (typeof c !== "string") return c;
  let h = c.replace("#", "");
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export const css = (r: RGB, a = 1) =>
  a >= 1 ? `rgb(${r[0] | 0},${r[1] | 0},${r[2] | 0})` : `rgba(${r[0] | 0},${r[1] | 0},${r[2] | 0},${+a.toFixed(3)})`;
export const mix = (a: string | RGB, b: string | RGB, t: number): RGB => {
  const A = rgb(a), B = rgb(b);
  return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
};
export const hex = (r: RGB) => "#" + r.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");

/** 由一个基色生成三色调：顶面向暖白提亮 20%，暗面向冷暗色压 22%（阴影略偏冷） */
export function tri(c: string, lift = 0.2, drop = 0.22): Tri {
  return [hex(mix(c, "#FFF7E6", lift)), hex(rgb(c)), hex(mix(c, "#231A2C", drop))] as const;
}
export const toTri = (c: ColorInput): Tri => (typeof c === "string" ? tri(c) : c);

/** 暖灰去色（focus + context 用）：d = 0..1 */
export function desaturate(c: string | RGB, d: number): RGB {
  const r = rgb(c);
  if (d <= 0) return r;
  const l = r[0] * 0.3 + r[1] * 0.55 + r[2] * 0.15;
  const gr = mix([l, l, l], "#E9DFCB", 0.45);
  return mix(r, gr, clamp01(d));
}

// ---------- 调色板 ----------
/** 原画风固定色（三色调） */
export const PAL = {
  red: ["#CF5140", "#B3352B", "#8C2620"] as Tri,
  green: ["#7BA75F", "#5E8C4A", "#476F37"] as Tri,
  blue: ["#5A9BCB", "#3C7FB1", "#2D6390"] as Tri,
  cream: ["#FBF4E6", "#F2E6D0", "#D9C8A9"] as Tri,
  soil: ["#A77850", "#8A5B3A", "#6A432A"] as Tri,
  stone: ["#CFCABF", "#B8B2A6", "#948E83"] as Tri,
  mustard: ["#E9BE5C", "#D9A53A", "#B0832A"] as Tri,
  slate: tri("#7F8FA8"),
  slateDark: tri("#5F6B80"),
  teal: tri("#4FA59A"),
  violet: tri("#8C6CC4"),
  copper: tri("#C97C45"),
  coral: tri("#E39A6F"),
  graphite: tri("#5E5A5F"),
  /** 未点亮 / 未完成的格子、图标 */
  off: ["#E2D6C0", "#CDBFA6", "#B9AA90"] as Tri,
};

/** 界面色 */
export const INK = "#2E2522";
export const INK_SOFT = "#5A4E48";
export const GROUND = "#F2E6D0";
export const PAPER = "#FBF4E6";
export const HALO = "rgba(251,244,230,.94)";
/** 线宽：墨线统一 2px（标注、引线、路线），剖切虚线 2.5px */
export const LINE = 2;

/**
 * 颜色即含义：一个色相只代表一种角色。拿到分镜后先给每种角色指定一个 ROLE，
 * 全片不要换。subject（红）只留给“这一个”被追踪的主体 / 当前重点。
 */
export const ROLE = {
  subject: PAL.red,
  water: PAL.blue,
  nature: PAL.green,
  earth: PAL.soil,
  energy: PAL.mustard,
  machine: PAL.stone,
  base: PAL.cream,
  data: PAL.slate,
  chem: PAL.teal,
  light: PAL.violet,
  metal: PAL.copper,
};

// ---------- 字体 ----------
/** 中文：标题 700，标签 700，说明 500 */
export const CN = '"Noto Sans CJK SC", "Noto Sans SC", sans-serif';
/** 数字、章号、英文缩写 */
export const NUM = 'Jost, "Noto Sans CJK SC", sans-serif';

/** 字号（px，1080p）。正文和标签不小于 TYPE.label */
export const TYPE = {
  caption: 42,
  label: 36,
  body: 39,
  num: 54,
  title: 70,
  bigNum: 120,
  small: 30,
};

// ---------- 画幅与安全区 ----------
/** 四周 5% 安全区 */
export const SAFE = { x: W * 0.05, y: H * 0.05, w: W * 0.9, h: H * 0.9, r: W * 0.95, b: H * 0.95 };
/** 字幕区：底部 170px 留给字幕，主体和文字不要进入（y ≥ CAPTION_TOP） */
export const CAPTION_TOP = H - 170;
/** 内容可用区：安全区内、字幕区以上 */
export const CONTENT = { x: SAFE.x, y: SAFE.y, w: SAFE.w, h: CAPTION_TOP - SAFE.y, r: SAFE.r, b: CAPTION_TOP };
