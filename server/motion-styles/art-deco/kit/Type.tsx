// 装饰艺术组件库 · 字和数字：标题牌、高瘦数字、年份徽章、楼层徽章、半圆表盘、时钟、字幕牌。
import React from "react";
import { useVideoConfig } from "remotion";
import { measureText } from "@remotion/layout-utils";
import { C, FONT_CJK, TAU, back, clamp, eio, eo, lerp, mix, seg, ss } from "./theme";
import { Pt, toD, arcPts, plaquePts, octPts } from "./geom";
import { GLine, GoldText, GoldGradient, useUid } from "./Gold";
import { Sunburst, Fan, Sparkle, Glow } from "./Ornaments";
import { DecoLetters, measureDecoLetters } from "./Letters";
import { canDraw } from "./glyphs";
import { SAFE, safeCenterX } from "../../slate/captions";

/** 单线字的字高 = 字号 × 0.72（和 CJK 字的视觉大小对齐） */
export const CAP = 0.72;

/** 一段字的宽度 px：能用单线字画的按单线字量，否则按 Noto Sans CJK SC 量 */
export function textWidth(text: string, size: number, { track = 0, weight = 300 }: { track?: number; weight?: number } = {}) {
  if (canDraw(text)) return measureDecoLetters(text, size * CAP, 0.28 + track / (size * CAP));
  return measureText({ text, fontFamily: FONT_CJK, fontSize: size, fontWeight: String(weight), letterSpacing: `${track}px` }).width;
}

/** 一段金字：拉丁大写和数字自动用单线金线字，中文用 Noto Sans CJK SC 金渐变字。y 是字的垂直中心 */
export const DecoText: React.FC<{
  text: string;
  x: number;
  y: number;
  size: number;
  align?: "start" | "middle" | "end";
  /** 字距 px */
  track?: number;
  weight?: number;
  sheen?: number;
  sy?: number;
  alpha?: number;
  /** 单线字的描出进度 */
  draw?: number;
  glow?: number;
  color?: string | null;
  /** 强制用 CJK 字体（小标签常用） */
  cjk?: boolean;
}> = ({ text, x, y, size, align = "middle", track, weight = 300, sheen = 0.4, sy = 1, alpha = 1, draw = 1, glow = 0, color = null, cjk = false }) => {
  if (!cjk && canDraw(text)) {
    const cap = size * CAP;
    return (
      <DecoLetters text={text} x={x} y={y} size={cap} sy={sy} align={align} track={track != null ? 0.28 + track / cap : 0.28} sheen={sheen} alpha={alpha} draw={draw} glow={glow} color={color} w={Math.max(1.4, cap * (weight >= 500 ? 0.1 : 0.07))} />
    );
  }
  return <GoldText text={text} x={x} y={y} size={size} sy={sy} align={align} track={track ?? size * 0.2} weight={weight} sheen={sheen} alpha={alpha * clamp(draw * 1.5)} baseline="middle" fill={color ?? undefined} />;
};

export type TitleBarProps = {
  text: string;
  cx: number;
  cy: number;
  /** 入场 0→1：点 → 中线 → 牌子从中线上下展开 → 字从中线升起 → 两翼和扇形弹出 + 闪光 */
  p?: number;
  /** 出场 0→1（倒着收回成一条线、一个点） */
  out?: number;
  /** 字号 px（1080 高时旧版 76） */
  size?: number;
  /** 字距 px */
  track?: number;
  /** 小副标题（宽字距） */
  sub?: string | null;
  subSize?: number;
  wings?: boolean;
  pad?: number;
  /** 不给时随 p 自动扫光 */
  sheen?: number;
  fillBar?: boolean;
  /** 字重：500 以上单线字用粗线（字高 × 0.1），默认 500 */
  weight?: number;
};

