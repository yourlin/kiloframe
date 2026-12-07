// 不受顶灯影响的光源和背板：天幕（渐变 + 星点）、月亮（盘面 + 光晕）、开盒涌光（解析式径向光）。
import React, { useId } from "react";
import { useLamp } from "./LightBox";
import { record } from "./pen";
import { renderOps, safeId } from "./svgops";
import { stars as starsArt } from "./art";
import { ACCENT, clamp, mulberry } from "./theme";

const place = (L: ReturnType<typeof useLamp>, x: number, y: number, z: number, w: number, h: number) => {
  const P = L.project(x, y, z);
  return { P, style: { position: "absolute" as const, left: P.x - (w / 2) * P.s, top: P.y - (h / 2) * P.s, width: w * P.s, height: h * P.s, pointerEvents: "none" as const } };
};

export type SkyPanelProps = {
  /** 深度，默认 −.135 */
  z?: number;
  w?: number;
  h?: number;
  /** 渐变色（上 → 下），比如 LADDERS.night.sky */
  stops: string[];
  /** 星星数量（夜景 200–260），默认 0 */
  stars?: number;
  /** 星星只出现在这个高度（米）以上 */
  starMinY?: number;
  seed?: number;
  /** 亮度 0..1+（开灯时从 .03 到 1） */
  gain?: number;
};

/** 天幕：最后面一张不透光的渐变背板 */
export const SkyPanel: React.FC<SkyPanelProps> = (p) => {
  const L = useLamp();
  const id = safeId(useId());
  const z = p.z ?? -0.135;
  const w = p.w ?? L.box.w, h = p.h ?? L.box.h;
  const { style, P } = place(L, 0, 0, z, w, h);
  const B: [number, number, number, number] = [-w / 2, -h / 2, w, h];
  const ops = p.stars ? record((x) => starsArt(x, { w, h, n: p.stars!, seed: p.seed, minY: p.starMinY })) : [];
  const coc = L.coc(z);
  const gain = p.gain ?? 1;
  return (
    <div style={{ ...style, zIndex: L.zIndex(z), filter: `brightness(${gain.toFixed(3)})${coc > 0.35 ? ` blur(${coc.toFixed(2)}px)` : ""}` }}>
      <svg width={w * P.s} height={h * P.s} viewBox={`${B[0]} ${B[1]} ${w} ${h}`} style={{ display: "block" }}>
        <defs>
          <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
            {p.stops.map((c, i) => <stop key={i} offset={i / Math.max(1, p.stops.length - 1)} stopColor={c} />)}
          </linearGradient>
          <filter id={`${id}-gr`} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="700" numOctaves={2} seed={5} result="n" />
            <feColorMatrix in="n" type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1" result="g" />
            <feComposite in="SourceGraphic" in2="g" operator="arithmetic" k2={1} k3={0.07} k4={-0.035} />
          </filter>
        </defs>
        <rect x={B[0]} y={B[1]} width={w} height={h} fill={`url(#${id}-sky)`} filter={`url(#${id}-gr)`} />
        <g transform="scale(1 -1)">{renderOps(ops, `${id}s`, B)}</g>
      </svg>
    </div>
  );
};

export type MoonProps = {
  x: number;
  y: number;
  /** 默认 −.125 */
  z?: number;
  /** 半径（米），旧版 .035–.045 */
  r: number;
  /** 亮度 0..1+（setMoon 的 k） */
  k?: number;
  /** 光晕直径 = r × halo，默认 4.2 */
  halo?: number;
  /** 光晕强度，默认 .32 */
  haloGain?: number;
  /** 盘面颜色（中心、中圈、边缘） */
  core?: string;
  mid?: string;
  edge?: string;
};

