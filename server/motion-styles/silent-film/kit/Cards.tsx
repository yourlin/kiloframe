// 字幕卡（黑卡 + 装饰艺术边框 + 字）、装饰边、遮罩镜头（钥匙孔、望远镜）、影院（幕布、脚灯）和整个放映外壳 SilentFilm。
import React, { useId } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { FilmPrint } from "./Film";
import { ss } from "./motion";
import { FILM, FONT, Gate, grey, Look, SF, useGate } from "./theme";

const sid = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "");

export type DecoLevel = 0 | 1 | 2;

export type DecoBorderProps = {
  /** 边框所在的盒子（胶片像素），默认整张卡 1440×1080 */
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  /** 0 = 一条粗框（喊叫），1 = 双线 + 阶梯折角 + 四角扇形 + 上下菱形（叙述），2 = 再加两侧藤蔓和小花（温柔） */
  level?: DecoLevel;
  color?: string;
  seed?: number;
};

/** 装饰艺术边框（SVG 元素，放在胶片坐标的 <svg> 里） */
export const DecoBorder: React.FC<DecoBorderProps> = ({
  x = 0,
  y = 0,
  w = FILM.W,
  h = FILM.H,
  level = 1,
  color = SF.cardFg,
  seed = 1,
}) => {
  const wob = (v: number, i: number) => v + Math.sin(i * 12.9898 + seed * 78.233) * 0.5;
  if (level === 0)
    return <rect x={x + 30} y={y + 30} width={w - 60} height={h - 60} fill="none" stroke={color} strokeWidth={9} />;
  const m1 = 34;
  const m2 = 52;
  const s = 34;
  const X0 = x + m2;
  const Y0 = y + m2;
  const X1 = x + w - m2;
  const Y1 = y + h - m2;
  const P: [number, number][] = [
    [X0 + s, Y0], [X1 - s, Y0], [X1 - s, Y0 + s * 0.5], [X1 - s * 0.5, Y0 + s * 0.5], [X1 - s * 0.5, Y0 + s], [X1, Y0 + s],
    [X1, Y1 - s], [X1 - s * 0.5, Y1 - s], [X1 - s * 0.5, Y1 - s * 0.5], [X1 - s, Y1 - s * 0.5], [X1 - s, Y1],
    [X0 + s, Y1], [X0 + s, Y1 - s * 0.5], [X0 + s * 0.5, Y1 - s * 0.5], [X0 + s * 0.5, Y1 - s], [X0, Y1 - s],
    [X0, Y0 + s], [X0 + s * 0.5, Y0 + s], [X0 + s * 0.5, Y0 + s * 0.5], [X0 + s, Y0 + s * 0.5],
  ];
  const inner = "M" + P.map((p) => p.join(" ")).join("L") + "Z";
  const fan = (cx: number, cy: number, a0: number, k: string) => {
    let d = "";
    for (let i = 0; i <= 6; i++) {
      const a = a0 + ((i / 6) * Math.PI) / 2;
      d += `M${cx + Math.cos(a) * 6} ${cy + Math.sin(a) * 6}L${cx + Math.cos(a) * 26} ${cy + Math.sin(a) * 26}`;
    }
    return (
      <g key={k}>
        <path d={d} stroke={color} strokeWidth={1.6} />
        <circle cx={cx} cy={cy} r={4} fill={color} />
      </g>
    );
  };
  const dia = (cx: number, cy: number, k: string) => (
    <g key={k}>
      <path d={`M${cx} ${cy - 11}L${cx + 16} ${cy}L${cx} ${cy + 11}L${cx - 16} ${cy}Z`} fill={color} />
      <path d={`M${cx - 120} ${cy}H${cx - 26}M${cx + 26} ${cy}H${cx + 120}`} stroke={color} strokeWidth={2} />
      <circle cx={cx - 132} cy={cy} r={3} fill={color} />
      <circle cx={cx + 132} cy={cy} r={3} fill={color} />
    </g>
  );
  const vines: React.ReactNode[] = [];
  if (level >= 2) {
    for (const side of [0, 1]) {
      const sx = side ? x + w - m2 - 26 : x + m2 + 26;
      const sg = side ? -1 : 1;
      const at = (u: number): [number, number] => [
        sx + Math.sin(u * Math.PI * 5) * 9 * sg,
        y + m2 + 70 + u * (h - 2 * m2 - 140),
      ];
      let d = "";
      for (let i = 0; i <= 60; i++) {
        const [xx, yy] = at(i / 60);
        d += `${i ? "L" : "M"}${xx.toFixed(1)} ${yy.toFixed(1)}`;
      }
      vines.push(<path key={`v${side}`} d={d} stroke={color} strokeWidth={1.5} fill="none" />);
      for (let k = 0; k < 5; k++) {
        const [xx, yy] = at((k + 0.5) / 5);
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          vines.push(
            <ellipse
              key={`f${side}${k}${p}`}
              cx={xx + Math.cos(a) * 5}
              cy={yy + Math.sin(a) * 5}
              rx={4.2}
              ry={2.4}
              transform={`rotate(${(a * 180) / Math.PI} ${xx + Math.cos(a) * 5} ${yy + Math.sin(a) * 5})`}
              fill={color}
            />,
          );
        }
        vines.push(<circle key={`c${side}${k}`} cx={xx} cy={yy} r={2} fill={SF.card} />);
      }
    }
  }
  return (
    <g strokeLinecap="square" fill="none">
      <rect x={wob(x + m1, 1)} y={wob(y + m1, 2)} width={w - 2 * m1} height={h - 2 * m1} stroke={color} strokeWidth={2.2} />
      <path d={inner} stroke={color} strokeWidth={5.5} />
      {fan(x + m1, y + m1, 0, "a")}
      {fan(x + w - m1, y + m1, Math.PI / 2, "b")}
      {fan(x + w - m1, y + h - m1, Math.PI, "c")}
      {fan(x + m1, y + h - m1, Math.PI * 1.5, "d")}
      {dia(x + w / 2, y + m2 + 30, "t")}
      {dia(x + w / 2, y + h - m2 - 30, "u")}
      {vines}
    </g>
  );
};

