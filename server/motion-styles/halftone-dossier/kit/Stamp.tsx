// 印章：双层圆角框 + 粗字，经过 hd-stamp 滤镜（边缘粗糙、墨色斑驳）。0.09 秒从 2.6 倍砸到 1 倍，再 5% 衰减回弹。
// 同一帧要配 Page 的 shakes（14～26 px）和 Flash（大结论 0.5）。
import React from "react";
import { C } from "./theme";
import { E, lerp, seg, useBox, useT } from "./motion";
import { roleAttrs, textWidth } from "./fonts";

export type StampProps = {
  text: string;
  x: number;
  y: number;
  /** 砸下的秒数（落定那一帧） */
  at: number;
  /** 倾斜（度），−10～+12 */
  rot?: number;
  /** 字号 px（120～210 × u） */
  size?: number;
  color?: string;
  border?: number;
  padX?: number;
  padY?: number;
};

export const Stamp: React.FC<StampProps> = ({ text, x, y, at, rot = -8, size, color = C.red, border, padX, padY }) => {
  const t = useT();
  const { u } = useBox();
  const sz = size ?? 180 * u;
  const bd = border ?? (sz >= 180 * u ? 14 : 12) * (sz / (200 * u)) * u;
  const px = padX ?? sz * 0.25;
  const py = padY ?? sz * 0.13;
  if (t < at - 0.09) return null;
  const p = seg(t, at - 0.09, at);
  const after = Math.max(0, t - at);
  const bounce = 1 + 0.05 * Math.sin(after * 30) * Math.exp(-after * 9);
  const s = lerp(2.6, 1, E.in(p)) * bounce;
  const w = textWidth(text, sz, 900) + px * 2;
  const h = sz * 1.08 + py * 2;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s.toFixed(4)})`} opacity={p < 1 ? 0.3 + 0.7 * p : 0.93}>
      <g filter="url(#hd-stamp)">
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={22 * u} fill="none" stroke={color} strokeWidth={bd} />
        <rect x={-w / 2 + bd * 1.8} y={-h / 2 + bd * 1.8} width={w - bd * 3.6} height={h - bd * 3.6} rx={12 * u} fill="none" stroke={color} strokeWidth={bd * 0.35} />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <text x={0} y={sz * 0.36} textAnchor="middle" {...roleAttrs("sans", sz, color)}>{text}</text>
      </g>
    </g>
  );
};
