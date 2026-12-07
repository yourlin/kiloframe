// 画面上的 2D 层：延时时钟（左上）、路牌字幕、路牌标签、片尾路牌卡。尺寸按 min(宽, 高)/1080 缩放，横竖屏通用。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { fmtClock } from "./timelapse";
import { seg } from "./lib";
import { TS } from "./theme";
import { SAFE } from "../../slate/captions";

const useU = () => { const { width, height } = useVideoConfig(); return { u: Math.min(width, height) / 1080, W: width, H: height }; };

/** 小红绿灯图标：三颗灯，on = 0 红 / 1 黄 / 2 绿 */
export const TrafficLightIcon: React.FC<{ size?: number; on?: 0 | 1 | 2 }> = ({ size = 1, on = 2 }) => {
  const { u } = useU(), s = size * u;
  const C = ["#ff4a3d", "#ffc233", "#3dff8a"];
  return (
    <div style={{ width: 20 * s, height: 52 * s, borderRadius: 7 * s, background: "#1b1f24", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-evenly", flexShrink: 0 }}>
      {C.map((c, i) => <div key={i} style={{ width: 10.4 * s, height: 10.4 * s, borderRadius: "50%", background: i === on ? c : "rgba(255,255,255,.14)", boxShadow: i === on ? `0 0 ${6 * s}px ${c}` : undefined }} />)}
    </div>
  );
};

/**
 * 延时时钟：半透明深色圆角框 + 内描边，"07:12" 大字 + 秒数小字，下面一行倍率：
 * 倍率 > 1.5 显示琥珀色 "×24  TIME-LAPSE"（或 label 自定），≤ 1.5 显示绿色 "×1  REAL TIME"。
 * clock = 城市时钟（06:00 起的秒数，用步进后的时钟，数字会一跳一跳）；rate = 当前倍率；opacity 用来进出场。
 */
export const TimeLapseClock: React.FC<{ clock: number; rate: number; opacity?: number; lapseLabel?: string; realLabel?: string }> = ({ clock, rate, opacity = 1, lapseLabel = "TIME-LAPSE", realLabel = "REAL TIME" }) => {
  const { u } = useU();
  const [hm, sec] = fmtClock(clock);
  const fast = rate > 1.5;
  return (
    <div style={{ position: "absolute", left: 56 * u, top: 52 * u, width: 212 * u, height: 92 * u, borderRadius: 14 * u, background: "rgba(12,16,20,.55)", opacity, fontFamily: TS.font, fontVariantNumeric: "tabular-nums" }}>
      <div style={{ position: "absolute", left: 5 * u, top: 5 * u, right: 5 * u, bottom: 5 * u, borderRadius: 10 * u, border: `${2 * u}px solid rgba(255,255,255,.5)` }} />
      <div style={{ position: "absolute", left: 24 * u, top: 14 * u, color: "#fff", fontSize: 46 * u, fontWeight: 600, lineHeight: 1, letterSpacing: 1 * u }}>{hm}</div>
      <div style={{ position: "absolute", left: 160 * u, top: 32 * u, color: "rgba(255,255,255,.8)", fontSize: 24 * u, fontWeight: 500, lineHeight: 1 }}>{sec}</div>
      <div style={{ position: "absolute", left: 24 * u, top: 64 * u, color: fast ? TS.amber : TS.realGreen, fontSize: 19 * u, fontWeight: 700, lineHeight: 1, whiteSpace: "pre" }}>
        {fast ? `×${Math.round(rate)}  ${lapseLabel}` : `×1  ${realLabel}`}
      </div>
    </div>
  );
};

/** 路牌面板：路牌绿底、圆角、内嵌白色细边。所有字幕、标签、片尾卡共用 */
export const SignPanel: React.FC<{ children: React.ReactNode; pad?: number; radius?: number; keyline?: number; style?: React.CSSProperties }> = ({ children, pad = 24, radius = 12, keyline = 3, style }) => {
  const { u } = useU();
  return (
    <div style={{ position: "relative", background: TS.signGreen, borderRadius: radius * u, padding: `${pad * 0.55 * u}px ${pad * u}px`, boxShadow: `0 ${4 * u}px ${18 * u}px rgba(0,0,0,.35)`, display: "flex", alignItems: "center", gap: 18 * u, ...style }}>
      <div style={{ position: "absolute", inset: 6 * u, borderRadius: (radius - 4) * u, border: `${keyline * u}px solid rgba(255,255,255,.92)`, pointerEvents: "none" }} />
      {children}
    </div>
  );
};

/**
 * 路牌字幕：底部居中、离底 118 px（@1080），在下方虚化带里。框常驻，只换字（text 为空时整块不显示）。
 * 白字 44 px 600，左边一颗亮绿的小红绿灯。竖屏时离底 18 % 高、最宽 86 % 宽、自动换行。
 */
export const SignCaption: React.FC<{ text: string; opacity?: number }> = ({ text, opacity = 1 }) => {
  const { u, W, H } = useU();
  if (!text) return null;
  const portrait = H > W;
  return (
    <div style={{ position: "absolute", left: SAFE.left, right: SAFE.right, bottom: Math.max(portrait ? H * 0.18 : 118 * u, SAFE.bottom ? SAFE.bottom + 24 * u : 0), display: "flex", justifyContent: "center", opacity }}>
      <SignPanel style={{ maxWidth: Math.min(W * (portrait ? 0.86 : 0.8), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity) }}>
        <TrafficLightIcon on={2} />
        <div style={{ color: "#fff", fontFamily: TS.font, fontWeight: 600, fontSize: 44 * u, lineHeight: 1.3, paddingTop: 4 * u }}>{text}</div>
      </SignPanel>
    </div>
  );
};

/** 字幕分句 → 当前句（{text, from, to} 秒）。和 slate/captions 的 captionsOf 格式一致 */
export const captionAt = (caps: { text: string; from: number; to: number }[], t: number) => caps.find((c) => t >= c.from && t < c.to)?.text ?? "";

/** 路牌标签：片名副标题、地名、章节名。底部居中（离底 ~170 px），粗体大写字距，0.3 s 淡入、0.25 s 淡出 */
export const SignTag: React.FC<{ text: string; from: number; to: number; y?: number }> = ({ text, from, to, y }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { u, H } = useU(), t = f / fps;
  const a = seg(t, from, from + 0.3) * (1 - seg(t, to - 0.25, to));
  if (a <= 0) return null;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: y !== undefined ? y * H : undefined, bottom: y === undefined ? 142 * u : undefined, display: "flex", justifyContent: "center", opacity: a }}>
      <SignPanel radius={10}>
        <div style={{ color: "#fff", fontFamily: TS.font, fontWeight: 700, fontSize: 30 * u, letterSpacing: 6 * u, whiteSpace: "pre" }}>{text}</div>
      </SignPanel>
    </div>
  );
};

