// 铅笔线、手写字、印刷字、色块和虚线格子：这个画风里"画任何东西"的基础组件（世界坐标）。
import React, { useId } from "react";
import { measureText } from "@remotion/layout-utils";
import { clamp, hash, vnoise, mulberry } from "./math";
import { Pt, rectPath, resample, toD } from "./geometry";
import { FONT, P, SIZE, valueColor } from "./theme";
import { GRAIN } from "./Frame";

const cleanId = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "");

export type StrokeOpts = {
  color?: string;
  /** 线宽（世界单位），默认 2 */
  width?: number;
  /** 写出进度 0..1 */
  progress?: number;
  seed?: number;
  /** 垂直于路径的低频抖动（× 线宽），默认 0.6 */
  wobble?: number;
  /** 描几遍：第二遍错开半个线宽、0.45 透明度，默认 2 */
  passes?: number;
  alpha?: number;
  /** 石墨断续 0..1，默认 0.5 */
  grain?: number;
  /** 两端收细，默认 true */
  taper?: boolean;
};

/** 铅笔线的几何：抖动后的点、写到哪、笔尖位置（给铅笔跟随用） */
export const strokeGeom = (pts: Pt[], o: StrokeOpts = {}) => {
  const { width = 2, progress = 1, seed = 1, wobble = 0.6 } = o;
  const R = resample(pts, 2.5), n = R.pts.length, end = R.total * clamp(progress);
  const P2 = R.pts.map((p, i) => {
    const a = R.pts[Math.max(0, i - 1)], b = R.pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const w = (vnoise(R.len[i] * 0.02 + seed * 13.1) - 0.5) * 2 * wobble * width;
    return [p[0] - (dy / l) * w, p[1] + (dx / l) * w] as Pt;
  });
  let tip: Pt = P2[0];
  for (let i = 1; i < n; i++) {
    if (R.len[i] >= end) {
      const k = (end - R.len[i - 1]) / (R.len[i] - R.len[i - 1] || 1);
      tip = [P2[i - 1][0] + (P2[i][0] - P2[i - 1][0]) * k, P2[i - 1][1] + (P2[i][1] - P2[i - 1][1]) * k];
      break;
    }
    tip = P2[i];
  }
  return { P2, len: R.len, total: R.total, end, tip };
};
/** 铅笔线写到 progress 时的笔尖 */
export const strokeTip = (pts: Pt[], progress: number, o: StrokeOpts = {}) => strokeGeom(pts, { ...o, progress }).tip;

/** 任意折线画成铅笔线：抖动、两端收细、石墨断续和颗粒、从头写到尾 */
export const PencilStroke: React.FC<StrokeOpts & { pts: Pt[] }> = ({ pts, ...o }) => {
  const { color = P.graphite, width = 2, progress = 1, seed = 1, passes = 2, alpha = 0.92, grain = 0.5, taper = true } = o;
  if (progress <= 0 || pts.length < 2) return null;
  const G = strokeGeom(pts, o);
  const out: React.ReactNode[] = [];
  const CH = 5; // 每 5 小段一块，块之间透明度不同 = 石墨断续
  for (let pass = 0; pass < passes; pass++) {
    const off = pass ? (hash(seed + pass) - 0.5) * width * 0.5 : 0;
    for (let c = 0; c * CH < G.P2.length - 1; c++) {
      const i0 = c * CH;
      if (G.len[i0] >= G.end) break;
      const seg: Pt[] = [];
      for (let i = i0; i <= Math.min(G.P2.length - 1, i0 + CH); i++) {
        if (G.len[i] > G.end) { seg.push(G.tip); break; }
        seg.push(G.P2[i]);
      }
      if (seg.length < 2) continue;
      const f = G.len[Math.min(G.len.length - 1, i0 + 2)] / Math.max(1, G.total);
      const tp = taper ? Math.min(1, f * 8, (1 - f) * 8 + 0.35) : 1;
      const gr = 1 - grain * 0.6 * hash(c * 1.7 + seed * 31 + pass * 7);
      out.push(
        <path key={`${pass}-${c}`} d={toD(seg.map((p) => [p[0] + off, p[1] + off] as Pt))} fill="none" stroke={color}
          strokeWidth={width * (0.75 + 0.25 * tp) * (pass ? 0.6 : 1)} strokeLinecap="round" strokeLinejoin="round"
          opacity={alpha * gr * (pass ? 0.45 : 1)} />,
      );
    }
  }
  return <g filter={GRAIN}>{out}</g>;
};

