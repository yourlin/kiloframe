// 纸面：象牙白底、上亮下略深的柔和渐变、四周很轻的暗角；细线（Rule）和强调色下划线（Marker）。纸面自己不动，只跟摄影机走。
import React from "react";
import { AbsoluteFill } from "remotion";
import { AccentContext, ACCENTS, FONT, PAL, rgba, useAccent, useStage } from "./theme";
import { eo, seg, TIMING } from "./motion";

export type BriefShotProps = { accent?: string; children?: React.ReactNode };
/** 镜头外壳：纸色、默认字体、强调色。每个镜头最外层包它 */
export const BriefShot: React.FC<BriefShotProps> = ({ accent = ACCENTS.vermilion, children }) => (
  <AccentContext.Provider value={accent}>
    <AbsoluteFill style={{ background: PAL.paper, fontFamily: FONT.sans, color: PAL.ink, overflow: "hidden" }}>{children}</AbsoluteFill>
  </AccentContext.Provider>
);

export type PaperProps = {
  /** 纸面明暗 0~1：1 是标准，0.9 略暗（结尾、沉重段） */
  light?: number;
  /** 暗角强度（默认 0.10，很轻） */
  vignette?: number;
  /** 左右页边距处画两条竖的细线（编辑版式感），默认开 */
  margins?: boolean;
  children?: React.ReactNode;
};
/** 纸面 + 页边线 + 内容 + 暗角 */
export const Paper: React.FC<PaperProps> = ({ light = 1, vignette = 0.08, margins = true, children }) => {
  const { W, H, u, m } = useStage();
  return (
    <>
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${PAL.paper} 0%, ${PAL.paper} 55%, ${PAL.paper2} 100%)` }} />
      {/* 纸面上方一片很轻的暖光，让纸不是死平的 */}
      <div style={{ position: "absolute", left: W * 0.15, top: -H * 0.55, width: W * 0.7, height: H * 1.0, borderRadius: "50%",
        background: `radial-gradient(circle closest-side, rgba(255,255,255,0.6) 0%, rgba(255,255,255,0) 100%)` }} />
      {margins ? (
        <>
          <div style={{ position: "absolute", left: m - 40 * u, top: 0, width: 1, height: H, background: PAL.rule2 }} />
          <div style={{ position: "absolute", left: W - m + 40 * u, top: 0, width: 1, height: H, background: PAL.rule2 }} />
        </>
      ) : null}
      {children}
      {light < 1 ? <div style={{ position: "absolute", inset: 0, background: `rgba(30,26,18,${(1 - light) * 0.8})` }} /> : null}
      {vignette > 0 ? <Vignette a={vignette} /> : null}
    </>
  );
};

/** 四角暗角（很轻） */
export const Vignette: React.FC<{ a?: number }> = ({ a = 0.1 }) => {
  const { W, H } = useStage();
  const mm = Math.min(W, H);
  return <div style={{ position: "absolute", inset: 0, pointerEvents: "none",
    background: `radial-gradient(circle ${mm * 1.1}px at ${W / 2}px ${H / 2}px, rgba(30,26,18,0) 55%, rgba(30,26,18,${a}) 100%)` }} />;
};

export type RuleProps = {
  x: number; y: number;
  /** 长度（像素） */
  len: number;
  /** 方向：横（默认）或竖 */
  dir?: "h" | "v";
  /** 画出的进度 0~1（从起点往终点长出来） */
  p?: number;
  /** 颜色，默认细线色；强调色传 useAccent() */
  color?: string;
  /** 粗细（像素，默认 1） */
  w?: number;
};
/** 细线：横或竖，从起点长出来 */
export const Rule: React.FC<RuleProps> = ({ x, y, len, dir = "h", p = 1, color = PAL.rule, w = 1 }) => {
  const L = Math.max(0, len * eo(p));
  if (L <= 0) return null;
  return dir === "h"
    ? <div style={{ position: "absolute", left: x, top: y - w / 2, width: L, height: w, background: color }} />
    : <div style={{ position: "absolute", left: x - w / 2, top: y, width: w, height: L, background: color }} />;
};

export type MarkerProps = {
  x: number; y: number; w: number;
  /** 扫过的进度 0~1 */
  p?: number;
  /** 线粗（默认 6u 的下划线） */
  h?: number;
  /** 颜色，默认强调色 */
  color?: string;
  /** 不透明度（默认 0.9；压在文字下面做"荧光笔"时用 0.35） */
  a?: number;
};
/** 强调色下划线 / 荧光笔：从左往右扫过 */
export const Marker: React.FC<MarkerProps> = ({ x, y, w, p = 1, h, color, a = 0.9 }) => {
  const acc = useAccent();
  const { u } = useStage();
  const L = Math.max(0, w * eo(p));
  if (L <= 0) return null;
  return <div style={{ position: "absolute", left: x, top: y, width: L, height: h ?? 6 * u, background: rgba(color ?? acc, a), borderRadius: 1 }} />;
};

/** 强调色小方点（Kicker、列表项、流程节点都用它） */
export const Dot: React.FC<{ x: number; y: number; s?: number; a?: number; color?: string }> = ({ x, y, s, a = 1, color }) => {
  const acc = useAccent();
  const { u } = useStage();
  const d = s ?? 12 * u;
  return <div style={{ position: "absolute", left: x - d / 2, top: y - d / 2, width: d, height: d, background: color ?? acc, opacity: a, borderRadius: d * 0.2 }} />;
};

/** 页码 / 页眉：右上角的小标签（"02 / 原因分析"），编辑版式的签名 */
export const Folio: React.FC<{ text: string; t?: number; t0?: number; side?: "left" | "right" }> = ({ text, t = 1e9, t0 = 0, side = "right" }) => {
  const { W, u, m } = useStage();
  const p = eo(seg(t, t0, t0 + TIMING.reveal));
  return (
    <div style={{ position: "absolute", top: 64 * u, [side === "right" ? "right" : "left"]: m, opacity: p, fontFamily: FONT.sans, fontSize: 18 * u, fontWeight: 600,
      letterSpacing: 18 * u * 0.2, color: PAL.mute, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } as React.CSSProperties}>
      {text}
    </div>
  );
};
