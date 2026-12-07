// 装饰艺术组件库 · 金属金、招牌金线、喷枪体块、任意形状的装饰艺术画法、金字。
import React, { useId } from "react";
import { useVideoConfig } from "remotion";
import { C, FONT_CJK, clamp, mix, rgba } from "./theme";
import { Pt, toD, polyPart, offsetPoly, bbox } from "./geom";

/** 每个组件实例一个唯一 id（给 SVG 渐变、裁切用） */
export function useUid(prefix = "d") {
  return prefix + useId().replace(/[^a-zA-Z0-9]/g, "");
}

export type GoldGradOpts = { sheen?: number; hot?: number; tint?: string | null };

/** 分带金属渐变的色标（暗–亮–高光–亮–暗）。sheen 0..1 是亮带位置，从 -0.2 动到 1.2 就是一道扫光 */
export function goldStops({ sheen = 0.38, hot = 1, tint = null }: GoldGradOpts = {}) {
  const G0 = tint ? mix(C.gold0, tint, 0.55) : C.gold0,
    G1 = tint ? mix(C.gold1, tint, 0.45) : C.gold1,
    G2 = tint ? mix(C.gold2, tint, 0.3) : C.gold2;
  const s = clamp(sheen, 0.08, 0.92);
  const st: [number, string][] = [
    [0, G0],
    [clamp(s - 0.3), G1],
    [clamp(s - 0.08), G2],
    [s, hot > 0.5 ? C.goldHi : G2],
    [clamp(s + 0.1), G1],
    [clamp(s + 0.32), G0],
    [1, G1],
  ];
  return st;
}

/** SVG 金渐变定义。box 给出时用画面坐标（userSpaceOnUse），不给时按元素外框 */
export const GoldGradient: React.FC<{ id: string; box?: [number, number, number, number] } & GoldGradOpts> = ({ id, box, ...o }) => {
  const stops = goldStops(o);
  const p = box
    ? { gradientUnits: "userSpaceOnUse" as const, x1: box[0], y1: box[1], x2: box[2], y2: box[3] }
    : { x1: 0, y1: 0, x2: 1, y2: 1 };
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <linearGradient id={id} {...p}>
      {stops.map(([o2, c], i) => (
        <stop key={i} offset={o2} stopColor={c} />
      ))}
    </linearGradient>
  );
};

/** 模糊滤镜（画面坐标，水平线也不会被裁掉）。std = 模糊半径 px */
export const BlurFilter: React.FC<{ id: string; std: number }> = ({ id, std }) => {
  const { width, height } = useVideoConfig();
  return (
    <filter id={id} filterUnits="userSpaceOnUse" x={-width * 0.2} y={-height * 0.2} width={width * 1.4} height={height * 1.4}>
      <feGaussianBlur stdDeviation={std} />
    </filter>
  );
};

export type GLineProps = {
  /** 点列（画面像素）或现成的 SVG path d */
  pts: Pt[] | string;
  /** 线宽 px（旧版默认 2.4，按 1080 高） */
  w?: number;
  /** 0→1 描出（只对点列有效） */
  part?: number;
  closed?: boolean;
  /** 0..1 暖金辉光 */
  glow?: number;
  /** 平行双线的间距 px（0 = 不要） */
  double?: number;
  /** 金面亮带位置 0..1，-0.2→1.2 动起来就是扫光 */
  sheen?: number;
  alpha?: number;
  /** 唯一的颜色：给任意 hex，填色、刻线和辉光都用它 */
  color?: string | null;
  /** 渐变范围 [x0,y0,x1,y1]，默认整个画面 */
  bb?: [number, number, number, number];
  cap?: "butt" | "round" | "square";
};

