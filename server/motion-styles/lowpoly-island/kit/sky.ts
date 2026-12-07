// 天色：时间靠光来讲。一个天色 = 天顶、地平线雾、深海、浅海、太阳色和强度、半球天光/地光、太阳高度角和方位角、夜值。
// 预设来自旧版的天色关键帧；镜头里用 skyKeys() 在预设之间插值（日光延时）。
import { EASE, EaseFn, lerp } from "./motion";

export type RGB = [number, number, number];
export type SkyState = {
  zen: RGB; // 天顶
  hor: RGB; // 地平线 / 远处雾
  deep: RGB; // 深海
  shal: RGB; // 浅水（岛边）
  sun: RGB; // 太阳（夜里是月亮）颜色
  sunI: number; // 太阳强度
  hs: RGB; // 半球光：天空色
  hg: RGB; // 半球光：地面色
  hI: number; // 半球光强度
  el: number; // 太阳高度角（度）
  az: number; // 太阳方位角（度，世界方向；和相机方位同一套角度）
  night: number; // 夜值 0~1：星星、海面压暗、窗户更亮、暗角加重、辉光加强
};

const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
type Row = [string, string, string, string, string, number, string, string, number, number, number, number];
const mk = (r: Row): SkyState => ({
  zen: hex(r[0]), hor: hex(r[1]), deep: hex(r[2]), shal: hex(r[3]), sun: hex(r[4]), sunI: r[5],
  hs: hex(r[6]), hg: hex(r[7]), hI: r[8], el: r[9], az: r[10], night: r[11],
});

/** 天色预设（旧版关键帧原值）。az 是世界方位，用的时候按相机方位调成侧光，见 sunSide() */
export const SKY = {
  dawn: mk(["#9fb6cf", "#f3d2c4", "#4f8ea3", "#8fc9c4", "#ffd9bf", 1.3, "#dfe6f2", "#b89a8a", 1.05, 12, 200, 0]),
  morning: mk(["#a9c4dc", "#f6dccd", "#4f93a8", "#93d0c8", "#ffe2c8", 1.7, "#e3ecf6", "#bfa590", 1.1, 22, 190, 0]),
  noon: mk(["#8fcbe6", "#e9f3f0", "#3aa3b8", "#86e0d2", "#fff4e2", 2.5, "#eef6fb", "#c2b59a", 1.15, 48, 150, 0]),
  day: mk(["#88c8e8", "#eaf5f2", "#38a5bc", "#86e2d4", "#fff6e8", 2.7, "#eef6fb", "#c6b89c", 1.15, 52, 175, 0]),
  afternoon: mk(["#8cc4e4", "#f0f2e6", "#3aa0ba", "#8aded0", "#fff0d8", 2.6, "#eff3f4", "#c6b89c", 1.12, 40, 95, 0]),
  golden: mk(["#9ab8d8", "#ffd9b0", "#4f8fb0", "#9ed6c8", "#ffc98e", 2.2, "#f3e2d4", "#c89a80", 1.0, 22, 120, 0]),
  dusk: mk(["#6f6fa8", "#ffa888", "#5a6a9e", "#b08aa6", "#ff9a68", 1.5, "#d8b8c8", "#a07a80", 0.8, 8, 105, 0.15]),
  twilight: mk(["#2a2e5e", "#8a6a9c", "#2e3160", "#474a80", "#ff8a70", 0.35, "#7a80b8", "#5a5070", 0.55, 1, 100, 0.6]),
  night: mk(["#12163a", "#4a4478", "#23264a", "#363a66", "#a9b0e8", 0.9, "#5c5ea8", "#2a2640", 0.55, 30, 300, 1]),
};
export type SkyName = keyof typeof SKY;

const mixRGB = (a: RGB, b: RGB, u: number): RGB => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
/** 两个天色插值（颜色在 sRGB 上线性插值，角度和强度线性插值） */
export const mixSky = (a: SkyState, b: SkyState, u: number): SkyState => ({
  zen: mixRGB(a.zen, b.zen, u), hor: mixRGB(a.hor, b.hor, u), deep: mixRGB(a.deep, b.deep, u), shal: mixRGB(a.shal, b.shal, u),
  sun: mixRGB(a.sun, b.sun, u), sunI: lerp(a.sunI, b.sunI, u), hs: mixRGB(a.hs, b.hs, u), hg: mixRGB(a.hg, b.hg, u),
  hI: lerp(a.hI, b.hI, u), el: lerp(a.el, b.el, u), az: lerp(a.az, b.az, u), night: lerp(a.night, b.night, u),
});

/** 取一个天色：预设名或者 SkyState；第二个参数覆盖个别字段（比如 {az: 120}） */
export const sky = (s: SkyName | SkyState, over: Partial<SkyState> = {}): SkyState => ({
  ...(typeof s === "string" ? SKY[s] : s),
  ...over,
});

/**
 * 日光延时：t 秒时的天色。ks = [[秒, 预设名或 SkyState], …]，段间默认平滑阶跃。
 * 例：skyKeys(T.t, [[0, "day"], [2.5, "golden"], [4, "dusk"], [6, "night"]])
 */
export const skyKeys = (t: number, ks: [number, SkyName | SkyState][], ease: EaseFn = EASE.smooth): SkyState => {
  const S = ks.map(([k, s]) => [k, sky(s)] as [number, SkyState]);
  if (t <= S[0][0]) return S[0][1];
  for (let i = 0; i < S.length - 1; i++) {
    const [a, sa] = S[i];
    const [b, sb] = S[i + 1];
    if (t <= b) return mixSky(sa, sb, ease((t - a) / Math.max(1e-6, b - a)));
  }
  return S[S.length - 1][1];
};

/** 让太阳在相机侧面（关键镜头要侧光：太阳在目标背后时，三角面片的海面会一片反光）。side = 相机方位 + side 度 */
export const sunSide = (s: SkyState, camAz: number, side = 115): SkyState => ({ ...s, az: camAz + side });

/** 夜值决定的后期参数：饱和、柔对比、暗角、辉光增益 */
export const gradeOf = (s: SkyState) => ({
  sat: lerp(1.04, 1.1, s.night),
  contrast: lerp(0.06, 0.12, s.night),
  vignette: lerp(0.16, 0.32, s.night),
  glow: lerp(0.22, 0.5, s.night) / 0.22,
});

/** 字幕图标顶面的颜色：黎明粉、白天草绿、黄昏橙、夜里窗灯黄 */
export const iconTopOf = (s: SkyState) =>
  s.night > 0.5 ? "#ffc676" : s.night > 0.05 ? "#ffa860" : s.el < 15 ? "#f5c2b0" : "#93c96c";
