// 装饰艺术组件库 · 金线字（单线字描出）和灯泡招牌（任意文字 → 均匀排布的灯泡，可一盏盏点亮、追光）。
import React from "react";
import { C, clamp, lerp, mix, rgba, seg, ss } from "./theme";
import { Pt, toD, polyLen } from "./geom";
import { GLine, GoldGradient, useUid } from "./Gold";
import { layoutGlyphs } from "./glyphs";

export type DecoLettersProps = {
  text: string;
  /** 锚点：align=middle 时是中心，start 时是左端；y 是字的垂直中心 */
  x: number;
  y: number;
  /** 字高 px */
  size: number;
  align?: "start" | "middle" | "end";
  /** 字距（字高的比例） */
  track?: number;
  /** 竖向拉高（数字常用 1.3～1.45） */
  sy?: number;
  sx?: number;
  /** 线宽 px，默认字高 × 0.07 */
  w?: number;
  /** 0→1 逐字描出（每个字描 stagger 的时长，相邻字错开） */
  draw?: number;
  /** 描出时相邻两个字重叠的比例 0..1（0 = 一个写完再写下一个，默认 0.6） */
  overlap?: number;
  /** 内嵌双线（Limelight 式的内线）：间距 px */
  inline?: number;
  glow?: number;
  sheen?: number;
  color?: string | null;
  alpha?: number;
};

/** 金线字：大写字母、数字用几何单线描出，可逐字描金、扫光、发光。量出来的总宽用 measureDecoLetters */
export const DecoLetters: React.FC<DecoLettersProps> = ({
  text, x, y, size, align = "middle", track = 0.28, sy = 1, sx = 1, w, draw = 1, overlap = 0.6, inline = 0, glow = 0, sheen = 0.4, color = null, alpha = 1,
}) => {
  const L = layoutGlyphs(text, size, { track, sx, sy });
  const x0 = align === "middle" ? x - L.width / 2 : align === "end" ? x - L.width : x;
  const y0 = y - L.height / 2;
  const n = L.letters.length;
  const lw = w ?? size * 0.07;
  const span = 1 / (1 + (n - 1) * (1 - overlap));
  const bb: [number, number, number, number] = [x0, y0 - size * 0.3, x0 + L.width, y0 + L.height * 1.3];
  return (
    <g opacity={alpha}>
      {L.letters.map((le, i) => {
        const st = i * span * (1 - overlap);
        const p = clamp((draw - st) / span);
        if (p <= 0) return null;
        const total = le.strokes.reduce((a, s) => a + polyLen(s), 0) || 1;
        let acc = 0;
        return (
          <g key={i}>
            {le.strokes.map((s, j) => {
              const len = polyLen(s);
              const f = clamp((p * total - acc) / (len || 1));
              acc += len;
              const pts = s.map(([a, b]) => [a + x0, b + y0] as Pt);
              const dot = len < size * 0.08;
              return (
                <GLine key={j} pts={pts} w={lw} part={dot ? (f > 0 ? 1 : 0) : f} glow={glow} sheen={sheen} color={color} bb={bb} cap={dot ? "round" : "square"} double={inline} />
              );
            })}
          </g>
        );
      })}
    </g>
  );
};

/** 金线字排出来的宽度 px */
export const measureDecoLetters = (text: string, size: number, track = 0.28, sx = 1) => layoutGlyphs(text, size, { track, sx }).width;

// ---------- 灯泡招牌 ----------
export type Bulb = { x: number; y: number; li: number; bi: number; gi: number };
export type SignLayout = { letters: { ch: string; x: number; w: number; strokes: Pt[][]; bulbs: Bulb[] }[]; width: number; height: number; count: number; spacing: number; size: number };