/** 金色阶梯标题牌：标题、章节名、片尾都用它。返回占位 {w,h} 不需要 */
export const TitleBar: React.FC<TitleBarProps> = ({ text, cx, cy, p = 1, out = 0, size = 76, track = 6, sub = null, subSize, wings = true, pad, sheen, fillBar = true, weight = 500 }) => {
  const id = useUid("tb");
  const k = p * (1 - out);
  if (k <= 0) return null;
  const ssz = subSize ?? size * 0.34;
  const tw = Math.max(textWidth(text, size, { track }), sub ? textWidth(sub, ssz, { track: ssz * 0.45, weight: 600 }) : 0);
  const padX = pad ?? size * 0.9;
  const W = tw + padX * 2,
    H = size * (sub ? 2.05 : 1.45);
  const lineP = ss(seg(k, 0, 0.35)),
    open = eio(seg(k, 0.22, 0.6)),
    txt = ss(seg(k, 0.42, 0.85)),
    orn = back(seg(k, 0.62, 1));
  const sh = sheen ?? lerp(-0.2, 1.2, seg(p, 0.45, 1));
  const wingL = Math.min(W * 0.16, size * 1.9);
  const lw = W * 0.5 * lineP + (wings ? wingL * orn : 0);
  const hh = (H / 2) * open;
  const s = hh * 2 * 0.16,
    ex = W / 2 + 2 * s + 10;
  const bb: [number, number, number, number] = [cx - W / 2, cy - hh, cx + W / 2, cy + hh];
  return (
    <g>
      {lineP > 0 && <Glow x={cx} y={cy} r={60 + 200 * lineP} color="#ffcf7a" a={0.25 * (1 - open * 0.6)} />}
      {lineP > 0 && open < 0.98 && <GLine pts={[[cx - lw, cy], [cx + lw, cy]]} w={2.2} glow={0.6 * (1 - open)} />}
      {open > 0 && (
        <>
          <defs>
            <linearGradient id={id + "f"} gradientUnits="userSpaceOnUse" x1={0} y1={cy - hh} x2={0} y2={cy + hh}>
              <stop offset={0} stopColor="#16120c" />
              <stop offset={0.5} stopColor="#050403" />
              <stop offset={1} stopColor="#16120c" />
            </linearGradient>
            <clipPath id={id + "c"}>
              <rect x={cx - W} y={cy - hh + 3} width={W * 2} height={Math.max(0, hh * 2 - 6)} />
            </clipPath>
          </defs>
          {fillBar && <path d={toD(plaquePts(cx, cy, W, hh * 2, 0.16), true)} fill={`url(#${id}f)`} />}
          <GLine pts={plaquePts(cx, cy, W, hh * 2, 0.16)} w={2.6} closed bb={bb} sheen={0.3 + sh * 0.4} />
          {hh > 14 && <GLine pts={plaquePts(cx, cy, W - 22, Math.max(2, hh * 2 - 22), 0.16)} w={1.2} closed bb={bb} sheen={0.5} />}
          {wings &&
            orn > 0 &&
            [-1, 1].map((sg) => (
              <g key={sg}>
                {[0, 1, 2].map((i) => {
                  const y = cy + (i - 1) * hh * 0.32,
                    L = wingL * (i % 2 ? 0.7 : 1) * orn;
                  return <GLine key={i} pts={[[cx + sg * ex, y], [cx + sg * (ex + L), y]]} w={i === 1 ? 2 : 1.2} />;
                })}
                <Fan cx={cx + sg * (ex + wingL * orn + 16)} cy={cy} r={Math.min(22, size * 0.3) * orn} a0={sg > 0 ? -Math.PI / 2 : Math.PI / 2} a1={sg > 0 ? Math.PI / 2 : Math.PI * 1.5} ribs={5} open={clamp(orn)} ring={0.3} />
              </g>
            ))}
          {txt > 0 && (
            <g clipPath={`url(#${id}c)`}>
              <DecoText text={text} x={cx} y={cy + (sub ? -size * 0.3 : 0) + (1 - txt) * size * 0.5} size={size} track={track} weight={canDraw(text) ? weight : 300} sheen={sh} alpha={txt} glow={0.25} />
              {sub && <DecoText text={sub} x={cx} y={cy + size * 0.55 + (1 - txt) * size * 0.3} size={ssz} track={ssz * 0.45} weight={600} sheen={sh + 0.2} alpha={txt} cjk={!canDraw(sub)} />}
            </g>
          )}
        </>
      )}
      {orn > 0.6 && out < 0.2 && <Sparkle x={cx + W / 2 - 8} y={cy - hh + 4} r={24 * (1 - Math.abs(seg(p, 0.8, 1) - 0.5) * 2)} />}
    </g>
  );
};

