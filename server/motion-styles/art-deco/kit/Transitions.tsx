// 装饰艺术组件库 · 门的转场：中缝打开（DoorSplit）、门扇合上（DoorsClose）、旋转门扫过（RevolveWipe）。
// 用法：在同一个 DecoShot 里同时画两场。outgoing 建议用转场开始那一刻定格的画面（给上一场的组件传固定的 t）。
import React from "react";
import { useVideoConfig } from "remotion";
import { TAU, eio, lerp, seg } from "./theme";
import { arcPts, rectPts } from "./geom";
import { GLine, useUid } from "./Gold";
import { Sunburst, Glow, Vignette } from "./Ornaments";

/**
 * 中缝打开：上一画面变成两扇以外缘为铰链的门扇，从中缝转开（e = easeInOutCubic(seg(p,.12,1))），
 * 内侧压暗到 0.55·e，门缘一条发光金线；前 35% 中缝发光。p 0→1，旧版时长 0.6～0.9 秒。
 */
export const DoorSplit: React.FC<{ p: number; outgoing: React.ReactNode; children: React.ReactNode }> = ({ p, outgoing, children }) => {
  const { width: W, height: H } = useVideoConfig();
  const id = useUid("ds");
  if (p >= 1) return <>{children}</>;
  if (p <= 0) return <>{outgoing}</>;
  const e = eio(seg(p, 0.12, 1)),
    seamGlow = 1 - seg(p, 0, 0.35);
  const lw = (W / 2) * (1 - e);
  return (
    <g>
      {children}
      <defs>
        <clipPath id={id + "L"}>
          <rect x={0} y={0} width={W / 2} height={H} />
        </clipPath>
        <clipPath id={id + "R"}>
          <rect x={W / 2} y={0} width={W / 2} height={H} />
        </clipPath>
        {[-1, 1].map((sd) => (
          <linearGradient key={sd} id={id + (sd < 0 ? "a" : "b")} gradientUnits="userSpaceOnUse" x1={sd < 0 ? 0 : W} y1={0} x2={sd < 0 ? lw : W - lw} y2={0}>
            <stop offset={0} stopColor="#000" stopOpacity={0} />
            <stop offset={1} stopColor="#000" stopOpacity={0.55 * e} />
          </linearGradient>
        ))}
      </defs>
      {lw >= 1 &&
        [-1, 1].map((sd) => {
          const ex = sd < 0 ? lw : W - lw;
          return (
            <g key={sd}>
              <g transform={sd < 0 ? `scale(${1 - e} 1)` : `translate(${W} 0) scale(${1 - e} 1) translate(${-W} 0)`}>
                <g clipPath={`url(#${id + (sd < 0 ? "L" : "R")})`}>{outgoing}</g>
              </g>
              <rect x={sd < 0 ? 0 : ex} y={0} width={lw} height={H} fill={`url(#${id + (sd < 0 ? "a" : "b")})`} />
              <GLine pts={[[ex, 0], [ex, H]]} w={3} glow={0.8} />
            </g>
          );
        })}
      {seamGlow > 0 && (
        <>
          <Glow x={W / 2} y={H / 2} r={H * 0.65} color="#ffd8a0" a={0.45 * seamGlow} sy={2.2} />
          <GLine pts={[[W / 2, 0], [W / 2, H]]} w={3} glow={1} alpha={seamGlow} />
        </>
      )}
    </g>
  );
};

