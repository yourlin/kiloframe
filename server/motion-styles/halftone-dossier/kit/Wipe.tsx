// 转场和全屏效果：网点擦除、闪光、淡出到深墨。放在镜头根的最上层（不跟相机动），时间相对所在 Sequence。
import React from "react";
import { C } from "./theme";
import { clamp, seg, useBox, useT } from "./motion";

/** 网点擦除：80px 网格圆点在 at 前后 0.22 秒内长到 r=62（完全盖住）再缩回，斜向延迟。场景在全盖住的那一刻（at）切换 */
export const DotWipe: React.FC<{ at: number; color?: string; grid?: number; win?: number }> = ({ at, color = C.yellow, grid, win = 0.44 }) => {
  const t = useT();
  const { W, H, u } = useBox();
  if (Math.abs(t - at) >= win / 2) return null;
  const g = grid ?? 80 * u;
  const rMax = g * 0.775; // 62/80：盖住网格对角线
  const uu = (t - at + win / 2) / win;
  const dots: React.ReactNode[] = [];
  for (let y = 0; y <= H + g; y += g)
    for (let x = 0; x <= W + g; x += g) {
      const delay = ((x / W) * 0.6 + (y / H) * 0.4) * 0.35;
      const p = clamp((uu - delay) / 0.65);
      const r = Math.sin(p * Math.PI) * rMax;
      if (r > 0.3) dots.push(<circle key={`${x}-${y}`} cx={x} cy={y} r={r.toFixed(1)} />);
    }
  return <g fill={color}>{dots}</g>;
};

/** 闪光：hits = [[秒, 峰值, 时长]]。拍照 [t, 0.95, 0.3]（二次衰减），大结论 [t, 0.5, 0.12]（线性）。峰值不要到 1 */
export const Flash: React.FC<{ hits: [number, number, number][] }> = ({ hits }) => {
  const t = useT();
  const { W, H } = useBox();
  let o = 0;
  for (const [t0, pk, d] of hits) {
    if (t >= t0 && t < t0 + d) {
      const k = 1 - (t - t0) / d;
      o = Math.max(o, pk * (pk > 0.6 ? k * k : k));
    }
  }
  if (o <= 0) return null;
  return <rect width={W} height={H} fill={C.white} opacity={o} />;
};

/** 片尾淡出到深墨（藏青） */
export const FadeTo: React.FC<{ start: number; end: number; color?: string }> = ({ start, end, color = C.navy }) => {
  const t = useT();
  const { W, H } = useBox();
  const o = seg(t, start, end);
  if (o <= 0) return null;
  return <rect width={W} height={H} fill={color} opacity={o} />;
};