/** 招牌金线：暗色刻线底（宽 w+1.6）+ 金渐变线 + 发丝高光（w≥2 时），可加辉光和平行双线 */
export const GLine: React.FC<GLineProps> = ({
  pts, w = 2.4, part = 1, closed = false, glow = 0, double = 0, sheen = 0.38, alpha = 1, color = null, bb, cap = "butt",
}) => {
  const { width, height } = useVideoConfig();
  const id = useUid("gl");
  if (alpha <= 0) return null;
  if (typeof pts !== "string" && part <= 0) return null;
  let d: string;
  let base: Pt[] | null = null;
  if (typeof pts === "string") d = pts;
  else {
    const src = closed && part < 1 ? [...pts, pts[0]] : pts;
    base = part < 1 ? polyPart(src, part) : pts;
    d = toD(base, closed && part >= 1);
  }
  const box = bb ?? [0, 0, width, height];
  const common = { fill: "none", strokeLinecap: cap, strokeLinejoin: "miter" as const, strokeMiterlimit: 6 };
  const blur = 14 * glow + w * 2;
  return (
    <g opacity={alpha}>
      <defs>
        {!color && <GoldGradient id={id + "g"} box={box} sheen={sheen} />}
        {!color && double ? <GoldGradient id={id + "h"} box={box} sheen={sheen + 0.15} /> : null}
        {glow > 0 && <BlurFilter id={id + "f"} std={blur / 2} />}
      </defs>
      {glow > 0 && (
        // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
        <path d={d} {...common} stroke={color ?? "#ffcd6e"} strokeOpacity={Math.min(1, 0.95 * glow)} strokeWidth={w * 2.2} filter={`url(#${id}f)`} />
      )}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <path d={d} {...common} stroke={color ? mix(color, "#000000", 0.55) : C.gold0} strokeOpacity={0.85} strokeWidth={w + 1.6} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <path d={d} {...common} stroke={color ?? `url(#${id}g)`} strokeWidth={w} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      {w >= 2 && <path d={d} {...common} stroke={color ? mix(color, "#ffffff", 0.55) : "rgba(255,246,214,.55)"} strokeWidth={Math.max(0.6, w * 0.28)} />}
      {double && base
        ? [-double, double].map((k) => (
            // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
            <path key={k} d={toD(offsetPoly(base as Pt[], k, closed && part >= 1), closed && part >= 1)} {...common} stroke={color ?? `url(#${id}h)`} strokeWidth={w * 0.6} />
          ))
        : null}
    </g>
  );
};

/** 几条平行金线（柱子、横带）：中间那条粗 1.4 倍 */
export const Rules: React.FC<{ x0: number; y0: number; x1: number; y1: number; n?: number; gap?: number; w?: number } & Omit<GLineProps, "pts" | "w">> = ({
  x0, y0, x1, y1, n = 3, gap = 6, w = 1.6, ...o
}) => {
  const dx = x1 - x0,
    dy = y1 - y0,
    L = Math.hypot(dx, dy) || 1,
    nx = -dy / L,
    ny = dx / L;
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const k = (i - (n - 1) / 2) * gap;
        // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
        return <GLine key={i} pts={[[x0 + nx * k, y0 + ny * k], [x1 + nx * k, y1 + ny * k]]} w={i === (n - 1) / 2 ? w * 1.4 : w} {...o} />;
      })}
    </g>
  );
};

export type AirbrushProps = {
  pts: Pt[] | string;
  /** 基色；亮 = 混白 0.38，暗 = 混黑 0.62 */
  base?: string;
  dark?: string;
  light?: string;
  /** 光来的方向（弧度，0 = 从右，-π/2 = 从上；默认 -2.3 = 左上） */
  dir?: number;
  /** 亮侧金边宽 px（0 = 没有） */
  rim?: number;
  rimColor?: string;
  /** 外框（d 字符串时必须给，点列时自动算） */
  box?: [number, number, number, number];
  /** 径向渐变 [cx, cy, r]（球面、灯罩） */
  radial?: [number, number, number];
  alpha?: number;
  spread?: number;
};

