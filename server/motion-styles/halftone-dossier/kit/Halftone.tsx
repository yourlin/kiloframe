// 半调网点：明暗只用网点大小表现。一层 = 一条 SVG path（旋转网格上的圆点），第二层正片叠底叠印。
import React, { useId } from "react";
import { clamp, useBox } from "./motion";
import { roleAttrs } from "./fonts";

/** 密度场：(x, y) → 0..1，决定那里的点有多大 */
export type Density = (x: number, y: number) => number;
/** 径向：中心最密，R 处消失（光圈、迸发、角落里的一团） */
export const radial = (cx: number, cy: number, R: number, pw = 1.2): Density => (x, y) => Math.pow(clamp(1 - Math.hypot(x - cx, y - cy) / R), pw);
/** 边缘：中心空、向四边挤（紧张、压迫）。cx, cy 画面中心，R ≈ 半对角线 × 0.8 */
export const edge = (cx: number, cy: number, R: number, pw = 1.6): Density => (x, y) => Math.pow(clamp(Math.hypot(x - cx, y - cy) / R - 0.35), pw) * 1.3;
/** 线性：y0 处 lo，y1 处 hi（"从上方打光"的填充） */
export const rampY = (y0: number, y1: number, lo = 0.25, hi = 1): Density => (_x, y) => lo + (hi - lo) * clamp((y - y0) / (y1 - y0));
export const rampX = (x0: number, x1: number, lo = 0.25, hi = 1): Density => (x) => lo + (hi - lo) * clamp((x - x0) / (x1 - x0));
/** 均匀 */
export const flat = (v: number): Density => () => v;
/** 整体乘一个系数（让网点随时间膨胀/收缩：密度 = 情绪） */
export const scaleD = (f: Density, k: number): Density => (x, y) => f(x, y) * k;
/** 几个场取最大 */
export const maxD = (...fs: Density[]): Density => (x, y) => Math.max(...fs.map((g) => g(x, y)));

export type HalftoneProps = {
  color: string;
  f: Density;
  /** 网点间距 px（1080p 20～26；小于 14 会摩尔纹）。默认 22 × u */
  step?: number;
  /** 网屏角度（度）：每层不同，15/20/25/30/45/60/70 */
  angle?: number;
  /** 满密度时 r = step × maxK；0.6～0.72，约 0.7 时连成实地 */
  maxK?: number;
  /** 正片叠底（第二层起都开） */
  multiply?: boolean;
  x0?: number;
  y0?: number;
  w?: number;
  h?: number;
  opacity?: number;
  /** 裁到 x0,y0,w,h 的矩形里（桌面、色块里的网点） */
  clip?: boolean;
};

export function halftonePath(x0: number, y0: number, w: number, h: number, step: number, angle: number, f: Density, maxK: number): string {
  const a = (angle * Math.PI) / 180;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const n = Math.ceil(Math.hypot(w, h) / step / 2) + 2;
  let d = "";
  for (let i = -n; i <= n; i++)
    for (let j = -n; j <= n; j++) {
      const uu = i * step;
      const vv = j * step;
      const x = x0 + w / 2 + uu * ca - vv * sa;
      const y = y0 + h / 2 + uu * sa + vv * ca;
      if (x < x0 - step || x > x0 + w + step || y < y0 - step || y > y0 + h + step) continue;
      const s = clamp(f(x, y));
      if (s < 0.05) continue;
      const r = s * step * maxK;
      d += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0`;
    }
  return d;
}

/** 一层网点（SVG 元素，放在 Page 里） */
export const Halftone: React.FC<HalftoneProps> = ({ color, f, step, angle = 15, maxK = 0.62, multiply, x0 = 0, y0 = 0, w, h, opacity, clip }) => {
  const { W, H, u } = useBox();
  const id = "ht" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const ww = w ?? W;
  const hh = h ?? H;
  const d = halftonePath(x0, y0, ww, hh, step ?? 22 * u, angle, f, maxK);
  const path = <path d={d} fill={color} opacity={opacity} style={multiply && !clip ? { mixBlendMode: "multiply" } : undefined} />;
  if (!clip) return path;
  return (
    <g style={multiply ? { mixBlendMode: "multiply" } : undefined}>
      <defs>
        <clipPath id={id}>
          <rect x={x0} y={y0} width={ww} height={hh} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>{path}</g>
    </g>
  );
};

/** 网点填充的字（巨型编号、强调数字）：平涂底色 + 裁进字形的更深网点，可以出血到画面外 */
export const HalftoneNumeral: React.FC<{
  text: string;
  x: number;
  /** 基线 y */
  y: number;
  size: number;
  fill: string;
  dotColor: string;
  anchor?: "start" | "middle" | "end";
  /** 字内网点密度：默认从字顶 0.25 到字底 1 */
  f?: Density;
  step?: number;
  angle?: number;
  opacity?: number;
}> = ({ text, x, y, size, fill, dotColor, anchor = "end", f, step, angle = 25, opacity = 1 }) => {
  const { W, H, u } = useBox();
  const id = "hn" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const top = y - size * 0.75;
  const attrs = roleAttrs("display", size, fill);
  return (
    <g opacity={opacity}>
      <defs>
        <clipPath id={id}>
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <text x={x} y={y} textAnchor={anchor} {...attrs}>{text}</text>
        </clipPath>
      </defs>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <text x={x} y={y} textAnchor={anchor} {...attrs}>{text}</text>
      <g clipPath={`url(#${id})`}>
        <path d={halftonePath(0, 0, W, H, step ?? 20 * u, angle, f ?? ((xx, yy) => 0.25 + 0.75 * clamp((yy - top) / (size * 0.85))), 0.7)} fill={dotColor} />
      </g>
    </g>
  );
};