export type CardLine = {
  text: string;
  /** 字号（胶片像素，片窗高 1080）：片名 104～112，喊叫 128～150，叙述 76～80，小字 34～40 */
  size: number;
  /** 900 = 片名、喊叫；400 = 叙述、对白 */
  weight?: number;
  /** 斜体（叙述、对白、副标题） */
  italic?: boolean;
  /** 字距（像素） */
  spacing?: number;
  color?: string;
  /** 字下一条短横线 */
  rule?: boolean;
};

export type IntertitleProps = {
  lines: CardLine[];
  /** 装饰边：0 喊叫 / 1 叙述 / 2 温柔 */
  level?: DecoLevel;
  /** 喊叫时字抖动的秒数（0.35），抖动逐渐衰减 */
  shake?: number;
  /** 行距倍数（默认 1.28） */
  gap?: number;
  /** 整组字上下偏移（像素） */
  dy?: number;
  /** 字卡出现的帧（相对镜头），抖动从这里算起 */
  from?: number;
  seed?: number;
};

/** 字幕卡：铺满整个片窗的黑卡（放在 SilentFilm 里面，会一起被印片老化） */
export const Intertitle: React.FC<IntertitleProps> = ({ lines, level = 1, shake = 0, gap = 1.28, dy = 0, from = 0, seed = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = (frame - from) / fps;
  let sx = 0;
  let sy = 0;
  if (shake > 0) {
    const k = Math.max(0, 1 - t / shake);
    sx = Math.sin(t * 90) * 5 * k;
    sy = Math.cos(t * 77) * 4 * k;
  }
  const total = lines.reduce((s, l) => s + l.size * gap, 0);
  const fibres: React.ReactNode[] = [];
  for (let i = 0; i < 90; i++) {
    const a = Math.sin(i * 91.7) * 43758.5;
    const b = a - Math.floor(a);
    const c = Math.sin(i * 17.3) * 9631.1;
    const d = c - Math.floor(c);
    fibres.push(<rect key={i} x={b * FILM.W} y={d * FILM.H} width={1 + d * 2} height={1} fill={grey(0.5 + d * 0.3)} />);
  }
  return (
    <AbsoluteFill style={{ background: SF.card }}>
      <svg viewBox={`0 0 ${FILM.W} ${FILM.H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <g opacity={0.06}>{fibres}</g>
        <DecoBorder level={level} seed={seed} />
      </svg>
      <div
        style={{
          position: "absolute",
          left: 0,
          width: FILM.W,
          top: FILM.H / 2 - total / 2 + dy,
          transform: `translate(${sx}px, ${sy}px)`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        {lines.map((l, i) => (
          <div
            key={i}
            style={{
              height: l.size * gap,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: l.weight && l.weight >= 700 ? FONT.title : FONT.body,
              fontWeight: l.weight ?? 400,
              fontStyle: l.italic ? "italic" : "normal",
              fontSize: l.size,
              letterSpacing: l.spacing ?? (l.weight && l.weight >= 700 ? -1 : 1),
              color: l.color ?? SF.cardFg,
              whiteSpace: "nowrap",
              lineHeight: 1,
              // 粗黑再加一圈同色描边，接近旧版片名的厚重字重
              WebkitTextStroke: l.weight && l.weight >= 900 ? `${(l.size * 0.035).toFixed(1)}px ${l.color ?? SF.cardFg}` : undefined,
            }}
          >
            {l.text}
            {l.rule ? <div style={{ width: "70%", height: 2, background: l.color ?? SF.cardFg, marginTop: 10 }} /> : null}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

export type MaskKind = "keyhole" | "binoculars";

/** 遮罩镜头（主观视角）：钥匙孔或望远镜，外面全黑。x, y 中心，size 大小（胶片像素）。放在 FilmScene 的最后 */
export const MaskShot: React.FC<{ kind: MaskKind; x?: number; y?: number; size?: number }> = ({
  kind,
  x = FILM.W / 2,
  y = FILM.H / 2,
  size = 420,
}) => {
  const id = sid(useId());
  const big = `M-50 -50H${FILM.W + 50}V${FILM.H + 50}H-50Z`;
  let hole = "";
  if (kind === "keyhole") {
    const r = size * 0.32;
    const cy = y - size * 0.18;
    hole =
      `M${x - r} ${cy}A${r} ${r} 0 1 1 ${x + r * 0.45} ${cy + r * 0.89}` +
      `L${x + size * 0.3} ${y + size * 0.55}L${x - size * 0.3} ${y + size * 0.55}L${x - r * 0.45} ${cy + r * 0.89}` +
      `A${r} ${r} 0 0 1 ${x - r} ${cy}Z`;
  } else {
    const r = size * 0.5;
    const dx = r * 0.78;
    hole =
      `M${x - dx - r} ${y}A${r} ${r} 0 1 0 ${x - dx + r} ${y}A${r} ${r} 0 1 0 ${x - dx - r} ${y}Z` +
      `M${x + dx - r} ${y}A${r} ${r} 0 1 0 ${x + dx + r} ${y}A${r} ${r} 0 1 0 ${x + dx - r} ${y}Z`;
  }
  return (
    <g>
      <defs>
        <filter id={`${id}f`}>
          <feGaussianBlur stdDeviation={kind === "binoculars" ? 10 : 4} />
        </filter>
        <mask id={`${id}m`}>
          <path d={big} fill="#fff" />
          <path d={hole} fill="#000" filter={`url(#${id}f)`} fillRule="nonzero" />
        </mask>
      </defs>
      <path d={big} fill="rgb(8,7,6)" mask={`url(#${id}m)`} />
    </g>
  );
};

/** 一块天鹅绒幕布：n 道褶，每道横向渐变；near 方向的褶受银幕溢光更亮 */
const Drape: React.FC<{ x0: number; x1: number; H: number; spill: number; side: -1 | 1; n?: number; id: string }> = ({
  x0,
  x1,
  H,
  spill,
  side,
  n = 7,
  id,
}) => {
  const cw = (x1 - x0) / n;
  const folds: React.ReactNode[] = [];
  const grads: React.ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const near = side < 0 ? (i + 1) / n : 1 - i / n;
    const L = 0.05 + spill * 0.22 * Math.pow(near, 1.4);
    const c = (k1: number, k2: number, k3: number) =>
      `rgb(${Math.min(255, Math.floor(L * 255 * k1))},${Math.floor(L * 255 * k2)},${Math.floor(L * 255 * k3)})`;
    grads.push(
      <linearGradient key={i} id={`${id}${i}`} x1={0} x2={1} y1={0} y2={0}>
        <stop offset={0} stopColor={c(1.55, 0.6, 0.48)} />
        <stop offset={0.5} stopColor={c(0.4, 0.16, 0.13)} />
        <stop offset={1} stopColor={c(1.35, 0.52, 0.42)} />
      </linearGradient>,
    );
    folds.push(<rect key={i} x={x0 + i * cw} y={0} width={cw + 1} height={H} fill={`url(#${id}${i})`} />);
  }
  return (
    <g>
      <defs>
        {grads}
        <linearGradient id={`${id}sh`} x1={0} x2={0} y1={0} y2={1}>
          <stop offset={0} stopColor="#000" stopOpacity={0.75} />
          <stop offset={0.25} stopColor="#000" stopOpacity={0.2} />
          <stop offset={0.8} stopColor="#000" stopOpacity={0.15} />
          <stop offset={1} stopColor="#000" stopOpacity={0.7} />
        </linearGradient>
      </defs>
      {folds}
      <rect x={x0} y={0} width={x1 - x0} height={H} fill={`url(#${id}sh)`} />
    </g>
  );
};

export type TheatreProps = {
  /** 银幕溢光 0～1：亮画面 0.5～0.6，黑字卡 0.3 */
  spill?: number;
  /** 幕布开合 0（合上）～1（全开） */
  open?: number;
};

/** 影院：片窗两侧的天鹅绒幕布（竖屏时加顶上的垂帘和台口），open < 1 时幕布从两边合拢盖住银幕，并亮起脚灯 */
export const Theatre: React.FC<TheatreProps & { layer: "back" | "front" }> = ({ spill = 0.45, open = 1, layer }) => {
  const id = sid(useId());
  const g: Gate = useGate();
  const { W, H } = g;
  if (layer === "back") {
    return (
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
        <rect x={0} y={0} width={W} height={H} fill={SF.house} />
        <Drape x0={0} x1={g.x} H={H} spill={spill} side={-1} n={g.portrait ? 2 : 7} id={`${id}l`} />
        <Drape x0={g.x + g.w} x1={W} H={H} spill={spill} side={1} n={g.portrait ? 2 : 7} id={`${id}r`} />
        {g.portrait ? (
          <>
            {/* 顶上的垂帘：竖褶 + 扇贝形下沿 */}
            <Drape x0={0} x1={W} H={g.y - H * 0.02} spill={spill * 0.7} side={-1} n={12} id={`${id}v`} />
            <path
              d={
                `M0 ${g.y - H * 0.02}` +
                Array.from({ length: 6 }, (_, i) => {
                  const a = (W / 6) * i;
                  const b = (W / 6) * (i + 1);
                  return `Q${(a + b) / 2} ${g.y + H * 0.03} ${b} ${g.y - H * 0.02}`;
                }).join("") +
                `V${g.y - H * 0.06}H0Z`
              }
              fill="rgb(30,10,8)"
            />
            {/* 台口和舞台地板 */}
            <rect x={0} y={g.y + g.h + H * 0.015} width={W} height={H} fill="rgb(14,9,7)" />
            <rect x={0} y={g.y + g.h + H * 0.015} width={W} height={H * 0.006} fill="rgb(60,36,22)" />
          </>
        ) : null}
      </svg>
    );
  }
  const cover = (1 - open) * (W / 2 + 10);
  if (cover < 1) return null;
  return (
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
      <defs>
        <radialGradient id={`${id}fl`} gradientUnits="userSpaceOnUse" cx={W / 2} cy={H + 120} r={Math.max(W, H) * 0.66}>
          <stop offset={0} stopColor="rgb(255,170,110)" stopOpacity={0.42} />
          <stop offset={0.55} stopColor="rgb(170,70,50)" stopOpacity={0.16} />
          <stop offset={1} stopColor="#000" stopOpacity={0} />
        </radialGradient>
        <linearGradient id={`${id}el`} x1={1} x2={0} y1={0} y2={0}>
          <stop offset={0} stopColor="#000" stopOpacity={0.55} />
          <stop offset={1} stopColor="#000" stopOpacity={0} />
        </linearGradient>
        <linearGradient id={`${id}er`} x1={0} x2={1} y1={0} y2={0}>
          <stop offset={0} stopColor="#000" stopOpacity={0.55} />
          <stop offset={1} stopColor="#000" stopOpacity={0} />
        </linearGradient>
      </defs>
      <g transform={`translate(${cover - W / 2} 0)`}>
        <Drape x0={0} x1={W / 2} H={H} spill={Math.max(0.55, spill)} side={-1} id={`${id}a`} />
      </g>
      <g transform={`translate(${W - cover} 0)`}>
        <Drape x0={0} x1={W / 2} H={H} spill={Math.max(0.55, spill)} side={1} id={`${id}b`} />
      </g>
      {/* 脚灯：暖光从舞台沿往上洗幕布 */}
      <g style={{ mixBlendMode: "screen" }}>
        <rect x={0} y={0} width={cover} height={H} fill={`url(#${id}fl)`} />
        <rect x={W - cover} y={0} width={cover} height={H} fill={`url(#${id}fl)`} />
      </g>
      {/* 幕布前沿的软阴影 */}
      <rect x={cover} y={0} width={60} height={H} fill={`url(#${id}el)`} transform={`translate(-60 0)`} />
      <rect x={W - cover} y={0} width={60} height={H} fill={`url(#${id}er)`} transform={`translate(0 0)`} />
    </svg>
  );
};

export type SilentFilmProps = {
  /** 印片参数，常用 LOOKS.* */
  look: Look;
  /** 幕布开合 0～1（默认 1 全开） */
  curtain?: number;
  /** 光圈（胶片坐标） */
  iris?: { x: number; y: number; r: number; feather?: number };
  /** 唯一的颜色：保留色相的一层（胶片坐标的 SVG 元素） */
  colour?: React.ReactNode;
  /** 银幕溢光（默认 0.45；黑字卡用 0.3） */
  spill?: number;
  /** 片窗里的画面：FilmScene 或 Intertitle */
  children?: React.ReactNode;
};

/** 放映外壳：影院幕布 + 圆角片窗（暗边）+ 印片。每一镜都从它开始 */
export const SilentFilm: React.FC<SilentFilmProps> = ({ look, curtain = 1, iris, colour, spill = 0.45, children }) => {
  const g = useGate();
  const rad = 22 * g.scale;
  return (
    <AbsoluteFill style={{ background: SF.house }}>
      <Theatre layer="back" spill={spill} />
      <div
        style={{
          position: "absolute",
          left: g.x,
          top: g.y,
          width: g.w,
          height: g.h,
          borderRadius: rad,
          overflow: "hidden",
          background: "#000",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: FILM.W,
            height: FILM.H,
            transform: `scale(${g.scale})`,
            transformOrigin: "0 0",
          }}
        >
          <FilmPrint look={look} iris={iris} colour={colour}>
            {children}
          </FilmPrint>
        </div>
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: rad,
            boxShadow: `inset 0 0 ${14 * g.scale}px ${4 * g.scale}px rgba(0,0,0,0.75)`,
          }}
        />
      </div>
      <Theatre layer="front" spill={spill} open={curtain} />
    </AbsoluteFill>
  );
};

