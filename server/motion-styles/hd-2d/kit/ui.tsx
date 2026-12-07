// RPG 界面：章节卡、金色饰线、对话框（打字机）、旁白字幕带、片名卡、黑场。全部是 DOM 叠层，按 useCurrentFrame() 计算。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT, UI, useUnit } from "./theme";
import { clamp, seg, ss } from "./math";
import { SAFE, safeCenterX } from "../../slate/captions";

const useT = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return f / fps;
};

/** 金色细线 + 中心菱形 + 两侧小圆点（cx, y 像素；w 单侧长度；a 透明度） */
export const Ornament: React.FC<{ cx: number; y: number; w: number; a?: number; u?: number }> = ({ cx, y, w, a = 1, u = 1 }) => {
  const s = (v: number) => v * u;
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible", opacity: a }} width={1} height={1}>
      <defs>
        <linearGradient id="hdOrnL" x1="1" x2="0" y1="0" y2="0">
          <stop offset="0" stopColor={UI.goldHi} stopOpacity={1} />
          <stop offset="1" stopColor={UI.goldHi} stopOpacity={0} />
        </linearGradient>
        <linearGradient id="hdOrnR" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={UI.goldHi} stopOpacity={1} />
          <stop offset="1" stopColor={UI.goldHi} stopOpacity={0} />
        </linearGradient>
      </defs>
      <rect x={cx - w} y={y - s(0.75)} width={w - s(16)} height={s(1.5)} fill="url(#hdOrnL)" />
      <rect x={cx + s(16)} y={y - s(0.75)} width={w - s(16)} height={s(1.5)} fill="url(#hdOrnR)" />
      <circle cx={cx - s(26)} cy={y} r={s(2.5)} fill={UI.goldHi} />
      <circle cx={cx + s(26)} cy={y} r={s(2.5)} fill={UI.goldHi} />
      <polygon points={`${cx},${y - s(8)} ${cx + s(8)},${y} ${cx},${y + s(8)} ${cx - s(8)},${y}`} fill="none" stroke={UI.goldLine} strokeWidth={s(1.5)} />
      <polygon points={`${cx},${y - s(3.5)} ${cx + s(3.5)},${y} ${cx},${y + s(3.5)} ${cx - s(3.5)},${y}`} fill={UI.goldHi} />
    </svg>
  );
};

/** 章节卡（整屏）：径向深蓝底、宽字距金色标签（0.5~1.6 s 进）、饰线展开、章节名（1.5~2.6 s 进，带暖辉光）、一粒火星飘过。
 *  labelAt / titleAt 可提前；out = 开始淡出的秒数（默认镜头结束前 0.8 s）。停留不少于 max(1.8 s, 说话时长 + 0.6 s) */
