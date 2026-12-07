// 注释层：手写标注 + 引线、区块卡、量表、尺寸线、分层刻度、标题块、太阳印、色票。
// 位置参数一律是设计单位（横屏 1920×1080 下就是 px；内部乘 u）。时间参数是秒（镜头内）。
import React from "react";
import { AbsoluteFill } from "remotion";
import { clamp, eio, eo, lerp, qcurve, seg, ss, fade2 } from "./engine";
import { PaintCanvas, useFrameInfo } from "./Canvas";
import { drawSeal, drawSwatch } from "./draw";
import { ACCENT, FONT, INK, PAPER } from "./theme";

const halo = (u: number, r = 12) => `0 0 ${r * u}px ${PAPER}, 0 0 ${r * u}px ${PAPER}, 0 0 ${r * 0.5 * u}px ${PAPER}`;

/** 手写标注：细体斜体、略倾，纸色光晕，从左到右写出（p 0～1，eo）。align 对齐点在 (x,y)，y 是文字中线 */
export const HandNote: React.FC<{ text: string; x: number; y: number; p: number; size?: number; weight?: number; align?: "left" | "center" | "right"; color?: string; opacity?: number; tilt?: number }> = ({ text, x, y, p, size = 30, weight = 300, align = "left", color = INK, opacity = 0.9, tilt = -1.5 }) => {
  const { u } = useFrameInfo();
  if (p <= 0) return null;
  const tx = align === "left" ? "0%" : align === "center" ? "-50%" : "-100%";
  return (
    <div style={{ position: "absolute", left: x * u, top: y * u, transform: `translate(${tx}, -50%) rotate(${tilt}deg)`, whiteSpace: "nowrap", fontFamily: FONT.family, fontStyle: "italic", fontWeight: weight, fontSize: size * u, letterSpacing: 0.02 * size * u, color, opacity, textShadow: halo(u), clipPath: `inset(-40% ${(1 - eo(p)) * 100}% -40% -6%)`, lineHeight: 1.15 }}>
      {text}
    </div>
  );
};

/** 钢笔引线：从 (x0,y0) 弯向 (x1,y1)，按 p 逐段长出（16 段二次曲线），画完在终点点一个 3 单位的圆点 */
export const Leader: React.FC<{ x0: number; y0: number; x1: number; y1: number; p: number; bend?: number; opacity?: number; color?: string }> = ({ x0, y0, x1, y1, p, bend = 18, opacity = 0.75, color = INK }) => {
  const { u, W, H } = useFrameInfo();
  if (p <= 0) return null;
  const pts = qcurve(x0, y0, x1, y1, bend, 16), m = Math.max(1, Math.round(16 * clamp(p)));
  const d = pts.slice(0, m + 1).map((q, i) => `${i ? "L" : "M"}${(q[0] * u).toFixed(1)} ${(q[1] * u).toFixed(1)}`).join(" ");
  return (
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
      <path d={d} fill="none" stroke={color} strokeOpacity={opacity} strokeWidth={1.6 * u} strokeLinecap="round" strokeLinejoin="round" />
      {p >= 1 ? <circle cx={x1 * u} cy={y1 * u} r={3 * u} fill={color} fillOpacity={opacity} /> : null}
    </svg>
  );
};

/**
 * 标本标注（引线 + 手写字）：t0 起引线 0.6 秒长出，0.3 秒后字 1 秒写出；t1 前 0.5 秒淡出。
 * (ax,ay) 是标本上的锚点，(lx,ly) 是字的位置（字左下方是引线起点）。
 */
export const Note: React.FC<{ t0: number; t1: number; ax: number; ay: number; lx: number; ly: number; text: string; size?: number; bend?: number; align?: "left" | "center" | "right"; lead?: number }> = ({ t0, t1, ax, ay, lx, ly, text, size = 30, bend = 18, align = "left", lead = 0 }) => {
  const { t } = useFrameInfo();
  const f = 1 - ss(seg(t, t1 - 0.5, t1));
  if (t < t0 || f <= 0) return null;
  return (
    <AbsoluteFill style={{ opacity: f }}>
      <Leader x0={lx + lead} y0={ly + 18 * (size / 30)} x1={ax} y1={ay} p={seg(t, t0, t0 + 0.6)} bend={bend} />
      <HandNote text={text} x={lx} y={ly} p={seg(t, t0 + 0.3, t0 + 1.3)} size={size} align={align} />
    </AbsoluteFill>
  );
};

