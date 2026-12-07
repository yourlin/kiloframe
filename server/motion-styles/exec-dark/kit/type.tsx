// 文字组件：大字陈述（衬线，逐行由模糊到清晰升起）、片名卡、章节卡（压暗 + 居中大标题缩回左上角）、引语、正文、片头 / 片尾卡。
import React from "react";
import { AbsoluteFill } from "remotion";
import { FONT, LAYOUT, PAL, rgba, useAccent, useStage } from "./theme";
import { TIMING, clamp, eo, eio, riseBlurStyle, seg } from "./motion";
import { Rule } from "./Stage";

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
  /** 字号（默认 56u；金句 74u；片名 180u） */
  px?: number; lh?: number;
  t: number; t0?: number; gap?: number;
  maxW?: number;
  weight?: number; color?: string;
  serif?: boolean;
  align?: "left" | "center" | "right";
  /** 强调段出场后多少秒扫一条下划线（默认不扫） */
  underlineAt?: number;
  /** 文字投影（压在照片上时开，默认开） */
  shadow?: boolean;
};
/** 大字陈述：一行一行由模糊到清晰地升起，强调段变琥珀，可选下划线扫过 */
export const Statement: React.FC<StatementProps> = ({ lines, x, y, px, lh = 1.4, t, t0 = 0, gap = 0.3, maxW, weight = 700, color = PAL.text, serif = true, align = "left", underlineAt, shadow = true }) => {
  const acc = useAccent();
  const { u, W } = useStage();
  const fs = px ?? 56 * u;
  const width = maxW ?? W - x - LAYOUT.margin * u;
  return (
    <div style={{ position: "absolute", left: x, top: y, width, textAlign: align }}>
      {lines.map((ln, i) => (
        <div key={i} style={{ position: "relative", fontFamily: serif ? FONT.serif : FONT.sans, fontSize: fs, lineHeight: lh, fontWeight: weight, color, whiteSpace: "pre-wrap",
          letterSpacing: serif ? fs * 0.02 : 0, textShadow: shadow ? `0 ${8 * u}px ${40 * u}px rgba(0,0,0,0.6)` : undefined, ...riseBlurStyle(t, t0 + i * gap, TIMING.reveal, 30 * u) }}>
          {parseEm(ln).map((p, k) => p.em
            ? <span key={k} style={{ color: acc, position: "relative", display: "inline-block" }}>
                {p.text}
                {underlineAt !== undefined ? <span style={{ position: "absolute", left: 0, bottom: -fs * 0.1, height: Math.max(3, fs * 0.07), width: `${100 * eo(seg(t, t0 + i * gap + underlineAt, t0 + i * gap + underlineAt + TIMING.marker))}%`, background: rgba(acc, 0.95), borderRadius: 1 }} /> : null}
              </span>
            : <span key={k}>{p.text}</span>)}
        </div>
      ))}
    </div>
  );
};

/** 逐字出现（片名、"Team O6"）：每个字从下方升起、由模糊到清晰 */
export const Chars: React.FC<{ text: string; t: number; t0?: number; step?: number; px: number; serif?: boolean; weight?: number; color?: string; tracking?: number; emFrom?: number }> =
  ({ text, t, t0 = 0, step = 0.12, px, serif = true, weight = 700, color = PAL.text, tracking = 0.1, emFrom }) => {
  const acc = useAccent();
  const chars = Array.from(text);
  return (
    <span style={{ display: "inline-block", fontFamily: serif ? FONT.serif : FONT.sans, fontSize: px, fontWeight: weight, letterSpacing: px * tracking, lineHeight: 1.1 }}>
      {chars.map((c, i) => {
        const p = eo(seg(t, t0 + i * step, t0 + i * step + 1.0));
        return <span key={i} style={{ display: "inline-block", color: emFrom !== undefined && i >= emFrom ? acc : color, opacity: p, transform: `translateY(${((1 - p) * 40).toFixed(1)}px) scale(${(0.9 + 0.1 * p).toFixed(3)})`, filter: p < 1 ? `blur(${((1 - p) * 10).toFixed(1)}px)` : undefined }}>{c === " " ? " " : c}</span>;
      })}
    </span>
  );
};