export const ChapterCard: React.FC<{ label: string; title: string; out?: number; ember?: boolean; italic?: boolean; labelAt?: number; titleAt?: number }> = ({ label, title, out, ember = true, italic = false, labelAt = 0.5, titleAt = 1.5 }) => {
  const t = useT();
  const { durationInFrames, fps } = useVideoConfig();
  const { u, width: W, height: H } = useUnit();
  const dur = durationInFrames / fps;
  const o0 = out ?? dur - 0.8;
  const a0 = ss(seg(t, labelAt, labelAt + 1.1));
  const a1 = ss(seg(t, titleAt, titleAt + 1.1));
  const fo = 1 - ss(seg(t, o0, o0 + 0.8));
  const cy = H / 2;
  const e = seg(t, labelAt + 0.3, Math.max(labelAt + 1.1, o0 + 0.6));
  const ex = W / 2 - 360 * u + e * 760 * u;
  const ey = cy + 160 * u - e * 260 * u + Math.sin(e * 9) * 18 * u;
  const ea = Math.sin(e * Math.PI) * fo;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 50%, ${UI.cardIn} 0px, ${UI.cardOut} ${1100 * u}px)`, fontFamily: FONT }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: cy - 88 * u - 24 * u, textAlign: "center", color: UI.gold, fontSize: 34 * u, fontWeight: 500, letterSpacing: 10 * u, opacity: a0 * fo, lineHeight: `${48 * u}px` }}>{label}</div>
      <Ornament cx={W / 2} y={cy - 40 * u} w={240 * u * (0.4 + 0.6 * a0)} a={a0 * fo} u={u} />
      <div style={{ position: "absolute", left: 0, right: 0, top: cy + 38 * u - 50 * u - (1 - a1) * 10 * u, textAlign: "center", color: UI.paper, fontSize: (italic ? 78 : 70) * u, fontWeight: 400, letterSpacing: 4 * u, opacity: a1 * fo, lineHeight: `${100 * u}px`, textShadow: `0 0 ${24 * u}px rgba(255,190,110,.35)`, transform: italic ? "skewX(-9deg)" : undefined }}>{title}</div>
      {ember ? (
        <>
          <div style={{ position: "absolute", left: ex - 30 * u, top: ey - 30 * u, width: 60 * u, height: 60 * u, borderRadius: "50%", background: `radial-gradient(circle, rgba(255,220,150,${0.9 * ea}) 0%, rgba(255,150,60,${0.35 * ea}) 25%, rgba(255,120,40,0) 50%)` }} />
          <div style={{ position: "absolute", left: Math.round(ex - 2 * u), top: Math.round(ey - 2 * u), width: 4 * u, height: 4 * u, background: `rgba(255,240,200,${ea})` }} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};

/** 对话框（画面里的人物说话时用，代替字幕）：深色半透明板 + 2 px 金框 + 内框 + 四角金菱形 + 名牌；
 *  from/to 秒（框出现、消失），speak = 配音时长（秒，字在它的 92% 内打完），打完后金色 ▼ 闪烁。上滑 14 px、0.35 s 淡入 */
export const DialogBox: React.FC<{ name: string; text: string; from: number; to: number; speak?: number; textStart?: number }> = ({ name, text, from, to, speak, textStart }) => {
  const t = useT();
  const { u, width: W, height: H } = useUnit();
  const a = ss(seg(t, from, from + 0.35)) * (1 - ss(seg(t, to - 0.35, to)));
  if (a <= 0) return null;
  const bw = Math.min(1180 * u, W * 0.92);
  const bh = 210 * u;
  const x = (W - bw) / 2;
  const y = H - bh - 58 * u - (W < H ? H * 0.08 : 0) + (1 - a) * 14 * u;
  const ts = textStart ?? from + 0.5;
  const d = speak ?? Math.max(1.5, text.length * 0.18);
  const chars = [...text];
  const shown = Math.floor(chars.length * clamp((t - ts + 0.05) / (d * 0.92)));
  const done = shown >= chars.length;
  const caret = done && Math.floor(t * 2.5) % 2 === 0;
  const dia = (cx: number, cy: number, k: number) => (
    <polygon key={k} points={`${cx},${cy - 7 * u} ${cx + 7 * u},${cy} ${cx},${cy + 7 * u} ${cx - 7 * u},${cy}`} fill={UI.goldHi} />
  );
  return (
    <div style={{ position: "absolute", left: x, top: y, width: bw, height: bh, opacity: a, fontFamily: FONT }}>
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(${UI.plateTop}, ${UI.plateBot})`, border: `${2 * u}px solid ${UI.border}` }} />
      <div style={{ position: "absolute", left: 7 * u, top: 7 * u, right: 7 * u, bottom: 7 * u, border: `${1 * u}px solid ${UI.borderIn}` }} />
      <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={bw} height={bh}>
        {[dia(0, 0, 0), dia(bw, 0, 1), dia(0, bh, 2), dia(bw, bh, 3)]}
        {caret ? <polygon points={`${bw - 65 * u},${bh - 43 * u} ${bw - 47 * u},${bh - 43 * u} ${bw - 56 * u},${bh - 32 * u}`} fill={UI.goldHi} /> : null}
      </svg>
      <div style={{ position: "absolute", left: 36 * u, top: -26 * u, height: 50 * u, padding: `0 ${28 * u}px`, background: UI.nameplate, border: `${1.5 * u}px solid ${UI.border}`, color: UI.name, fontSize: 32 * u, fontWeight: 500, lineHeight: `${47 * u}px`, letterSpacing: 2 * u, boxSizing: "border-box" }}>{name}</div>
      <div style={{ position: "absolute", left: 72 * u, right: 78 * u, top: 50 * u, color: UI.text, fontSize: 42 * u, fontWeight: 400, lineHeight: `${58 * u}px`, letterSpacing: 1 * u }}>
        <span>{chars.slice(0, shown).join("")}</span>
        <span style={{ opacity: 0 }}>{chars.slice(shown).join("")}</span>
      </div>
    </div>
  );
};