/** 幕布开合进度：开场 start 秒开始拉开，结尾 end 秒开始合上，各约 1.1 秒（smoothstep） */
export const curtainAt = (t: number, start: number | null, end: number | null, dur = 1.1) => {
  let v = 1;
  if (start !== null) v = Math.min(v, ss((t - start) / dur));
  if (end !== null) v = Math.min(v, 1 - ss((t - end) / dur));
  return v;
};

/** 光圈打开：从 start 秒起 dur 秒内由 6px 开到全开（smoothstep），圆心 x, y（胶片坐标） */
export const irisOpen = (t: number, start: number, dur: number, x: number, y: number) => ({
  x,
  y,
  r: 6 + ss((t - start) / dur) * 1900,
});

/**
 * 光圈收拢：start 起 close 秒收到半开 hold 半径（默认 190）并停 holdDur 秒（角色看观众、眨眼），再 shut 秒合上。
 * 旧版按节拍：收 2 拍、停 1.3 拍、合 0.6 拍。
 */
export const irisClose = (
  t: number,
  start: number,
  x: number,
  y: number,
  o: { close?: number; hold?: number; holdDur?: number; shut?: number } = {},
) => {
  const close = o.close ?? 1.7;
  const hold = o.hold ?? 190;
  const holdDur = o.holdDur ?? 1.1;
  const shut = o.shut ?? 0.5;
  const full = 1900;
  const b = t - start;
  let r: number;
  if (b < close) r = full - (full - hold) * ss(b / close);
  else if (b < close + holdDur) r = hold;
  else r = hold * (1 - ss((b - close - holdDur) / shut));
  return { x, y, r: Math.max(0.5, r) };
};
