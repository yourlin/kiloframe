// “家”画风的基础件：粗墨描边 + 平涂 + 一道硬边阴影。所有角色、舞台、HUD 共用。
import React, { useId } from "react";
import { FONT, LW, P, SH } from "./theme";
import { useScale } from "./Shot";

type Pt = [number, number];
const f = (n: number) => +n.toFixed(2);

// ───────── 路径（SVG d 字符串）─────────
export const circ = (x: number, y: number, r: number) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
export const ell = (x: number, y: number, rx: number, ry: number, rot = 0) => {
  rx = Math.abs(rx); ry = Math.abs(ry);
  const c = Math.cos(rot), s = Math.sin(rot), d = (rot * 180) / Math.PI;
  const x0 = x - c * rx, y0 = y - s * rx;
  return `M${f(x0)} ${f(y0)}a${f(rx)} ${f(ry)} ${f(d)} 1 0 ${f(2 * c * rx)} ${f(2 * s * rx)}a${f(rx)} ${f(ry)} ${f(d)} 1 0 ${f(-2 * c * rx)} ${f(-2 * s * rx)}Z`;
};
export const rrect = (x: number, y: number, w: number, h: number, r: number) => {
  if (w < 0) { x += w; w = -w; }
  r = Math.min(r, w / 2, h / 2);
  return `M${f(x + r)} ${f(y)}H${f(x + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)}V${f(y + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)}H${f(x + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)}V${f(y + r)}A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)}Z`;
};
export const poly = (pts: Pt[], closed = true) => "M" + pts.map((p) => `${f(p[0])} ${f(p[1])}`).join("L") + (closed ? "Z" : "");
/** 平滑曲线（Catmull-Rom → 贝塞尔） */
export const smooth = (pts: Pt[], closed = true) => {
  const n = pts.length;
  const p = (i: number) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  let d = `M${f(p(0)[0])} ${f(p(0)[1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = p(i - 1), b = p(i), c = p(i + 1), e = p(i + 2);
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
  }
  return closed ? d + "Z" : d;
};
/** 星形爆炸（命令词背后、冲击）：n 个尖，内外半径比 inner */
export const burst = (x: number, y: number, rx: number, ry: number, n = 14, inner = 0.75, rot = 0) => {
  const pts: Pt[] = [];
  for (let i = 0; i < n * 2; i++) { const a = rot + (i / (n * 2)) * Math.PI * 2, r = i % 2 ? inner : 1.04; pts.push([x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r]); }
  return poly(pts);
};

// ───────── 肢体 ─────────
/** 两段肢体：肩点、两段长度、角度（0 = 向下，正 = 向右前）。返回 [肩, 肘, 手, 末端角] */
export const limb = (x: number, y: number, l1: number, l2: number, a1: number, a2: number): [Pt, Pt, Pt, number] => {
  const ex = x + Math.sin(a1) * l1, ey = y + Math.cos(a1) * l1, a = a1 + a2;
  return [[x, y], [ex, ey], [ex + Math.sin(a) * l2, ey + Math.cos(a) * l2], a];
};
/** 两骨 IK：够不着就等比拉长（卡通橡皮臂）。bend = ±1 肘部方向 */
export const ik = (x: number, y: number, l1: number, l2: number, tx: number, ty: number, bend = 1): [Pt, Pt, Pt, number] => {
  const dx = tx - x, dy = ty - y, d = Math.max(1e-3, Math.hypot(dx, dy));
  const k = Math.max(1, (d / (l1 + l2)) * 1.001); l1 *= k; l2 *= k;
  const a0 = Math.atan2(dx, dy);
  const c = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const a1 = a0 + Math.acos(c) * bend, ex = x + Math.sin(a1) * l1, ey = y + Math.cos(a1) * l1;
  return [[x, y], [ex, ey], [tx, ty], Math.atan2(tx - ex, ty - ey)];
};

const cleanId = (s: string) => "m" + s.replace(/[^a-zA-Z0-9_-]/g, "");

// ───────── 零件：阴影色打底 → 裁剪内把形状向左上挪 sh 再填亮色 → 描边 ─────────
export type PartProps = {
  d: string; fill: string; shade?: string | null;
  /** 硬阴影错位（屏幕像素），默认 9 */
  sh?: number; shx?: number; shy?: number;
  /** 描边线宽（屏幕像素），默认 7；stroke=false 不描边 */
  lw?: number; stroke?: string | false; rule?: "nonzero" | "evenodd";
  /** 裁剪在形状内部的高光、花纹 */
  children?: React.ReactNode; opacity?: number;
};
export const Part: React.FC<PartProps> = ({ d, fill, shade = null, sh = SH, shx, shy, lw = LW, stroke = P.ink, rule = "nonzero", children, opacity }) => {
  const s = useScale();
  const id = cleanId(useId());
  const needClip = !!shade || !!children;
  return (
    <g opacity={opacity}>
      {needClip && <clipPath id={id}><path d={d} clipRule={rule} /></clipPath>}
      <path d={d} fill={shade || fill} fillRule={rule} />
      {shade && (
        <g clipPath={`url(#${id})`}>
          <path d={d} fill={fill} fillRule={rule} transform={`translate(${-(shx ?? sh) / s} ${-(shy ?? sh) / s})`} />
        </g>
      )}
      {children && <g clipPath={`url(#${id})`}>{children}</g>}
      {stroke !== false && <path d={d} fill="none" stroke={stroke} strokeWidth={lw / s} strokeLinejoin="round" strokeLinecap="round" />}
    </g>
  );
};

