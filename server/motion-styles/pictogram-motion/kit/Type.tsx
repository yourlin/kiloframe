// 文字即架构：900 字重的超大标题、粗的第二语言行、角落里的小号元信息。
// 入场：遮罩上滑（标题先，第二行晚 0.08 s，角标再晚）；元信息打字出现、没有光标。
import React from "react";
import { measureText } from "@remotion/layout-utils";
import { E, clamp } from "./motion";
import { FONT, META_STYLE, rgba, useGrid } from "./theme";

const ASC = 0.88; // Noto Sans CJK 的上伸部（em），行高 1 时基线在顶上 0.88 em

/**
 * "超粗"：Noto Sans CJK Black 的拉丁字母比原版标题字体细（竖笔只有字高的 0.21），
 * 加一圈同色描边（0.055 em）把竖笔加粗到字高的约 0.32，字间隙也随之收紧到约 7%。900 字重的标题、大数字都用它。
 */
export const heavy = (px: number, color: string, text = ""): React.CSSProperties => ({
  // 汉字本身够黑，只加很薄的一圈（0.012 em），否则笔画间的小空白会被填死
  WebkitTextStroke: `${(/[\u3400-\u9fff]/.test(text) ? 0.012 : 0.055) * px}px ${color}`,
  paintOrder: "stroke fill",
});

/** 字号自适应：宽度超过 maxW 就缩小（ls = 字距，em） */
export const fitPx = (text: string, px: number, maxW: number, weight = 900, ls = -0.02) => {
  if (!text) return px;
  const w = measureText({ text, fontFamily: FONT.family, fontSize: px, fontWeight: String(weight), letterSpacing: `${ls * px}px` }).width;
  return w > maxW ? Math.floor((px * maxW) / w) : px;
};
export const textWidth = (text: string, px: number, weight = 900, ls = 0) =>
  measureText({ text, fontFamily: FONT.family, fontSize: px, fontWeight: String(weight), letterSpacing: `${ls}px` }).width;

type Align = "left" | "right" | "center";
const place = (x: number, align: Align, W: number): React.CSSProperties =>
  align === "left" ? { left: x } : align === "right" ? { right: W - x } : { left: x, transform: "translateX(-50%)" };

export type MaskTextProps = {
  text: string;
  /** 基线位置（px） */
  x: number;
  y: number;
  px: number;
  weight?: number;
  color: string;
  /** 进度 0→1（用 inv(开始, 结束, lt) 算） */
  p: number;
  align?: Align;
  /** 字距（px） */
  ls?: number;
  /** 1 = 从下往上滑出（默认），-1 = 从上往下 */
  dir?: 1 | -1;
  ease?: (t: number) => number;
  /** 空心字（大编号用）：描边宽度 px */
  stroke?: number;
  opacity?: number;
};

/** 遮罩上滑的一行字 */
export const MaskText: React.FC<MaskTextProps> = ({ text, x, y, px, weight = 900, color, p, align = "left", ls = 0, dir = 1, ease = E.oExp, stroke, opacity = 1 }) => {
  const { W } = useGrid();
  if (p <= 0 || !text) return null;
  const pad = 6;
  const dy = (1 - ease(p)) * (px + 16) * dir;
  return (
    <div style={{ position: "absolute", top: y - ASC * px - pad, height: px + pad * 2, overflow: "hidden", whiteSpace: "nowrap", padding: `0 20px`, margin: "0 -20px", opacity, ...place(x, align, W) }}>
      <div
        style={{
          fontFamily: FONT.family, fontWeight: weight, fontSize: px, lineHeight: 1, letterSpacing: ls, marginTop: pad,
          color: stroke ? "transparent" : color,
          ...(stroke ? { WebkitTextStroke: `${stroke}px ${color}` } : weight >= 900 ? heavy(px, color, text) : {}),
          transform: `translateY(${dy}px)`, marginRight: align === "left" ? 0 : -ls,
        }}
      >
        {text}
      </div>
    </div>
  );
};

/** 打字出现的元信息（等宽数字、全大写、宽字距，没有光标） */
export const TypeOn: React.FC<{ text: string; x: number; y: number; px: number; color: string; p: number; align?: Align; ls?: number; weight?: number }> = ({
  text, x, y, px, color, p, align = "left", ls = 3, weight = 500,
}) => {
  const { W } = useGrid();
  const n = Math.floor(text.length * clamp(p) + 0.001);
  if (n <= 0) return null;
  return (
    <div style={{ position: "absolute", top: y - ASC * px, whiteSpace: "pre", ...META_STYLE, fontWeight: weight, fontSize: px, lineHeight: 1, letterSpacing: ls, color, ...place(x, align, W) }}>
      {text.slice(0, n)}
    </div>
  );
};

