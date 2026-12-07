// 方格图案（"核心图形"）：大圆 / 半圆跨格铺底，约一半的格子放一个小纹样，
// 五个色阶都来自同一个色系；最后整行切开、左右错位——这是本画风最有辨识度的地方。
import React, { useId, useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { clamp, rng } from "./motion";
import { Hue, mix, useGrid } from "./theme";

/** 纹样种类 0–13：四分之一圆、半圆、圆+小圆、条纹夕阳、鱼鳞波、圆点鳞、三角鳞、同心弧、日轮、方格、月牙、S 波、渐变四分之一圆、渐隐横条 */
export const MOTIF_KINDS = 14;

type Cols = [string, string, string, string]; // 底、主形、辅形、点缀

/** 一个纹样格（左上角 x,y，边长 s）。r 是带种子的随机数，用来决定旋转（90° 的倍数）。 */
export const motif = (kind: number, x: number, y: number, s: number, c: Cols, r: () => number, id: string): React.ReactNode => {
  const [a, b, cc] = c;
  const rot = Math.floor(r() * 4) * 90;
  const els: React.ReactNode[] = [];
  const D = (cx: number, cy: number, rr: number, col: string, k: string | number) => <circle key={k} cx={cx} cy={cy} r={Math.max(0, rr)} fill={col} />;
  const defs: React.ReactNode[] = [];
  switch (kind) {
    case 0:
      els.push(D(0, 0, s, b, 0));
      break;
    case 1:
      els.push(D(s / 2, s, s / 2, b, 0));
      break;
    case 2:
      els.push(D(s / 2, s / 2, s / 2, b, 0), D(s * 0.62, s * 0.42, s * 0.13, cc, 1));
      break;
    case 3: {
      defs.push(
        <clipPath id={id + "h"} key="h">
          <path d={`M0 ${s} A ${s / 2} ${s / 2} 0 0 1 ${s} ${s} Z`} />
        </clipPath>,
      );
      const st: React.ReactNode[] = [];
      for (let i = 0; i < 7; i++) st.push(<rect key={i} x={0} y={s / 2 + (i * s) / 14} width={s} height={s / 14 + 0.5} fill={i % 2 ? b : cc} />);
      els.push(<g key="s" clipPath={`url(#${id}h)`}>{st}</g>);
      break;
    }
    case 4: {
      const k = s / 4;
      for (let row = 0; row < 5; row++)
        for (let i = -1; i < 5; i++) {
          const cx = i * k + (row % 2 ? k / 2 : 0), cy = row * k * 0.5 + k * 0.5;
          els.push(D(cx, cy, k * 0.5, row % 2 ? b : cc, `${row}-${i}a`), D(cx, cy, k * 0.3, a, `${row}-${i}b`));
        }
      break;
    }
    case 5: {
      els.push(D(s / 2, s / 2, s / 2, b, "d"));
      const k = s / 6;
      for (let j = 0; j < 7; j++)
        for (let i = 0; i < 7; i++) {
          const cx = i * k + (j % 2 ? k / 2 : 0), cy = j * k;
          if (Math.hypot(cx - s / 2, cy - s / 2) < s / 2 - k * 0.2) els.push(D(cx, cy, k * 0.36, cc, `${j}-${i}`));
        }
      break;
    }
    case 6: {
      const k = s / 5;
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 6; i++) {
          const ox = i * k + (j % 2 ? k / 2 : 0) - k / 2, oy = s * 0.35 + j * k * 0.8;
          els.push(<polygon key={`${j}-${i}`} points={`${ox},${oy + k * 0.8} ${ox + k / 2},${oy} ${ox + k},${oy + k * 0.8}`} fill={j % 2 ? b : cc} />);
        }
      break;
    }
    case 7:
      for (let i = 5; i >= 1; i--) els.push(D(0, s, (s * i) / 5, i % 2 ? b : a, i));
      break;
    case 8: {
      const R = s * 0.3;
      let d = "";
      for (let i = 0; i < 16; i++) {
        const t0 = (i / 16) * Math.PI * 2, t1 = t0 + Math.PI / 32, rr = R * 1.35;
        d += `M${s / 2} ${s / 2} L${s / 2 + Math.cos(t0) * rr} ${s / 2 + Math.sin(t0) * rr} A${rr} ${rr} 0 0 1 ${s / 2 + Math.cos(t1) * rr} ${s / 2 + Math.sin(t1) * rr} Z `;
      }
      els.push(<path key="w" d={d} fill={b} />, D(s / 2, s / 2, R, b, "r"), D(s / 2, s / 2, R * 0.55, cc, "c"));
      break;
    }
    case 9: {
      els.push(D(s, s, s * 0.9, b, "d"));
      const k = s / 7;
      for (let j = 0; j < 7; j++)
        for (let i = 0; i < 7; i++) if ((i + j) % 2 === 0) els.push(<rect key={`${j}-${i}`} x={i * k + k * 0.2} y={j * k + k * 0.2} width={k * 0.6} height={k * 0.6} fill={cc} />);
      break;
    }
    case 10:
      els.push(D(s / 2, s / 2, s * 0.46, b, 0), D(s * 0.66, s * 0.38, s * 0.4, a, 1));
      break;
    case 11:
      els.push(D(0, s / 2, s / 2, b, 0), D(s, s / 2, s / 2, cc, 1));
      break;
    case 12:
      defs.push(
        <linearGradient id={id + "g"} key="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={cc} />
          <stop offset="1" stopColor={b} />
        </linearGradient>,
      );
      els.push(<path key="q" d={`M0 ${s} L0 0 A ${s} ${s} 0 0 1 ${s} ${s} Z`} fill={`url(#${id}g)`} />);
      break;
    case 13:
      for (let i = 0; i < 9; i++) els.push(<rect key={i} x={0} y={s * 0.1 + i * s * 0.09} width={s * (1 - i * 0.06)} height={s * 0.045} fill={b} opacity={1 - i / 10} />);
      break;
  }
  return (
    <g key={id}>
      <defs>
        <clipPath id={id + "c"}>
          <rect x={x} y={y} width={s} height={s} />
        </clipPath>
        {defs}
      </defs>
      <g clipPath={`url(#${id}c)`}>
        <rect x={x} y={y} width={s} height={s} fill={a} />
        <g transform={`translate(${x} ${y}) rotate(${rot} ${s / 2} ${s / 2})`}>{els}</g>
      </g>
    </g>
  );
};

