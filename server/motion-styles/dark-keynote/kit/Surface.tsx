// 面板、任意形状、光尾、光标、品牌标志。数字照旧版引擎 panel / litShape / trail / caret。
import React from "react";
import { PAL, mix, rgba, useAccent, FONT } from "./theme";
import { TAU } from "./motion";
import { Glow } from "./Stage";

export type PanelProps = {
  x: number; y: number; w: number; h: number;
  /** 圆角（默认 14） */
  r?: number;
  /** 面板色：PAL.surf / surf2 / surf3 */
  fill?: string;
  /** 投影强度 0~1 */
  shadow?: number;
  /** 廉价投影（几百个元件时用）：只偏移不模糊 */
  cheap?: boolean;
  /** 顶边内高光 0~1 */
  hi?: number;
  alpha?: number;
  /** 描边色（默认 8% 白） */
  stroke?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
};
/** 圆角 UI 面板：柔影 + 顶部 60px 渐亮 + 1px 描边 + 顶边 1px 内高光。左上锚点，子元素相对面板定位 */
export const Panel: React.FC<PanelProps> = ({ x, y, w, h, r = 14, fill = PAL.surf, shadow = 1, cheap = false, hi = 1, alpha = 1, stroke = PAL.line, style, children }) => {
  const top = mix(fill.startsWith("#") ? fill : PAL.surf, "#2A3040", 0.25);
  const sh = shadow <= 0 ? "" : cheap
    ? `2px ${h * 0.06 + 4}px 0 rgba(0,0,0,${0.35 * shadow})`
    : `0 ${Math.min(40, 6 + h * 0.06)}px ${Math.min(90, 18 + h * 0.18)}px rgba(0,0,0,${0.55 * shadow})`;
  return (
    <div
      style={{
        position: "absolute", left: x, top: y, width: w, height: h, borderRadius: r, boxSizing: "border-box",
        background: `linear-gradient(180deg, ${top} 0px, ${fill} ${Math.min(h, 60)}px, ${fill} 100%)`,
        border: `1px solid ${stroke}`, opacity: alpha,
        boxShadow: [sh, hi > 0 ? `inset 0 1px 0 rgba(255,255,255,${0.07 * hi})` : ""].filter(Boolean).join(", "),
        overflow: "hidden", ...style,
      }}
    >
      {children}
    </div>
  );
};

/** 四角星路径（"新"标记、火花）。r 外半径，k 腰部收缩 0~1 */
export const sparklePath = (cx: number, cy: number, r: number, k = 0.18, rot = 0) => {
  let d = "";
  for (let i = 0; i < 4; i++) {
    const a = rot + (i * TAU) / 4, b = a + TAU / 8, a2 = a + TAU / 4;
    if (i === 0) d += `M${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r}`;
    d += `Q${cx + Math.cos(b) * r * k} ${cy + Math.sin(b) * r * k} ${cx + Math.cos(a2) * r} ${cy + Math.sin(a2) * r}`;
  }
  return d + "Z";
};
/** 圆角矩形路径 */
export const roundRectPath = (x: number, y: number, w: number, h: number, r: number) => {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
};

/** SVG 里 id 用（去掉 useId 的冒号） */
export const useSvgId = (p: string) => p + React.useId().replace(/[^a-zA-Z0-9]/g, "");

export type LitShapeProps = {
  /** SVG 路径 d（屏幕像素坐标） */
  d: string;
  /** 外接框 [x, y, w, h]：渐变和光带按它算 */
  bbox: [number, number, number, number];
  /** true → 强调色实心发光（唯一彩色） */
  accent?: boolean;
  /** 指定别的实心颜色 */
  color?: string;
  /** 发光半径（accent 默认 28） */
  glowR?: number;
  /** 0~1：一道光带扫过形状的位置；不给就没有 */
  sweep?: number;
  alpha?: number;
};
/** 用本风格画任意形状：暗色抬起面（顶亮渐变 + 边缘光 + 投影），或强调色发光实心。光带 sweep 是叠加的 22% 白 */
export const LitShape: React.FC<LitShapeProps> = ({ d, bbox, accent = false, color, glowR, sweep, alpha = 1 }) => {
  const acc = useAccent();
  const id = useSvgId("ls");
  const c = color ?? (accent ? acc : null);
  const gr = glowR ?? (c ? 28 : 0);
  const [bx, by, bw, bh] = bbox;
  const dd = Math.hypot(bw, bh);
  const sx = sweep != null ? bx - dd * 0.3 + sweep * dd * 1.6 : 0;
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible", opacity: alpha }} width={1} height={1}>
      <defs>
        <linearGradient id={`${id}f`} gradientUnits="userSpaceOnUse" x1={0} y1={by} x2={0} y2={by + bh}>
          {c ? (<><stop offset={0} stopColor={c} /><stop offset={1} stopColor={c} /></>) : (<><stop offset={0} stopColor="#262B38" /><stop offset={0.35} stopColor={PAL.surf2} /><stop offset={1} stopColor={PAL.surf} /></>)}
        </linearGradient>
        <linearGradient id={`${id}h`} gradientUnits="userSpaceOnUse" x1={0} y1={by} x2={0} y2={by + bh}>
          <stop offset={0} stopColor="#fff" stopOpacity={0.28} /><stop offset={0.5} stopColor="#fff" stopOpacity={0} />
        </linearGradient>
        <linearGradient id={`${id}s`} gradientUnits="userSpaceOnUse" x1={sx - 120} y1={by} x2={sx + 120} y2={by + bh * 0.4}>
          <stop offset={0} stopColor="#fff" stopOpacity={0} /><stop offset={0.5} stopColor="#fff" stopOpacity={0.22} /><stop offset={1} stopColor="#fff" stopOpacity={0} />
        </linearGradient>
        <filter id={`${id}g`} x="-50%" y="-50%" width="200%" height="200%">
          {c ? <feDropShadow dx={0} dy={0} stdDeviation={gr / 2} floodColor={c} floodOpacity={0.75} /> : <feDropShadow dx={0} dy={14} stdDeviation={20} floodColor="#000" floodOpacity={0.5} />}
        </filter>
      </defs>
      <path d={d} fill={`url(#${id}f)`} filter={gr > 0 || !c ? `url(#${id}g)` : undefined} />
      {c ? <path d={d} fill={`url(#${id}h)`} /> : null}
      <path d={d} fill="none" stroke={c ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.12)"} strokeWidth={1} />
      {sweep != null ? <path d={d} fill={`url(#${id}s)`} style={{ mixBlendMode: "plus-lighter" }} /> : null}
    </svg>
  );
};

