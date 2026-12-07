// 文字组件：大字陈述（衬线，逐行升起）、Kicker 小标签、章节卡、引语、正文段。文字是本画风的主角。
import React from "react";
import { FONT, PAL, labelStyle, rgba, useAccent, useStage } from "./theme";
import { TIMING, eo, rise, seg } from "./motion";
import { Rule } from "./Paper";

/** 把 "授权之后，**依然对结果有掌控力**" 拆成普通段和强调段 */
export const parseEm = (s: string): { text: string; em: boolean }[] => {
  const out: { text: string; em: boolean }[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let i = 0, mm: RegExpExecArray | null;
  while ((mm = re.exec(s))) {
    if (mm.index > i) out.push({ text: s.slice(i, mm.index), em: false });
    out.push({ text: mm[1], em: true });
    i = mm.index + mm[0].length;
  }
  if (i < s.length) out.push({ text: s.slice(i), em: false });
  return out;
};

export type StatementProps = {
  /** 每项一行；行里 **这样** 的部分用强调色 */
  lines: string[];
  x: number; y: number;
  /** 字号（像素；默认 88u） */
  px?: number;
  /** 行高倍数（默认 1.32） */
  lh?: number;
  /** 当前秒、起始秒、逐行错开（默认 0.18） */
  t: number; t0?: number; gap?: number;
  /** 最大宽度（像素），超过换行 */
  maxW?: number;
  /** 字重（默认 600），颜色（默认墨） */
  weight?: number; color?: string;
  /** 衬线（默认）或无衬线 */
  serif?: boolean;
  /** 对齐 */
  align?: "left" | "center" | "right";
  /** 强调段下面要不要扫一条强调色下划线（默认不要；想要就给出场后多少秒开始） */
  underlineAt?: number;
};
/** 大字陈述：一行一行从下方 28u 升起淡入，强调段变色，可选下划线扫过 */
export const Statement: React.FC<StatementProps> = ({ lines, x, y, px, lh = 1.32, t, t0 = 0, gap = 0.18, maxW, weight = 600, color = PAL.ink, serif = true, align = "left", underlineAt }) => {
  const acc = useAccent();
  const { u, W } = useStage();
  const fs = px ?? 88 * u;
  const width = maxW ?? W - x - 120 * u;
  return (
    <div style={{ position: "absolute", left: x, top: y, width, textAlign: align }}>
      {lines.map((ln, i) => {
        const r = rise(t, t0 + i * gap, TIMING.reveal, 28 * u);
        const parts = parseEm(ln);
        return (
          <div key={i} style={{ position: "relative", fontFamily: serif ? FONT.serif : FONT.sans, fontSize: fs, lineHeight: lh, fontWeight: weight, color, opacity: r.a,
            transform: `translateY(${r.dy}px)`, letterSpacing: serif ? fs * 0.01 : -fs * 0.01, whiteSpace: "pre-wrap" }}>
            {parts.map((p, k) => p.em
              ? <span key={k} style={{ color: acc, position: "relative", display: "inline-block" }}>
                  {p.text}
                  {underlineAt !== undefined ? <span style={{ position: "absolute", left: 0, bottom: -fs * 0.04, height: Math.max(3, fs * 0.055), width: `${100 * eo(seg(t, t0 + i * gap + underlineAt, t0 + i * gap + underlineAt + TIMING.marker))}%`, background: rgba(acc, 0.85), borderRadius: 1 }} /> : null}
                </span>
              : <span key={k}>{p.text}</span>)}
          </div>
        );
      })}
    </div>
  );
};

export type KickerProps = { text: string; x: number; y: number; t: number; t0?: number; px?: number; color?: string; dot?: boolean; serial?: string };
/** Kicker：小标签（大写、宽字距、等宽数字），前面一个强调色方点；serial 是"01" 这类编号，用强调色 */
export const Kicker: React.FC<KickerProps> = ({ text, x, y, t, t0 = 0, px, color = PAL.graphite, dot = true, serial }) => {
  const acc = useAccent();
  const { u } = useStage();
  const fs = px ?? 20 * u;
  const r = rise(t, t0, TIMING.reveal, 14 * u);
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: r.a, transform: `translateY(${r.dy}px)`, display: "flex", alignItems: "center", gap: fs * 0.7, whiteSpace: "nowrap" }}>
      {dot ? <div style={{ width: fs * 0.55, height: fs * 0.55, background: acc, borderRadius: fs * 0.1 }} /> : null}
      {serial ? <span style={{ ...labelStyle(fs, 700, 0.12), color: acc }}>{serial}</span> : null}
      <span style={{ ...labelStyle(fs, 600, 0.18), color }}>{text}</span>
    </div>
  );
};