/** 小号标签字（量表名、页码"01 / 05"）：常规体、大字距 */
export const Label: React.FC<{ text: string; x: number; y: number; size?: number; align?: "left" | "center" | "right"; opacity?: number; spacing?: number }> = ({ text, x, y, size = 15, align = "left", opacity = 0.7, spacing = 3 }) => {
  const { u } = useFrameInfo();
  const tx = align === "left" ? "0%" : align === "center" ? "-50%" : "-100%";
  return <div style={{ position: "absolute", left: x * u, top: y * u, transform: `translate(${tx}, -100%)`, fontFamily: FONT.family, fontWeight: 400, fontSize: size * u, letterSpacing: spacing * u, color: INK, opacity, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>{text}</div>;
};

/**
 * 区块卡（左上）：刷一道色票 + "01 / 05" 标签 + 名称（52）+ 斜体副题（28）。
 * a～b 秒显示：淡入 0.6、上移 14 单位（eo 0.8 秒），色票 0.6 秒刷出，结束前 0.5 秒淡出。
 */
export const ZoneCard: React.FC<{ a: number; b: number; num: string; total?: string; name: string; sub?: string; color: string; x?: number; y?: number }> = ({ a, b, num, total, name, sub, color, x = 82, y = 84 }) => {
  const { t, u } = useFrameInfo();
  const f = fade2(t, a, b, 0.6, 0.5);
  if (f <= 0) return null;
  const dy = (1 - eo(seg(t, a, a + 0.8))) * 14;
  return (
    <AbsoluteFill style={{ opacity: f }}>
      <PaintCanvas draw={(c, F) => { c.scale(F.u, F.u); drawSwatch(c, x + 4, y + dy, 30, 9, color, seg(t, a, a + 0.6), 40 + num.length); }} />
      <Label text={total ? `${num} / ${total}` : num} x={x + 46} y={y + 6 + dy} />
      <div style={{ position: "absolute", left: x * u, top: (y + 62 + dy) * u, transform: "translateY(-100%)", fontWeight: 400, fontSize: 52 * u, letterSpacing: 2 * u, color: INK, whiteSpace: "nowrap", lineHeight: 1, textShadow: halo(u, 10) }}>{name}</div>
      {sub ? <div style={{ position: "absolute", left: (x + 4) * u, top: (y + 100 + dy) * u, transform: "translateY(-100%)", fontWeight: 300, fontStyle: "italic", fontSize: 28 * u, color: INK, opacity: 0.7, whiteSpace: "nowrap", lineHeight: 1, textShadow: halo(u, 10) }}>{sub}</div> : null}
    </AbsoluteFill>
  );
};

/**
 * 量表（右上，右对齐）：小标签 + 大数值（54）+ 刻度条（默认对数）+ 雨滴形标记。value 每帧可变（跟着相机走）。
 * a～b 秒显示（淡入 0.8、淡出 0.6）。xr 是右缘，默认 Wd-84。
 */
export const Gauge: React.FC<{ a: number; b: number; label: string; value: number; text: string; min: number; max: number; ticks: [number, string][]; log?: boolean; color?: string; xr?: number; y?: number; width?: number }> = ({ a, b, label, value, text, min, max, ticks, log = true, color = ACCENT.rain, xr, y = 90, width }) => {
  const { t, u, Wd, W, H } = useFrameInfo();
  const f = fade2(t, a, b, 0.8, 0.6);
  if (f <= 0) return null;
  const wd = width ?? (Wd < 1400 ? 240 : 276);
  const XR = xr ?? Wd - 84, bx0 = XR - wd, by = y + 86;
  const k = (v: number) => clamp(log ? (Math.log(v) - Math.log(min)) / (Math.log(max) - Math.log(min)) : (v - min) / (max - min));
  const X = (v: number) => (bx0 + wd * k(v)) * u, mx = X(value), Y = by * u;
  return (
    <AbsoluteFill style={{ opacity: f }}>
      <Label text={label} x={XR} y={y} size={14} align="right" />
      <div style={{ position: "absolute", left: XR * u, top: (y + 56) * u, transform: "translate(-100%, -100%)", fontWeight: 300, fontSize: 54 * u, color: INK, whiteSpace: "nowrap", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{text}</div>
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
        <line x1={bx0 * u} y1={Y} x2={XR * u} y2={Y} stroke={INK} strokeOpacity={0.5} strokeWidth={1.5 * u} />
        <line x1={bx0 * u} y1={Y} x2={mx} y2={Y} stroke={color} strokeOpacity={0.85} strokeWidth={4 * u} strokeLinecap="round" />
        {ticks.map(([v, lab]) => (
          <g key={lab}>
            <rect x={X(v) - 0.75 * u} y={Y - 5 * u} width={1.5 * u} height={10 * u} fill={INK} fillOpacity={0.6} />
            <text x={X(v)} y={Y + 22 * u} textAnchor="middle" fontSize={12 * u} fill={INK} fillOpacity={0.6} fontFamily={FONT.family}>{lab}</text>
          </g>
        ))}
        <path d={`M${mx} ${Y - 24 * u} C${mx + 7 * u} ${Y - 14 * u} ${mx + 7 * u} ${Y - 8 * u} ${mx} ${Y - 7 * u} C${mx - 7 * u} ${Y - 8 * u} ${mx - 7 * u} ${Y - 14 * u} ${mx} ${Y - 24 * u}Z`} fill={color} />
      </svg>
    </AbsoluteFill>
  );
};

/** 竖向尺寸线：从 (x,y0) 画向 (x,y1)（p 0～1，eo），两端短横；label 写在中间右侧（手写 40/600），labelP 写出进度 */
export const Dimension: React.FC<{ x: number; y0: number; y1: number; p: number; label: string; labelP: number; opacity?: number }> = ({ x, y0, y1, p, label, labelP, opacity = 1 }) => {
  const { u, W, H } = useFrameInfo();
  if (p <= 0) return null;
  const yy = lerp(y0, y1, eo(p));
  return (
    <AbsoluteFill style={{ opacity }}>
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={`M${x * u} ${y0 * u} L${x * u} ${yy * u} M${(x - 10) * u} ${y0 * u} L${(x + 10) * u} ${y0 * u}${p >= 1 ? ` M${(x - 10) * u} ${y1 * u} L${(x + 10) * u} ${y1 * u}` : ""}`} stroke={INK} strokeOpacity={0.7} strokeWidth={1.6 * u} fill="none" />
      </svg>
      <HandNote text={label} x={x + 20} y={(y0 + yy) / 2} p={labelP} size={40} weight={500} />
    </AbsoluteFill>
  );
};

/** 分层刻度（竖轴 + 逐层短横 + 手写层名）：轴 1 秒长出，各层在给定时刻 0.5 秒伸出短横、1 秒写出名字 */
export const LayerScale: React.FC<{ x: number; top: number; bottom: number; t0: number; levels: { text: string; y: number; at: number }[]; size?: number }> = ({ x, top, bottom, t0, levels, size = 30 }) => {
  const { t, u, W, H } = useFrameInfo();
  const lp = seg(t, t0, t0 + 1);
  if (lp <= 0) return null;
  return (
    <AbsoluteFill>
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={`M${x * u} ${top * u} L${x * u} ${lerp(top, bottom, eo(lp)) * u}`} stroke={INK} strokeOpacity={0.7} strokeWidth={1.6 * u} />
        {levels.map((l) => { const q = seg(t, l.at, l.at + 0.5); return q > 0 ? <path key={l.text} d={`M${(x - 8) * u} ${l.y * u} L${(x + 8 * eo(q)) * u} ${l.y * u}`} stroke={INK} strokeOpacity={0.7} strokeWidth={1.6 * u} /> : null; })}
      </svg>
      {levels.map((l) => <HandNote key={l.text} text={l.text} x={x + 18} y={l.y} p={seg(t, l.at, l.at + 1)} size={size} />)}
    </AbsoluteFill>
  );
};

/**
 * 标题块（居中）：大标题细体从左到右刷出（1.6 秒 eio）→ 字距很宽的副题（t0+1.0 起 0.8 秒淡入）→ 第二行（t0+1.4 起）。
 * y 是大标题基线位置（设计单位），size 默认 124（竖屏自动缩到能放下）。
 */
export const TitleBlock: React.FC<{ t0: number; title: string; kicker?: string; second?: string; y?: number; size?: number; opacity?: number }> = ({ t0, title, kicker, second, y, size = 124, opacity = 1 }) => {
  const { t, u, Wd, Hd } = useFrameInfo();
  const sz = Math.min(size, (Wd * 0.84) / Math.max(1, title.length * 1.02));
  const Y = y ?? Hd * 0.41;
  const p = eio(seg(t, t0, t0 + 1.6));
  return (
    <AbsoluteFill style={{ opacity }}>
      <div style={{ position: "absolute", left: 0, width: "100%", top: (Y - sz) * u, textAlign: "center", fontWeight: 300, fontSize: sz * u, letterSpacing: 0.06 * sz * u, lineHeight: 1.2, color: INK, clipPath: `inset(-20% ${(1 - p) * 100}% -20% 0)`, textShadow: halo(u, 14) }}>{title}</div>
      {kicker ? <div style={{ position: "absolute", left: 0, width: "100%", top: (Y + 40) * u, textAlign: "center", fontWeight: 400, fontSize: 25 * u, letterSpacing: 7 * u, color: INK, opacity: 0.75 * ss(seg(t, t0 + 1.0, t0 + 1.8)) }}>{kicker}</div> : null}
      {second ? <div style={{ position: "absolute", left: 0, width: "100%", top: (Y + 96) * u, textAlign: "center", fontWeight: 300, fontStyle: "italic", fontSize: 26 * u, letterSpacing: 6 * u, color: INK, opacity: 0.7 * ss(seg(t, t0 + 1.4, t0 + 2.2)) }}>{second}</div> : null}
    </AbsoluteFill>
  );
};

/** 太阳印（点睛色的实心圆 + 干笔横纹）：at 秒盖下（淡入 + 1.12→1 回缩 0.6 秒）。x,y 圆心，r 半径（默认 58） */
export const SunSeal: React.FC<{ at: number; x: number; y: number; r?: number; color?: string; bar?: string; opacity?: number }> = ({ at, x, y, r = 58, color, bar, opacity = 1 }) => {
  const { t } = useFrameInfo();
  if (t < at) return null;
  return <PaintCanvas style={{ opacity }} draw={(c, F) => { c.scale(F.u, F.u); drawSeal(c, x, y, r, seg(t, at, at + 0.6), color, bar); }} />;
};
