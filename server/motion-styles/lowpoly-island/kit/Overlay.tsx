// 画布上面的 2D 层：镜头外壳、标题（逐字从水线下升起）、字幕（无底框，左边一个平面着色的小地块图标）、字卡。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp01, seg, ss } from "./motion";
import { iconTopOf, SkyState } from "./sky";
import { FONT } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

const useU = () => {
  const { width, height } = useVideoConfig();
  return { W: width, H: height, u: Math.min(width, height) / 1080, portrait: height > width };
};

/** 镜头外壳：底色（天空加载前的兜底）+ 字体。里面依次放 IslandStage → 标题 / 字卡 → 字幕 */
export const IslandShot: React.FC<{ children: React.ReactNode; bg?: string }> = ({ children, bg = "#cfe3ea" }) => (
  <AbsoluteFill style={{ background: bg, fontFamily: FONT.family, overflow: "hidden" }}>{children}</AbsoluteFill>
);

/** 平面着色的小六边形地块图标：顶面 + 两个侧面 + 顶面半边的高光 */
export const HexIcon: React.FC<{ size: number; top: string; style?: React.CSSProperties }> = ({ size, top, style }) => {
  const s = size;
  const P = (i: number): [number, number] => [s + Math.cos((i * Math.PI) / 3) * s, s * 0.6 + Math.sin((i * Math.PI) / 3) * s * 0.58];
  const pts = [0, 1, 2, 3, 4, 5].map(P);
  const dy = s * 0.55;
  const poly = (p: [number, number][]) => p.map((q) => q.join(",")).join(" ");
  return (
    <svg width={s * 2} height={s * 1.8} viewBox={`0 0 ${s * 2} ${s * 1.8}`} style={{ overflow: "visible", ...style }}>
      <polygon points={poly([pts[0], [pts[0][0], pts[0][1] + dy], [pts[1][0], pts[1][1] + dy], [pts[2][0], pts[2][1] + dy], [pts[3][0], pts[3][1] + dy], pts[3]])} fill="#b88a5e" />
      <polygon points={poly([pts[0], [pts[0][0], pts[0][1] + dy], [pts[1][0], pts[1][1] + dy], pts[1]])} fill="#9a7048" />
      <polygon points={poly(pts)} fill={top} />
      <polygon points={poly([[s, s * 0.6], pts[3], pts[4], pts[5]])} fill="rgba(255,255,255,.28)" />
    </svg>
  );
};

export type IslandTitleProps = {
  text: string;
  sub?: string;
  /** 开始升起的时刻（秒）；之后每个字晚 55 ms */
  at?: number;
  /** 开始淡出的时刻（秒，0.45 s 淡出）；不给就一直在 */
  out?: number;
  /** 基线位置（画面高的比例），默认横屏 0.305、竖屏 0.26 */
  y?: number;
  /** false = 静止版（片尾字卡用） */
  rise?: boolean;
  /** 字号倍数 */
  scale?: number;
};

