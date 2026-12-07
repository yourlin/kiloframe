// DOM 层：所有文字都在这里（不进 WebGL）。标注用 project3D 把 3D 锚点投到屏幕，SVG 引线连过去。
// 尺寸都是 1080p 像素 × u；时间是秒（镜头内 T.t）。
import React from "react";
import { TYPE, rgba, useAccent, usePal, useShot, useStage } from "./theme";
import { back, clamp, eo, seg, TIMING, useShotTime } from "./motion";
import { project3D, type Transform, type V3 } from "./three/camera";

const fadeInOut = (t: number, from: number, to?: number, inDur = TIMING.callout, outDur = 0.3) => {
  const a = back(seg(t, from, from + inDur));
  const b = to === undefined ? 1 : 1 - eo(seg(t, to, to + outDur));
  return { a, b, vis: t >= from && (to === undefined || t < to + outDur) };
};

export type CalloutProps = {
  /** 模型局部锚点（如 PHONE_ANCHORS.camera） */
  anchor: V3;
  /** 模型的摆放（和 <group position rotation scale> 一样），不传当世界坐标 */
  xf?: Transform;
  label: string;
  sub?: string;
  /** 标签相对锚点的偏移（1080p 像素），默认右上 (200, -120)；往左放就给负 dx */
  dx?: number;
  dy?: number;
  /** 出现 / 消失的秒（镜头内），消失不传就一直在 */
  from?: number;
  to?: number;
  /** 字号，默认 TYPE.label */
  size?: number;
};
/**
 * 投影标注：锚点小圆环 → 折线引线 → 标签卡。按 ProductShot 的 camera 每帧重新投影；锚点转到背面或出画就隐藏。
 * 进场：0.4 秒 back 弹出（引线先长，再出字）；离场 0.3 秒淡出。
 */
export const Callout: React.FC<CalloutProps> = ({ anchor, xf, label, sub, dx = 200, dy = -120, from = 0, to, size = TYPE.label }) => {
  const { camera } = useShot();
  const pal = usePal();
  const acc = useAccent();
  const { W, H, u } = useStage();
  const T = useShotTime();
  const pr = project3D(anchor, camera, W, H, xf);
  const { a, b, vis } = fadeInOut(T.t, from, to);
  if (!pr.visible || !vis) return null;
  const fs = size * u, ring = 9 * u;
  const ex = pr.x + dx * u * a, ey = pr.y + dy * u * a; // 肘点随进场伸出
  const right = dx >= 0;
  const len = Math.max(120 * u, (fs * 0.62) * (label.length + 1));
  const lx2 = ex + (right ? len : -len);
  const opacity = b;
  const stroke = rgba(acc, 0.95);
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <circle cx={pr.x} cy={pr.y} r={ring * a} fill="none" stroke={stroke} strokeWidth={2 * u} />
        <circle cx={pr.x} cy={pr.y} r={3.2 * u * a} fill={acc} />
        <polyline points={`${pr.x},${pr.y} ${ex},${ey} ${lx2},${ey}`} fill="none" stroke={stroke} strokeWidth={2 * u} strokeLinejoin="round" pathLength={1} strokeDasharray={`${clamp(a)} 1`} />
      </svg>
      <div style={{ position: "absolute", left: right ? ex : lx2, top: ey - fs * 1.5, width: len, opacity: clamp((a - 0.45) / 0.55), translate: `0px ${(1 - a) * 10 * u}px`, textAlign: right ? "left" : "right" }}>
        <div style={{ fontSize: fs, fontWeight: 600, color: pal.text, lineHeight: 1.2, whiteSpace: "nowrap", letterSpacing: 0.02 * fs, paddingBottom: fs * 0.3 }}>{label}</div>
        {sub ? <div style={{ fontSize: fs * 0.72, fontWeight: 400, color: pal.dim, lineHeight: 1.3, whiteSpace: "nowrap", paddingTop: fs * 0.35 }}>{sub}</div> : null}
      </div>
    </div>
  );
};

