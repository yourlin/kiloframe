// 字：阳刻剪字片名（逐字 12 fps 弹出）、印章（字剪成孔）、锯齿纸带、横批字幕（常驻、只换字）。
import React from "react";
import { Pt, rnd, toD, Pl, circleD } from "./geom";
import { rosette } from "./motifs";
import { Add, Cut, Piece, PaperSvg, PaperText } from "./Paper";
import { pop, step12 } from "./motion";
import { CN, PAL, useU } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

let ctx: CanvasRenderingContext2D | null = null;
/** 量文字宽度（px） */
export function textWidth(s: string, size: number, weight = 900): number {
  if (typeof document !== "undefined") {
    if (!ctx) ctx = document.createElement("canvas").getContext("2d");
    if (ctx) { ctx.font = `${weight} ${size}px ${CN}`; return ctx.measureText(s).width; }
  }
  return [...s].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e80 ? 1 : 0.58), 0) * size;
}

export type CutTitleProps = {
  text: string;
  /** 中心 x、基线 y（画面 px） */
  x: number; y: number;
  size: number;
  /** 开始弹出的时刻（秒）和逐字间隔（旧版大字 0.06 s、小字 0.04 s） */
  t: number; t0: number; stagger?: number;
  color?: string;
  weight?: number;
  /** 字距（px） */
  spacing?: number;
  /** 弹出那一步的放大倍数（旧版 1.18） */
  popK?: number;
  z?: number;
};
/** 阳刻剪字片名：每个字是一片红纸（字里的空洞是真孔），逐字在 12 fps 上弹出 */
export const CutTitle: React.FC<CutTitleProps> = ({ text, x, y, size, t, t0, stagger = 0.06, color = PAL.red, weight = 900, spacing = 0, popK = 1.18, z = 1.4 }) => {
  const chars = [...text];
  const ws = chars.map((c) => textWidth(c, size, weight));
  const total = ws.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = x - total / 2;
  return (
    <g>
      {chars.map((c, i) => {
        const w = ws[i], mx = cx + w / 2;
        cx += w + spacing;
        const s = pop(t, t0 + i * stagger, popK);
        if (!s || c === " ") return null;
        return (
          <Piece key={i} box={[mx - w, y - size * 1.05, mx + w, y + size * 0.3]} color={color} z={z} seed={40 + i} edge={1}
            transform={`translate(${mx} ${y - size * 0.35}) scale(${s}) translate(${-mx} ${-(y - size * 0.35)})`}>
            <PaperText x={mx} y={y} size={size} weight={weight}>{c}</PaperText>
          </Piece>
        );
      })}
    </g>
  );
};

/** 印章：红方块，字剪成孔；出现时一步放大 1.5 倍 */
export const Seal: React.FC<{ char: string; x: number; y: number; size: number; t: number; t0: number; color?: string }> = ({ char, x, y, size, t, t0, color = PAL.red }) => {
  const s = pop(t, t0, 1.5);
  if (!s) return null;
  const sq = toD(Pl([[0, 0], [size, 0], [size, size], [0, size]], true, 0.6, 4));
  return (
    <Piece box={[-4, -4, size + 4, size + 4]} color={color} seed={23} transform={`translate(${x + (size / 2) * (1 - s)} ${y + (size / 2) * (1 - s)}) scale(${s})`} scale={s}>
      <Add d={sq} />
      <PaperText x={size / 2} y={size * 0.8} size={size * 0.74} weight={900} cut>{char}</PaperText>
    </Piece>
  );
};

/** 锯齿纸带（片名上下的装饰条）：一边锯齿、带身一排小花瓣孔（间隔 60 px）。flip = 锯齿朝下 */
export const SawStrip: React.FC<{ x: number; y: number; w: number; h?: number; flip?: boolean; color?: string; holes?: boolean; seed?: number }> = ({ x, y, w, h = 40, flip, color = PAL.red, holes = true, seed = 21 }) => {
  const { u } = useU();
  const H = h * u, st = 14 * u;
  const pts: Pt[] = [];
  for (let xx = 0; xx <= w; xx += st) pts.push([xx, H * 0.15 + (Math.round(xx / st) % 2) * H * 0.2]);
  pts.push([w, H * 0.85], [0, H * 0.85]);
  let hd = "";
  if (holes) for (let xx = 30 * u; xx < w - 20 * u; xx += 60 * u) hd += rosette(xx, H * 0.6, 7 * u, 5, 0, 0.25);
  return (
    <Piece box={[-2, -2, w + 2, H + 2]} color={color} seed={seed} transform={`translate(${x} ${y})${flip ? ` translate(0 ${H}) scale(1 -1)` : ""}`}>
      <Add d={toD(pts)} />
      {holes ? <Cut d={hd} /> : null}
    </Piece>
  );
};