export type ChapterCardProps = {
  no: string; title: string;
  /** 小节名：和 Kicker 的第三段一样，大标题缩回左上角后出现 */
  section?: string;
  t: number; t0?: number;
};
/**
 * 章节卡（镜内动画，不是独立镜头）：开头 1.5 秒整个画面压暗 75%，居中 88u 大字"01 原因分析"由模糊到清晰升起，
 * 停住，然后压暗退去、大标题收小飞到左上角变成 Kicker。用在每个章节的第一镜，放在 Plate 之上、内容之上。
 */
export const ChapterCard: React.FC<ChapterCardProps> = ({ no, title, section, t, t0 = 0 }) => {
  const acc = useAccent();
  const { W, H, u, m } = useStage();
  const T = 1.6;
  const x = clamp(seg(t, t0, t0 + T));
  const dim = x < 0.5 ? 0.75 : 0.75 * (1 - eo(seg(x, 0.5, 1)));
  const big = 88 * u, small = 26 * u;
  // 0～22% 升起；22%～62% 停住；62%～100% 收小飞向左上角
  const inP = eo(seg(x, 0, 0.22)), outP = eio(seg(x, 0.62, 1));
  const scale = 1 - (1 - small / big) * outP;
  const cx = W / 2 + (m - W / 2) * outP, cy = H * 0.5 + (LAYOUT.kickerTop * u + small * 0.5 - H * 0.5) * outP;
  const blur = (1 - inP) * 8;
  return (
    <>
      <AbsoluteFill style={{ background: "#0B0D11", opacity: dim }} />
      <div style={{ position: "absolute", left: cx, top: cy, transform: `translate(${outP < 1 ? "-50%" : "0"}, -50%) scale(${scale.toFixed(4)})`, transformOrigin: outP < 1 ? "center" : "left center",
        opacity: inP, filter: blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : undefined, whiteSpace: "nowrap", fontFamily: FONT.sans, fontSize: big, letterSpacing: 12 * u, fontWeight: 300, color: PAL.text, textAlign: "left" }}>
        <b style={{ color: acc, fontWeight: 700, marginRight: 40 * u }}>{no}</b>{title}
        {section ? <span style={{ color: PAL.text, marginLeft: 18 * u, opacity: outP }}>{section}</span> : null}
      </div>
    </>
  );
};

export type TitleCardProps = { title: string; sub?: string; line?: string; t: number; t0?: number };
/** 片名卡：180u 衬线片名逐字出现，副题升起，第三行里的 **短语** 变琥珀并被下划线扫过 */
export const TitleCard: React.FC<TitleCardProps> = ({ title, sub, line, t, t0 = 0 }) => {
  const { W, H, u } = useStage();
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 120 * u, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textShadow: `0 ${8 * u}px ${40 * u}px rgba(0,0,0,0.6)` }}><Chars text={title} t={t} t0={t0 + 0.05} step={0.14} px={180 * u} tracking={0.11} /></div>
      {sub ? <div style={{ marginTop: 28 * u, fontFamily: FONT.sans, fontSize: 46 * u, color: PAL.text2, letterSpacing: 6 * u, ...riseBlurStyle(t, t0 + 1.0, TIMING.reveal, 30 * u) }}>{sub}</div> : null}
      {line ? <div style={{ marginTop: 70 * u, width: W }}><Statement lines={[line]} x={0} y={0} px={42 * u} serif={false} weight={500} align="center" t={t} t0={t0 + 1.8} underlineAt={0.8} maxW={W} shadow={false} /></div> : null}
    </div>
  );
};

export type BrandCardProps = { brand: string; em?: string; tail?: string; title?: string; t: number; t0?: number };
/**
 * 片头 / 片尾卡：两条琥珀细线从中心长出，中间衬线大字（brand 普通色 + em 琥珀色，比如 "Team " + "O6"），下面一行宽字距的 tail（"出品"）。
 * title 给了就是片尾卡：先 96u 片名，再细线，再 64u 的 "brand em tail"
 */
