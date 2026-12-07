// DOM 层：所有文字都在这里，不进 WebGL。位置靠 project3D / projectPanel 从 3D 锚点算出来（和画布用同一个 CameraState）。
import React from "react";
import { FONT, PAL, TYPE, labelStyle, rgba, useAccent, useStage } from "./theme";
import { clamp, eo, seg } from "./motion";
import { CameraState, PanelSpec, V3, project3D, projectPanel, quadMatrix3d } from "./three/camera";

/** 投影函数：const P = useProject(cam); P([x,y,z]) → {x, y, visible} */
export const useProject = (cam: CameraState) => {
  const { W, H } = useStage();
  return (p: V3) => project3D(p, cam, W, H);
};

// ---------- 面板内容 ----------
export type PanelContentProps = {
  /** 和 <GlassPanel> 同一个 spec（position / rotation / size） */
  panel: PanelSpec;
  camera: CameraState;
  /** 内容盒每世界单位多少像素（默认 200：4×2.4 的面板 = 800×480 的盒子）；盒里的字号按盒子算 */
  ppu?: number;
  /** 内边距（盒子像素），默认 48 */
  pad?: number;
  /** fit：透视贴合面板四角（默认）；flat：只放在面板中心、按投影宽度缩放，不透视（字更好读） */
  mode?: "fit" | "flat";
  /** 0~1 整体不透明度（面板升起时跟着一起出现） */
  alpha?: number;
  /** 盒子底的烟色遮罩 0~1（默认 0.35：让玻璃变成烟色玻璃，字在亮背景前也读得清；0 不画） */
  shade?: number;
  /** 盒子圆角（像素），默认 28 ≈ 面板圆角 0.14 × 200 */
  radius?: number;
  style?: React.CSSProperties;
  children?: React.ReactNode;
};
/**
 * 面板内容：一个 pw×ph 像素的盒子，用 matrix3d 精确贴到 GlassPanel 的四角上（面板转到哪、内容跟到哪）。
 * 盒子尺寸 = 面板世界尺寸 × ppu，里面用绝对定位或 flex 排版都行。
 */
export const PanelContent: React.FC<PanelContentProps> = ({ panel, camera, ppu = 200, pad = 48, mode = "fit", alpha = 1, shade = 0.35, radius = 28, style, children }) => {
  const { W, H } = useStage();
  if (alpha <= 0) return null;
  const pr = projectPanel(panel, camera, W, H);
  if (!pr.visible) return null;
  const pw = panel.size[0] * ppu, ph = panel.size[1] * ppu;
  let transform: string;
  if (mode === "fit") transform = `${quadMatrix3d(pr.corners)} scale(${1 / pw}, ${1 / ph})`;
  else {
    const s = pr.w / pw;
    transform = `translate(${pr.cx - (pw * s) / 2}px, ${pr.cy - (ph * s) / 2}px) scale(${s})`;
  }
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: pw, height: ph, transformOrigin: "0 0", transform, opacity: alpha, boxSizing: "border-box", padding: pad, overflow: "hidden", borderRadius: radius,
      background: shade > 0 ? `linear-gradient(180deg, ${rgba(PAL.bg, shade * 0.8)} 0%, ${rgba(PAL.bg, shade)} 100%)` : undefined, ...style }}>
      {children}
    </div>
  );
};

