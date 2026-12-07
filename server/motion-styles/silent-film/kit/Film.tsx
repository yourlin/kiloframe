// 印片：把胶片坐标里的画面印成老胶片。银色→棕褐色调、黑白端点和 S 曲线、高光晕染、闪烁、片窗晃动和跳片、
// 密度不均、断续竖划痕（白 = 刮掉的药膜，黑 = 底片上的脏点）、边缘棕色烧灼、暗角、银盐颗粒、灰尘、毛发、大斑点。
// 闪烁、晃动、颗粒、划痕每个输出帧都变（按 24 格/秒换算的胶片格号），不走手摇采样。
import React, { useId } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { hash, vnoise } from "./motion";
import { FILM, Look } from "./theme";

const sid = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "");
const sm = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const rnd = (n: number) => {
  const s = Math.sin(n * 91.3458 + 17.123) * 47453.5453;
  return s - Math.floor(s);
};

/** 片窗晃动（胶片像素）：低频摆动 + 每格抖动，偶尔跳片 4px */
export const weaveAt = (frame: number, p: Look): [number, number] => {
  const k = p.strength * (p.weave ?? 1);
  const f = frame * (p.crank ?? 1);
  const x = (Math.sin(f * 0.31) * 0.6 + Math.sin(f * 0.113 + 1.3) * 0.8 + (rnd(frame) - 0.5) * 0.5) * 1.4 * k;
  let y = (Math.sin(f * 0.23 + 0.7) * 0.7 + Math.sin(f * 0.071 + 2.1) * 0.9 + (rnd(frame + 99) - 0.5) * 0.6) * 1.6 * k;
  if (rnd(Math.floor(frame / 2) * 3.7) < 0.025 * k) y += 4 * k;
  return [x, y + (p.jump ?? 0)];
};

/** 闪烁：曝光倍数，约 ±5%，手摇越快越强 */
export const flickerAt = (frame: number, p: Look) => {
  const k = p.strength * (p.flicker ?? 1);
  const cr = p.crank ?? 1;
  const f = frame * cr;
  return 1 + ((rnd(frame) - 0.5) * 0.09 + Math.sin(f * 1.9) * 0.025 * cr + Math.sin(f * 0.37) * 0.02) * k;
};

const hexRgb = (h: string): [number, number, number] => {
  const s = h.replace("#", "");
  return [parseInt(s.slice(0, 2), 16) / 255, parseInt(s.slice(2, 4), 16) / 255, parseInt(s.slice(4, 6), 16) / 255];
};

/** 亮度 L → 印片颜色（三个通道）。S 曲线、黑白端点、银色/棕褐、染色 */
export const printTone = (Lin: number, p: Look): [number, number, number] => {
  let L = Math.max(0, Math.min(1, Lin));
  // 柔和的色阶分离：淡彩分成 levels 级（默认 5），字卡用 0 关掉
  const lv = p.levels ?? 5;
  if (lv >= 2) {
    const q = L * (lv - 1);
    const fq = Math.floor(q);
    const st = Math.min(1, (fq + sm(0.3, 0.7, q - fq)) / (lv - 1));
    L = L + (st - L) * 0.85;
  }
  const s = L * L * (3 - 2 * L);
  L = L + (s - L) * (Math.max(-1, Math.min(1, (p.contrast ?? 1.25) - 1)) + 0.35);
  L = (p.black ?? 0.055) + ((p.white ?? 0.93) - (p.black ?? 0.055)) * Math.max(0, Math.min(1, L));
  const silver = [L * 0.985, L * 0.99, L];
  const a = sm(0, 0.6, L);
  const b = sm(0.5, 1, L);
  const dark = [0.105, 0.07, 0.045];
  const mid = [0.62, 0.5, 0.37];
  const hi = [0.97, 0.92, 0.82];
  const sep = [0, 1, 2].map((i) => {
    const m = dark[i] + (mid[i] - dark[i]) * a;
    return m + (hi[i] - m) * b;
  });
  const sp = p.sepia;
  let out = [0, 1, 2].map((i) => silver[i] + (sep[i] - silver[i]) * sp) as [number, number, number];
  if (p.tint && p.tint.amount > 0) {
    const tc = hexRgb(p.tint.color);
    out = out.map((c, i) => c + (Math.min(1, L * tc[i] * 1.15) - c) * p.tint!.amount) as [number, number, number];
  }
  return out;
};

