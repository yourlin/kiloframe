// 笔触基础件：文字从左到右写出（笔头发光）、折线按长度画出（笔头发光）。
// 原画风里所有东西都是"画出来"的，入场一律用这两个，不用淡入。
import React from "react";
import { useCurrentFrame } from "remotion";
import { EASE, progress } from "./motion";
import { BP, FONT, INK_GLOW } from "./theme";

export type Pt = { x: number; y: number };

/** 折线长度 */
export const polyLength = (pts: Pt[]) => {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
};

/** 截取折线前 u（0~1），返回截出的点和笔头位置 */
export const truncate = (pts: Pt[], u: number): { pts: Pt[]; nib: Pt | null } => {
  if (u >= 1) return { pts, nib: null };
  if (u <= 0 || pts.length < 2) return { pts: [], nib: null };
  const L = polyLength(pts) * u;
  let acc = 0;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (acc + l >= L) {
      const k = (L - acc) / (l || 1);
      const q = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k };
      out.push(q);
      return { pts: out, nib: q };
    }
    acc += l;
    out.push(pts[i]);
  }
  return { pts: out, nib: pts[pts.length - 1] };
};

/** 发光笔头（SVG 里用） */
export const Nib: React.FC<{ x: number; y: number; r?: number }> = ({ x, y, r = 5 }) => (
  <g>
    <circle cx={x} cy={y} r={r * 3.2} fill="rgba(200,225,255,0.16)" />
    <circle cx={x} cy={y} r={r * 1.6} fill="rgba(220,236,255,0.45)" />
    <circle cx={x} cy={y} r={r * 0.75} fill="#ffffff" />
  </g>
);

/**
 * 按长度画出的折线（SVG 里用）。u = 0~1 进度；dash 用 theme 的 DASH；nib 默认在画的过程中显示笔头
 */
export const InkPath: React.FC<{
  pts: Pt[];
  u?: number;
  width?: number;
  dash?: string;
  opacity?: number;
  closed?: boolean;
  nib?: boolean;
}> = ({ pts, u = 1, width = 2, dash, opacity = 1, closed, nib = true }) => {
  const all = closed && pts.length > 2 ? [...pts, pts[0]] : pts;
  const { pts: P, nib: head } = truncate(all, u);
  if (P.length < 2) return null;
  const d = P.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  return (
    <g opacity={opacity}>
      <path d={d} fill="none" stroke={BP.line} strokeOpacity={0.14} strokeWidth={width * 3.4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />
      <path d={d} fill="none" stroke={BP.line} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />
      {nib && head ? <Nib x={head.x} y={head.y} r={Math.max(3, width * 1.6)} /> : null}
    </g>
  );
};

export type WriteOnProps = {
  text: string;
  /** 开始写的帧（相对所在的 Sequence） */
  start: number;
  /** 写完用多少帧 */
  dur: number;
  style?: React.CSSProperties;
  /** 写的时候显示发光笔头（默认 true） */
  nib?: boolean;
};

/** 文字从左到右写出，笔头发光。宽度不跳动：没写到的部分只是裁掉 */
export const WriteOn: React.FC<WriteOnProps> = ({ text, start, dur, style, nib = true }) => {
  const frame = useCurrentFrame();
  const p = progress(frame, start, dur, EASE.out);
  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        whiteSpace: "nowrap",
        fontFamily: FONT.hand,
        color: BP.line,
        textShadow: INK_GLOW,
        ...style,
      }}
    >
      <span
        style={{
          display: "inline-block",
          clipPath: p >= 1 ? undefined : `inset(-30% ${((1 - p) * 100).toFixed(2)}% -30% -4%)`,
          visibility: p <= 0 ? "hidden" : undefined,
        }}
      >
        {text}
      </span>
      {nib && p > 0 && p < 1 ? (
        <span
          style={{
            position: "absolute",
            left: `${(p * 100).toFixed(2)}%`,
            top: "50%",
            width: 9,
            height: 9,
            marginLeft: -4.5,
            marginTop: -4.5,
            borderRadius: 5,
            background: "#ffffff",
            boxShadow: "0 0 10px 5px rgba(200,225,255,0.75), 0 0 26px 10px rgba(200,225,255,0.25)",
          }}
        />
      ) : null}
    </span>
  );
};

/** 整个画面大小的 SVG 层（标注、尺寸线都画在这种层上） */
export const SvgLayer: React.FC<{ children: React.ReactNode; opacity?: number }> = ({ children, opacity }) => (
  <svg
    width={1920}
    height={1080}
    viewBox="0 0 1920 1080"
    style={{ position: "absolute", left: 0, top: 0, overflow: "visible", opacity }}
  >
    {children}
  </svg>
);
