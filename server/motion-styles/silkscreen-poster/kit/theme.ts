// 丝印旅行海报 · 颜色、调色板、字体和确定性随机数
export const FONT = '"Noto Sans CJK SC", sans-serif';
/** 展示字（名称、数值）的横向压缩：Noto Sans CJK Black 压成窄体，模仿 condensed display */
export const CONDENSE = 0.8;

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 带种子的伪随机数发生器（0..1），同一种子每帧结果相同 */
export function mulberry(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

export function hex2rgb(h: string): [number, number, number] {
  let s = h.replace("#", "");
  if (s.length === 3) s = s.split("").map((c) => c + c).join("");
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgb2hex = (c: number[]) => "#" + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("");
export const mix = (a: string, b: string, t: number) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A.map((v, i) => lerp(v, B[i], t))); };
export const shade = (c: string, k: number) => mix(c, k > 0 ? "#ffffff" : "#000000", Math.abs(k));

/** 一张海报的墨：最多 6 块，按角色分配 */
export type Palette = {
  sky1: string; // 浅天空
  sky2: string; // 深天空 / 色带
  far: string;  // 远景
  mid: string;  // 中景
  near: string; // 近景（最深，也是信息带）
  sun: string;  // 唯一的亮色点缀：太阳、路线、关键数字
  glow?: string; // 可选：山体受光面
};
export type InkKey = keyof Palette;

export const PAPER = "#F2E8D2";
export const PALETTES: Record<string, Palette> = {
  dawn: { sky1: "#F6CD98", sky2: "#EE9A73", far: "#9A7FA8", mid: "#3E7079", near: "#1E3B3F", sun: "#FBE6B4" },
  noon: { sky1: "#E4EEDC", sky2: "#86BCD0", far: "#C2AE92", mid: "#4C8753", near: "#1D4331", sun: "#F2C14A", glow: "#F0DFA6" },
  golden: { sky1: "#F7D787", sky2: "#E9A94F", far: "#A57C68", mid: "#5E7A45", near: "#2B3A28", sun: "#FFF1C4", glow: "#F4C065" },
  dusk: { sky1: "#F4B461", sky2: "#D8613F", far: "#7C3E5F", mid: "#43325A", near: "#1B1B2F", sun: "#FBE3A6", glow: "#E8683F" },
  night: { sky1: "#3D4B72", sky2: "#27304F", far: "#4E5C82", mid: "#232B45", near: "#12152A", sun: "#EDE6C8" },
  harbour: { sky1: "#E8F0F2", sky2: "#7FB3C8", far: "#D9C7A3", mid: "#2F6E8E", near: "#173247", sun: "#E8553D" },
  winter: { sky1: "#EEF1F4", sky2: "#B8C9D9", far: "#8B9BB0", mid: "#4A5D78", near: "#1F2A3C", sun: "#F2B134" },
  banner: { sky1: "#F7C66B", sky2: "#E4683F", far: "#2F6F73", mid: "#2F6F73", near: "#1C2A33", sun: "#FBE3A6", glow: "#F7C66B" },
};
/** 取一块墨：glow 缺省用 sky2 */
export const inkOf = (pal: Palette, k: InkKey) => pal[k] || (k === "glow" ? pal.sky2 : pal.far);

/** 木工作台、墙面 */
export const TABLE = { base: "#6B4E36", tones: ["#6E5039", "#664A34", "#73553C", "#6A4C35", "#5F4430"] };
export const WALL = { board: "#5E4432", groove: "#3F2C21", rail: "#8A6547" };

// WCAG 对比度：文字墨按底色挑，不按固定色
const lum = (h: string) => {
  const c = hex2rgb(h).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** 在候选墨里挑第一块和所有底色对比度 ≥ need 的；都不够就挑对比度最高的 */
export function pickInk(bgs: string | string[], cands: (string | undefined)[], need = 3): string {
  const B = ([] as string[]).concat(bgs);
  const C = cands.filter(Boolean) as string[];
  for (const c of C) if (B.every((b) => contrast(c, b) >= need)) return c;
  return C.slice().sort((a, b) => Math.min(...B.map((x) => contrast(b, x))) - Math.min(...B.map((x) => contrast(a, x))))[0];
}