/** 文字 → 灯泡布局：沿单线字的笔画每 spacing px 放一盏（左上角在 (0,0)）。spacing 默认字高 × 0.085 */
export function buildSign(text: string, size: number, { spacing = null as number | null, track = 0.34 } = {}): SignLayout {
  const L = layoutGlyphs(text, size, { track });
  const sp = spacing ?? size * 0.085;
  let gi = 0;
  const letters = L.letters.map((le, li) => {
    const pts: Pt[] = [];
    for (const s of le.strokes) {
      pts.push([s[0][0], s[0][1]]);
      let acc = 0;
      for (let i = 1; i < s.length; i++) {
        const a = s[i - 1],
          b = s[i];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (d <= 0) continue;
        let t0 = 0;
        while (acc + d * (1 - t0) >= sp) {
          t0 += (sp - acc) / d;
          pts.push([lerp(a[0], b[0], t0), lerp(a[1], b[1], t0)]);
          acc = 0;
        }
        acc += d * (1 - t0);
      }
      const last = s[s.length - 1],
        lp = pts[pts.length - 1];
      if (lp && Math.hypot(last[0] - lp[0], last[1] - lp[1]) > sp * 0.55) pts.push([last[0], last[1]]);
    }
    const bulbs: Bulb[] = [];
    for (const p of pts) {
      if (bulbs.some((b) => Math.hypot(b.x - p[0], b.y - p[1]) < sp * 0.62)) continue;
      bulbs.push({ x: p[0], y: p[1], li, bi: bulbs.length, gi: 0 });
    }
    bulbs.forEach((b) => (b.gi = gi++));
    return { ...le, bulbs };
  });
  return { letters, width: L.width, height: L.height, count: gi, spacing: sp, size };
}

/** 亮度函数：(字序号, 字内灯序号, 全局灯序号) → 0（暗）..1（亮），>1 是点亮瞬间的过亮 */
export type LitFn = (li: number, bi: number, gi: number) => number;
export const litAll = (v: number): LitFn => () => v;

/**
 * 字 i 在 times[i] 秒点亮：先 0.05 秒从 0.3 升起，1.6 倍过亮，flash（0.18 秒）内回落到 1；
 * chaseFrom 秒以后追光（每秒 chaseSpeed 盏，周期 chaseLen，暗灯 1-chaseDim）。t 是当前秒。
 */
export function litSequence(t: number, times: number[], { flash = 0.18, chaseFrom = Infinity, chaseSpeed = 14, chaseLen = 5, chaseDim = 0.35 } = {}): LitFn {
  return (li, _bi, gi) => {
    const t0 = times[li];
    if (t0 == null || t < t0) return 0;
    const dt = t - t0;
    let v = dt < flash ? 1 + 0.6 * (1 - dt / flash) : 1;
    if (dt < 0.05) v *= (dt / 0.05) * 0.7 + 0.3;
    if (t >= chaseFrom) {
      const ph = (((gi - (t - chaseFrom) * chaseSpeed) % chaseLen) + chaseLen) % chaseLen;
      v = ph < 1.5 ? 1.25 : 1 - chaseDim;
    }
    return v;
  };
}
/** 倒着熄灭：字 i 在 times[i] 秒熄灭（"灯一盏盏灭掉"的结尾） */
export function litOff(t: number, times: number[]): LitFn {
  return (li) => {
    const t0 = times[li];
    if (t0 == null) return 1;
    return t < t0 ? 1 : 1 - ss(seg(t, t0, t0 + 0.12));
  };
}

export type BulbSignProps = {
  sign: SignLayout;
  /** 左上角 */
  x: number;
  y: number;
  scale?: number;
  lit?: LitFn;
  /** 灯泡背后的珐琅槽字（金边 + 深色槽） */
  channel?: boolean;
  enamel?: string;
  /** 灯泡颜色（默认暖白；给 hex 就是"唯一的颜色"） */
  color?: string | null;
  bulbR?: number;
  haloK?: number;
};