export type FeatureChipsProps = {
  items: string[];
  /** 第一颗芯片的左上角（1080p 像素）；align="right" 时是右上角 */
  x: number;
  y: number;
  from?: number;
  /** 每颗错开的秒数，默认 0.12 */
  stagger?: number;
  align?: "left" | "right";
  /** 排法：横排（默认）或竖排 */
  dir?: "row" | "column";
  size?: number;
};
/** 功能芯片：一排圆角胶囊，强调色小点 + 文字，逐个弹出 */
export const FeatureChips: React.FC<FeatureChipsProps> = ({ items, x, y, from = 0, stagger = 0.12, align = "left", dir = "row", size = TYPE.chip }) => {
  const pal = usePal(); const acc = useAccent();
  const { u } = useStage();
  const T = useShotTime();
  const fs = size * u, h = fs * 1.9;
  return (
    <div style={{ position: "absolute", [align === "left" ? "left" : "right"]: align === "left" ? x * u : undefined, top: y * u, right: align === "right" ? x * u : undefined, display: "flex", flexDirection: dir, gap: fs * 0.55, alignItems: align === "left" ? "flex-start" : "flex-end", flexWrap: "wrap", maxWidth: "80%" }}>
      {items.map((s, i) => {
        const a = back(seg(T.t, from + i * stagger, from + i * stagger + 0.35));
        if (a <= 0) return null;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: fs * 0.5, height: h, padding: `0 ${fs * 0.95}px 0 ${fs * 0.8}px`, borderRadius: h / 2, background: pal.panel, border: `1px solid ${pal.line}`, boxSizing: "border-box", opacity: clamp(a * 1.5), transform: `translateY(${(1 - a) * 14 * u}px) scale(${0.9 + 0.1 * a})`, whiteSpace: "nowrap", backdropFilter: "blur(6px)" }}>
            <div style={{ width: fs * 0.32, height: fs * 0.32, borderRadius: "50%", background: acc, boxShadow: `0 0 ${8 * u}px ${rgba(acc, 0.7)}` }} />
            <div style={{ fontSize: fs, fontWeight: 500, color: pal.text, lineHeight: 1 }}>{s}</div>
          </div>
        );
      })}
    </div>
  );
};

export type SpecTableProps = {
  rows: [string, string][];
  x: number;
  y: number;
  /** 宽（1080p 像素），默认 520 */
  w?: number;
  from?: number;
  stagger?: number;
  size?: number;
  title?: string;
};
/** 规格表：两列 + 发丝分隔线，逐行出现 */
export const SpecTable: React.FC<SpecTableProps> = ({ rows, x, y, w = 520, from = 0, stagger = 0.1, size = TYPE.spec, title }) => {
  const pal = usePal(); const acc = useAccent();
  const { u } = useStage();
  const T = useShotTime();
  const fs = size * u, rh = fs * 2.1;
  return (
    <div style={{ position: "absolute", left: x * u, top: y * u, width: w * u }}>
      {title ? <div style={{ fontSize: fs * 0.7, fontWeight: 600, letterSpacing: fs * 0.12, color: acc, marginBottom: fs * 0.5, opacity: clamp(back(seg(T.t, from, from + 0.3)) * 1.5) }}>{title}</div> : null}
      {rows.map(([k, v], i) => {
        const a = back(seg(T.t, from + 0.08 + i * stagger, from + 0.08 + i * stagger + 0.35));
        return (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: rh, borderBottom: `1px solid ${pal.line}`, opacity: clamp(a * 1.4), transform: `translateX(${(1 - a) * 18 * u}px)` }}>
            <span style={{ fontSize: fs * 0.82, color: pal.dim, fontWeight: 400 }}>{k}</span>
            <span style={{ fontSize: fs, color: pal.text, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{v}</span>
          </div>
        );
      })}
    </div>
  );
};