export type PatternOpts = {
  /** 对比度：1 = 全对比（章节卡用 0.95），卡片底图用 0.42～0.5（低对比，字才看得清） */
  spread?: number;
  /** 放小纹样的格子比例，默认 0.5（卡片 0.42，章节卡 0.55） */
  density?: number;
};

/** 画一整张图案（比屏幕宽 3 格，任一整行都能左右错一格）。返回 SVG 元素 */
const buildPattern = (hue: Hue, seed: number, o: PatternOpts, S: number, W: number, H: number, uid: string) => {
  const spread = o.spread ?? 1, density = o.density ?? 0.5;
  const base = hue.t[2];
  const T = hue.t.map((c) => mix(base, c, spread));
  const cols = Math.ceil(W / S) + 3, rows = Math.ceil(H / S) + 1;
  const r = rng(seed * 7919 + 13);
  const out: React.ReactNode[] = [<rect key="bg" x={0} y={0} width={cols * S} height={rows * S} fill={T[1]} />];
  for (let j = -1; j < rows; j++)
    for (let i = -1; i < cols; i++) {
      const k = r();
      const cx = i * S + S, cy = j * S + S;
      if (k < 0.34) out.push(<circle key={`d${j}-${i}`} cx={cx} cy={cy} r={S} fill={T[Math.floor(r() * 4)]} />);
      else if (k < 0.5) out.push(<circle key={`e${j}-${i}`} cx={cx} cy={cy} r={S} fill={T[3]} />, <circle key={`f${j}-${i}`} cx={cx} cy={cy} r={S * 0.5} fill={T[0]} />);
    }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      if (r() > density) continue;
      const pick = () => T[Math.floor(r() * 5)];
      const a = pick();
      let b = pick();
      while (b === a) b = pick();
      let cc = pick();
      while (cc === b) cc = pick();
      out.push(motif(Math.floor(r() * MOTIF_KINDS), i * S, j * S, S, [a, b, cc, T[4]], r, `${uid}m${j}-${i}`));
    }
  return { body: out, width: cols * S, rows };
};

