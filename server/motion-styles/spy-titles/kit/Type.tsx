// 剪纸字：布景字幕（CutLine，压窄的 Noto Sans CJK SC，逐字重剪）和片名（CutTitle，自拼几何字形）。
import React from "react";
import { measureText } from "@remotion/layout-utils";
import { CONDENSE, FONT } from "./theme";
import { Piece, useSpy } from "./Stage";
import { arcP, ellP, hash, Poly, roughC } from "./rough";
import { keyholeP } from "./Figures";

export type Letter = { ch: string; i: number; /** 字的左边（相对行首） */ x: number; /** 字宽 */ w: number; /** 字中心 */ cx: number };
export type LineLayout = { letters: Letter[]; width: number; size: number; weight: number; /** 字面高（拉丁大写约 0.73×size，中文约 0.88×size） */ cap: number };

/**
 * 排一行：每个字的位置和宽度（像素）。size = 字号；track = 字距（× size）。
 * 拿它把人物、道具放到某个字后面（字母当柱子、单词当车厢、O 当轮盘）。
 */
export function layoutLine(text: string, size: number, opt: { track?: number; weight?: number; condense?: number } = {}): LineLayout {
  const track = (opt.track ?? 0.04) * size, k = opt.condense ?? CONDENSE, weight = opt.weight ?? 500;
  let x = 0;
  const letters: Letter[] = [];
  let cjk = false;
  [...text].forEach((ch, i) => {
    const w = (ch === " " ? size * 0.28 : measureText({ text: ch, fontFamily: FONT, fontSize: size, fontWeight: String(weight) }).width) * k;
    if (/[㐀-鿿]/.test(ch)) cjk = true;
    if (ch !== " ") letters.push({ ch, i, x, w, cx: x + w / 2 });
    x += w + track;
  });
  return { letters, width: Math.max(0, x - track), size, weight, cap: size * (cjk ? 0.88 : 0.73) };
}

export type LetterFx = { dx?: number; dy?: number; rot?: number; s?: number; hide?: boolean; col?: string; opacity?: number };

export type CutLineProps = {
  text: string;
  /** 行首基线 */
  x: number;
  y: number;
  size: number;
  col: string;
  /** 种子：同一行永远同一套剪边和抖动 */
  seed?: number;
  /** 抖动强度：1 = ±0.8° 旋转、±1.5px 基线（大字可到 1.2，小字 0.6） */
  jit?: number;
  track?: number;
  /** 字重（默认 500；给了 layout 就用排版时的字重） */
  weight?: number;
  /** 对齐：x 是行首（start）、行中（middle）还是行尾（end） */
  anchor?: "start" | "middle" | "end";
  /** 每个字的额外变换（落地、翻牌、藏起某个字） */
  each?: (L: Letter, i: number) => LetterFx | null | undefined;
  /** 只画这些序号的字（用来把人物夹在两层字之间） */
  only?: (i: number) => boolean;
  gap?: number;
  shadow?: boolean;
  /** 已经排好的版（不给就按 text 排） */
  layout?: LineLayout;
};

