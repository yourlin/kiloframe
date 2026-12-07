// 字：描边大字（墨色描边垫在填充下面）、逐字弹出的标题、打字机。
import React from "react";
import { measureText } from "@remotion/layout-utils";
import { E, seg, useT, hopY } from "./beat";
import { FONT, K } from "./theme";

/** 量字宽（像素），默认思源黑体 Black */
export const textWidth = (text: string, size: number, weight: number = 900, family: string = FONT.sans) =>
  text ? measureText({ text, fontFamily: family, fontSize: size, fontWeight: String(weight) }).width : 0;

/** 字号自适应：放进 maxW 宽，最大 size */
export const fitSize = (text: string, size: number, maxW: number, weight = 900) => {
  const w = textWidth(text, size, weight);
  return w > maxW ? Math.floor((size * maxW) / w) : size;
};

export type GTextProps = {
  text: string;
  x?: number;
  y?: number;
  size: number;
  fill?: string;
  /** 描边色，默认墨色；"none" = 不描边 */
  stroke?: string;
  /** 描边宽，默认字号的 14% */
  sw?: number;
  anchor?: "start" | "middle" | "end";
  weight?: number;
  family?: string;
  /** 字间距（像素） */
  ls?: number;
};

/**
 * 描边大字（telop）：白或黄填充 + 字号 14% 的墨色描边，描边在填充下面（paint-order: stroke）。
 * 有描边时再叠一层同色细描边（fat，默认字号 4%）把笔画加肉、转角磨圆，接近原版圆体的厚度
 */
export const GText: React.FC<GTextProps & { fat?: number }> = ({
  text,
  x = 0,
  y = 0,
  size,
  fill = K.white,
  stroke = K.ol,
  sw,
  anchor = "middle",
  weight = 900,
  family = FONT.sans,
  ls = 0,
  fat,
}) => {
  const base = {
    x,
    y,
    fontSize: size,
    fontFamily: family,
    fontWeight: weight,
    textAnchor: anchor,
    letterSpacing: ls,
    strokeLinejoin: "round" as const,
  };
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  if (stroke === "none") return <text {...base} fill={fill}>{text}</text>;
  const f = fat ?? (size >= 48 ? size * 0.04 : 0);
  const w = (sw ?? size * 0.14) + f;
  return (
    <g>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <text {...base} fill={fill} stroke={stroke} strokeWidth={w} paintOrder="stroke">
        {text}
      </text>
      {f > 0 ? (
        // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
        <text {...base} fill={fill} stroke={fill} strokeWidth={f}>
          {text}
        </text>
      ) : null}
    </g>
  );
};

export type CharsProps = Omit<GTextProps, "anchor"> & {
  anchor?: "start" | "middle" | "end";
  /** 第一个字开始弹出的时间（秒） */
  t0: number;
  /** 字与字的间隔（秒），标题 0.06，副标题 0.015 */
  stagger?: number;
  /** 每个字的弹出时长（秒） */
  d?: number;
  /** 从下面多少像素弹上来 */
  from?: number;
  /** 从这个时间起，每个字跟拍小跳 hop 像素（错开 0.04 秒） */
  hopFrom?: number;
  hop?: number;
};

/** 逐字弹出的标题：每个字从下方挤压回弹（back-ease），t0 之前不显示 */
export const Chars: React.FC<CharsProps> = ({
  text,
  x = 0,
  y = 0,
  size,
  t0,
  stagger = 0.06,
  d = 0.3,
  from = 80,
  anchor = "middle",
  ls = 0,
  hopFrom,
  hop = 12,
  ...rest
}) => {
  const t = useT();
  const arr = [...text];
  const weight = rest.weight ?? 900;
  const widths = arr.map((c) => textWidth(c, size, weight, rest.family));
  const total = widths.reduce((a, b) => a + b, 0) + ls * (arr.length - 1);
  let cx = anchor === "middle" ? x - total / 2 : anchor === "end" ? x - total : x;
  return (
    <g>
      {arr.map((ch, i) => {
        const w = widths[i];
        const gx = cx + w / 2;
        cx += w + ls;
        const s = t0 + i * stagger;
        if (t < s || ch === " ") return null;
        const p = seg(t, s, s + d);
        const sc = E.back(p);
        const sq = 1 + 0.25 * Math.sin(p * Math.PI) * (1 - p);
        const h = size * 0.35;
        const hy = hopFrom !== undefined && t >= hopFrom ? hopY(t + i * 0.04, hop) : 0;
        return (
          <g
            key={i}
            transform={`translate(${gx} ${y + from * (1 - E.out(p)) + hy}) translate(0 ${-h}) scale(${sc / sq} ${sc * sq}) translate(0 ${h})`}
          >
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            <GText text={ch} size={size} {...rest} anchor="middle" />
          </g>
        );
      })}
    </g>
  );
};

export type TypewriterProps = Omit<GTextProps, "text"> & {
  text: string;
  t0: number;
  /** 每个字的间隔（秒）：默认 1/8 拍 = 0.05 */
  per?: number;
};

/** 打字机：t0 起每 per 秒多出一个字（成绩单、便签、对话框） */
export const Typewriter: React.FC<TypewriterProps> = ({ text, t0, per = 0.05, stroke = "none", fill = K.ol, anchor = "start", ...rest }) => {
  const t = useT();
  const arr = [...text];
  const n = t < t0 ? 0 : Math.min(arr.length, Math.floor((t - t0) / per) + 1);
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  return <GText text={arr.slice(0, n).join("")} stroke={stroke} fill={fill} anchor={anchor} {...rest} />;
};

/** 打字机写完的时间 */
export const typeEnd = (text: string, t0: number, per = 0.05) => t0 + [...text].length * per;