export type BigNumberProps = {
  value: string;
  unit?: string;
  label?: string;
  /** 数字的左上角（1080p 像素）；align="center" 时 x 是中心 */
  x: number;
  y: number;
  from?: number;
  align?: "left" | "center" | "right";
  size?: number;
};
/** 大数字：近白、600、等宽数字、字距 -0.04em；单位字基线对齐跟在右边；下面一行小标签 */
export const BigNumber: React.FC<BigNumberProps> = ({ value, unit, label, x, y, from = 0, align = "left", size = TYPE.big }) => {
  const pal = usePal(); const acc = useAccent();
  const { u } = useStage();
  const T = useShotTime();
  const a = back(seg(T.t, from, from + 0.5), 1.1);
  const fs = size * u;
  const left = align === "left" ? x * u : undefined;
  return (
    <div style={{ position: "absolute", left: align === "center" ? x * u : left, right: align === "right" ? x * u : undefined, top: y * u, translate: align === "center" ? "-50% 0" : undefined, opacity: clamp(a * 1.5), transform: `translateY(${(1 - a) * 30 * u}px)`, textAlign: align, whiteSpace: "nowrap" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: fs * 0.12, justifyContent: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start" }}>
        <span style={{ fontSize: fs, fontWeight: 600, letterSpacing: -0.04 * fs, lineHeight: 1, color: pal.text, fontVariantNumeric: "tabular-nums" }}>{value}</span>
        {unit ? <span style={{ fontSize: fs * 0.3, fontWeight: 500, color: pal.dim, lineHeight: 1 }}>{unit}</span> : null}
      </div>
      {label ? <div style={{ marginTop: fs * 0.12, fontSize: fs * 0.14, fontWeight: 500, letterSpacing: fs * 0.02, color: acc }}>{label}</div> : null}
    </div>
  );
};

export type TitleProps = {
  text: string;
  sub?: string;
  x: number;
  y: number;
  from?: number;
  align?: "left" | "center" | "right";
  size?: number;
  /** 标题前的小标签（大写宽字距，强调色） */
  kicker?: string;
};
/** 标题：一屏一行，600；可带小标签和副标题。进场 0.5 秒：上升 24px + 淡入 */
export const Title: React.FC<TitleProps> = ({ text, sub, x, y, from = 0, align = "left", size = TYPE.title, kicker }) => {
  const pal = usePal(); const acc = useAccent();
  const { u } = useStage();
  const T = useShotTime();
  const a = eo(seg(T.t, from, from + 0.5));
  const fs = size * u;
  return (
    <div style={{ position: "absolute", left: align === "right" ? undefined : x * u, right: align === "right" ? x * u : undefined, top: y * u, translate: align === "center" ? "-50% 0" : undefined, textAlign: align, opacity: a, transform: `translateY(${(1 - a) * 24 * u}px)`, whiteSpace: "nowrap" }}>
      {kicker ? <div style={{ fontSize: fs * 0.26, fontWeight: 600, letterSpacing: fs * 0.06, color: acc, marginBottom: fs * 0.3 }}>{kicker}</div> : null}
      <div style={{ fontSize: fs, fontWeight: 600, lineHeight: 1.15, color: pal.text, letterSpacing: -0.01 * fs }}>{text}</div>
      {sub ? <div style={{ fontSize: fs * 0.42, fontWeight: 400, color: pal.dim, marginTop: fs * 0.25, opacity: eo(seg(T.t, from + 0.15, from + 0.65)) }}>{sub}</div> : null}
    </div>
  );
};

export type SweepBandProps = {
  /** 开始秒、时长（默认 1.3 秒）、角度（默认左上→右下约 35°） */
  from: number;
  dur?: number;
  deg?: number;
  /** 峰值亮度 0~1，默认 0.5（白棚建议 0.3） */
  peak?: number;
};
/** 光扫揭幕：一道柔亮的斜光带从左扫到右（screen 混合），扫过整个画面；配合产品落稳的那一拍 */
export const SweepBand: React.FC<SweepBandProps> = ({ from, dur = 1.3, deg = 35, peak = 0.5 }) => {
  const { W, H } = useStage();
  const T = useShotTime();
  const p = seg(T.t, from, from + dur);
  if (p <= 0 || p >= 1) return null;
  const q = eo(p);
  const L = Math.hypot(W, H), band = 0.32 * L;
  const x = -band + q * (L + band * 2);
  const fade = Math.sin(Math.PI * p);
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", mixBlendMode: "screen", opacity: peak * fade,
      background: `linear-gradient(${deg}deg, transparent ${x - band}px, rgba(255,255,255,0.6) ${x}px, rgba(255,255,255,0.95) ${x + band * 0.3}px, transparent ${x + band}px)` }} />
  );
};