/** 喷枪体块（卡桑德尔）：硬边形状，内部沿光向柔和渐变，亮侧一道细金边 */
export const Airbrush: React.FC<AirbrushProps> = ({ pts, base = C.burg, dark, light, dir = -2.3, rim = 0, rimColor, box, radial, alpha = 1, spread = 1 }) => {
  const id = useUid("ab");
  const d = typeof pts === "string" ? pts : toD(pts, true);
  const [x0, y0, x1, y1] = box ?? (typeof pts === "string" ? [0, 0, 100, 100] : bbox(pts));
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    R = Math.max(x1 - x0, y1 - y0) * 0.5 * spread;
  const D = dark ?? mix(base, "#000000", 0.62),
    L = light ?? mix(base, "#ffffff", 0.38);
  const ux = Math.cos(dir),
    uy = Math.sin(dir);
  return (
    <g opacity={alpha}>
      <defs>
        {radial ? (
          <radialGradient id={id + "g"} gradientUnits="userSpaceOnUse" cx={radial[0]} cy={radial[1]} r={radial[2]}>
            <stop offset={0} stopColor={L} />
            <stop offset={0.45} stopColor={base} />
            <stop offset={1} stopColor={D} />
          </radialGradient>
        ) : (
          <linearGradient id={id + "g"} gradientUnits="userSpaceOnUse" x1={cx + ux * R} y1={cy + uy * R} x2={cx - ux * R} y2={cy - uy * R}>
            <stop offset={0} stopColor={L} />
            <stop offset={0.42} stopColor={base} />
            <stop offset={1} stopColor={D} />
          </linearGradient>
        )}
        {rim > 0 && (
          <clipPath id={id + "c"}>
            <path d={d} />
          </clipPath>
        )}
      </defs>
      <path d={d} fill={`url(#${id}g)`} />
      {rim > 0 && (
        <g clipPath={`url(#${id}c)`}>
          <path d={d} fill="none" stroke={rimColor ?? C.gold2} strokeOpacity={0.9} strokeWidth={rim * 2} transform={`translate(${-ux * rim * 1.6} ${-uy * rim * 1.6})`} />
        </g>
      )}
    </g>
  );
};

export type GoldTextProps = {
  text: string;
  x: number;
  y: number;
  /** 字号 px */
  size?: number;
  weight?: number;
  align?: "start" | "middle" | "end";
  /** 字距 px */
  track?: number;
  sheen?: number;
  /** 垂直拉高（数字常用 1.25～1.45） */
  sy?: number;
  sx?: number;
  shadow?: boolean;
  /** 不用金，改成这个颜色 */
  fill?: string;
  alpha?: number;
  /** 基线位置：alphabetic（默认）或 middle */
  baseline?: "alphabetic" | "middle";
  font?: string;
};

/** 金字（Noto Sans CJK SC）：金属渐变填色 + 刻印阴影，sheen 动起来就是扫光。中文标题、标签都用它 */
export const GoldText: React.FC<GoldTextProps> = ({
  text, x, y, size = 72, weight = 300, align = "middle", track = 0, sheen = 0.4, sy = 1, sx = 1, shadow = true, fill, alpha = 1, baseline = "alphabetic", font = FONT_CJK,
}) => {
  const id = useUid("gt");
  if (alpha <= 0) return null;
  const st = {
    fontFamily: font,
    fontWeight: weight,
    fontSize: size,
    letterSpacing: track,
    textAnchor: align,
    dominantBaseline: baseline === "middle" ? ("central" as const) : ("alphabetic" as const),
  };
  return (
    <g opacity={alpha} transform={`translate(${x} ${y}) scale(${sx} ${sy})`}>
      {!fill && (
        <defs>
          <linearGradient id={id} x1={0} y1={0} x2={1} y2={0.35}>
            {goldStops({ sheen }).map(([o, c], i) => (
              <stop key={i} offset={o} stopColor={c} />
            ))}
          </linearGradient>
        </defs>
      )}
      {shadow && (
        <text x={size * 0.03} y={size * 0.045} fill={rgba("#000000", 0.65)} style={st}>
          {text}
        </text>
      )}
      <text x={0} y={0} fill={fill ?? `url(#${id})`} style={st}>
        {text}
      </text>
    </g>
  );
};
