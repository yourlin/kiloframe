// 2D 镜头：一张纸、一个连续镜头。cam = {x, y, zoom, roll, sx, sy}，x/y 是画面中心对准的世界坐标。
// 世界单位 = 1080p 下缩放 1 时的像素；画面尺寸按 k = min(宽, 高) / 1080 自适应（横竖屏都能用）。
import { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";
import { lerp, vnoise } from "./math";

export type Cam = { x: number; y: number; zoom: number; roll?: number; sx?: number; sy?: number };
export type View = { W: number; H: number; k: number; portrait: boolean };

/** 可选：把一个镜头画进指定尺寸的窗口（画中画、竖屏预览）。一般不用 */
export const ViewContext = createContext<{ W: number; H: number } | null>(null);

/** 当前画面尺寸。k 是基准缩放（1080p 横屏、1080×1920 竖屏都是 1） */
export const useView = (): View => {
  const { width: vw, height: vh } = useVideoConfig();
  const o = useContext(ViewContext);
  const width = o ? o.W : vw, height = o ? o.H : vh;
  return { W: width, H: height, k: Math.min(width, height) / 1080, portrait: height > width };
};

/** 世界 → 屏幕 */
export const w2s = (v: View, c: Cam, x: number, y: number): [number, number] => {
  const z = c.zoom * v.k, dx = (x - c.x) * z, dy = (y - c.y) * z, r = c.roll || 0, cs = Math.cos(r), sn = Math.sin(r);
  return [v.W / 2 + (c.sx || 0) * v.k + dx * cs - dy * sn, v.H / 2 + (c.sy || 0) * v.k + dx * sn + dy * cs];
};
/** 屏幕 → 世界 */
export const s2w = (v: View, c: Cam, X: number, Y: number): [number, number] => {
  const z = c.zoom * v.k, dx = X - v.W / 2 - (c.sx || 0) * v.k, dy = Y - v.H / 2 - (c.sy || 0) * v.k;
  const r = -(c.roll || 0), cs = Math.cos(r), sn = Math.sin(r);
  return [c.x + (dx * cs - dy * sn) / z, c.y + (dx * sn + dy * cs) / z];
};
/** 画面在世界里的外接矩形 [x0, y0, x1, y1] */
export const viewRect = (v: View, c: Cam, pad = 40): [number, number, number, number] => {
  const pts = [[-pad, -pad], [v.W + pad, -pad], [v.W + pad, v.H + pad], [-pad, v.H + pad]].map(([a, b]) => s2w(v, c, a, b));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
/** SVG transform 字符串（World 组件用） */
export const camTransform = (v: View, c: Cam) =>
  `translate(${v.W / 2 + (c.sx || 0) * v.k} ${v.H / 2 + (c.sy || 0) * v.k}) rotate(${((c.roll || 0) * 180) / Math.PI}) scale(${c.zoom * v.k}) translate(${-c.x} ${-c.y})`;

/** 两个机位之间插值（缩放按对数插值，推拉速度均匀） */
export const mixCam = (a: Cam, b: Cam, f: number): Cam => ({
  x: lerp(a.x, b.x, f),
  y: lerp(a.y, b.y, f),
  zoom: Math.exp(lerp(Math.log(a.zoom), Math.log(b.zoom), f)),
  roll: lerp(a.roll || 0, b.roll || 0, f),
});

/** 抖动偏移（屏幕像素 @1080p）：amp 像素，freq 每秒 */
export const shake = (t: number, amp: number, freq = 22, seed = 3): { sx: number; sy: number } => ({
  sx: (vnoise(t * freq + seed) - 0.5) * 2 * amp,
  sy: (vnoise(t * freq + seed + 40) - 0.5) * 2 * amp,
});
/** 衰减抖动：t0 时刻开始，amp·e^(−decay·Δt)（冲破画框用 amp 12、decay 6） */
export const decayShake = (t: number, t0: number, amp = 12, decay = 6) => (t < t0 ? 0 : amp * Math.exp(-(t - t0) * decay));

/** 度 → 弧度（roll 用弧度） */
export const deg = (d: number) => (d * Math.PI) / 180;