/** 一扇装饰门（青铜渐变 + 跟着门缝走的刻线放射纹 + 底部三道横线）。open 0 = 关，1 = 全开 */
export const DecoDoors: React.FC<{ cx: number; base: number; w: number; h: number; open?: number; main?: boolean; back?: boolean }> = ({ cx, base, w, h, open = 0, main = true, back = true }) => {
  const id = useUid("dd");
  const top = base - h,
    hw = w / 2,
    lw = hw * (1 - open);
  return (
    <g>
      <defs>
        <linearGradient id={id + "g"} gradientUnits="userSpaceOnUse" x1={cx - hw} y1={top} x2={cx + hw} y2={base}>
          <stop offset={0} stopColor="#4a3515" />
          <stop offset={0.45} stopColor={main ? "#9c7a3c" : "#5a4420"} />
          <stop offset={0.55} stopColor={main ? "#b8964f" : "#6a5028"} />
          <stop offset={1} stopColor="#3a2810" />
        </linearGradient>
        <linearGradient id={id + "i"} x1={0} y1={0} x2={0} y2={1}>
          <stop offset={0} stopColor="#3a2a14" />
          <stop offset={1} stopColor="#120c06" />
        </linearGradient>
      </defs>
      {back && <rect x={cx - hw} y={top} width={w} height={h} fill={open > 0 ? `url(#${id}i)` : "#050403"} />}
      {lw >= 1 &&
        [-1, 1].map((sd) => {
          const x0 = sd < 0 ? cx - hw : cx + hw - lw;
          const seamX = sd < 0 ? cx - hw * open : cx + hw * open;
          return (
            <g key={sd}>
              <clipPath id={id + "c" + sd}>
                <rect x={x0} y={top} width={lw} height={h} />
              </clipPath>
              <g clipPath={`url(#${id}c${sd})`}>
                <rect x={x0} y={top} width={lw} height={h} fill={`url(#${id}g)`} />
                <Sunburst cx={seamX} cy={top + h * 0.62} rays={28} r0={w * 0.05} r1={w * 0.62} a0={Math.PI} a1={TAU} w={1.3} alpha={0.8} />
                <GLine pts={arcPts(seamX, top + h * 0.62, w * 0.2, Math.PI, TAU, 30)} w={1.4} />
                {[0, 1, 2].map((k) => (
                  <GLine key={k} pts={[[x0, top + h * (0.78 + k * 0.05)], [x0 + lw, top + h * (0.78 + k * 0.05)]]} w={0.9} alpha={0.8} />
                ))}
              </g>
            </g>
          );
        })}
      <GLine pts={rectPts(cx - hw, top, w, h)} w={2} />
      {open < 1 && <GLine pts={[[cx - hw * open, top], [cx - hw * open, base]]} w={1} alpha={0.6} />}
    </g>
  );
};

/** 门扇合上：两扇青铜门从画面两边滑进来，在中缝合拢（只画门扇，盖在当前画面上）。p 0→1，easeInOutCubic */
export const DoorsClose: React.FC<{ p: number }> = ({ p }) => {
  const { width: W, height: H } = useVideoConfig();
  if (p <= 0) return null;
  const e = eio(p);
  return (
    <g>
      <DecoDoors cx={W / 2} base={H} w={W} h={H} open={1 - e} back={false} />
      <Vignette a={0.4 * e} />
    </g>
  );
};

/**
 * 旋转门扫过：一扇带金框的玻璃门从右扫到左（x 从 W+180 到 -180），门左边是上一画面、右边已是下一画面；
 * 第二扇半透明的门在最后 13% 跟着扫过。p 0→1。
 */
export const RevolveWipe: React.FC<{ p: number; outgoing: React.ReactNode; children: React.ReactNode }> = ({ p, outgoing, children }) => {
  const { width: W, height: H } = useVideoConfig();
  const id = useUid("rw");
  const k1 = eio(seg(p, 0, 0.87));
  const x = lerp(W + 180, -180, k1);
  const k2 = eio(seg(p, 0.82, 1));
  const panel = (px: number, a: number, key: string) => {
    const w = H * 0.2;
    if (px < -w || px > W + w) return null;
    return (
      <g key={key} opacity={a}>
        <rect x={px - w / 2} y={0} width={w} height={H} fill={`url(#${id}p)`} />
        <GLine pts={[[px - w / 2, 0], [px - w / 2, H]]} w={4} glow={0.6} />
        <GLine pts={[[px + w / 2, 0], [px + w / 2, H]]} w={2.5} />
        {[0.333, 0.352, 0.648, 0.667].map((y) => (
          <GLine key={y} pts={[[px - w / 2, H * y], [px + w / 2, H * y]]} w={1.4} />
        ))}
      </g>
    );
  };
  return (
    <g>
      <defs>
        <clipPath id={id + "c"}>
          <rect x={0} y={0} width={Math.max(0, x)} height={H} />
        </clipPath>
        <linearGradient id={id + "p"} x1={0} y1={0} x2={1} y2={0}>
          <stop offset={0} stopColor="rgba(255,220,160,.05)" />
          <stop offset={0.5} stopColor="rgba(255,236,200,.28)" />
          <stop offset={1} stopColor="rgba(255,220,160,.05)" />
        </linearGradient>
      </defs>
      {children}
      {p < 1 && <g clipPath={`url(#${id}c)`}>{outgoing}</g>}
      {p < 1 && panel(x, 1, "a")}
      {k2 > 0 && k2 < 1 && panel(lerp(W + 180, -180, k2), 0.7, "b")}
    </g>
  );
};