/** 月亮：带淡淡月海的盘面 + 加色光晕（也可以当太阳、灯塔的光） */
export const Moon: React.FC<MoonProps> = (p) => {
  const L = useLamp();
  const id = safeId(useId());
  const z = p.z ?? -0.125, r = p.r, k = clamp(p.k ?? 1, 0, 1.6);
  const hd = r * (p.halo ?? 4.2);
  const disc = place(L, p.x, p.y, z, r * 2.04, r * 2.04);
  const halo = place(L, p.x, p.y, z + 0.0005, hd * 1.6, hd * 1.6);
  const coc = L.coc(z);
  const R = mulberry(11);
  const maria = [[-0.3, 0.25, 0.32, 0.1], [0.2, 0.35, 0.22, 0.08], [0.28, -0.1, 0.3, 0.09], [-0.15, -0.35, 0.25, 0.07], [-0.45, -0.05, 0.18, 0.06], [0.05, 0.05, 0.15, 0.05]];
  const dots = Array.from({ length: 40 }, () => [(R() - 0.5) * 1.6 * r, (R() - 0.5) * 1.6 * r, (0.01 + R() * 0.04) * r, 0.03 + R() * 0.04]);
  const hg = (p.haloGain ?? 0.32) * k;
  return (
    <>
      <div style={{ ...halo.style, zIndex: L.zIndex(z) + 1, mixBlendMode: "plus-lighter",
        background: `radial-gradient(circle at 50% 50%, rgba(255,230,180,${(hg * 1.6).toFixed(3)}) 0%, rgba(255,215,160,${(hg * 0.6).toFixed(3)}) 22%, rgba(255,200,140,${(hg * 0.12).toFixed(3)}) 45%, rgba(255,200,140,0) 62%)` }} />
      <div style={{ ...disc.style, zIndex: L.zIndex(z) + 2, opacity: clamp(k), filter: `brightness(${(0.6 + 0.5 * k).toFixed(3)})${coc > 0.35 ? ` blur(${coc.toFixed(2)}px)` : ""}` }}>
        <svg width="100%" height="100%" viewBox={`${-r * 1.02} ${-r * 1.02} ${r * 2.04} ${r * 2.04}`} style={{ display: "block", overflow: "visible" }}>
          <defs>
            <radialGradient id={`${id}-d`} gradientUnits="userSpaceOnUse" cx={-r * 0.2} cy={-r * 0.25} r={r * 1.1}>
              <stop offset={0} stopColor={p.core ?? ACCENT.moonCore} />
              <stop offset={0.7} stopColor={p.mid ?? ACCENT.moonMid} />
              <stop offset={1} stopColor={p.edge ?? ACCENT.moonEdge} />
            </radialGradient>
            <clipPath id={`${id}-c`}><circle cx={0} cy={0} r={r} /></clipPath>
            <filter id={`${id}-b`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={r * 0.18} /></filter>
          </defs>
          <circle cx={0} cy={0} r={r * 1.05} fill="#fff6dc" opacity={0.55 * k} filter={`url(#${id}-b)`} />
          <circle cx={0} cy={0} r={r} fill={`url(#${id}-d)`} />
          <g clipPath={`url(#${id}-c)`}>
            {maria.map(([mx, my, rr, a], i) => (
              <circle key={i} cx={mx * r} cy={-my * r} r={rr * r} fill="rgb(190,150,100)" opacity={a * 1.6} filter={`url(#${id}-b)`} />
            ))}
            {dots.map(([dx, dy, rr, a], i) => <circle key={`d${i}`} cx={dx} cy={dy} r={rr} fill="rgb(170,130,90)" opacity={a} />)}
          </g>
        </svg>
      </div>
    </>
  );
};

export type BurstProps = {
  /** 光的底边中点（世界坐标，米） */
  x: number;
  y: number;
  z: number;
  /** 光的范围（米） */
  w: number;
  h: number;
  /** 颜色，默认 #ffcd82 */
  col?: string;
  /** 强度 0..1+ */
  k: number;
};

/** 开盒涌光：从底边中点向上散开的加色光（礼物、发现、新想法） */
export const Burst: React.FC<BurstProps> = (p) => {
  const L = useLamp();
  if (p.k <= 0.001) return null;
  const { style } = place(L, p.x, p.y + p.h / 2, p.z, p.w, p.h);
  const c = p.col ?? "#ffcd82";
  return (
    <div style={{ ...style, zIndex: L.zIndex(p.z) + 3, mixBlendMode: "plus-lighter", opacity: clamp(p.k),
      background: `radial-gradient(ellipse 55% 69% at 50% 100%, ${c} 0%, ${c}b0 18%, ${c}55 40%, ${c}18 70%, ${c}00 100%)` }} />
  );
};

/** 几道从地平线升起的细光柱（开盒涌光的光芒，可选） */
export const Rays: React.FC<{ x: number; y: number; z: number; len: number; n?: number; k: number; col?: string; seed?: number }> = (p) => {
  const L = useLamp();
  if (p.k <= 0.001) return null;
  const P = L.project(p.x, p.y, p.z);
  const R = mulberry(p.seed ?? 4);
  const n = p.n ?? 7;
  const len = p.len * P.s;
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, zIndex: L.zIndex(p.z) + 3, mixBlendMode: "plus-lighter", pointerEvents: "none" }} width={L.W} height={L.H}>
      <defs>
        <linearGradient id="pl-ray" x1="0" y1="1" x2="0" y2="0">
          <stop offset={0} stopColor={p.col ?? "#ffd890"} stopOpacity={0.55} />
          <stop offset={1} stopColor={p.col ?? "#ffd890"} stopOpacity={0} />
        </linearGradient>
      </defs>
      {Array.from({ length: n }, (_, i) => {
        const a = -Math.PI / 2 + ((i - (n - 1) / 2) / n) * 1.3 + (R() - 0.5) * 0.12;
        const wd = (0.015 + R() * 0.02) * P.s;
        const l = len * (0.6 + R() * 0.4);
        return (
          <g key={i} transform={`translate(${P.x} ${P.y}) rotate(${(a * 180) / Math.PI + 90})`} opacity={clamp(p.k)}>
            <path d={`M${-wd * 0.15} 0 L${wd * 0.15} 0 L${wd} ${-l} L${-wd} ${-l} Z`} fill="url(#pl-ray)" />
          </g>
        );
      })}
    </svg>
  );
};