// ---------- 标题 ----------
export type TitleProps = {
  text: string;
  /** 上方的小标签（大写宽字距） */
  kicker?: string;
  /** 不传 x/y 时按内容盒排（放进 PanelContent 用） */
  x?: number;
  y?: number;
  size?: number;
  weight?: number;
  color?: string;
  align?: "left" | "center" | "right";
  /** 0~1 出场：淡入 + 上升 16px */
  a?: number;
  style?: React.CSSProperties;
};
/** 标题（一屏一行），可带 kicker；传 x/y 绝对定位，不传就是流式块 */
export const Title: React.FC<TitleProps> = ({ text, kicker, x, y, size, weight = 600, color = PAL.text, align = "left", a = 1, style }) => {
  const { u } = useStage();
  const fs = size ?? TYPE.title * u;
  const e = eo(a);
  const pos: React.CSSProperties = x !== undefined && y !== undefined ? { position: "absolute", left: x, top: y, transform: align === "center" ? "translateX(-50%)" : align === "right" ? "translateX(-100%)" : undefined } : {};
  return (
    <div style={{ ...pos, textAlign: align, opacity: e, translate: `0 ${(1 - e) * 16 * u}px`, whiteSpace: "nowrap", ...style }}>
      {kicker ? <Kicker text={kicker} size={fs * 0.24} style={{ marginBottom: fs * 0.3 }} /> : null}
      <div style={{ fontFamily: FONT.ui, fontSize: fs, fontWeight: weight, color, lineHeight: 1.15, letterSpacing: -0.01 * fs }}>{text}</div>
    </div>
  );
};
export type KickerProps = { text: string; size?: number; color?: string; dot?: boolean; style?: React.CSSProperties };
/** 小标签：大写、宽字距，左边一个强调色小点 */
export const Kicker: React.FC<KickerProps> = ({ text, size, color = PAL.dim, dot = true, style }) => {
  const { u } = useStage();
  const acc = useAccent();
  const fs = size ?? TYPE.kicker * u;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: fs * 0.6, ...labelStyle(fs, 600, 0.22), color, whiteSpace: "nowrap", ...style }}>
      {dot ? <span style={{ width: fs * 0.45, height: fs * 0.45, borderRadius: "50%", background: acc, boxShadow: `0 0 ${fs * 0.5}px ${rgba(acc, 0.8)}`, flex: "none" }} /> : null}
      <span>{text}</span>
    </div>
  );
};