export type ChapterCardProps = {
  /** 大编号："01"、"一" */
  no: string;
  title: string;
  /** 一句话说明（可空） */
  sub?: string;
  t: number; t0?: number;
  /** 位置（默认左栏中部） */
  x?: number; y?: number;
};
/** 章节卡：很大的衬线编号 + 一条强调色横线长出来 + 标题升起。用在每个章节开头 */
export const ChapterCard: React.FC<ChapterCardProps> = ({ no, title, sub, t, t0 = 0, x, y }) => {
  const acc = useAccent();
  const { u, m, H, W } = useStage();
  const X = x ?? m, Y = y ?? H * 0.3;
  const big = 240 * u;
  const r0 = rise(t, t0, 0.8, 36 * u);
  const lineP = seg(t, t0 + 0.35, t0 + 0.35 + TIMING.rule);
  const r1 = rise(t, t0 + 0.5, TIMING.reveal, 28 * u);
  const r2 = rise(t, t0 + 0.75, TIMING.reveal, 20 * u);
  return (
    <>
      <div style={{ position: "absolute", left: X - 6 * u, top: Y - big * 0.2, fontFamily: FONT.serif, fontSize: big, lineHeight: 1, fontWeight: 700, color: acc, opacity: r0.a, transform: `translateY(${r0.dy}px)`, letterSpacing: -big * 0.04 }}>{no}</div>
      <Rule x={X} y={Y + big * 0.92} len={Math.min(W - 2 * m, 520 * u)} p={lineP} color={PAL.ink} w={2 * u} />
      <div style={{ position: "absolute", left: X, top: Y + big * 0.92 + 36 * u, fontFamily: FONT.serif, fontSize: 72 * u, lineHeight: 1.2, fontWeight: 600, color: PAL.ink, opacity: r1.a, transform: `translateY(${r1.dy}px)`, whiteSpace: "nowrap" }}>{title}</div>
      {sub ? <div style={{ position: "absolute", left: X, top: Y + big * 0.92 + 36 * u + 72 * u * 1.2 + 18 * u, fontFamily: FONT.sans, fontSize: 30 * u, lineHeight: 1.5, color: PAL.graphite, opacity: r2.a, transform: `translateY(${r2.dy}px)`, maxWidth: 760 * u }}>{sub}</div> : null}
    </>
  );
};

export type QuoteProps = { text: string; by?: string; x: number; y: number; w: number; t: number; t0?: number; px?: number };
/** 引语：巨大的衬线引号（强调色、很淡）压在左上，正文衬线，下面署名小标签 */
export const Quote: React.FC<QuoteProps> = ({ text, by, x, y, w, t, t0 = 0, px }) => {
  const acc = useAccent();
  const { u } = useStage();
  const fs = px ?? 56 * u;
  const r0 = rise(t, t0, 0.9, 0);
  const r1 = rise(t, t0 + 0.2, TIMING.reveal, 24 * u);
  const r2 = rise(t, t0 + 0.9, TIMING.reveal, 12 * u);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w }}>
      <div style={{ position: "absolute", left: -fs * 0.35, top: -fs * 1.1, fontFamily: FONT.serif, fontSize: fs * 3.2, lineHeight: 1, color: rgba(acc, 0.18 * r0.a), fontWeight: 700 }}>“</div>
      <div style={{ position: "relative", fontFamily: FONT.serif, fontSize: fs, lineHeight: 1.45, color: PAL.ink, fontWeight: 600, opacity: r1.a, transform: `translateY(${r1.dy}px)` }}>{text}</div>
      {by ? <div style={{ marginTop: fs * 0.5, ...labelStyle(18 * u, 600, 0.2), color: PAL.graphite, opacity: r2.a, transform: `translateY(${r2.dy}px)` }}>— {by}</div> : null}
    </div>
  );
};

export type BodyProps = { text: string; x: number; y: number; w: number; t: number; t0?: number; px?: number; color?: string; serif?: boolean };
/** 正文段：无衬线、行高 1.6、次要色，用来放一句说明 */
export const Body: React.FC<BodyProps> = ({ text, x, y, w, t, t0 = 0, px, color = PAL.ink2, serif = false }) => {
  const { u } = useStage();
  const fs = px ?? 32 * u;
  const r = rise(t, t0, TIMING.reveal, 18 * u);
  return <div style={{ position: "absolute", left: x, top: y, width: w, fontFamily: serif ? FONT.serif : FONT.sans, fontSize: fs, lineHeight: 1.6, color, opacity: r.a, transform: `translateY(${r.dy}px)`, whiteSpace: "pre-wrap" }}>{text}</div>;
};