const tables = (p: Look) => {
  const n = 33;
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < n; i++) {
    const [cr, cg, cb] = printTone(i / (n - 1), p);
    r.push(cr);
    g.push(cg);
    b.push(cb);
  }
  const j = (a: number[]) => a.map((v) => v.toFixed(4)).join(" ");
  return { r: j(r), g: j(g), b: j(b) };
};

/** 灰尘、毛发、大斑点（画在印好的片子上） */
const Damage: React.FC<{ frame: number; k: number; look: Look }> = ({ frame, k, look }) => {
  const W = FILM.W;
  const H = FILM.H;
  const els: React.ReactNode[] = [];
  const nDust = Math.floor((2 + rnd(frame * 1.3) * 7) * k * (look.dust ?? 1));
  for (let i = 0; i < nDust; i++) {
    const a = rnd(frame * 7.1 + i * 3.3);
    const b = rnd(frame * 3.7 + i * 5.9);
    const c = rnd(frame * 1.9 + i * 8.1);
    const px = a * W;
    const py = b * H;
    const rad = 0.8 + c * c * 3.2;
    const white = rnd(frame + i * 11.7) < 0.35;
    const m = 5 + Math.floor(c * 4);
    let d = "";
    for (let j = 0; j < m; j++) {
      const an = (j / m) * Math.PI * 2;
      const rr = rad * (0.6 + rnd(i * 13 + j + frame) * 0.7);
      d += `${j ? "L" : "M"}${(px + Math.cos(an) * rr).toFixed(1)} ${(py + Math.sin(an) * rr).toFixed(1)}`;
    }
    els.push(
      <path
        key={`d${i}`}
        d={d + "Z"}
        fill={white ? `rgba(240,232,215,${0.55 + c * 0.4})` : `rgba(12,10,8,${0.6 + c * 0.35})`}
      />,
    );
  }
  const hairLife = Math.floor(frame / 11);
  if (rnd(hairLife * 5.3) < 0.22 * k * (look.hair ?? 1)) {
    const hx = rnd(hairLife * 2.1) * W;
    const hy = rnd(hairLife * 4.7) * H;
    const len = 40 + rnd(hairLife) * 90;
    let d = "";
    for (let j = 0; j <= 20; j++) {
      const u = j / 20;
      const px = hx + Math.sin(u * 5 + hairLife) * 14 * u + u * len * 0.6;
      const py = hy + u * len + Math.sin(u * 9 + frame * 0.3) * 3;
      d += `${j ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`;
    }
    els.push(<path key="hair" d={d} stroke="rgba(10,8,6,.75)" strokeWidth={1.2} fill="none" />);
  }
  if (rnd(frame * 2.9) < 0.012 * k * (look.blotch ?? 1)) {
    els.push(
      <circle
        key="blot"
        cx={(0.2 + rnd(frame) * 0.6) * W}
        cy={(0.15 + rnd(frame * 3) * 0.3) * H}
        r={10 + rnd(frame * 5) * 18}
        fill="rgba(245,238,222,.5)"
      />,
    );
  }
  return <>{els}</>;
};

/** 断续竖划痕：4 条轨道，每条活几格 */
const Scratches: React.FC<{ frame: number; look: Look }> = ({ frame, look }) => {
  const out: React.ReactNode[] = [];
  const scr = (look.scratches ?? 1) * look.strength;
  for (let i = 0; i < 4; i++) {
    const life = Math.floor((frame + i * 17) / (5 + i * 3));
    const on = hash(life * 3.1 + i * 7.7) >= 1 - scr * (0.55 - i * 0.1);
    if (!on) continue;
    const x = hash(life * 1.7 + i) * FILM.W + Math.sin(frame * 0.37 + i) * 3;
    const w = 0.6 + hash(life + i * 2) * 1.4;
    const dark = hash(life * 9.1 + i) >= 0.62;
    let d = "";
    let inSeg = false;
    for (let y = 0; y <= FILM.H; y += 12) {
      const seg = vnoise(y * 0.008 + i * 9 + life * 3.3) >= 0.25;
      if (seg && !inSeg) d += `M${x.toFixed(1)} ${y}`;
      if (seg) d += `L${(x + Math.sin(y * 0.01 + life) * 0.8).toFixed(1)} ${y}`;
      inSeg = seg;
    }
    out.push(
      <path
        key={i}
        d={d}
        stroke={dark ? "rgb(10,8,6)" : "rgb(250,246,236)"}
        strokeOpacity={dark ? 0.5 : 0.62}
        strokeWidth={w * 1.6}
        fill="none"
      />,
    );
  }
  return <>{out}</>;
};

