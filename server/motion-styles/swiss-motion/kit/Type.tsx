// 文字：逐词（中文逐字）从基线下方的裁切框里升起，向上离开。从不淡入。
import React from "react";
import { E16, E8, snap } from "./motion";
import { FONT, TYPE, useSwiss, useTheme } from "./theme";
import { useT } from "./motion";

const CJK = /[　-鿿＀-￯]/;
const PUNCT = /^[，。、；：？！,.;:?!）)」』”’·…—]+$/;

/** 拆成出现单位：有空格按词；中文按字，标点跟着前一个字，连续的西文和数字算一个词 */
export const tokenize = (line: string): { s: string; space: boolean }[] => {
  const out: { s: string; space: boolean }[] = [];
  for (const part of line.split(/(\s+)/)) {
    if (!part) continue;
    if (/^\s+$/.test(part)) {
      if (out.length) out[out.length - 1].space = true;
      continue;
    }
    let buf = "";
    const flush = () => {
      if (buf) out.push({ s: buf, space: false });
      buf = "";
    };
    for (const ch of part) {
      if (PUNCT.test(ch)) {
        if (buf) buf += ch;
        else if (out.length) out[out.length - 1].s += ch;
        else buf = ch;
      } else if (CJK.test(ch)) {
        flush();
        buf = ch;
        flush();
      } else {
        if (buf && CJK.test(buf[buf.length - 1])) flush();
        buf += ch;
      }
    }
    flush();
  }
  // 中文标点挂在前一个字上：上面 flush 后单独成段的标点并回去
  return out.reduce<{ s: string; space: boolean }[]>((a, x) => {
    if (a.length && PUNCT.test(x.s)) a[a.length - 1].s += x.s;
    else a.push(x);
    return a;
  }, []);
};

export type RevealTextProps = {
  /** 文字；"\n" 换行（每行齐左） */
  text: string;
  /** 左边 x（像素） */
  x: number;
  /** 第一行的基线 y（像素） */
  y: number;
  /** 字号（像素） */
  size: number;
  weight?: number;
  color?: string;
  /** 第一个词开始升起的时刻（秒）；每个词 1/16 音符升起 */
  start: number;
  /** 词与词的间隔（秒），默认一个八分音符；中文逐字时建议 E16 */
  stagger?: number;
  /** 每个词各自的开始时刻（秒，覆盖 start/stagger），比如配音的逐字时间 */
  times?: number[];
  /** 在这个时刻向上离开完毕（秒，1/8 音符）；不填就一直留着 */
  end?: number;
  /** 行距（倍数），默认 1.0 */
  leading?: number;
  /** 字距（em）。默认：字号 ≥ 90u 时 −0.022em，否则 0 */
  tracking?: number;
  /** 一次全部出现（不逐词） */
  whole?: boolean;
};

/** 裁切式文字。基线对齐，齐左右不齐 */
export const RevealText: React.FC<RevealTextProps> = ({
  text, x, y, size, weight = 700, color, start, stagger = E8, times, end, leading = 1.0, tracking, whole = false,
}) => {
  const t = useT();
  const { u } = useSwiss();
  const th = useTheme();
  const col = color ?? th.ink;
  const ls = tracking ?? (size >= 90 * u ? -0.022 : 0);
  const q = end === undefined ? 0 : snap(t, end, E8);
  if (q >= 1) return null;
  const lines = text.split("\n");
  let k = 0;
  return (
    <>
      {lines.map((ln, li) => {
        const toks = whole ? [{ s: ln, space: false }] : tokenize(ln);
        return (
          <div
            key={li}
            style={{
              position: "absolute", left: x, top: y + li * size * leading - size * 1.03, display: "flex", whiteSpace: "pre",
              fontFamily: FONT, fontSize: size, fontWeight: weight, color: col, letterSpacing: `${ls}em`, lineHeight: `${size * 1.3}px`,
            }}
          >
            {toks.map((tk, i) => {
              const ti = times?.[k] ?? start + k * stagger;
              k++;
              const p = snap(t, ti + E16, E16);
              return (
                <span key={i} style={{ display: "inline-block", overflow: "hidden", height: size * 1.3, marginRight: tk.space ? "0.28em" : 0 }}>
                  <span style={{ display: "inline-block", transform: `translateY(${(1 - p) * size * 1.3 - q * size * 1.3}px)` }}>{tk.s}</span>
                </span>
              );
            })}
          </div>
        );
      })}
    </>
  );
};

/** 文字有多少个出现单位（算时长用） */
export const tokenCount = (text: string) => text.split("\n").reduce((a, l) => a + tokenize(l).length, 0);

export type StatementProps = {
  /** 灰色导语（小字，中等字重），比如"规则一" */
  lead?: string;
  /** 陈述句（大字，粗体）；"\n" 换行 */
  text: string;
  /** 左边 x，默认第 0 栏 */
  x?: number;
  /** 导语基线 y，默认 168u；陈述句基线在它下方 84u */
  y?: number;
  start: number;
  end?: number;
  /** 非规则句用常规字重（400），规则句用粗体（700） */
  soft?: boolean;
  size?: number;
  stagger?: number;
};

/** 版面式字幕：一句灰色小导语 + 一句大陈述，齐左落在栏线上（旧版的 drawLine） */
export const Statement: React.FC<StatementProps> = ({ lead, text, x, y, start, end, soft = false, size, stagger }) => {
  const g = useSwiss();
  const th = useTheme();
  const X = x ?? g.x(0);
  const Y = y ?? 168 * g.u;
  const S = size ?? TYPE.statement * g.u;
  const st = stagger ?? (CJK.test(text) ? E16 : E8 + E16);
  const nLead = lead ? tokenCount(lead) : 0;
  return (
    <>
      {lead ? <RevealText text={lead} x={X} y={Y} size={TYPE.lead * g.u} weight={500} color="#77766F" start={start} stagger={st} end={end} /> : null}
      <RevealText text={text} x={X} y={Y + (lead ? 84 * g.u : 0)} size={S} weight={soft ? 400 : 700} color={th.ink} start={start + nLead * st} stagger={st} end={end} leading={1.1} />
    </>
  );
};