/** 标题：宽字距，逐字从一条细水线下升起（0.28 s 缓出 + 衰减过冲），水线 0.8 s 展开，副标题 1.3 s 后淡入 */
export const IslandTitle: React.FC<IslandTitleProps> = ({ text, sub, at = 0, out, y, rise = true, scale = 1 }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H, u, portrait } = useU();
  const t = f / fps;
  const fs = FONT.title.size * 1080 * u * scale * (portrait ? 0.82 : 1);
  const base = (y ?? (portrait ? 0.26 : 0.305)) * H;
  const alpha = out === undefined ? 1 : 1 - ss(seg(t, out, out + 0.45));
  const chars = [...text];
  const wl = rise ? ss(seg(t, at, at + 0.8)) : 1;
  const sa = rise ? ss(seg(t, at + 1.3, at + 1.9)) : 1;
  const lineW = Math.min(W * 0.86, Math.max(660 * u, chars.length * fs * 0.9));
  return (
    <AbsoluteFill style={{ opacity: alpha, pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: 0, width: W, top: base - fs * 1.25, height: fs * 1.25 + 14 * u, overflow: "hidden", display: "flex", justifyContent: "center", alignItems: "flex-end" }}>
        {chars.map((ch, i) => {
          const s = t - (at + i * 0.055);
          const off = !rise ? 0 : s < 0 ? 999 : s < 0.28 ? 110 * u * Math.pow(1 - s / 0.28, 2) : -Math.sin((s - 0.28) * 14) * Math.exp(-(s - 0.28) * 8) * 10 * u;
          return (
            <span
              key={i}
              style={{
                display: "inline-block",
                fontSize: fs,
                fontWeight: FONT.title.weight,
                lineHeight: 1,
                color: "#ffffff",
                marginRight: i < chars.length - 1 ? fs * FONT.title.track : 0,
                transform: `translateY(${off - 14 * u + fs * 0.12}px)`,
                textShadow: `0 ${4 * u}px ${18 * u}px rgba(20,40,70,.35)`,
                whiteSpace: "pre",
              }}
            >
              {ch}
            </span>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: W / 2 - (lineW / 2) * wl, width: lineW * wl, top: base + 22 * u, height: 2 * u, background: "rgba(255,255,255,.7)" }} />
      {sub ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            width: W,
            top: base + 44 * u,
            textAlign: "center",
            fontSize: FONT.sub.size * 1080 * u,
            fontWeight: FONT.sub.weight,
            letterSpacing: FONT.sub.size * 1080 * u * FONT.sub.track,
            color: "rgba(255,255,255,.92)",
            textShadow: `0 ${2 * u}px ${10 * u}px rgba(20,40,70,.45)`,
            opacity: sa,
          }}
        >
          {sub}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export type CaptionItem = { text: string; from: number; to: number };

/**
 * 字幕：没有底框，暖白字 + 柔和深蓝投影，居中靠下（横屏离底 118 px、竖屏离底 15%），
 * 左边一个小地块图标，顶面颜色跟着天色（黎明粉、白天草绿、黄昏橙、夜里窗灯黄）。
 * 图标常驻，只换字。items 用 captionsOf("NN") 的结果（秒）。
 */
export const IslandCaptions: React.FC<{ items: CaptionItem[]; sky?: SkyState; iconTop?: string }> = ({ items, sky, iconTop }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H, u, portrait } = useU();
  const t = f / fps;
  if (!items.length) return null;
  const cur = items.find((c) => t >= c.from - 0.05 && t < c.to);
  const fs = FONT.caption.size * 1080 * u;
  const y = portrait ? H * 0.85 : H - 118 * u;
  const top = iconTop ?? (sky ? iconTopOf(sky) : "#93c96c");
  // Inside a short-video app's safe zone when one is set: narrower, centred in it, and anchored above the bottom UI
  const cw = Math.min(W * 0.88, SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity);
  const lift = SAFE.bottom && SAFE.bottom + 24 * u > H - y - fs * 0.6;
  const place: React.CSSProperties = lift ? { bottom: SAFE.bottom + 24 * u } : { top: y - fs * 0.75 };
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: safeCenterX(W) - cw / 2, width: cw, ...place, display: "flex", justifyContent: "center", alignItems: "center", gap: 22 * u }}>
        <HexIcon size={17 * u} top={top} style={{ flex: "none", marginTop: -6 * u }} />
        <div
          style={{
            fontSize: fs,
            fontWeight: FONT.caption.weight,
            color: FONT.caption.color,
            lineHeight: 1.35,
            textShadow: `0 ${2 * u}px ${14 * u}px ${FONT.caption.shadow}, 0 0 ${3 * u}px rgba(15,25,45,.35)`,
            maxWidth: SAFE.left + SAFE.right ? Math.min(W * 0.8, cw - 56 * u) : W * 0.8,
            textAlign: portrait ? "center" : "left",
            minHeight: fs * 1.35,
          }}
        >
          {cur ? cur.text : ""}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/**
 * 字卡（章节卡、片尾卡）：画面压暗的渐变（上 15%、下 55%），静止标题 + 小地块图标 + 几行字，
 * 文字分上下两块排，中间留一道缝让世界露出来。at 时刻 0.8 s 淡入。
 */
export const IslandCard: React.FC<{ title: string; sub?: string; label?: string; lines?: string[]; at?: number; titleY?: number; lowerY?: number }> = ({
  title,
  sub,
  label,
  lines = [],
  at = 0,
  titleY,
  lowerY,
}) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H, u, portrait } = useU();
  const t = f / fps;
  const a = ss(seg(t, at, at + 0.8));
  const b = ss(seg(t, at + 0.5, at + 1.2));
  const ly = (lowerY ?? (portrait ? 0.7 : 0.62)) * H;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill style={{ background: `linear-gradient(to bottom, rgba(8,12,34,${0.15 * a}), rgba(8,12,34,${0.55 * a}))` }} />
      <AbsoluteFill style={{ opacity: a }}>
        <IslandTitle text={title} sub={sub} rise={false} y={titleY ?? (portrait ? 0.3 : 0.345)} />
      </AbsoluteFill>
      <div style={{ position: "absolute", left: 0, width: W, top: ly, opacity: b, display: "flex", flexDirection: "column", alignItems: "center", gap: 14 * u }}>
        <HexIcon size={20 * u} top="#ffc676" />
        {label ? <div style={{ color: "#ffd89a", fontSize: 30 * u, fontWeight: 600, letterSpacing: 6 * u }}>{label}</div> : null}
        {lines.map((l, i) => (
          <div key={i} style={{ color: `rgba(255,255,255,${clamp01(0.9 - i * 0.2)})`, fontSize: (i === 0 ? 30 : 22) * u, fontWeight: 500 }}>
            {l}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