/** 高瘦数字：单线字竖向拉高 sy（默认 1.45）+ 上下各一组双细线。y 是数字中心 */
export const DecoDigits: React.FC<{ text: string; x: number; y: number; size: number; align?: "start" | "middle" | "end"; rules?: boolean; sheen?: number; sy?: number; alpha?: number; draw?: number; color?: string | null }> = ({
  text, x, y, size, align = "middle", rules = true, sheen = 0.4, sy = 1.45, alpha = 1, draw = 1, color = null,
}) => {
  const cap = size * CAP;
  const w = measureDecoLetters(text, cap, 0.22);
  const x0 = align === "middle" ? x - w / 2 : align === "end" ? x - w : x;
  const hh = (cap * sy) / 2;
  return (
    <g opacity={alpha}>
      <DecoLetters text={text} x={x} y={y} size={cap} sy={sy} align={align} track={0.22} sheen={sheen} draw={draw} color={color} w={Math.max(1.4, cap * 0.075)} />
      {rules &&
        [-1, 1].map((sg) => {
          const d = sg * (hh + size * 0.16);
          return (
            <g key={sg}>
              <GLine pts={[[x0 - 8, y + d], [x0 + w + 8, y + d]]} w={1.6} />
              <GLine pts={[[x0 - 8, y + d + sg * 6], [x0 + w + 8, y + d + sg * 6]]} w={0.9} />
            </g>
          );
        })}
    </g>
  );
};

/** 年份菱形徽章：上两位 / 细线 / 下两位，背后放射线。p 0→1 入场（easeOut） */
export const YearBadge: React.FC<{ year: string; cx: number; cy: number; r: number; p?: number; sheen?: number; rays?: boolean }> = ({ year, cx, cy, r, p = 1, sheen = 0.4, rays = true }) => {
  const id = useUid("yb");
  const a = year.slice(0, 2),
    b = year.slice(2);
  const k = eo(p);
  if (k <= 0) return null;
  const d = r * k;
  const pts: Pt[] = [[cx, cy - d], [cx + d * 0.82, cy], [cx, cy + d], [cx - d * 0.82, cy], [cx, cy - d]];
  const al = ss(seg(p, 0.4, 0.9));
  return (
    <g>
      <defs>
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={Math.max(1, d)}>
          <stop offset={0} stopColor="#1b150d" />
          <stop offset={1} stopColor="#050403" />
        </radialGradient>
      </defs>
      {rays && <Sunburst cx={cx} cy={cy} rays={40} r0={r * 1.05} r1={r * (1.05 + 0.5 * k)} w={1.6} alpha={0.9 * k} />}
      <path d={toD(pts, true)} fill={`url(#${id})`} />
      <GLine pts={pts} w={2.6} glow={0.3} />
      <GLine pts={pts.map(([x, y]) => [cx + (x - cx) * 0.88, cy + (y - cy) * 0.88] as Pt)} w={1.1} />
      {al > 0 && (
        <>
          <DecoDigits text={a} x={cx} y={cy - r * 0.3} size={r * 0.42} sy={1.3} rules={false} sheen={sheen} alpha={al} />
          <GLine pts={[[cx - r * 0.42, cy], [cx + r * 0.42, cy]]} w={1.6} alpha={al} />
          <DecoDigits text={b} x={cx} y={cy + r * 0.3} size={r * 0.42} sy={1.3} rules={false} sheen={sheen + 0.2} alpha={al} />
        </>
      )}
    </g>
  );
};