export type TrailProps = {
  /** 从旧到新的点 [[x, y], …]（屏幕像素） */
  pts: [number, number][];
  color?: string;
  width?: number;
  alpha?: number;
  /** >0 时在末端接一根这个高度的光标 */
  caretH?: number;
};
/** 渐隐的光尾：越新越亮越粗（0.25→1 倍宽度），叠加发光。默认强调色；类型流用 FLOW 色 */
export const Trail: React.FC<TrailProps> = ({ pts, color, width = 6, alpha = 1, caretH = 0 }) => {
  const acc = useAccent();
  const c = color ?? acc;
  if (pts.length < 2) return null;
  const n = pts.length - 1;
  return (
    <>
      <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible", mixBlendMode: "plus-lighter" }} width={1} height={1}>
        {pts.slice(1).map((p, i) => {
          const u = (i + 1) / n;
          return (
            <line key={i} x1={pts[i][0]} y1={pts[i][1]} x2={p[0]} y2={p[1]} stroke={rgba(c, alpha * u * u * 0.9)} strokeWidth={width * (0.25 + 0.75 * u)} strokeLinecap="round"
              style={{ filter: `drop-shadow(0 0 ${6 * u}px ${rgba(c, 0.6 * u * alpha)})` }} />
          );
        })}
      </svg>
      {caretH > 0 ? <Caret x={pts[n][0]} y={pts[n][1]} h={caretH} color={c} alpha={alpha} /> : null}
    </>
  );
};

export type CaretProps = {
  /** 中心锚点 */
  x: number; y: number;
  /** 高度 */
  h: number;
  /** 挤压拉伸：宽、高倍数 */
  sx?: number; sy?: number;
  /** 亮度（眨眼 1/0） */
  on?: number;
  /** 光晕倍率 */
  glow?: number;
  color?: string;
  alpha?: number;
  /** 宽高比（默认 1/14） */
  wr?: number;
};
/** 光标：强调色圆角竖条 + 光晕。它是本风格最小的"活的元素"，也是节拍器 */
export const Caret: React.FC<CaretProps> = ({ x, y, h, sx = 1, sy = 1, on = 1, glow = 1, color, alpha = 1, wr = 1 / 14 }) => {
  const acc = useAccent();
  const c = color ?? acc;
  if (on <= 0.001 || alpha <= 0) return null;
  const w = Math.max(2, h * wr) * sx, hh = h * sy;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, opacity: alpha * on }}>
      {glow > 0 ? <Glow x={x} y={y} r={hh * 0.9 * glow} color={c} a={0.22 * glow} /> : null}
      <div style={{ position: "absolute", left: x - w / 2, top: y - hh / 2, width: w, height: hh, borderRadius: Math.min(w / 2, 4 + h * 0.01), background: c, boxShadow: glow > 0 ? `0 0 ${hh * 0.22 * glow}px ${rgba(c, 0.9)}` : undefined }} />
    </div>
  );
};

/** 品牌标志：圆角方块 + 一根强调色光标（中心锚点，s 边长）。换产品时只换文字，不换造型 */
export const BrandMark: React.FC<{ x: number; y: number; s: number; on?: number; alpha?: number }> = ({ x, y, s, on = 1, alpha = 1 }) => (
  <div style={{ position: "absolute", left: 0, top: 0, opacity: alpha }}>
    <Panel x={x - s / 2} y={y - s / 2} w={s} h={s} r={s * 0.28} fill={PAL.surf3} shadow={0.6} />
    <Caret x={x} y={y} h={s * 0.52} on={on} glow={0.6} wr={1 / 6.5} />
  </div>
);

/** 文字标：产品名 + 光标。(x, y) 为文字左边、垂直中心；px 字号 */
export const Wordmark: React.FC<{ x: number; y: number; px: number; text: string; on?: number; color?: string }> = ({ x, y, px, text, on = 1, color = PAL.text }) => (
  <div style={{ position: "absolute", left: x, top: y - px * 0.7, height: px * 1.4, display: "flex", alignItems: "center", gap: px * 0.14, fontFamily: FONT.ui, fontWeight: 600, fontSize: px, letterSpacing: -0.03 * px, color, whiteSpace: "nowrap" }}>
    <span>{text}</span>
    <span style={{ position: "relative", width: px * 0.1, height: px * 0.86 }}>
      <Caret x={px * 0.05} y={px * 0.43} h={px * 0.86} on={on} wr={1 / 11} />
    </span>
  </div>
);