// ---------- 横批字幕 ----------
export type PaperCaption = { text: string; from: number; to: number };
const STRIP = /[，。；：、,.;:]+$/;
/**
 * 横批字幕：深红纸条（上下锯齿、两端燕尾、洒金点、左端小团花孔），奶油色字。
 * 整段字幕期间横批常驻、宽度固定（按最长一句），只换字；第一次出现像贴春联一样分两步落下（-14 → -5 → 0 px）。
 * captions 用 captionsOf("NN") 的结果（秒）。字幕区在底部，离底 70 px。
 */
export const PaperCaptions: React.FC<{ captions: PaperCaption[]; t: number; size?: number; color?: string }> = ({ captions, t, size = 44, color = PAL.sub }) => {
  const { W, H, u, portrait } = useU();
  if (!captions.length) return null;
  const t0 = captions[0].from, t1 = captions[captions.length - 1].to + 0.7;
  if (t < t0 || t > t1) return null;
  const cur = captions.filter((c) => t >= c.from).pop();
  const fs0 = size * u;
  const maxW = Math.max(...captions.map((c) => textWidth(c.text.replace(STRIP, ""), fs0, 700)));
  // Strip (text + 150u) kept inside a short-video safe zone when one is set
  const limit = Math.min(W * (portrait ? 0.86 : 0.8), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity) - 150 * u;
  const fs = maxW > limit ? (fs0 * limit) / maxW : fs0;
  const bw = Math.min(maxW, limit) + 150 * u, bh = 74 * u;
  const st = step12(t - t0), drop = st < 0.08 ? -14 * u : st < 0.16 ? -5 * u : 0;
  const bx = safeCenterX(W) - bw / 2, by = H - Math.max((portrait ? 160 : 70) * u, SAFE.bottom ? SAFE.bottom + 24 * u : 0) - bh + drop;
  const a = Math.min(1, (t1 - t) / 0.2);
  const poly: Pt[] = [];
  const sx = 10 * u;
  for (let x = 0; x <= bw; x += sx) poly.push([x, 4 * u + (Math.round(x / sx) % 2) * 3 * u]);
  poly.push([bw - 22 * u, bh / 2]);
  for (let x = bw; x >= 0; x -= sx) poly.push([x, bh - 4 * u - (Math.round(x / sx) % 2) * 3 * u]);
  poly.push([22 * u, bh / 2]);
  const flecks: React.ReactNode[] = [];
  for (let k = 0; k < 40; k++) flecks.push(<circle key={k} cx={30 * u + rnd(k, 1) * (bw - 60 * u)} cy={10 * u + rnd(k, 2) * (bh - 20 * u)} r={(0.8 + rnd(k, 4) * 1.4) * u} fill={`rgba(222,178,84,${0.25 + rnd(k, 3) * 0.35})`} />);
  return (
    <PaperSvg style={{ opacity: Math.max(0, a) }}>
      <g transform={`translate(${bx} ${by})`}>
        <Piece box={[-2, -2, bw + 2, bh + 2]} color={color} seed={9} edge={1} z={1.6} shadowColor="rgba(30,4,8,.45)">
          <Add d={toD(Pl(poly, true, 0.3 * u, 5))} />
          <Cut d={rosette(50 * u, bh / 2, 13 * u, 6, 0, 0.25)} />
        </Piece>
        <g>{flecks}</g>
        {cur ? (
          <text x={(bw + 50 * u) / 2 + 10 * u} y={bh / 2 + fs * 0.36} fontFamily={CN} fontWeight={700} fontSize={fs} fill={PAL.cream} textAnchor="middle">{cur.text.replace(STRIP, "")}</text>
        ) : null}
      </g>
    </PaperSvg>
  );
};

/** 墨字：印在纸上的小字（落款、副标题），淡入 0.4 s */
export const InkLine: React.FC<{ text: string; x: number; y: number; size: number; t: number; t0: number; color?: string; weight?: number }> = ({ text, x, y, size, t, t0, color = PAL.ink, weight = 500 }) => (
  <text x={x} y={y} fontFamily={CN} fontSize={size} fontWeight={weight} fill={color} textAnchor="middle" opacity={Math.max(0, Math.min(1, (t - t0) / 0.4))}>{text}</text>
);

/** 金箔碎点（片尾一刻用） */
export const GoldFlecks: React.FC<{ x: number; y: number; w: number; h: number; n?: number; seed?: number; a?: number }> = ({ x, y, w, h, n = 40, seed = 7, a = 1 }) => {
  const { u } = useU();
  return (
    <g opacity={a}>
      {Array.from({ length: n }, (_, k) => <path key={k} d={circleD(x + rnd(k, seed) * w, y + rnd(k, seed + 1) * h, (1.2 + rnd(k, seed + 2) * 2.4) * u)} fill={PAL.gold} opacity={0.5 + rnd(k, seed + 3) * 0.5} />)}
    </g>
  );
};
