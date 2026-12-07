// 题签：竖式题签（系列名浅红小签 + 标题），横式片名签；落下 = 淡入 + 14 下滑 + 吃墨显现
import React from "react";
import { PAL, FONT } from "./theme";
import { Block } from "./Print";
import { Seal } from "./Seal";

const vlen = (s: string, size: number, gap = 1.06) => [...s].reduce((h, c) => h + (c === " " ? size * 0.45 : size * gap), 0);
/** 竖排文字（逐字），返回 <text> 列表 */
export const VText: React.FC<{ str: string; cx: number; y0: number; size: number; gap?: number; weight?: number; color?: string }> = ({ str, cx, y0, size, gap = 1.06, weight = 700, color = PAL.sumi }) => {
  let y = y0 + size / 2;
  const out: React.ReactNode[] = [];
  [...str].forEach((c, i) => {
    if (c === " ") { y += size * 0.45; return; }
    out.push(<text key={i} x={cx} y={y} fontFamily={FONT} fontWeight={weight} fontSize={size} fill={color} textAnchor="middle" dominantBaseline="central">{c}</text>);
    y += size * gap;
  });
  return <g filter="url(#uk-carve)">{out}</g>;
};
/** 竖题签的尺寸 */
export const cartoucheSize = (title: string, o: { series?: string; w?: number; size?: number; ssize?: number } = {}) => {
  const { series = "", w = 84, size = 50, ssize = 27 } = o;
  const th = vlen(title, size) + 26, sh = series ? vlen(series, ssize) + 20 : 0;
  return { w, h: sh + th, sh };
};

export type CartoucheProps = {
  /** 题签中心 x、上缘 y（设计单位，纸的坐标） */
  cx: number; y0: number;
  title: string;
  /** 上方浅红小签里的系列名，空串 = 不要小签 */
  series?: string;
  w?: number; size?: number; ssize?: number;
  /** 落下进度 0～1（0.35 秒） */
  p?: number;
  /** 印章：字、进度（0.3 秒）、位置偏移（相对题签下缘中点）、边长 */
  seal?: { chars: string; p?: number; dx?: number; dy?: number; size?: number; seed?: number };
  fill?: string; tab?: string;
};
/** 竖题签：奶油色签条，粗细双框，系列名小签，标题，旁边一枚印章（每幅画的"句号"） */
export const Cartouche: React.FC<CartoucheProps> = ({ cx, y0, title, series = "", w = 84, size = 50, ssize = 27, p = 1, seal, fill = PAL.cream, tab = PAL.beniL }) => {
  const { h, sh } = cartoucheSize(title, { series, w, size, ssize });
  const x0 = cx - w / 2;
  return (
    <g>
      <Block g={0} reveal={p} reg={[0, 0]} shift={[0, -14]} speck={0.12}>
        <g opacity={Math.min(1, p * 2)}>
          <rect x={x0} y={y0} width={w} height={h} fill={fill} />
          {series ? <rect x={x0} y={y0} width={w} height={sh} fill={tab} /> : null}
          <rect x={x0} y={y0} width={w} height={h} fill="none" stroke={PAL.sumi} strokeWidth={3} />
          <rect x={x0 + 5} y={y0 + 5} width={w - 10} height={h - 10} fill="none" stroke={PAL.sumi} strokeWidth={1.2} />
          {series ? <line x1={x0 + 5} x2={x0 + w - 5} y1={y0 + sh} y2={y0 + sh} stroke={PAL.sumi} strokeWidth={1.5} /> : null}
          {series ? <VText str={series} cx={cx} y0={y0 + 11} size={ssize} weight={500} /> : null}
          <VText str={title} cx={cx} y0={y0 + sh + 13} size={size} />
        </g>
      </Block>
      {seal ? (
        <Seal chars={seal.chars} p={seal.p ?? 1} seed={seal.seed ?? 3} size={seal.size ?? (seal.chars.length > 1 ? 74 : 62)}
          x={cx + (seal.dx ?? 0)} y={y0 + h + (seal.dy ?? 58)} rot={0.02} />
      ) : null}
    </g>
  );
};

export type TitleSlipProps = {
  x0: number; y0: number; w?: number; h?: number;
  title: string;
  /** 下方浅红带里的小字（字距放宽） */
  sub?: string;
  size?: number; p?: number;
};
/** 横式片名签：奶油色，粗细双框，下方一条浅红带写副标题 */
export const TitleSlip: React.FC<TitleSlipProps> = ({ x0, y0, w = 720, h = 150, title, sub = "", size = 62, p = 1 }) => (
  <Block g={0} reveal={p} reg={[0, 0]} shift={[0, -12]} speck={0.12}>
    <g opacity={Math.min(1, p * 2)}>
      <rect x={x0} y={y0} width={w} height={h} fill={PAL.cream} />
      {sub ? <rect x={x0} y={y0 + h - 40} width={w} height={40} fill={PAL.beniL} /> : null}
      <rect x={x0} y={y0} width={w} height={h} fill="none" stroke={PAL.sumi} strokeWidth={3} />
      <rect x={x0 + 6} y={y0 + 6} width={w - 12} height={h - 12} fill="none" stroke={PAL.sumi} strokeWidth={1.2} />
      {sub ? <line x1={x0 + 6} x2={x0 + w - 6} y1={y0 + h - 40} y2={y0 + h - 40} stroke={PAL.sumi} strokeWidth={1.5} /> : null}
      <g filter="url(#uk-carve)">
        <text x={x0 + w / 2} y={y0 + (sub ? (h - 40) / 2 + 2 : h / 2)} fontFamily={FONT} fontWeight={700} fontSize={size} fill={PAL.sumi} textAnchor="middle" dominantBaseline="central">{title}</text>
        {sub ? <text x={x0 + w / 2} y={y0 + h - 20} fontFamily={FONT} fontWeight={500} fontSize={22} letterSpacing={7} style={{ whiteSpace: "pre" }} fill={PAL.sumi} textAnchor="middle" dominantBaseline="central">{sub}</text> : null}
      </g>
    </g>
  </Block>
);