/** 墨线（序列线）：干净的实线，不抖 */
export const InkLine: React.FC<{ pts: Pt[]; color?: string; width?: number; alpha?: number; dash?: number[] }> = ({ pts, color = P.ink, width = SIZE.seriesLine, alpha = 1, dash }) =>
  pts.length < 2 ? null : (
    <path d={toD(pts)} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" opacity={alpha} strokeDasharray={dash?.join(" ")} />
  );

// ---------- 手写字 ----------
const cw = new Map<string, number>();
const charW = (ch: string, size: number, weight: number, font: string) => {
  const key = `${ch}|${size}|${weight}|${font}`;
  let w = cw.get(key);
  if (w === undefined) { w = measureText({ text: ch, fontFamily: font, fontSize: size, fontWeight: String(weight) }).width; cw.set(key, w); }
  return w;
};

export type HandOpts = { size?: number; color?: string; weight?: number; align?: "left" | "right" | "center"; alpha?: number; progress?: number; seed?: number };

/** 手写字的排版：每个字的位置、总宽、左端、写到 progress 时笔尖在哪（笔尖在 x-height 上跳动） */
export const handLayout = (text: string, x: number, y: number, o: HandOpts = {}) => {
  const { size = SIZE.hand, weight = 500, align = "left", seed = 0 } = o;
  const R = mulberry(text.length * 97 + size + seed);
  const chars: { ch: string; x: number; dy: number; rot: number }[] = [];
  let acc = 0;
  for (const ch of Array.from(text)) {
    chars.push({ ch, x: acc, dy: (R() - 0.5) * size * 0.05, rot: (R() - 0.5) * 3.4 });
    acc += charW(ch, size, weight, FONT.hand) * 0.96;
  }
  const tw = acc, left = align === "right" ? x - tw : align === "center" ? x - tw / 2 : x;
  const tipAt = (pr: number): Pt => {
    const f = clamp(pr) * tw, wig = Math.sin(f * 0.55) * 0.5 + Math.sin(f * 1.31 + 1) * 0.3;
    return [left + f, y - size * (0.28 + 0.22 * wig)];
  };
  return { chars, tw, left, tipAt };
};
/** 手写字的宽度 */
export const measureHand = (text: string, size: number = SIZE.hand, weight = 500) => handLayout(text, 0, 0, { size, weight }).tw;

/** 手写批注字：逐字歪斜（±1.7°）、基线高低（±2.5%）、石墨颗粒，从左往右写出。(x, y) 是基线 */
export const HandText: React.FC<HandOpts & { text: string; x: number; y: number }> = ({ text, x, y, ...o }) => {
  const { size = SIZE.hand, color = P.blue, weight = 500, alpha = 1, progress = 1 } = o;
  const id = "dvh" + cleanId(useId());
  if (progress <= 0) return null;
  const L = handLayout(text, x, y, o);
  const pad = size * 0.3;
  const w = progress >= 1 ? L.tw + pad * 2 : pad + L.tw * clamp(progress);
  return (
    <g opacity={alpha}>
      <clipPath id={id}><rect x={L.left - pad} y={y - size * 1.25} width={w} height={size * 1.7} /></clipPath>
      <g clipPath={`url(#${id})`} filter={GRAIN}>
        {L.chars.map((c, i) => (
          <text key={i} transform={`translate(${(L.left + c.x).toFixed(2)} ${(y + c.dy).toFixed(2)}) rotate(${c.rot.toFixed(2)}) skewX(-3)`}
            fontFamily={FONT.hand} fontSize={size} fontWeight={weight} fill={color}>{c.ch}</text>
        ))}
      </g>
    </g>
  );
};