export type CaptionItem = { text: string; from: number; to: number };
/** 旁白字幕：底部柔和暗带（常驻）+ 羊皮纸白文字，一条旁白一行，只换字。items 用 captionsOf("NN")（秒） */
export const HDCaptions: React.FC<{ items: CaptionItem[]; lead?: number }> = ({ items, lead = 0.15 }) => {
  const t = useT();
  const { u, width: W, height: H, portrait } = useUnit();
  const cur = items.find((c) => t >= c.from - lead && t < c.to + 0.3) ?? null;
  // Band bottom (y + 40u) stays above a short-video app's bottom UI when a safe zone is set
  const y = Math.min(portrait ? H * 0.8 : H - 88 * u, SAFE.bottom ? H - SAFE.bottom - 24 * u - 40 * u : Infinity);
  const size = 46 * u;
  const cap = SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity;
  const bandW = Math.min(W * 0.84, cap), textW = Math.min(W * 0.8, cap), cx = safeCenterX(W);
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, pointerEvents: "none", fontFamily: FONT }}>
      <div style={{ position: "absolute", left: cx - bandW / 2, width: bandW, top: y - 70 * u, height: 110 * u, background: "linear-gradient(rgba(0,0,0,0), rgba(0,0,0,.38) 50%, rgba(0,0,0,0))" }} />
      <div style={{ position: "absolute", left: cx - textW / 2, width: textW, top: y - size * 1.05, textAlign: "center", color: UI.paper2, fontSize: size, fontWeight: 400, letterSpacing: 2 * u, lineHeight: `${size * 1.4}px`, textShadow: `0 ${2 * u}px ${10 * u}px rgba(0,0,0,.9)` }}>{cur ? cur.text : ""}</div>
    </div>
  );
};

/** 片名卡（叠在画面上）：压暗 50%、金色渐变大字（宽字距 + 辉光）、饰线、标语。from 秒开始（1.4 s 进），标语 from+1.7 s 进 */
export const TitleCard: React.FC<{ title: string; tagline?: string; from?: number; out?: number; dim?: number; latin?: boolean }> = ({ title, tagline, from = 0, out, dim = 0.5, latin = false }) => {
  const t = useT();
  const { durationInFrames, fps } = useVideoConfig();
  const { u, width: W, height: H, portrait } = useUnit();
  const dur = durationInFrames / fps;
  const o0 = out ?? dur - 1.1;
  const a = ss(seg(t, from, from + 1.4));
  const fo = 1 - ss(seg(t, o0, o0 + 1.1));
  const b = ss(seg(t, from + 1.7, from + 2.5));
  if (a <= 0) return null;
  const cy = H / 2;
  const size = (latin ? 118 : 104) * u * (portrait ? 0.82 : 1);
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <AbsoluteFill style={{ background: "#000", opacity: a * fo * dim }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: cy - 120 * u - size * 0.7, textAlign: "center", opacity: a * fo, filter: `drop-shadow(0 0 ${20 * u}px rgba(255,200,120,.55))` }}>
        <span style={{ fontSize: size, fontWeight: 700, letterSpacing: (latin ? 14 : 18) * u, lineHeight: `${size * 1.3}px`, backgroundImage: `linear-gradient(${UI.goldPale}, #e2c27c 55%, ${UI.goldDeep})`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{title}</span>
      </div>
      <Ornament cx={W / 2} y={cy - 38 * u} w={330 * u * (0.3 + 0.7 * a) * (portrait ? 0.8 : 1)} a={a * fo} u={u} />
      {tagline ? (
        <div style={{ position: "absolute", left: W * 0.06, right: W * 0.06, top: cy + 32 * u - 30 * u, textAlign: "center", color: UI.paper, fontSize: 46 * u, fontWeight: 400, letterSpacing: 3 * u, opacity: b * fo, lineHeight: `${64 * u}px` }}>{tagline}</div>
      ) : null}
    </AbsoluteFill>
  );
};

/** 黑场：cuts = 镜头内要过黑的时刻（秒），每个 [时刻, 淡出秒, 淡入秒]；head/tail = 镜头开头淡入、结尾淡出秒数（0 = 不做） */
export const FadeBlack: React.FC<{ cuts?: [number, number, number][]; head?: number; tail?: number }> = ({ cuts = [], head = 0, tail = 0 }) => {
  const t = useT();
  const { durationInFrames, fps } = useVideoConfig();
  const dur = durationInFrames / fps;
  let a = 0;
  for (const [c, o, i] of cuts) {
    if (t < c && t > c - o) a = Math.max(a, ss((t - (c - o)) / o));
    if (t >= c && t < c + i) a = Math.max(a, 1 - ss((t - c) / i));
  }
  if (head > 0) a = Math.max(a, 1 - ss(t / head));
  if (tail > 0) a = Math.max(a, ss(seg(t, dur - tail, dur)));
  if (a <= 0) return null;
  return <AbsoluteFill style={{ background: "#000", opacity: a }} />;
};

/** 镜头外框：黑底 + 字体。HD2DStage、界面、字幕都放在它里面 */
export const HD2DShot: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill style={{ background: "#000", fontFamily: FONT, overflow: "hidden" }}>{children}</AbsoluteFill>
);
