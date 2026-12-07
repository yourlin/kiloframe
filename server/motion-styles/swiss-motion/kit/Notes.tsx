// 小字：注释行（顶部一条 1px 线 + 三栏小字）、技术注释、小节计数、坐标读数。
import React from "react";
import { E16, E8, snap, useT } from "./motion";
import { RevealText } from "./Type";
import { SW, TYPE, useSwiss, useTheme } from "./theme";

export type CaptionRowProps = {
  /** 三栏小字，分别落在第 0、2、4 栏 */
  items: [string, string?, string?];
  /** 落位的时刻（秒） */
  start: number;
  /** 收走的时刻（秒） */
  end?: number;
  /** 线的 y（默认 36u），字的基线在线下 30u */
  y?: number;
  /** 起始栏，默认 0 */
  col?: number;
};

/** 注释行：页面顶部的一条细线和三栏小字（片名 / 规则 0n / 关键词） */
export const CaptionRow: React.FC<CaptionRowProps> = ({ items, start, end, y, col = 0 }) => {
  const t = useT();
  const g = useSwiss();
  const th = useTheme();
  const Y = y ?? 36 * g.u;
  const p = snap(t, start, E8);
  const q = end === undefined ? 0 : snap(t, end, E8);
  if (p <= 0 || q >= 1) return null;
  const cols = [col, col + 2, col + 4];
  const w = g.x(col + 5) + g.colW - g.x(col);
  return (
    <>
      <div style={{ position: "absolute", left: g.x(col), top: Y, width: w * p * (1 - q), height: 1, background: th.ink }} />
      {items.map((s, i) => (s ? <RevealText key={i + s} text={s} x={g.x(cols[i])} y={Y + 30 * g.u} size={TYPE.note * g.u} weight={500} start={start - E16} whole end={end} /> : null))}
    </>
  );
};

export type NotesProps = {
  /** 2～3 行技术注释（"栏 7 · 行 16"、"模块 91 × 40"） */
  lines: string[];
  x: number;
  /** 细线的 y；第一行基线在线下 30u，行距 26u */
  y: number;
  /** 宽度（细线长），默认两栏 */
  w?: number;
  start: number;
  end?: number;
};

/** 技术注释：1px 细线 + 19px 中等字重小字，逐行错开一个十六分音符 */
export const Notes: React.FC<NotesProps> = ({ lines, x, y, w, start, end }) => {
  const t = useT();
  const g = useSwiss();
  const th = useTheme();
  if (t < start - E8) return null;
  const q = end === undefined ? 0 : snap(t, end, E8);
  if (q >= 1) return null;
  const W = w ?? g.span(0, 2);
  return (
    <>
      <div style={{ position: "absolute", left: x, top: y, width: W * snap(t, start, E8) * (1 - q), height: 1, background: th.ink }} />
      {lines.map((s, i) => (s ? <RevealText key={i} text={s} x={x} y={y + 30 * g.u + i * 26 * g.u} size={TYPE.note * g.u} weight={500} start={start + i * E16} whole end={end} /> : null))}
    </>
  );
};

export type BarCounterProps = { x: number; y: number; bpm?: number; from?: number; label?: string };
/** 小节计数："♩ = 120 / bar 04.3"，按镜头时间走 */
export const BarCounter: React.FC<BarCounterProps> = ({ x, y, bpm = 120, from = 0, label }) => {
  const t = useT();
  const g = useSwiss();
  const th = useTheme();
  const beat = 60 / bpm;
  const bar = 4 * beat;
  const tt = Math.max(0, t - from);
  const b = Math.floor(tt / bar) + 1;
  const bt = Math.floor((tt % bar) / beat) + 1;
  return (
    <>
      <div style={{ position: "absolute", left: x, top: y - 28 * g.u - 18 * g.u, fontSize: 18 * g.u, fontWeight: 500, color: SW.mute, lineHeight: `${18 * g.u * 1.3}px` }}>
        {label ?? `♩ = ${bpm}`}
      </div>
      <div style={{ position: "absolute", left: x, top: y - 18 * g.u, fontSize: 18 * g.u, fontWeight: 600, color: th.ink, lineHeight: `${18 * g.u * 1.3}px`, fontVariantNumeric: "tabular-nums" }}>
        {`bar ${String(b).padStart(2, "0")}.${bt}`}
      </div>
    </>
  );
};

export type CoordReadoutProps = {
  x: number;
  y: number;
  /** 当前所在的栏、行（可以是小数、负数） */
  col: number;
  row: number;
  /** 在网格上（墨色"on grid"）还是离开网格（信号色"off grid"） */
  on: boolean;
  /** 出现落位的时刻、收走的时刻（秒） */
  start: number;
  end?: number;
  labels?: { col: string; row: string; on: string; off: string };
};

/** 例外旁边的坐标读数：col 5.00 / row 0.00 · on grid → 红色 off grid */
export const CoordReadout: React.FC<CoordReadoutProps> = ({ x, y, col, row, on, start, end, labels = { col: "col", row: "row", on: "on grid", off: "off grid" } }) => {
  const t = useT();
  const g = useSwiss();
  const th = useTheme();
  const p = snap(t, start, E8) * (1 - (end === undefined ? 0 : snap(t, end, E8)));
  if (p <= 0) return null;
  const s = TYPE.label * g.u;
  const fmt = (v: number) => (v < 0 ? "−" : "") + Math.abs(v).toFixed(2);
  const cell = (txt: string, X: number, Y: number, c: string, w: number) => (
    <div style={{ position: "absolute", left: X, top: Y - s * 1.03, height: s * 1.3, overflow: "hidden", fontSize: s, fontWeight: w, color: c, lineHeight: `${s * 1.3}px`, fontVariantNumeric: "tabular-nums", whiteSpace: "pre" }}>
      <span style={{ display: "inline-block", transform: `translateY(${(1 - p) * s * 1.3}px)` }}>{txt}</span>
    </div>
  );
  return (
    <>
      <div style={{ position: "absolute", left: x, top: y - 40 * g.u, width: 240 * g.u * p, height: 1, background: th.ink }} />
      {cell(labels.col, x, y, SW.mute, 500)}
      {cell(fmt(col), x + 80 * g.u, y, th.ink, 700)}
      {cell(labels.row, x, y + 40 * g.u, SW.mute, 500)}
      {cell(fmt(row), x + 80 * g.u, y + 40 * g.u, th.ink, 700)}
      {cell(on ? labels.on : labels.off, x, y + 96 * g.u, on ? th.ink : th.signal, 700)}
    </>
  );
};