/** 片尾路牌卡：大路牌（980×300 @1080）+ 两侧红绿灯 + 横线 + 副标题；背后压一层上下渐变暗。from 起 0.7 s 淡入 */
export const EndSign: React.FC<{ title: string; sub?: string; from?: number }> = ({ title, sub, from = 0 }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { u, W, H } = useU(), t = f / fps;
  const k = seg(t, from, from + 0.7), a = k * k * (3 - 2 * k);
  if (a <= 0) return null;
  const portrait = H > W, w = Math.min(980 * u, W * 0.88);
  return (
    <div style={{ position: "absolute", inset: 0, opacity: a, background: "linear-gradient(rgba(8,14,12,.15), rgba(8,14,12,.45), rgba(8,14,12,.15))", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <SignPanel radius={22} keyline={5} pad={50} style={{ width: w, flexDirection: "column", gap: 14 * u, padding: `${44 * u}px ${50 * u}px`, marginTop: -40 * u }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 * u, width: "100%", justifyContent: "space-between" }}>
          <TrafficLightIcon size={1.1} on={2} />
          <div style={{ color: "#fff", fontFamily: TS.font, fontWeight: 800, fontSize: (portrait ? 64 : 82) * u, lineHeight: 1.15, textAlign: "center" }}>{title}</div>
          <TrafficLightIcon size={1.1} on={2} />
        </div>
        {sub ? <>
          <div style={{ width: "84%", height: 3 * u, background: "rgba(255,255,255,.9)" }} />
          <div style={{ color: "#fff", fontFamily: TS.font, fontWeight: 700, fontSize: 34 * u, letterSpacing: 4 * u, textAlign: "center" }}>{sub}</div>
        </> : null}
      </SignPanel>
    </div>
  );
};