export const BrandCard: React.FC<BrandCardProps> = ({ brand, em, tail, title, t, t0 = 0 }) => {
  const { W, u } = useStage();
  const acc = useAccent();
  const lineLen = (title ? 520 : 760) * u;
  const Line = ({ at }: { at: number }) => <div style={{ position: "relative", width: lineLen, height: 3 * u }}><Rule x={0} y={1.5 * u} len={lineLen} p={seg(t, t0 + at, t0 + at + TIMING.rule)} w={3 * u} glow /></div>;
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 46 * u }}>
      {title ? <Chars text={title} t={t} t0={t0 + 0.1} step={0.12} px={96 * u} tracking={0.12} /> : <Line at={0.05} />}
      <Line at={title ? 0.5 : 0.05} />
      <div style={{ fontFamily: FONT.serif, fontSize: (title ? 64 : 150) * u, fontWeight: 600, letterSpacing: (title ? 14 : 22) * u, display: "flex", alignItems: "baseline", whiteSpace: "pre" }}>
        <Chars text={brand} t={t} t0={t0 + (title ? 0.8 : 0.2)} step={0.06} px={(title ? 64 : 150) * u} tracking={title ? 0.2 : 0.15} weight={600} />
        {em ? <Chars text={em} t={t} t0={t0 + (title ? 0.9 : 0.55)} step={0.12} px={(title ? 64 : 150) * u} tracking={title ? 0.2 : 0.15} weight={700} color={acc} /> : null}
        {tail && title ? <span style={{ marginLeft: 20 * u, ...riseBlurStyle(t, t0 + 1.0, TIMING.reveal, 20 * u) }}>{tail}</span> : null}
      </div>
      {tail && !title ? <div style={{ fontFamily: FONT.sans, fontSize: 46 * u, letterSpacing: 40 * u, paddingLeft: 40 * u, color: PAL.text2, marginTop: -16 * u, ...riseBlurStyle(t, t0 + 0.9, TIMING.reveal, 20 * u) }}>{tail}</div> : null}
      {!title ? <Line at={0.05} /> : null}
    </div>
  );
};

export type QuoteProps = { text: string; by?: string; x: number; y: number; w: number; t: number; t0?: number; px?: number };
/** 引语：衬线正文（**短语** 变琥珀）+ 灰色署名小字；一般放在玻璃卡里 */
export const Quote: React.FC<QuoteProps> = ({ text, by, x, y, w, t, t0 = 0, px }) => {
  const acc = useAccent();
  const { u } = useStage();
  const fs = px ?? 40 * u;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w }}>
      <div style={{ fontFamily: FONT.serif, fontSize: fs, lineHeight: 1.5, color: PAL.text, fontWeight: 600, whiteSpace: "nowrap", ...riseBlurStyle(t, t0, TIMING.reveal, 24 * u) }}>
        “{parseEm(text).map((p, k) => <span key={k} style={{ color: p.em ? acc : PAL.text }}>{p.text}</span>)}”
      </div>
      {by ? <div style={{ marginTop: 10 * u, fontFamily: FONT.sans, fontSize: 26 * u, color: PAL.mute, ...riseBlurStyle(t, t0 + 0.4, TIMING.reveal, 12 * u) }}>—— {by}</div> : null}
    </div>
  );
};

export type BodyProps = { text: string; x: number; y: number; w: number; t: number; t0?: number; px?: number; color?: string; align?: "left" | "center" | "right" };
/** 正文说明：无衬线 38u、副题色；行里 **短语** 变琥珀 */
export const Body: React.FC<BodyProps> = ({ text, x, y, w, t, t0 = 0, px, color = PAL.text2, align = "left" }) => {
  const acc = useAccent();
  const { u } = useStage();
  const fs = px ?? 38 * u;
  return <div style={{ position: "absolute", left: x, top: y, width: w, fontFamily: FONT.sans, fontSize: fs, lineHeight: 1.6, color, textAlign: align, whiteSpace: "pre-wrap", ...riseBlurStyle(t, t0, TIMING.reveal, 18 * u) }}>
    {parseEm(text).map((p, k) => <span key={k} style={{ color: p.em ? acc : undefined }}>{p.text}</span>)}
  </div>;
};