export type FilmPrintProps = {
  look: Look;
  /** 光圈（胶片坐标）：r 是半径，大于对角线就是全开 */
  iris?: { x: number; y: number; r: number; feather?: number };
  /** 唯一的颜色：这一层（胶片坐标的 SVG 元素）保留色相，仍然有颗粒、闪烁、晃动和暗角 */
  colour?: React.ReactNode;
  children?: React.ReactNode;
};

/** 印片层：填满父元素（1440×1080 的胶片坐标盒子）。一般不直接用，SilentFilm 已经包好 */
export const FilmPrint: React.FC<FilmPrintProps> = ({ look, iris, colour, children }) => {
  const id = sid(useId());
  const frameOut = useCurrentFrame();
  const { fps } = useVideoConfig();
  const frame = Math.floor((frameOut / fps) * 24 + 1e-6);
  const str = look.strength;
  const [wx, wy] = weaveAt(frame, look);
  const expo = (look.exposure ?? 1) * flickerAt(frame, look);
  const tb = tables(look);
  const hal = (look.halation ?? 1) * 0.22 * 1.8;
  const grainA = 0.42 * (look.grain ?? 1) * (0.45 + str * 0.55);
  const dens = 0.09 * 2.2 * (look.flicker ?? 1) * str;
  const burn = 0.55 * (look.burn ?? 1) * str;
  const vig = 0.62 * (look.vignette ?? 1);
  const seed = look.seed ?? 3;
  const W = FILM.W;
  const H = FILM.H;
  const box: React.CSSProperties = { position: "absolute", left: 0, top: 0, width: W, height: H };
  let irisEl: React.ReactNode = null;
  if (iris && iris.r < Math.hypot(W, H)) {
    const fe = iris.feather ?? 4;
    const rr = Math.max(0.01, iris.r);
    const o = Math.max(0, rr - fe) / (rr + fe);
    irisEl = (
      <svg viewBox={`0 0 ${W} ${H}`} style={box}>
        <defs>
          <radialGradient id={`${id}i`} gradientUnits="userSpaceOnUse" cx={iris.x} cy={iris.y} r={rr + fe}>
            <stop offset={o} stopColor="rgb(8,7,6)" stopOpacity={0} />
            <stop offset={1} stopColor="rgb(8,7,6)" stopOpacity={1} />
          </radialGradient>
        </defs>
        <rect x={-20} y={-20} width={W + 40} height={H + 40} fill={`url(#${id}i)`} />
      </svg>
    );
  }
  return (
    <div style={{ ...box, background: "#000", overflow: "hidden" }}>
      <svg width={0} height={0} style={{ position: "absolute" }}>
        <defs>
          <filter id={`${id}t`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation={7} result="b" />
            <feColorMatrix
              in="b"
              type="matrix"
              values={[0, 1, 2]
                .map(() => `${0.299 * hal} ${0.587 * hal} ${0.114 * hal} 0 ${-0.55 * hal}`)
                .join(" ")
                .concat(" 0 0 0 0 1")}
              result="h"
            />
            <feComposite in="SourceGraphic" in2="h" operator="arithmetic" k1={0} k2={1} k3={1} k4={0} result="s" />
            <feGaussianBlur in="s" stdDeviation={0.45} result="soft" />
            <feColorMatrix
              in="soft"
              type="matrix"
              values="0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0 0 0 1 0"
              result="l"
            />
            <feComponentTransfer in="l">
              <feFuncR type="table" tableValues={tb.r} />
              <feFuncG type="table" tableValues={tb.g} />
              <feFuncB type="table" tableValues={tb.b} />
            </feComponentTransfer>
          </filter>
          <filter id={`${id}g`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.62" numOctaves={2} seed={(frame * 7 + seed) % 997} />
            <feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0 0 0 0 1" />
            <feComponentTransfer>
              <feFuncR type="linear" slope={3} intercept={-1} />
              <feFuncG type="linear" slope={3} intercept={-1} />
              <feFuncB type="linear" slope={3} intercept={-1} />
            </feComponentTransfer>
          </filter>
          <filter id={`${id}d`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.0016 0.0019" numOctaves={4} seed={seed} />
            <feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0 0 0 0 1" />
          </filter>
          <filter id={`${id}b`} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.0045" numOctaves={3} seed={seed + 11} result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.6 0 0 0 -0.35" result="na" />
            <feComposite in="SourceGraphic" in2="na" operator="in" />
          </filter>
          <radialGradient id={`${id}v`} cx="0.5" cy="0.5" r="0.78">
            <stop offset={0.4} stopColor="#000" stopOpacity={0} />
            <stop offset={0.7} stopColor="#000" stopOpacity={vig * 0.45} />
            <stop offset={1} stopColor="#000" stopOpacity={vig} />
          </radialGradient>
          {(["l", "r", "t", "b"] as const).map((s) => (
            <linearGradient
              key={s}
              id={`${id}e${s}`}
              x1={s === "r" ? 1 : 0}
              y1={s === "b" ? 1 : 0}
              x2={s === "l" ? 0.16 : s === "r" ? 0.84 : 0}
              y2={s === "t" ? 0.2 : s === "b" ? 0.8 : 0}
            >
              <stop offset={0} stopColor="rgb(46,26,10)" stopOpacity={1} />
              <stop offset={1} stopColor="rgb(46,26,10)" stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
      </svg>
      {/* 画面：晃动 + 闪烁 + 印片色调 */}
      <div style={{ ...box, transform: `translate(${wx}px, ${wy}px)`, filter: `brightness(${expo})` }}>
        <div style={{ ...box, filter: `url(#${id}t)` }}>
          {children}
          {irisEl}
        </div>
        {colour ? (
          <svg viewBox={`0 0 ${W} ${H}`} style={box}>
            {colour}
          </svg>
        ) : null}
        <svg viewBox={`0 0 ${W} ${H}`} style={box}>
          <Scratches frame={frame} look={look} />
        </svg>
      </div>
      {/* 密度不均（慢慢漂移） */}
      <svg viewBox={`0 0 ${W} ${H}`} style={{ ...box, mixBlendMode: "overlay", opacity: Math.min(1, dens * 3) }}>
        <rect
          x={-400 + ((frame * 1.6) % 400)}
          y={-200}
          width={W + 800}
          height={H + 400}
          filter={`url(#${id}d)`}
        />
      </svg>
      {/* 边缘烧灼 */}
      <svg viewBox={`0 0 ${W} ${H}`} style={{ ...box, mixBlendMode: "multiply", opacity: burn }}>
        <g filter={`url(#${id}b)`}>
          <rect x={0} y={0} width={W} height={H} fill={`url(#${id}el)`} />
          <rect x={0} y={0} width={W} height={H} fill={`url(#${id}er)`} />
          <rect x={0} y={0} width={W} height={H} fill={`url(#${id}et)`} />
          <rect x={0} y={0} width={W} height={H} fill={`url(#${id}eb)`} />
        </g>
      </svg>
      {/* 暗角 */}
      <svg viewBox={`0 0 ${W} ${H}`} style={box}>
        <rect x={0} y={0} width={W} height={H} fill={`url(#${id}v)`} />
      </svg>
      {/* 银盐颗粒（每格都变） */}
      <svg viewBox={`0 0 ${W} ${H}`} style={{ ...box, mixBlendMode: "overlay", opacity: grainA }}>
        <rect x={0} y={0} width={W} height={H} filter={`url(#${id}g)`} />
      </svg>
      {/* 灰尘、毛发、斑点 */}
      <svg viewBox={`0 0 ${W} ${H}`} style={{ ...box, transform: `translate(${wx}px, ${wy}px)` }}>
        <Damage frame={frame} k={str} look={look} />
      </svg>
    </div>
  );
};
