// 舞台：近黑径向渐变底、照片底板（压暗 + 降饱和 + 暗角 + Ken Burns 慢推）、整片进度条、左上角 Kicker、细线 / 下划线 / 方点。
import React from "react";
import { AbsoluteFill, Img } from "remotion";
import { AccentContext, ACCENTS, FONT, LAYOUT, PAL, rgba, useAccent, useStage } from "./theme";
import { TIMING, eo, riseBlurStyle, seg, useShotTime } from "./motion";

export type DarkShotProps = { accent?: string; children?: React.ReactNode };
/** 镜头外壳：近黑底、默认字体、强调色。每个镜头最外层包它 */
export const DarkShot: React.FC<DarkShotProps> = ({ accent = ACCENTS.amber, children }) => (
  <AccentContext.Provider value={accent}>
    <AbsoluteFill style={{ background: PAL.bg, fontFamily: FONT.sans, color: PAL.text, overflow: "hidden" }}>{children}</AbsoluteFill>
  </AccentContext.Provider>
);

/** 舞台底：径向渐变（中心 #1B212C → #0E1116 → 四角 #0A0C10）+ 很轻的点阵颗粒感 */
export const Stage: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <>
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 40%, ${PAL.bg2} 0%, ${PAL.bg} 60%, ${PAL.bg3} 100%)` }} />
    {children}
  </>
);

export type PlateProps = {
  /** 图片地址：staticFile("gen/p_open.jpg") */
  src: string;
  /** 本镜已过秒数；不传就按当前帧算（照片一定在动） */
  t?: number;
  /** 这一镜的总秒数（Ken Burns 按整镜长度走）；不传就用本镜的 durationInFrames */
  dur?: number;
  /** 亮度 0.35～0.65（默认 0.52：原片 pb 0.42～0.62，有人物、有主体的镜头 0.55～0.62；只有金句镜才低到 0.4） */
  brightness?: number;
  /** 慢推起止缩放（默认 1.09 → 1.0） */
  from?: number; to?: number;
  /** 水平漂移（画面宽的比例，默认 ["1%", "-1%"]：整镜从右向左慢移一点），原片各镜在 ±1%～2% 之间交替 */
  kx?: [string | number, string | number];
  /** 遮罩（渐进的半透明蒙版，不是整张压暗）："left"（左暗右亮，内容放左边、照片主体露在右边；默认）、"right"（镜像）、"center"（中间亮四周暗，只给居中的大字 / 片名）、"warm"（结尾金句，更暗更聚拢）、"none" */
  shade?: "center" | "left" | "right" | "warm" | "none";
  /** 开头 1.3 秒从过曝落到正常（章节第一镜用） */
  intro?: boolean;
};
/** 照片底板：生成的办公场景照，亮度 0.4～0.6、降饱和、冷暖色调，再盖一层**渐进的半透明蒙版**（内容那一侧深、照片那一侧浅），整镜 Ken Burns 慢推。照片要看得见：主体露在蒙版浅的那一侧，文字放在深的那一侧 */
export const Plate: React.FC<PlateProps> = ({ src, t: tIn, dur: durIn, brightness = 0.52, from = 1.09, to = 1.0, kx = ["1%", "-1%"], shade = "left", intro }) => {
  const { W, H } = useStage();
  const T = useShotTime();
  const t = tIn ?? T.t, dur = durIn ?? T.dur;
  const p = Math.min(1, Math.max(0, dur > 0 ? t / dur : 0));
  const scale = from + (to - from) * p;
  const x0 = parseFloat(String(kx[0])) || 0, x1 = parseFloat(String(kx[1])) || 0;
  const tx = (x0 + (x1 - x0) * p) / 100 * W;
  const b = intro ? brightness * (1 + 0.8 * (1 - eo(seg(t, 0, 1.3)))) : brightness;
  const shades: Record<string, string> = {
    // 原片的四种蒙版：LEFT / RIGHT 是方向性的（内容那一侧 0.9，照片那一侧只剩 0.2～0.25，照片清楚可见）；center 只在居中大字时用；warm 给结尾金句
    left: `linear-gradient(90deg, rgba(14,17,22,0.92) 0%, rgba(14,17,22,0.70) 45%, rgba(14,17,22,0.25) 100%)`,
    right: `linear-gradient(270deg, rgba(14,17,22,0.90) 0%, rgba(14,17,22,0.62) 45%, rgba(14,17,22,0.20) 100%)`,
    center: `radial-gradient(ellipse at 50% 45%, rgba(14,17,22,0.18), rgba(14,17,22,0.72) 85%)`,
    warm: `radial-gradient(ellipse at 50% 42%, rgba(14,17,22,0.62), rgba(14,17,22,0.88) 80%)`,
    none: "transparent",
  };
  return (
    <>
      <div style={{ position: "absolute", inset: "-3%", overflow: "hidden" }}>
        <Img src={src} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", transform: `translateX(${tx.toFixed(1)}px) scale(${scale.toFixed(4)})`,
          filter: `brightness(${b.toFixed(3)}) saturate(0.82) contrast(1.06)` }} />
      </div>
      {/* 冷暖色调：深蓝阴影 + 一点琥珀 */}
      <AbsoluteFill style={{ background: "linear-gradient(135deg, rgba(18,42,64,0.35), rgba(245,165,36,0.10))", mixBlendMode: "soft-light" }} />
      <AbsoluteFill style={{ background: shades[shade] }} />
      <Vignette a={shade === "left" || shade === "right" ? 0.35 : 0.55} />
    </>
  );
};

/** 暗角（原片 inset 0 0 260px rgba(0,0,0,.75)） */
export const Vignette: React.FC<{ a?: number }> = ({ a = 0.6 }) => {
  const { u } = useStage();
  return <div style={{ position: "absolute", inset: 0, pointerEvents: "none", boxShadow: `inset 0 0 ${260 * u}px rgba(0,0,0,${a})` }} />;
};

export type ProgressProps = {
  /** 这一镜在整片里的起点（秒）和整片总长（秒）：从分镜各镜 duration 累加得到 */
  at: number; total: number;
  t: number;
  /** 章节起点（秒），画成刻度 */
  marks?: number[];
};
/** 整片进度条：画面最底部 5u 高，琥珀渐变填充随整片时间推进，章节位置有白色刻度。片头片尾卡不放 */
export const Progress: React.FC<ProgressProps> = ({ at, total, t, marks = [] }) => {
  const acc = useAccent();
  const { W, H, u } = useStage();
  const h = LAYOUT.progress * u;
  const p = total > 0 ? Math.min(1, Math.max(0, (at + t) / total)) : 0;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: h, background: PAL.rule2 }}>
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: W * p, background: `linear-gradient(90deg, ${rgba(acc, 0.75)}, ${acc})` }} />
      {marks.map((m, i) => total > 0 ? <div key={i} style={{ position: "absolute", left: W * (m / total), top: -h, width: 2 * u, height: h * 3, background: "rgba(255,255,255,0.45)" }} /> : null)}
    </div>
  );
};

export type KickerProps = {
  /** 章节编号 "01"（强调色） */
  no: string;
  /** 章名 "原因分析"（灰） */
  chapter: string;
  /** 小节名 "问题与影响"（白），可空 */
  section?: string;
  t: number; t0?: number;
  px?: number;
};
/** Kicker：左上角一行小字——琥珀编号 + 灰色章名 + 白色小节名，字距 4u。每个正片镜头都有；片头、片名、结尾不放 */
export const Kicker: React.FC<KickerProps> = ({ no, chapter, section, t, t0 = 0.1, px }) => {
  const acc = useAccent();
  const { u, m } = useStage();
  const fs = px ?? 26 * u;
  return (
    <div style={{ position: "absolute", left: m, top: LAYOUT.kickerTop * u, display: "flex", alignItems: "baseline", gap: fs * 0.7, whiteSpace: "nowrap",
      fontFamily: FONT.sans, fontSize: fs, letterSpacing: 4 * u, ...riseBlurStyle(t, t0, TIMING.reveal, 14 * u) }}>
      <span style={{ color: acc, fontWeight: 700 }}>{no}</span>
      <span style={{ color: PAL.mute }}>{chapter}</span>
      {section ? <span style={{ color: PAL.text }}>{section}</span> : null}
    </div>
  );
};

export type RuleProps = { x: number; y: number; len: number; dir?: "h" | "v"; p?: number; color?: string; w?: number; glow?: boolean };
/** 细线：横或竖，从起点长出来；glow 是两头透明、中间强调色的"片头细线" */
export const Rule: React.FC<RuleProps> = ({ x, y, len, dir = "h", p = 1, color = PAL.rule, w = 1, glow }) => {
  const acc = useAccent();
  const L = Math.max(0, len * eo(p));
  if (L <= 0) return null;
  const bg = glow ? `linear-gradient(90deg, transparent, ${acc}, transparent)` : color;
  if (glow) {
    // 片头细线从中心向两边长出
    return <div style={{ position: "absolute", left: x + (len - L) / 2, top: y - w / 2, width: L, height: w, background: bg }} />;
  }
  return dir === "h"
    ? <div style={{ position: "absolute", left: x, top: y - w / 2, width: L, height: w, background: bg }} />
    : <div style={{ position: "absolute", left: x - w / 2, top: y, width: w, height: L, background: bg }} />;
};

export type MarkerProps = { x: number; y: number; w: number; p?: number; h?: number; color?: string; a?: number };
/** 强调色下划线 / 划掉线：从左往右扫过（划掉用 color={PAL.red}） */
export const Marker: React.FC<MarkerProps> = ({ x, y, w, p = 1, h, color, a = 0.9 }) => {
  const acc = useAccent();
  const { u } = useStage();
  const L = Math.max(0, w * eo(p));
  if (L <= 0) return null;
  return <div style={{ position: "absolute", left: x, top: y, width: L, height: h ?? 4 * u, background: rgba(color ?? acc, a), borderRadius: 1 }} />;
};

/** 强调色小圆点 */
export const Dot: React.FC<{ x: number; y: number; s?: number; a?: number; color?: string; glow?: boolean }> = ({ x, y, s, a = 1, color, glow }) => {
  const acc = useAccent();
  const { u } = useStage();
  const d = s ?? 12 * u;
  const c = color ?? acc;
  return <div style={{ position: "absolute", left: x - d / 2, top: y - d / 2, width: d, height: d, background: c, opacity: a, borderRadius: "50%", boxShadow: glow ? `0 0 ${d}px ${rgba(c, 0.6)}` : undefined }} />;
};
