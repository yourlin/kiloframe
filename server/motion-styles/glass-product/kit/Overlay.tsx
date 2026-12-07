// 2D 层：镜头外壳（黑底 + 暗角）、极细宽字距标题（带光扫高光）、小号宽字距引题、磨砂玻璃字幕条、片尾署名渐变、黑场淡入淡出。
// 尺寸都按 u = 短边 / 1080 缩放，横屏竖屏通用。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { measureText } from "@remotion/layout-utils";
import { FONT, GP } from "./theme";
import { seg, ss } from "./motion";
import { SAFE, safeCenterX } from "../../slate/captions";

/** 尺寸单位：短边 / 1080 */
export const useUnit = () => {
  const { width, height } = useVideoConfig();
  return { u: Math.min(width, height) / 1080, width, height, portrait: height > width };
};

/** 镜头外壳：纯黑底 + 默认字体；暗角（vignette 0～1，默认 0.3）盖在画布上、字的下面 */
export const GlassShot: React.FC<{ children: React.ReactNode; vignette?: number }> = ({ children, vignette = 0.3 }) => {
  const arr = React.Children.toArray(children);
  return (
    <AbsoluteFill style={{ background: GP.black, fontFamily: FONT.family, color: GP.text, overflow: "hidden" }}>
      {arr[0]}
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 75% 75% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,${vignette}) 100%)`, pointerEvents: "none" }} />
      {arr.slice(1)}
    </AbsoluteFill>
  );
};

/** 进度 0～1 的不透明度包络：from 秒淡入 fadeIn 秒，to 秒开始淡出 fadeOut 秒 */
export const fadeEnv = (t: number, from: number, to = Infinity, fadeIn = 0.6, fadeOut = 0.5) =>
  ss(seg(t, from, from + fadeIn)) * (1 - ss(seg(t, to - fadeOut, to)));

export type GlassTitleProps = {
  text: string;
  /** 文字中线在画面高度的位置（0～1），默认 0.23（上三分之一） */
  y?: number;
  /** 字号（1080 短边下的 px），默认 124；原片 112～132 */
  size?: number;
  /** 字重，默认 200（极细） */
  weight?: number;
  /** 字距（px，默认 = 字号 × 0.48；原片 56～64） */
  tracking?: number;
  /** 不透明度 0～1 */
  opacity?: number;
  /** 光扫高光的位置（0～1，画面宽度的比例），null = 不扫。跟画面里的光扫同步：sweep.x 从 -1→1 时给 0.2→0.8 */
  glint?: number | null;
  color?: string;
};
/** 极细宽字距标题，一道斜向高光带扫过字面（冷白核心，两侧带一丝冰蓝 / 淡紫） */
export const GlassTitle: React.FC<GlassTitleProps> = ({ text, y = 0.23, size = 124, weight = 200, tracking, opacity = 1, glint = null, color = GP.title }) => {
  const { u, width, height } = useUnit();
  let fs = size * u;
  let tr = (tracking ?? size * 0.48) * u;
  const w = measureText({ text, fontFamily: FONT.family, fontSize: fs, fontWeight: String(weight), letterSpacing: `${tr}px` }).width + tr;
  const maxW = width * 0.86;
  if (w > maxW) {
    fs *= maxW / w;
    tr *= maxW / w;
  }
  const gx = glint == null ? null : glint * width;
  const band = gx == null
    ? "linear-gradient(transparent, transparent)"
    : `linear-gradient(90deg, rgba(255,255,255,0) ${gx - 160 * u}px, rgba(160,230,255,0) ${gx - 26 * u}px, rgba(255,255,255,1) ${gx}px, rgba(200,170,255,0) ${gx + 26 * u}px, rgba(255,255,255,0) ${gx + 160 * u}px)`;
  return (
    <div
      style={{
        position: "absolute", left: 0, width, top: y * height - fs * 0.7, height: fs * 1.4, lineHeight: `${fs * 1.4}px`,
        textAlign: "center", fontSize: fs, fontWeight: weight, letterSpacing: tr, paddingLeft: tr, boxSizing: "border-box",
        whiteSpace: "nowrap", opacity,
        backgroundImage: `${band}, linear-gradient(${color}, ${color})`,
        WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent",
      }}
    >
      {text}
    </div>
  );
};

/** 小号宽字距引题 / 署名（18～20 px，字距 8～10 px，大写），比如 "全新" "一件玻璃产品" */
export const GlassKicker: React.FC<{ text: string; y: number; size?: number; tracking?: number; weight?: number; opacity?: number; color?: string }> = ({
  text, y, size = 19, tracking = 9, weight = 400, opacity = 1, color = GP.kicker,
}) => {
  const { u, width, height } = useUnit();
  return (
    <div style={{ position: "absolute", left: 0, width, top: y * height - size * u, height: size * u * 2, lineHeight: `${size * u * 2}px`, textAlign: "center",
      fontSize: size * u, fontWeight: weight, letterSpacing: tracking * u, paddingLeft: tracking * u, boxSizing: "border-box", color, opacity, whiteSpace: "nowrap" }}>
      {text}
    </div>
  );
};

/** 一句字幕（秒，相对镜头开头）。可以直接传 captionsOf("01") */
export type CaptionLine = { text: string; from: number; to: number };

const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

/**
 * 磨砂玻璃字幕条：圆角条里是实时画面的模糊（blur 18 px、亮度 1.25）+ 10% 冷白，1.2 px 渐变高光边，顶边一条冰蓝→淡紫细线；
 * 字：Noto Sans CJK SC 300、40 px、近白。条从第一句开始常驻，换句只换字（宽度跟着字变），最后一句停 ≥ max(1.9 s, 说话 + 0.7 s)。
 */
export const GlassCaptions: React.FC<{ lines: CaptionLine[]; accent?: readonly [string, string] }> = ({ lines, accent = [GP.accentA, GP.accentB] }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { u, width, height, portrait } = useUnit();
  const t = frame / fps;
  let idx = -1;
  lines.forEach((l, i) => { if (t >= l.from - 0.05) idx = i; });
  if (idx < 0) return null;
  const last = lines[lines.length - 1];
  const endAt = Math.max(last.from + 1.9, last.to + 0.7);
  if (idx === lines.length - 1 && t >= endAt) return null;
  const first = lines[0];
  const a = ss(seg(t, first.from - 0.05, first.from + 0.15)) * (idx === lines.length - 1 ? 1 - ss(seg(t, endAt - 0.2, endAt)) : 1);
  const text = clean(lines[idx].text);
  let fs = 40 * u;
  const trk = 1 * u;
  const maxW = Math.min(width * (portrait ? 0.86 : 0.7), SAFE.left + SAFE.right ? width - SAFE.left - SAFE.right - 24 * u : Infinity);
  let tw = measureText({ text, fontFamily: FONT.family, fontSize: fs, fontWeight: "300", letterSpacing: `${trk}px` }).width;
  if (tw + 96 * u > maxW) {
    fs = Math.max(30 * u, (fs * (maxW - 96 * u)) / tw);
    tw = measureText({ text, fontFamily: FONT.family, fontSize: fs, fontWeight: "300", letterSpacing: `${trk}px` }).width;
  }
  const wrap = tw + 96 * u > maxW;
  const pw = Math.min(maxW, tw + 96 * u);
  const ph = (wrap ? 120 : 76) * u;
  const r = 38 * u;
  const x = safeCenterX(width) - pw / 2;
  // Above a short-video app's bottom UI when a safe zone is set
  const y0 = height - (portrait ? 300 : 128) * u - (wrap ? 44 * u : 0);
  const y = SAFE.bottom ? Math.min(y0, height - SAFE.bottom - 24 * u - ph) : y0;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: pw, height: ph, opacity: a }}>
      <div style={{ position: "absolute", inset: 0, borderRadius: r, backdropFilter: "blur(18px) brightness(1.25)", WebkitBackdropFilter: "blur(18px) brightness(1.25)", background: "rgba(210,225,240,0.10)" }} />
      <svg width={pw} height={ph} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <defs>
          <linearGradient id="gp-cap-edge" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="rgba(255,255,255,.55)" />
            <stop offset=".5" stopColor="rgba(255,255,255,.12)" />
            <stop offset="1" stopColor="rgba(255,255,255,.35)" />
          </linearGradient>
        </defs>
        <rect x={0.5} y={0.5} width={pw - 1} height={ph - 1} rx={r} ry={r} fill="none" stroke="url(#gp-cap-edge)" strokeWidth={1.2 * u} />
        <line x1={40 * u} y1={1.5 * u} x2={pw * 0.45} y2={1.5 * u} stroke={accent[0]} strokeOpacity={0.35} strokeWidth={1.2 * u} />
        <line x1={pw * 0.45} y1={1.5 * u} x2={pw - 40 * u} y2={1.5 * u} stroke={accent[1]} strokeOpacity={0.3} strokeWidth={1.2 * u} />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: `0 ${40 * u}px`, textAlign: "center",
        fontSize: fs, fontWeight: 300, letterSpacing: trk, lineHeight: 1.3, color: "rgba(245,248,252,.96)" }}>
        {text}
      </div>
    </div>
  );
};

/** 片尾署名区：底部 260 px 的黑色渐变 + 细横线 + 两行小字（宽字距） */
export const GlassCredits: React.FC<{ line1: string; line2?: string; opacity: number }> = ({ line1, line2, opacity }) => {
  const { u, width, height } = useUnit();
  return (
    <>
      <div style={{ position: "absolute", left: 0, top: height - 260 * u, width, height: 260 * u, background: `linear-gradient(rgba(0,0,0,0), rgba(0,0,0,${0.7 * opacity}))` }} />
      <div style={{ position: "absolute", left: width / 2 - 60 * u, top: height - 118 * u, width: 120 * u, height: Math.max(1, u), background: "rgba(255,255,255,.22)", opacity }} />
      <GlassKicker text={line1} y={(height - 86 * u) / height} size={19} tracking={8} weight={500} color="#C3CCD5" opacity={opacity} />
      {line2 ? <GlassKicker text={line2} y={(height - 50 * u) / height} size={21} tracking={2} weight={300} color={GP.credit} opacity={opacity} /> : null}
    </>
  );
};

/** 黑场：opacity 1 = 全黑（开场 0.1～0.5 s 从黑里出来、片尾最后 0.6 s 淡到黑） */
export const BlackFade: React.FC<{ opacity: number }> = ({ opacity }) =>
  opacity > 0.001 ? <AbsoluteFill style={{ background: `rgba(0,0,0,${opacity})` }} /> : null;