/** 灯泡招牌：金边珐琅槽字 + 灯座 + 暗玻璃/亮灯芯 + 每盏灯的光晕和每个字的大光晕 */
export const BulbSign: React.FC<BulbSignProps> = ({ sign, x, y, scale = 1, lit = litAll(1), channel = true, enamel = "#1a0c10", color = null, bulbR, haloK = 1.3 }) => {
  const id = useUid("bs");
  const s = scale,
    sp = sign.spacing,
    br = (bulbR ?? sp * 0.3) * s;
  const glowC = color ?? "#ffc45c";
  const levels = sign.letters.map((le) => {
    let a = 0;
    le.bulbs.forEach((b) => (a += clamp(lit(b.li, b.bi, b.gi), 0, 1.4)));
    return le.bulbs.length ? a / le.bulbs.length : 0;
  });
  const core = color ? mix(color, "#ffffff", 0.75) : C.bulbCore,
    mid = color ?? C.bulb;
  return (
    <g transform={`translate(${x} ${y})`}>
      <defs>
        <GoldGradient id={id + "g"} box={[0, 0, sign.width * s, sign.height * s]} sheen={0.35} />
        <radialGradient id={id + "h"}>
          <stop offset={0} stopColor={glowC} stopOpacity={0.7} />
          <stop offset={0.35} stopColor={glowC} stopOpacity={0.22} />
          <stop offset={1} stopColor={glowC} stopOpacity={0} />
        </radialGradient>
        <radialGradient id={id + "L"}>
          <stop offset={0} stopColor={glowC} stopOpacity={0.34} />
          <stop offset={1} stopColor={glowC} stopOpacity={0} />
        </radialGradient>
        <radialGradient id={id + "d"} cx={0.32} cy={0.32} r={0.75}>
          <stop offset={0} stopColor="#4a3a2c" />
          <stop offset={0.5} stopColor="#1c1510" />
          <stop offset={1} stopColor="#0b0806" />
        </radialGradient>
      </defs>
      {channel &&
        sign.letters.map((le, li) => {
          const d = le.strokes.map((st) => toD(st.map(([a, b]) => [a * s, b * s] as Pt))).join("");
          return (
            <g key={"c" + li} fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={d} stroke={`url(#${id}g)`} strokeWidth={sp * 1.25 * s + Math.max(4.4, sp * 0.5 * s)} />
              <path d={d} stroke={mix(enamel, "#5a2a14", clamp(levels[li]) * 0.8)} strokeWidth={sp * 1.25 * s} />
            </g>
          );
        })}
      <g style={{ mixBlendMode: "screen" }}>
        {sign.letters.map((le, li) => {
          const lv = clamp(levels[li]);
          if (lv <= 0.01) return null;
          const R = Math.max(le.w, sign.size) * 0.9 * s;
          return <circle key={"L" + li} cx={(le.x + le.w / 2) * s} cy={sign.height * 0.5 * s} r={R} fill={`url(#${id}L)`} opacity={lv} />;
        })}
        {sign.letters.map((le) =>
          le.bulbs.map((b) => {
            const v = clamp(lit(b.li, b.bi, b.gi), 0, 1.6);
            if (v <= 0.02) return null;
            const hr = br * (3.2 + 1.6 * Math.max(0, v - 1)) * haloK;
            return <circle key={"h" + b.gi} cx={b.x * s} cy={b.y * s} r={hr} fill={`url(#${id}h)`} opacity={Math.min(1, v)} />;
          }),
        )}
      </g>
      {sign.letters.map((le) =>
        le.bulbs.map((b) => {
          const v = clamp(lit(b.li, b.bi, b.gi), 0, 1.6);
          const X = b.x * s,
            Y = b.y * s;
          const on = v > 0.02;
          const vv = Math.min(1, v);
          return (
            <g key={"b" + b.gi}>
              <circle cx={X} cy={Y} r={br * 1.28} fill="#2a1d0c" stroke={v > 0.05 ? C.gold2 : "#7a5e2a"} strokeWidth={Math.max(1, br * 0.24)} />
              {on ? (
                <>
                  <circle cx={X} cy={Y} r={br} fill={mix("#3a2a18", mid, vv)} />
                  <circle cx={X} cy={Y} r={br * 0.6} fill={core} opacity={0.6 + 0.4 * vv} />
                </>
              ) : (
                <>
                  <circle cx={X} cy={Y} r={br} fill={`url(#${id}d)`} />
                  <circle cx={X - br * 0.35} cy={Y - br * 0.38} r={br * 0.22} fill={rgba("#fff0d2", 0.35)} />
                </>
              )}
            </g>
          );
        }),
      )}
    </g>
  );
};
