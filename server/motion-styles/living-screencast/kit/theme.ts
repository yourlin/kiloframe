// 配色、字体、尺寸常量。亮、暗两套界面配色照旧版的 CSS 变量，一字不改。
export type Palette = {
  dark: boolean;
  ivory: string; oat: string; side: string; line: string; line2: string; panel: string; field: string;
  ink: string; ink2: string; mute: string; faint: string; clay: string; clay2: string; clayT: string;
  add: string; addI: string; del: string; delI: string; plan: string; planB: string; planI: string;
  shadow: string; w0: string; w1: string; w2: string; w3: string; menubar: string;
  kk: string; ks: string; kf: string; sel: string;
  /** 被测应用（预览里的小应用）的底色和字色 */
  appBg: string; appInk: string; appSoft: string;
};

export const LIGHT: Palette = {
  dark: false,
  ivory: "#FAF9F5", oat: "#F0EEE6", side: "#F4F2EC", line: "#E6E3D9", line2: "#D9D5C8", panel: "#FFFFFF", field: "#FFFFFF",
  ink: "#1F1E1C", ink2: "#3D3B37", mute: "#85827A", faint: "#B8B3A6", clay: "#D97757", clay2: "#BD5D3A", clayT: "#F6E3DA",
  add: "#E7F3E8", addI: "#2F7D3F", del: "#FBE9E7", delI: "#B4432F", plan: "#EEF0FA", planB: "#C9CDEA", planI: "#3F4AA0",
  shadow: "rgba(60,40,20,.14)", w0: "#E9E1D1", w1: "#F3D9C6", w2: "#E7C6AE", w3: "#EFE6D2", menubar: "rgba(250,249,245,.6)",
  kk: "#9A4E8E", ks: "#3F7A4A", kf: "#355F9E", sel: "#E8E4DA",
  appBg: "#FFF8F0", appInk: "#2B2320", appSoft: "#F4E7D8",
};

export const DARK: Palette = {
  dark: true,
  ivory: "#1E1D1B", oat: "#2C2A27", side: "#232220", line: "#353330", line2: "#45423D", panel: "#1A1917", field: "#262523",
  ink: "#EEEAE2", ink2: "#D3CEC4", mute: "#8F8B82", faint: "#5E5A53", clay: "#E08565", clay2: "#EE9A7B", clayT: "#43291F",
  add: "#1C3022", addI: "#80C98F", del: "#3A211C", delI: "#EC907C", plan: "#262A45", planB: "#3C4270", planI: "#A9B1F0",
  shadow: "rgba(0,0,0,.5)", w0: "#171614", w1: "#3A2A24", w2: "#2A2230", w3: "#2E2922", menubar: "rgba(30,29,27,.6)",
  kk: "#D39AD0", ks: "#9BCB8E", kf: "#8EB6EE", sel: "#34322E",
  appBg: "#1E1A18", appInk: "#F4EDE4", appSoft: "#352E2A",
};

/** 像素角色和像素道具的颜色（不随主题变） */
export const PIX = {
  body: "#D97757", shade: "#B85F40", eye: "#2A2622",
  pencil: "#F2C14E", eraser: "#E8A898", heart: "#E0543A", check: "#2F9E4F", sweat: "#7FB6E8", dust: "#CFC7B6",
  spark: "#F2C14E", white: "#FFFFFF",
};

/** 章节像素转场的三种块色、转场上的字色 */
export const WIPE = { blocks: ["#D97757", "#CF6E4E", "#E08A6B"], label: "#FFF8F0", runner: "#FFF8F0", runnerShade: "#F3DCCD" };

/** 字体：界面字用 Noto Sans CJK SC（代替旧版的 Inter）；标题、大数字用衬线后备；代码用等宽后备 */
export const FONT = {
  ui: '"Noto Sans CJK SC", "Noto Sans SC", sans-serif',
  serif: '"Noto Serif CJK SC", "Noto Serif SC", "Source Han Serif SC", Georgia, "Times New Roman", serif',
  mono: '"Noto Sans Mono CJK SC", "DejaVu Sans Mono", "Liberation Mono", monospace',
};

/** 世界坐标的参考尺寸：横屏 1920×1080、竖屏 1080×1920（1 单位 = 1080p 下 1 像素） */
export const REF = 1080;

export type Pt = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };

/** 元素上沿上的一点（像素角色只站在这里）：fx 0 左端、1 右端；dy 向下为正 */
export const topOf = (b: Box, fx = 0.5, dy = 0): Pt => ({ x: b.x + b.w * fx, y: b.y + dy });
/** 元素里的一点：fx、fy 0～1 */
export const pointIn = (b: Box, fx = 0.5, fy = 0.5): Pt => ({ x: b.x + b.w * fx, y: b.y + b.h * fy });
/** 盒子内缩 */
export const inset = (b: Box, l: number, t = l, r = l, btm = t): Box => ({ x: b.x + l, y: b.y + t, w: b.w - l - r, h: b.h - t - btm });