// ---------- 数字 ----------
/** 千分位格式化 */
export const fmt = (n: number, decimals = 0) => {
  const s = Math.abs(n).toFixed(decimals);
  const [i, d] = s.split(".");
  return (n < 0 ? "-" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (d ? "." + d : "");
};
export type BigNumberProps = {
  /** 目标值；t 从 start 起 dur 秒内从 from 数到它（三次缓出） */
  value: number;
  from?: number;
  t: number;
  start?: number;
  dur?: number;
  decimals?: number;
  prefix?: string;
  /** 单位字，基线对齐跟在右边 */
  unit?: string;
  /** 数字下面的一行说明 */
  label?: string;
  size?: number;
  color?: string;
  x?: number;
  y?: number;
  align?: "left" | "center" | "right";
};
/** 大数字：按帧计数（等宽数字、字重 600、字距 −4%），单位字基线对齐；可带说明行 */
export const BigNumber: React.FC<BigNumberProps> = ({ value, from = 0, t, start = 0, dur = 1.6, decimals = 0, prefix = "", unit, label, size, color = "#F1F3F7", x, y, align = "left" }) => {
  const { u } = useStage();
  const fs = size ?? TYPE.big * u;
  const p = eo(seg(t, start, start + dur));
  const n = from + (value - from) * p;
  const pos: React.CSSProperties = x !== undefined && y !== undefined ? { position: "absolute", left: x, top: y, transform: align === "center" ? "translateX(-50%)" : align === "right" ? "translateX(-100%)" : undefined } : {};
  const la = eo(seg(t, start + dur * 0.6, start + dur * 0.6 + 0.4));
  return (
    <div style={{ ...pos, textAlign: align, whiteSpace: "nowrap", opacity: clamp(seg(t, start - 0.2, start + 0.2)) }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: fs * 0.12, justifyContent: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start" }}>
        <span style={{ fontFamily: FONT.ui, fontSize: fs, fontWeight: 600, color, letterSpacing: -0.04 * fs, fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>{prefix}{fmt(n, decimals)}</span>
        {unit ? <span style={{ fontFamily: FONT.ui, fontSize: fs * 0.32, fontWeight: 500, color: PAL.dim }}>{unit}</span> : null}
      </div>
      {label ? <div style={{ marginTop: fs * 0.12, fontFamily: FONT.ui, fontSize: fs * 0.16, fontWeight: 500, color: PAL.dim, opacity: la, translate: `0 ${(1 - la) * 10 * u}px` }}>{label}</div> : null}
    </div>
  );
};

// ---------- 数据卡 ----------
export type DataCardProps = {
  label: string;
  value: string;
  unit?: string;
  /** 变化量文字（"+32%"），用强调色 */
  delta?: string;
  /** 0~1 出场：淡入 + 上升 */
  a?: number;
  /** 卡的宽度（像素；在 PanelContent 里是盒子像素） */
  width?: number;
  /** 字号基准（默认 TYPE.value），其余按比例 */
  size?: number;
  /** 画卡底（在面板上一般不画，透出玻璃） */
  boxed?: boolean;
  style?: React.CSSProperties;
};
/** 数据卡：标签 + 数值（+单位）+ 变化量。放进 PanelContent 时字号按盒子像素给 */
export const DataCard: React.FC<DataCardProps> = ({ label, value, unit, delta, a = 1, width, size, boxed = false, style }) => {
  const { u } = useStage();
  const acc = useAccent();
  const fs = size ?? TYPE.value * u;
  const e = eo(a);
  return (
    <div style={{ width, opacity: e, translate: `0 ${(1 - e) * 14 * u}px`, boxSizing: "border-box", whiteSpace: "nowrap",
      ...(boxed ? { background: rgba(PAL.tile, 0.85), border: `1px solid ${PAL.line}`, borderRadius: fs * 0.22, padding: `${fs * 0.3}px ${fs * 0.4}px` } : {}), ...style }}>
      <div style={{ ...labelStyle(fs * 0.3, 600, 0.18), color: PAL.mute }}>{label}</div>
      <div style={{ display: "flex", alignItems: "baseline", gap: fs * 0.12, marginTop: fs * 0.12 }}>
        <span style={{ fontFamily: FONT.ui, fontSize: fs, fontWeight: 600, color: PAL.text, letterSpacing: -0.03 * fs, fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>{value}</span>
        {unit ? <span style={{ fontFamily: FONT.ui, fontSize: fs * 0.4, fontWeight: 500, color: PAL.dim }}>{unit}</span> : null}
        {delta ? <span style={{ fontFamily: FONT.ui, fontSize: fs * 0.36, fontWeight: 600, color: acc, marginLeft: fs * 0.1, textShadow: `0 0 ${fs * 0.25}px ${rgba(acc, 0.5)}` }}>{delta}</span> : null}
      </div>
    </div>
  );
};

// ---------- 客户案例卡 ----------
export type CaseCardProps = {
  /** 客户名 */
  name: string;
  /** Logo：public/ 图片路径，或一个颜色（画成色块字母章） */
  logo?: string;
  /** 一句话 */
  line: string;
  /** 一个指标 + 说明 */
  metric?: string;
  metricLabel?: string;
  a?: number;
  size?: number;
  style?: React.CSSProperties;
};
/** 客户案例卡：Logo 章 + 客户名 + 一句话 + 一个指标。一般放进 PanelContent（字号按盒子像素） */
export const CaseCard: React.FC<CaseCardProps> = ({ name, logo, line, metric, metricLabel, a = 1, size, style }) => {
  const { u } = useStage();
  const acc = useAccent();
  const fs = size ?? TYPE.body * u;
  const e = eo(a);
  const isImg = logo && /[./]/.test(logo);
  return (
    <div style={{ opacity: e, translate: `0 ${(1 - e) * 14 * u}px`, display: "flex", flexDirection: "column", gap: fs * 0.5, height: "100%", boxSizing: "border-box", ...style }}>
      <div style={{ display: "flex", alignItems: "center", gap: fs * 0.5 }}>
        <div style={{ width: fs * 1.5, height: fs * 1.5, borderRadius: fs * 0.3, background: isImg ? rgba(PAL.tile, 0.9) : logo ?? PAL.tile, border: `1px solid ${PAL.line}`, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flex: "none" }}>
          {isImg ? <img src={logo} style={{ width: "80%", height: "80%", objectFit: "contain" }} /> : <span style={{ fontFamily: FONT.ui, fontSize: fs * 0.8, fontWeight: 700, color: PAL.ink }}>{name.slice(0, 1)}</span>}
        </div>
        <div style={{ fontFamily: FONT.ui, fontSize: fs * 0.95, fontWeight: 600, color: PAL.text, whiteSpace: "nowrap" }}>{name}</div>
      </div>
      <div style={{ fontFamily: FONT.ui, fontSize: fs * 0.8, fontWeight: 500, color: PAL.dim, lineHeight: 1.4 }}>{line}</div>
      {metric ? (
        <div style={{ marginTop: "auto", display: "flex", alignItems: "baseline", gap: fs * 0.3 }}>
          <span style={{ fontFamily: FONT.ui, fontSize: fs * 1.9, fontWeight: 600, color: acc, letterSpacing: -0.03 * fs, fontVariantNumeric: "tabular-nums", lineHeight: 1, textShadow: `0 0 ${fs * 0.5}px ${rgba(acc, 0.45)}` }}>{metric}</span>
          {metricLabel ? <span style={{ fontFamily: FONT.ui, fontSize: fs * 0.7, fontWeight: 500, color: PAL.dim }}>{metricLabel}</span> : null}
        </div>
      ) : null}
    </div>
  );
};

// ---------- 标注 ----------
export type CalloutProps = {
  /** 3D 锚点（世界坐标） */
  anchor: V3;
  camera: CameraState;
  text: string;
  sub?: string;
  /** 标签相对锚点的偏移（像素 × u），默认右上 */
  dx?: number;
  dy?: number;
  /** 0~1 出场：引线先长出，再出字 */
  a?: number;
  size?: number;
};
/** 标注：从 3D 锚点引一条细线到 DOM 标签（锚点在相机后面或画外时不画） */
export const Callout: React.FC<CalloutProps> = ({ anchor, camera, text, sub, dx = 90, dy = -110, a = 1, size }) => {
  const { W, H, u } = useStage();
  const acc = useAccent();
  if (a <= 0) return null;
  const p = project3D(anchor, camera, W, H);
  if (!p.visible) return null;
  const fs = size ?? TYPE.label * u * 1.3;
  const ex = p.x + dx * u, ey = p.y + dy * u;
  const l = eo(seg(a, 0, 0.6)), tA = eo(seg(a, 0.4, 1));
  const kx = p.x + (ex - p.x) * 0.45; // 折一次：先斜后平
  const left = dx >= 0;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, pointerEvents: "none" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <circle cx={p.x} cy={p.y} r={5 * u} fill={acc} opacity={l} style={{ filter: `drop-shadow(0 0 ${6 * u}px ${rgba(acc, 0.9)})` }} />
        <polyline points={`${p.x},${p.y} ${kx},${ey} ${ex},${ey}`} fill="none" stroke={rgba(PAL.edge, 0.7)} strokeWidth={1.5 * u} pathLength={1} strokeDasharray={`${l} 1`} />
      </svg>
      <div style={{ position: "absolute", left: left ? ex + 10 * u : undefined, right: left ? undefined : W - ex + 10 * u, top: ey - fs * 1.05, opacity: tA, translate: `0 ${(1 - tA) * 8 * u}px`, whiteSpace: "nowrap", textAlign: left ? "left" : "right" }}>
        <div style={{ fontFamily: FONT.ui, fontSize: fs, fontWeight: 600, color: PAL.text, lineHeight: 1.1 }}>{text}</div>
        {sub ? <div style={{ fontFamily: FONT.ui, fontSize: fs * 0.72, fontWeight: 500, color: PAL.dim, marginTop: fs * 0.15 }}>{sub}</div> : null}
      </div>
    </div>
  );
};