// ---------- 印刷字 ----------
export type TypeOpts = { size?: number; weight?: number; color?: string; align?: "left" | "right" | "center"; progress?: number; alpha?: number; rise?: number; track?: number; font?: string };
/** 印刷字（标题、刻度、数值）：progress < 1 时逐字排出，每个字淡入并落定。(x, y) 是基线 */
export const SetType: React.FC<TypeOpts & { text: string; x: number; y: number }> = ({ text, x, y, size = SIZE.tick, weight = 400, color = P.inkSoft, align = "left", progress = 1, alpha = 1, rise = 0, track = 0, font = FONT.mono }) => {
  if (progress <= 0 || alpha <= 0) return null;
  const st: React.CSSProperties = { fontVariantNumeric: "tabular-nums" };
  const chars = Array.from(text);
  const ws = chars.map((ch) => charW(ch, size, weight, font) + track);
  const tw = ws.reduce((a, b) => a + b, 0) - track;
  const x0 = align === "right" ? x - tw : align === "center" ? x - tw / 2 : x;
  if (progress >= 1 && !rise)
    return <text x={x0} y={y} fontFamily={font} fontSize={size} fontWeight={weight} fill={color} opacity={alpha} letterSpacing={track || undefined} style={st}>{text}</text>;
  let cx = x0;
  const n = chars.length;
  return (
    <g opacity={alpha}>
      {chars.map((ch, i) => {
        const k = clamp(progress * (n + 4) - i, 0, 4) / 4, px = cx;
        cx += ws[i];
        return k > 0 ? <text key={i} x={px} y={y + (1 - k) * (rise || size * 0.25)} fontFamily={font} fontSize={size} fontWeight={weight} fill={color} opacity={k} style={st}>{ch}</text> : null;
      })}
    </g>
  );
};

// ---------- 色块、虚线格子 ----------
/** 任意闭合形状画成铅笔标注的色块：平涂（强调色或数值色）+ 淡石墨斜线 + 手绘轮廓 */
export const InkShape: React.FC<{ path: Pt[]; fill?: string; value?: number; stroke?: string; hatch?: number; progress?: number; seed?: number; width?: number }> = ({ path, fill, value, stroke = P.ink, hatch = 0.5, progress = 1, seed = 3, width = 1.6 }) => {
  const id = "dvs" + cleanId(useId());
  const col = fill || (value !== undefined ? valueColor(value) : null);
  const xs = path.map((p) => p[0]), ys = path.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const hl: React.ReactNode[] = [];
  if (col && hatch > 0) for (let x = x0 - (y1 - y0), i = 0; x < x1; x += 7, i++)
    hl.push(<line key={i} x1={x} y1={y1} x2={x + (y1 - y0)} y2={y0} stroke="rgb(40,30,20)" strokeOpacity={0.12 * hatch * (0.5 + 0.5 * hash(x + seed))} strokeWidth={1} />);
  return (
    <g>
      {col && progress > 0 ? (
        <g opacity={clamp(progress * 1.5)}>
          <clipPath id={id}><path d={toD(path, true)} /></clipPath>
          <path d={toD(path, true)} fill={col} />
          <g clipPath={`url(#${id})`}>{hl}</g>
        </g>
      ) : null}
      <PencilStroke pts={[...path, path[0]]} color={stroke} width={width} progress={progress} seed={seed} passes={2} wobble={0.35} />
    </g>
  );
};

/** 虚线格子（"还不知道的下一个值"）：沿周长画出，默认红铅笔 */
export const DashedCell: React.FC<{ x0: number; y0: number; x1: number; y1: number; progress?: number; color?: string; width?: number; dash?: number; gap?: number }> = ({ x0, y0, x1, y1, progress = 1, color = P.red, width = 1.6, dash = 9, gap = 7 }) => {
  if (progress <= 0) return null;
  const R = resample(rectPath(x0, y0, x1, y1), 1.5), end = R.total * clamp(progress);
  const segs: React.ReactNode[] = [];
  let cur: Pt[] = [];
  const flush = (k: number) => { if (cur.length > 1) segs.push(<path key={k} d={toD(cur)} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" opacity={0.85 * (1 - 0.4 * hash(k))} />); cur = []; };
  for (let i = 1; i < R.pts.length; i++) {
    if (R.len[i] > end) break;
    if (R.len[i] % (dash + gap) < dash) { if (!cur.length) cur.push(R.pts[i - 1]); cur.push(R.pts[i]); } else flush(i);
  }
  flush(R.pts.length);
  return <g filter={GRAIN}>{segs}</g>;
};