/** 一行剪纸字：每个字单独"剪"一遍（毛边、微旋转、基线错位），带底色切缝和纸影 */
export const CutLine: React.FC<CutLineProps> = ({ text, x, y, size, col, seed = 1, jit = 1, track, weight, anchor = "start", each, only, gap = 2.4, shadow = true, layout }) => {
  const { ground } = useSpy();
  const lay = layout ?? layoutLine(text, size, { track, weight });
  const wt = weight ?? lay.weight;
  const x0 = anchor === "start" ? x : anchor === "middle" ? x - lay.width / 2 : x - lay.width;
  return (
    <g>
      {lay.letters.map((L) => {
        if (only && !only(L.i)) return null;
        const e = each?.(L, L.i) || {};
        if (e.hide) return null;
        const r = (hash(seed * 31 + L.i * 7.3) - 0.5) * jit * 1.6 + (e.rot ? (e.rot * 180) / Math.PI : 0);
        const dy = (hash(seed * 11 + L.i * 3.1) - 0.5) * jit * 3 + (e.dy ?? 0);
        const cx = x0 + L.cx + (e.dx ?? 0);
        const s = e.s ?? 1;
        return (
          <g key={L.i} transform={`translate(${cx} ${y + dy}) rotate(${r}) scale(${CONDENSE * s} ${s})`} opacity={e.opacity}>
            <g filter={shadow ? "url(#spy-shadow)" : undefined}>
              <text
                x={0}
                y={0}
                textAnchor="middle"
                fontFamily={FONT}
                fontSize={size}
                fontWeight={wt}
                fill={e.col ?? col}
                stroke={gap > 0 ? ground : "none"}
                strokeWidth={gap * 2}
                strokeLinejoin="round"
                paintOrder="stroke"
                filter={`url(#spy-cut-${Math.floor(hash(seed + L.i * 1.7) * 4)})`}
              >
                {L.ch}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
};

/** 字幕落地：tLand 秒在拍点上硬停，dur 秒减速滑入。返回 0～1（0 = 还在起点，1 = 落定） */
export const landAt = (t: number, tLand: number, dur = 0.22) => {
  if (t >= tLand) return 1;
  if (t < tLand - dur) return 0;
  const u = (t - (tLand - dur)) / dur;
  return 1 - Math.pow(1 - u, 3);
};

// ───────────── 片名：自拼几何剪纸字（直线 + 圆弧，笔画不匀）。高 100 单位，左上为原点 ─────────────
const D = Math.PI / 180;
const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n = 16) => arcP(cx, cy, r, a0 * D, a1 * D, n);
export const GLYPH: Record<string, { w: number; p: () => Poly[] }> = {
  T: { w: 66, p: () => [[[0, 1], [66, -1], [65, 21], [43, 20], [42, 100], [21, 100], [22, 21], [1, 22]]] },
  H: { w: 66, p: () => [[[0, 0], [21, 1], [21, 39], [45, 40], [44, 0], [66, 1], [65, 100], [44, 100], [45, 60], [21, 59], [22, 100], [0, 99]]] },
  E: { w: 58, p: () => [[[0, 0], [57, 1], [55, 21], [21, 20], [21, 39], [47, 40], [47, 59], [21, 60], [21, 79], [58, 80], [57, 100], [0, 100]]] },
  V: { w: 74, p: () => [[[0, 0], [23, 0], [37, 66], [51, 0], [74, 1], [48, 100], [26, 100]]] },
  L: { w: 56, p: () => [[[0, 0], [22, 0], [21, 79], [56, 80], [55, 100], [0, 100]]] },
  C: { w: 76, p: () => [arc(50, 50, 50, 42, 318, 30).concat(arc(50, 50, 29, 318, 42, 24))] },
  P: { w: 66, p: () => [([[0, 0], [36, 0]] as Poly).concat(arc(36, 31, 31, -90, 90, 16), [[36, 62], [21, 62], [21, 100], [0, 100]]), ([[21, 19], [34, 19]] as Poly).concat(arc(34, 31, 12, -90, 90, 10), [[34, 43], [21, 43]])] },
  R: { w: 68, p: () => [([[0, 0], [36, 0]] as Poly).concat(arc(36, 30, 30, -90, 80, 16), [[68, 100], [45, 100], [28, 62], [21, 62], [21, 100], [0, 100]]), ([[21, 18], [34, 18]] as Poly).concat(arc(34, 30, 12, -90, 90, 10), [[34, 42], [21, 42]])] },
  I: { w: 22, p: () => [[[0, 0], [22, 1], [21, 100], [1, 99]]] },
  A: { w: 74, p: () => [[[26, 0], [48, 0], [74, 100], [52, 100], [47, 79], [27, 79], [22, 100], [0, 100]], [[31, 61], [43, 61], [37, 32]]] },
  O: { w: 80, p: () => [ellP(40, 50, 40, 50, 36), ellP(41, 50, 19, 30, 28)] },
  N: { w: 68, p: () => [[[0, 0], [20, 0], [48, 58], [47, 0], [68, 1], [67, 100], [48, 100], [21, 42], [22, 100], [0, 99]]] },
  D: { w: 68, p: () => [([[0, 0], [18, 0]] as Poly).concat(arc(18, 50, 50, -90, 90, 20), [[18, 100], [0, 100]]), ([[21, 21], [18, 21]] as Poly).concat(arc(18, 50, 29, -90, 90, 14), [[18, 79], [21, 79]])] },
  K: { w: 68, p: () => [[[0, 0], [21, 0], [21, 40], [44, 0], [68, 1], [38, 48], [68, 100], [44, 100], [21, 60], [21, 100], [0, 100]]] },
  Y: { w: 72, p: () => [[[0, 0], [23, 0], [36, 38], [49, 0], [72, 1], [46, 58], [46, 100], [25, 100], [26, 58]]] },
  U: { w: 66, p: () => [([[0, 0], [21, 0], [21, 66]] as Poly).concat(arc(33, 66, 12, 180, 0, 10), [[45, 0], [66, 0], [66, 66]], arc(33, 66, 33, 0, 180, 18))] },
  M: { w: 86, p: () => [[[0, 0], [22, 0], [43, 48], [64, 0], [86, 0], [86, 100], [66, 100], [66, 40], [47, 82], [39, 82], [20, 40], [20, 100], [0, 100]]] },
};

export type TitleGlyph = { ch: string; x: number; y: number; h: number; w: number; rot: number; seed: number };

/**
 * 片名一行的排版：基线错落、字号不匀、微旋转（jaunty）。返回每个字的左上角、高、宽（像素）。
 * 有几何字形的大写字母用 GLYPH，其他字（中文、数字）用压窄的粗体。widths = {序号: 字宽（字高的百分比）}，给锁板字加宽（一般 44）。
 */
export function titleRow(text: string, x0: number, y0: number, h: number, seed = 500, widths: Record<number, number> = {}): TitleGlyph[] {
  const out: TitleGlyph[] = [];
  let x = x0;
  [...text].forEach((ch, i) => {
    const G = GLYPH[ch.toUpperCase()];
    const w = widths[i] ? (widths[i] * h) / 100 : ch === " " ? h * 0.3 : G ? (G.w * h) / 100 : measureText({ text: ch, fontFamily: FONT, fontSize: h / 0.88, fontWeight: "900" }).width * CONDENSE;
    if (ch !== " ") out.push({ ch, x, y: y0 + (hash(seed + i * 2.3) - 0.5) * h * 0.1, h, w, rot: (hash(seed + i * 5.1) - 0.5) * 3.6 * D, seed: seed + i });
    x += w + h * 0.12;
  });
  return out;
}

export type CutTitleProps = {
  glyphs: TitleGlyph[];
  col: string;
  /** 每个字的额外位移（飞入、落地） */
  each?: (g: TitleGlyph, i: number) => { dx?: number; dy?: number; rot?: number; hide?: boolean; col?: string } | null | undefined;
  /** 这个序号的字换成"锁板"：黑板 + 热色钥匙孔（被追的东西放进去就完成） */
  lock?: number;
  lockHole?: string;
};

/** 片名：几何剪纸字（或压窄粗体）逐字摆放 */
export const CutTitle: React.FC<CutTitleProps> = ({ glyphs, col, each, lock, lockHole }) => {
  const { inks } = useSpy();
  return (
    <g>
      {glyphs.map((gl, i) => {
        const e = each?.(gl, i) || {};
        if (e.hide) return null;
        const k = gl.h / 100, G = GLYPH[gl.ch.toUpperCase()];
        const tr = `translate(${gl.x + gl.w / 2 + (e.dx ?? 0)} ${gl.y + gl.h / 2 + (e.dy ?? 0)}) rotate(${((gl.rot + (e.rot ?? 0)) * 180) / Math.PI}) translate(${-gl.w / 2} ${-gl.h / 2})`;
        const c = e.col ?? col;
        if (i === lock) {
          const w = gl.w;
          const plate = roughC(`lock${w.toFixed(0)}${gl.h.toFixed(0)}`, () => [[0, 0], [w, k], [w - k, gl.h], [k, gl.h]], gl.seed, 1.4, 10);
          const kh = (gl.h * 0.62) / 154;
          return (
            <g key={i} transform={tr}>
              <Piece poly={plate} fill={c} />
              <Piece poly={roughC("khT", () => keyholeP(1), 301, 0.7, 6)} fill={lockHole ?? inks.hot} gap={0} shadow={false} transform={`translate(${w / 2} ${gl.h * 0.2 + 31 * kh}) scale(${kh})`} />
            </g>
          );
        }
        if (G) {
          const polys = G.p().map((p, j) => roughC(`tg${gl.ch}${gl.seed}${j}${gl.h.toFixed(0)}`, () => p.map(([a, b]) => [a * k, b * k] as [number, number]), gl.seed * 3 + j, 1.2 + gl.h * 0.004, 8));
          return (
            <g key={i} transform={tr}>
              <Piece poly={polys} fill={c} />
            </g>
          );
        }
        return (
          <g key={i} transform={tr}>
            <CutLine text={gl.ch} x={gl.w / 2} y={gl.h} size={gl.h / 0.88} col={c} weight={900} jit={0} anchor="middle" seed={gl.seed} />
          </g>
        );
      })}
    </g>
  );
};