/** 描边管子（手臂、腿）：先粗墨线再细填色线 */
export const Tube: React.FC<{ pts: Pt[]; w: number; fill: string; lw?: number; stroke?: string; cap?: "round" | "butt" }> = ({ pts, w, fill, lw = LW, stroke = P.ink, cap = "round" }) => {
  const s = useScale();
  const d = poly(pts, false);
  return (
    <g fill="none" strokeLinecap={cap} strokeLinejoin="round">
      <path d={d} stroke={stroke} strokeWidth={w + (2 * lw) / s} />
      <path d={d} stroke={fill} strokeWidth={w} />
    </g>
  );
};
/** 墨线（px 为屏幕像素线宽） */
export const Line: React.FC<{ pts: Pt[]; px?: number; col?: string; cap?: "round" | "butt"; dash?: string; opacity?: number }> = ({ pts, px = LW, col = P.ink, cap = "round", dash, opacity }) => {
  const s = useScale();
  return <path d={poly(pts, false)} fill="none" stroke={col} strokeWidth={px / s} strokeLinecap={cap} strokeLinejoin="round" strokeDasharray={dash} opacity={opacity} />;
};
export const Dot: React.FC<{ x: number; y: number; r: number; col: string; opacity?: number }> = ({ x, y, r, col, opacity }) => <circle cx={x} cy={y} r={r} fill={col} opacity={opacity} />;

// ───────── 描边粗体字（UI、命令词）─────────
export type OutlinedProps = {
  text: string; x?: number; y?: number; size?: number; weight?: number;
  fill?: string; stroke?: string; lw?: number;
  /** 投影色和偏移（命令词：品红 [8,14]；角标：墨色） */
  shadow?: string; sd?: [number, number];
  anchor?: "start" | "middle" | "end"; base?: "alphabetic" | "middle" | "hanging";
  ls?: number; glow?: string; opacity?: number;
};
export const Outlined: React.FC<OutlinedProps> = ({ text, x = 0, y = 0, size = 80, weight = FONT.display, fill = P.white, stroke = P.ink, lw = 10, shadow, sd = [0, 8], anchor = "middle", base = "alphabetic", ls, glow, opacity }) => {
  const common = { fontFamily: FONT.family, fontWeight: weight, fontSize: size, textAnchor: anchor, dominantBaseline: base, letterSpacing: ls, strokeLinejoin: "round" as const, paintOrder: "stroke" as const };
  return (
    <g opacity={opacity}>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      {shadow && <text x={x + sd[0]} y={y + sd[1]} {...common} fill={shadow} stroke={shadow} strokeWidth={lw}>{text}</text>}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      {glow && <text x={x} y={y} {...common} fill={glow} stroke={glow} strokeWidth={lw + 18} opacity={0.45} style={{ filter: "blur(10px)" }}>{text}</text>}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <text x={x} y={y} {...common} fill={fill} stroke={lw ? stroke : "none"} strokeWidth={lw}>{text}</text>
    </g>
  );
};