export type PatternFieldProps = PatternOpts & {
  hue: Hue;
  /** 种子：每张卡换一个，同一张卡的每一帧不变 */
  seed?: number;
  /** 第 j 行的水平偏移（px），夹在 ±1 格 */
  rowOffset?: (j: number) => number;
  /** 只画这些行（多色图案：每行一个色系时用） */
  only?: number[];
  /** 整体竖直偏移（px） */
  oy?: number;
  style?: React.CSSProperties;
};

/** 整屏方格图案，按行错位。背景、章节卡、转场都用它 */
export const PatternField: React.FC<PatternFieldProps> = ({ hue, seed = 1, spread, density, rowOffset, only, oy = 0, style }) => {
  const { W, H, S } = useGrid();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const pat = useMemo(() => buildPattern(hue, seed, { spread, density }, S, W, H, uid), [hue, seed, spread, density, S, W, H, uid]);
  const rows: React.ReactNode[] = [];
  for (let j = 0; j < pat.rows; j++) {
    if (only && !only.includes(j)) continue;
    const y = j * S + oy;
    if (y > H || y + S < 0) continue;
    const dx = clamp(rowOffset ? rowOffset(j) : 0, -S, S);
    rows.push(
      <g key={j} clipPath={`url(#${uid}r${j})`}>
        <use href={`#${uid}p`} x={-S + dx} y={oy} />
      </g>,
    );
  }
  return (
    <AbsoluteFill style={style}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <g id={`${uid}p`}>{pat.body}</g>
          {Array.from({ length: pat.rows }, (_, j) => (
            <clipPath id={`${uid}r${j}`} key={j}>
              <rect x={0} y={j * S + oy} width={W} height={S + 0.6} />
            </clipPath>
          ))}
        </defs>
        {rows}
      </svg>
    </AbsoluteFill>
  );
};

/**
 * 卡片底图："呼吸"的低对比图案：奇数行向右、偶数行向左以 sp px/s 漂移，外加每行固定的正弦偏移。
 * t = 镜头内秒数；step(j) 可以再加一层（比如章节卡每拍跳 1/4 格）。
 */
export const BreathingPattern: React.FC<PatternOpts & { hue: Hue; seed?: number; t: number; sp?: number; amp?: number; step?: (j: number) => number }> = ({
  hue, seed = 1, t, sp = 26, amp = 22, step, spread = 0.5, density = 0.42,
}) => {
  const { k } = useGrid();
  return (
    <PatternField
      hue={hue}
      seed={seed}
      spread={spread}
      density={density}
      rowOffset={(j) => ((j % 2 ? 1 : -1) * (t * sp) + Math.sin(j * 1.7 + seed) * amp) * k + (step ? step(j) : 0)}
    />
  );
};

/** 多色图案：每行一个色系（按 CYCLE 轮换），片头和多色章节用 */
export const MultiPattern: React.FC<{ hues: Hue[]; seed?: number; rowOffset: (j: number) => number; spread?: number }> = ({ hues, seed = 3, rowOffset, spread = 0.9 }) => {
  const { H, S } = useGrid();
  const rows = Math.ceil(H / S);
  return (
    <AbsoluteFill>
      {Array.from({ length: rows }, (_, j) => (
        <PatternField key={j} hue={hues[(j + seed) % hues.length]} seed={seed + j} spread={spread} density={0.5} only={[j]} rowOffset={rowOffset} />
      ))}
    </AbsoluteFill>
  );
};

/** 拍点上的"跳格"：beats 里每一拍，整行跳 1/4 格（奇偶行方向相反）。u = 镜头内拍数 */
export const beatStep = (u: number, S: number, beats: number[] = [4, 5, 6, 7], ease = (x: number) => 1 - 2 ** (-10 * clamp(x))) => (j: number) =>
  beats.reduce((v, b) => v + ease((u - b) / 0.35) * (u >= b ? 1 : 0) * (j % 2 ? 1 : -1) * S * 0.25, 0);