/** 楼层 / 章节徽章：外放射短线 + 双金圈 + 阶梯冠饰 + 数字（可配一行小字）。lit 0..1 背后暖金辉光 */
export const FloorMedallion: React.FC<{ label: string; cx: number; cy: number; r: number; sheen?: number; sub?: string | null; alpha?: number; lit?: number; draw?: number }> = ({
  label, cx, cy, r, sheen = 0.4, sub = null, alpha = 1, lit = 0, draw = 1,
}) => {
  const id = useUid("fm");
  const s = r * 0.22;
  const cap: Pt[] = [
    [cx - r * 0.5, cy - r * 0.88], [cx - r * 0.5, cy - r * 0.88 - s * 0.6], [cx - r * 0.25, cy - r * 0.88 - s * 0.6], [cx - r * 0.25, cy - r * 0.88 - s * 1.2],
    [cx + r * 0.25, cy - r * 0.88 - s * 1.2], [cx + r * 0.25, cy - r * 0.88 - s * 0.6], [cx + r * 0.5, cy - r * 0.88 - s * 0.6], [cx + r * 0.5, cy - r * 0.88],
  ];
  const L = String(label);
  return (
    <g opacity={alpha}>
      <defs>
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={cx - r * 0.3} cy={cy - r * 0.3} r={r * 1.3}>
          <stop offset={0} stopColor="#221a10" />
          <stop offset={1} stopColor="#040302" />
        </radialGradient>
      </defs>
      {lit > 0 && <Glow x={cx} y={cy} r={r * 2.4} color="#ffcf7a" a={0.35 * lit} />}
      <Sunburst cx={cx} cy={cy} rays={24} r0={r * 1.08} r1={r * 1.45} w={1.4} alpha={0.8} part={draw} />
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id})`} />
      <GLine pts={arcPts(cx, cy, r, -Math.PI / 2, 1.5 * Math.PI, 64)} w={2.4} part={draw} />
      <GLine pts={arcPts(cx, cy, r * 0.86, -Math.PI / 2, 1.5 * Math.PI, 64)} w={1} part={draw} />
      <GLine pts={cap} w={1.8} part={draw} />
      <DecoText text={L} x={cx} y={cy - (sub ? r * 0.12 : 0)} size={r * (L.length > 2 ? 0.62 : 0.82)} sy={1.25} sheen={sheen} draw={clamp(draw * 1.4 - 0.3)} track={2} />
      {sub && <DecoText text={sub} x={cx} y={cy + r * 0.52} size={r * 0.2} weight={600} track={r * 0.05} alpha={clamp(draw * 2 - 1)} cjk={!canDraw(sub)} />}
    </g>
  );
};

/** 半圆表盘（楼层指示、进度、温度计）：value 0..1 指针从左到右，labels 均匀排在弧上。lit 0..1 表盘发暖光 */
export const Dial: React.FC<{ cx: number; cy: number; r: number; value: number; labels?: string[]; needleColor?: string | null; frame?: boolean; ticks?: number; alpha?: number; lit?: number }> = ({
  cx, cy, r, value, labels = ["0", "25", "50", "75", "100"], needleColor = null, frame = true, ticks = 30, alpha = 1, lit = 0,
}) => {
  const id = useUid("dl");
  const a = Math.PI + Math.PI * (0.04 + 0.92 * clamp(value));
  const tip: Pt = [cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9];
  const hw = r * 0.035;
  const needle: Pt[] = [
    [cx + Math.cos(a + Math.PI / 2) * hw, cy + Math.sin(a + Math.PI / 2) * hw],
    tip,
    [cx + Math.cos(a - Math.PI / 2) * hw, cy + Math.sin(a - Math.PI / 2) * hw],
    [cx - Math.cos(a) * r * 0.12, cy - Math.sin(a) * r * 0.12],
  ];
  const fr: Pt[] = [...arcPts(cx, cy + r * 0.08, r * 1.12, Math.PI, TAU, 60), [cx - r * 1.12, cy + r * 0.08]];
  return (
    <g opacity={alpha}>
      <defs>
        <radialGradient id={id + "f"} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={r * 1.12}>
          <stop offset={0} stopColor={lit ? mix("#1a140c", "#3a2a12", lit) : "#1a140c"} />
          <stop offset={1} stopColor="#050403" />
        </radialGradient>
        <GoldGradient id={id + "n"} box={[cx - r, cy - r, cx + r, cy]} sheen={0.55} />
      </defs>
      {frame && (
        <>
          <path d={toD(fr, true)} fill={`url(#${id}f)`} />
          <GLine pts={fr} w={2.6} closed />
          <GLine pts={arcPts(cx, cy + r * 0.08, r * 1.02, Math.PI, TAU, 60)} w={1} />
        </>
      )}
      {lit > 0 && <Glow x={cx} y={cy} r={r} color="#ffcf7a" a={0.25 * lit} />}
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const aa = Math.PI + (Math.PI * i) / ticks,
          big = i % 5 === 0;
        return <GLine key={i} pts={[[cx + Math.cos(aa) * r * (big ? 0.74 : 0.82), cy + Math.sin(aa) * r * (big ? 0.74 : 0.82)], [cx + Math.cos(aa) * r * 0.92, cy + Math.sin(aa) * r * 0.92]]} w={big ? 2 : 1} />;
      })}
      {labels.map((L, i) => {
        const aa = Math.PI + Math.PI * (i / Math.max(1, labels.length - 1)) * 0.92 + Math.PI * 0.04,
          rr = r * 0.56;
        return <DecoText key={i} text={L} x={cx + Math.cos(aa) * rr} y={cy + Math.sin(aa) * rr} size={r * 0.17} sy={1.2} track={1} />;
      })}
      <path d={toD(needle, true)} fill={needleColor ?? `url(#${id}n)`} style={{ filter: "drop-shadow(0 3px 3px rgba(0,0,0,.7))" }} />
      <circle cx={cx} cy={cy} r={r * 0.07} fill={C.gold1} />
      <Sunburst cx={cx} cy={cy + r * 0.08} rays={9} r0={r * 0.1} r1={r * 0.3} a0={Math.PI * 1.1} a1={Math.PI * 1.9} w={1.2} alpha={0.7} />
    </g>
  );
};

