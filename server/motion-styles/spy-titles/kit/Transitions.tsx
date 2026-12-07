// 转场：斜线劈开、切条碎裂、百叶翻走。都是硬转场（原片没有用过溶解）。
import React from "react";
import { CUT_ANG, DIR, NRM } from "./theme";
import { useStage, useUid } from "./Stage";
import { EASE, seg } from "./motion";

const halfPlane = (cx: number, cy: number, side: 1 | -1, big = 6000) =>
  `M${cx - DIR[0] * big},${cy - DIR[1] * big}L${cx + DIR[0] * big},${cy + DIR[1] * big}L${cx + DIR[0] * big + NRM[0] * big * side},${cy + DIR[1] * big + NRM[1] * big * side}L${cx - DIR[0] * big + NRM[0] * big * side},${cy - DIR[1] * big + NRM[1] * big * side}Z`;

/**
 * 斜线劈开：把 children（上一层画面，比如冷开场的钥匙孔黑场）沿过 (cx,cy) 的 30° 切线分成两半，
 * 沿法线各飞走 dist 像素。p 0～1（旧版 0.32 秒 ease-in）。p ≥ 1 时不画。
 */
export const DiagonalSplit: React.FC<{ p: number; cx: number; cy: number; dist?: number; children?: React.ReactNode }> = ({ p, cx, cy, dist = 1300, children }) => {
  const id = useUid("split");
  if (p >= 1) return null;
  const u = EASE.in(Math.max(0, p));
  return (
    <g>
      <defs>
        <clipPath id={id + "a"}><path d={halfPlane(cx, cy, 1)} /></clipPath>
        <clipPath id={id + "b"}><path d={halfPlane(cx, cy, -1)} /></clipPath>
      </defs>
      {([1, -1] as const).map((sd) => (
        <g key={sd} transform={`translate(${NRM[0] * sd * u * dist} ${NRM[1] * sd * u * dist})`}>
          <g clipPath={`url(#${id}${sd > 0 ? "a" : "b"})`}>{children}</g>
        </g>
      ))}
    </g>
  );
};

/**
 * 切条碎裂：children 沿平行于切线的 n 条斜条切开，相邻条交替沿切线方向滑出（一条向右上、一条向左下），
 * 条与条之间错开 stagger（0～1 的进度里）。p 0～1。用在高潮：上一场景碎掉、片名从同一斜线飞进来。
 */
export const Shatter: React.FC<{ p: number; n?: number; stagger?: number; dist?: number; children?: React.ReactNode }> = ({ p, n = 9, stagger = 0.05, dist, children }) => {
  const { W, H } = useStage();
  const id = useUid("shat");
  if (p >= 1) return null;
  const span = W * Math.cos(CUT_ANG) + H * Math.sin(CUT_ANG); // 画面在法线方向的宽度
  const sw = span / n, d = dist ?? Math.hypot(W, H) * 1.1;
  const o0 = 0; // 画面四角在法线方向的投影从 0（左上角）到 span（右下角）
  return (
    <g>
      <defs>
        {Array.from({ length: n }).map((_, i) => {
          const a = o0 + i * sw - 1, b = o0 + (i + 1) * sw + 1, big = 4000;
          const P = (o: number, l: number) => `${NRM[0] * o + DIR[0] * l},${NRM[1] * o + DIR[1] * l}`;
          return <clipPath key={i} id={`${id}${i}`}><path d={`M${P(a, -big)}L${P(a, big)}L${P(b, big)}L${P(b, -big)}Z`} /></clipPath>;
        })}
      </defs>
      {Array.from({ length: n }).map((_, i) => {
        const q = EASE.in(seg(p, i * stagger, i * stagger + (1 - (n - 1) * stagger)));
        const sd = i % 2 ? 1 : -1;
        return (
          <g key={i} transform={`translate(${DIR[0] * sd * q * d} ${DIR[1] * sd * q * d})`}>
            <g clipPath={`url(#${id}${i})`}>{children}</g>
          </g>
        );
      })}
    </g>
  );
};

/** 百叶翻走：children 切成 n 条竖条，从左到右依次横向压扁消失（每条 0.22 秒，错开 0.025 秒）。t 秒，t0 开始 */
export const Blinds: React.FC<{ t: number; t0: number; n?: number; each?: number; stagger?: number; children?: React.ReactNode }> = ({ t, t0, n = 12, each = 0.22, stagger = 0.025, children }) => {
  const { W, H } = useStage();
  const id = useUid("blind");
  if (t >= t0 + (n - 1) * stagger + each) return null;
  const sw = W / n;
  return (
    <g>
      <defs>
        {Array.from({ length: n }).map((_, i) => (
          <clipPath key={i} id={`${id}${i}`}><rect x={i * sw} y={-10} width={sw + 1} height={H + 20} /></clipPath>
        ))}
      </defs>
      {Array.from({ length: n }).map((_, i) => {
        const q = EASE.smooth(seg(t, t0 + i * stagger, t0 + i * stagger + each));
        if (q >= 1) return null;
        const c = i * sw + sw / 2;
        return (
          <g key={i} clipPath={`url(#${id}${i})`}>
            <g transform={`translate(${c} 0) scale(${1 - q} 1) translate(${-c} 0)`}>{children}</g>
          </g>
        );
      })}
    </g>
  );
};