/** 细线擦出（p 0→1，从左往右） */
export const Hairline: React.FC<{ x: number; y: number; w: number; color: string; p?: number; lw?: number }> = ({ x, y, w, color, p = 1, lw = 2 }) => (
  <div style={{ position: "absolute", left: x, top: y, width: w * clamp(p), height: lw, background: color }} />
);

/** 空心大编号：描边 2 px，透明度 0.2，从下方 60 px 升起（oExp 0～0.6 s） */
export const OutlineNumber: React.FC<{ text: string; x: number; y: number; px: number; color: string; lt: number; align?: Align; alpha?: number; lw?: number }> = ({
  text, x, y, px, color, lt, align = "left", alpha = 0.2, lw = 2,
}) => {
  const { W, k } = useGrid();
  const a = alpha * E.o3(clamp((lt - 0.05) / 0.45));
  const dy = (1 - E.oExp(clamp(lt / 0.6))) * 60 * k;
  return (
    <div
      style={{
        position: "absolute", top: y - ASC * px + dy, fontFamily: FONT.family, fontWeight: 800, fontSize: px, lineHeight: 1, letterSpacing: -px * 0.033,
        color: "transparent", WebkitTextStroke: `${lw}px ${rgba(color, a)}`, whiteSpace: "nowrap", ...place(x, align, W),
      }}
    >
      {text}
    </div>
  );
};

/** 等宽角标小块（"NEW"、"5×5 · 3×3"）：底色块从左长出，o（oExp） */
export const Chip: React.FC<{ text: string; x: number; y: number; bg: string; color: string; p: number; align?: Align }> = ({ text, x, y, bg, color, p, align = "left" }) => {
  const { k } = useGrid();
  const px = 20 * k;
  const tw = textWidth(text, px, 500, 3 * k) + 28 * k;
  const e = E.oExp(p);
  if (e <= 0) return null;
  const left = align === "right" ? x - tw : align === "center" ? x - tw / 2 : x;
  return (
    <div style={{ position: "absolute", left, top: y, width: tw * e, height: 38 * k, background: bg, opacity: e, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 14 * k, top: (38 * k - px) / 2 - 1, ...META_STYLE, fontSize: px, lineHeight: 1, letterSpacing: 3 * k, color, whiteSpace: "nowrap" }}>{text}</div>
    </div>
  );
};

export type TextBlockProps = {
  /** 大标题（主语言） */
  title: string;
  /** 第二语言大行（粗） */
  second?: string;
  /** 第三行小字（可选，比如第三种语言或一句说明） */
  third?: string;
  /** 元信息：家族名 + 编号，如 "BALL GAMES   07 / 24" */
  meta?: string;
  tag?: string;
  tagBg?: string;
  tagColor?: string;
  /** 标题基线（px） */
  x: number;
  y: number;
  /** 镜头内秒数 */
  lt: number;
  fg: string;
  dim?: string;
  align?: Align;
  maxW?: number;
  /** 1080p 下的字号：标题 170（面板版 150、跑道 160），第二行 92 */
  titlePx?: number;
  secondPx?: number;
  /** 快切卡（2 拍）：所有时间 ×0.7 */
  fast?: boolean;
};

/** 卡片文字块：元信息 → 大标题 → 第二语言 → 小字 → 角标 */
export const TextBlock: React.FC<TextBlockProps> = ({ title, second, third, meta, tag, tagBg, tagColor, x, y, lt, fg, dim, align = "left", maxW = 860, titlePx = 170, secondPx = 92, fast }) => {
  const { k } = useGrid();
  const kk = fast ? 0.7 : 1;
  const d = dim ?? rgba(fg, 0.72);
  const tp = fitPx(title, titlePx * k, maxW * k, 900, -0.02);
  const zp = second ? Math.min(secondPx * k, fitPx(second, secondPx * k, maxW * k, 900, 0.02)) : secondPx * k;
  const inv2 = (a: number, b: number) => clamp((lt - a * kk) / ((b - a) * kk));
  return (
    <>
      {meta ? <TypeOn text={meta} x={x} y={y - titlePx * k - 40 * k} px={22 * k} color={d} p={inv2(0.02, 0.3)} align={align} ls={3 * k} /> : null}
      <MaskText text={title} x={x} y={y} px={tp} color={fg} p={inv2(0, 0.5)} align={align} ls={-0.02 * tp} />
      {second ? <MaskText text={second} x={x} y={y + zp + 34 * k} px={zp} color={fg} p={inv2(0.08, 0.55)} align={align} ls={2 * k} /> : null}
      {third ? <MaskText text={third} x={x} y={y + zp + 96 * k} px={28 * k} weight={500} color={d} p={inv2(0.16, 0.6)} align={align} ls={5 * k} /> : null}
      {tag ? <Chip text={tag} x={x} y={y + zp + (third ? 130 : 80) * k} bg={tagBg ?? fg} color={tagColor ?? "#000"} p={inv2(0.2, 0.5)} align={align} /> : null}
    </>
  );
};