/** 时钟：八角表圈 + 双金圈 + 放射纹 + 罗马数字（或刻度）+ 金色菱形指针。h/m/s 可以是小数，lit 0..1 表盘发光 */
export const ClockFace: React.FC<{ cx: number; cy: number; r: number; h?: number; m?: number; s?: number | null; lit?: number; roman?: boolean; alpha?: number; sheen?: number; face?: string }> = ({
  cx, cy, r, h = 11, m = 59, s = null, lit = 0, roman = true, alpha = 1, sheen = 0.4, face = "#0b0906",
}) => {
  const id = useUid("ck");
  const R = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  const hm = m + (s ?? 0) / 60,
    hh = (h % 12) + hm / 60;
  const hand = (ang: number, len: number, w: number, col: string | null, key: string) => (
    <path
      key={key}
      d={toD([[-w, 0], [0, -len], [w, 0], [0, len * 0.14]], true)}
      transform={`translate(${cx} ${cy}) rotate(${(ang * 180) / Math.PI})`}
      fill={col ?? `url(#${id}h)`}
      style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,.6))" }}
    />
  );
  return (
    <g opacity={alpha}>
      <defs>
        <radialGradient id={id + "f"} gradientUnits="userSpaceOnUse" cx={cx} cy={cy - r * 0.3} r={r * 1.1}>
          <stop offset={0} stopColor={lit ? mix(face, "#6b4a18", 0.6 * lit + 0.2) : mix(face, "#3a2c18", 0.5)} />
          <stop offset={1} stopColor={face} />
        </radialGradient>
        <GoldGradient id={id + "h"} box={[cx - r, cy - r, cx + r, cy + r]} sheen={sheen} />
      </defs>
      {lit > 0 && <Glow x={cx} y={cy} r={r * 2.2} color="#ffd98a" a={0.45 * lit} />}
      <path d={toD(octPts(cx, cy, r * 1.16), true)} fill="#050403" />
      <GLine pts={octPts(cx, cy, r * 1.16)} w={2.6} />
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}f)`} />
      <GLine pts={arcPts(cx, cy, r, 0, TAU, 72)} w={2} />
      <GLine pts={arcPts(cx, cy, r * 0.93, 0, TAU, 72)} w={0.9} />
      <Sunburst cx={cx} cy={cy} rays={60} r0={r * 0.2} r1={r * 0.72} w={0.9} alpha={0.28} />
      {Array.from({ length: 12 }, (_, i) => {
        const a = -Math.PI / 2 + (i * TAU) / 12;
        if (!roman) return <GLine key={i} pts={[[cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8], [cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92]]} w={i % 3 ? 2 : 4} />;
        return (
          <g key={i} transform={`translate(${cx + Math.cos(a) * r * 0.78} ${cy + Math.sin(a) * r * 0.78}) rotate(${((a + Math.PI / 2) * 180) / Math.PI})`}>
            <DecoLetters text={R[i]} x={0} y={0} size={r * (i === 0 ? 0.15 : 0.11)} sy={1.25} track={0.18} w={Math.max(1, r * 0.012)} />
          </g>
        );
      })}
      {hand((hh / 12) * TAU, r * 0.5, r * 0.055, null, "h")}
      {hand((hm / 60) * TAU, r * 0.74, r * 0.04, null, "m")}
      {s != null && hand((s / 60) * TAU, r * 0.8, r * 0.012, C.burgL, "s")}
      <circle cx={cx} cy={cy} r={r * 0.05} fill={C.gold2} />
    </g>
  );
};

export type Caption = { text: string; from: number; to: number };

/**
 * 字幕牌：漆黑条（88%）+ 阶梯端头 + 双金线，象牙色 Noto Sans CJK SC 600。
 * 镜头开头从中线展开一次（open 秒，默认 0.5），之后框常驻，只换字。captions 用秒（captionsOf 的格式）；没有字幕时不画框。
 */
export const DecoCaptions: React.FC<{ captions: Caption[]; t: number; open?: number; size?: number }> = ({ captions, t, open = 0.5, size }) => {
  const { width: W, height: H } = useVideoConfig();
  const portrait = H > W;
  const fs = size ?? H * (portrait ? 0.028 : 0.039);
  const u = Math.min(W, H) / 1080;
  const BW = Math.min(W * (portrait ? 0.8 : 0.72), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity),
    BH = fs * (portrait ? 3.4 : 1.9);
  // 设了安全区时：按安全区中线居中，牌底抬到 SAFE.bottom + 24u 以上
  const cx = safeCenterX(W),
    cy = Math.min(H * (portrait ? 0.86 : 0.912), SAFE.bottom ? H - SAFE.bottom - 24 * u - BH / 2 : Infinity);
  const k = eio(clamp(t / open));
  const w = BW * ss(seg(k, 0, 0.7)),
    hh = (BH / 2) * ss(seg(k, 0.15, 0.75));
  const ta = ss(seg(k, 0.6, 1));
  const cur = captions.find((c) => t >= c.from && t < c.to);
  if (!captions.length) return null;
  const bb: [number, number, number, number] = [cx - BW / 2, cy - BH, cx + BW / 2, cy + BH];
  return (
    <g>
      <GLine pts={[[cx - w / 2 - 20, cy], [cx + w / 2 + 20, cy]]} w={1.4} alpha={1 - ss(seg(k, 0.3, 0.8))} />
      {hh > 1 && (
        <>
          <path d={toD(plaquePts(cx, cy, w, hh * 2, portrait ? 0.08 : 0.14), true)} fill="rgba(6,5,4,.88)" />
          <GLine pts={plaquePts(cx, cy, w, hh * 2, portrait ? 0.08 : 0.14)} w={2} closed bb={bb} sheen={0.35} />
          {hh > 12 && <GLine pts={plaquePts(cx, cy, w - 14, hh * 2 - 14, portrait ? 0.08 : 0.14)} w={0.9} closed bb={bb} sheen={0.6} />}
        </>
      )}
      {cur && ta > 0 && (
        <foreignObject x={cx - BW / 2 + fs} y={cy - BH / 2} width={BW - fs * 2} height={BH} opacity={ta}>
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              fontFamily: FONT_CJK,
              fontWeight: 600,
              fontSize: fs,
              lineHeight: 1.35,
              letterSpacing: 1,
              color: C.ivory,
            }}
          >
            {cur.text}
          </div>
        </foreignObject>
      )}
    </g>
  );
};
