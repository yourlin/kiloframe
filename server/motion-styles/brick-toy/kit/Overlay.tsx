// 2D 叠层：字幕（深色圆角胶囊 + 小积木图标）、片名（12fps 步进弹出）、积木图标、片尾压暗。
// 尺寸按画面短边算（1080 为基准），横屏竖屏都能用。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { measureText } from "@remotion/layout-utils";
import { FONT, UI } from "./theme";
import { seg, ss, stepT } from "./motion";
import { SAFE, safeCenterX } from "../../slate/captions";

const useK = () => {
  const { width, height } = useVideoConfig();
  return { k: Math.min(width, height) / 1080, width, height, portrait: height > width };
};

/** 2×1 小积木图标（字幕、片名、片尾用） */
export const BrickIcon: React.FC<{ size?: number; color?: string; style?: React.CSSProperties }> = ({ size = 58, color = UI.accent, style }) => (
  <svg width={size} height={(size * 34) / 58} viewBox="0 0 58 34" style={style}>
    <rect x={0} y={8} width={58} height={26} rx={5} fill={color} />
    <rect x={7} y={0} width={18} height={10} rx={3} fill={color} />
    <rect x={33} y={0} width={18} height={10} rx={3} fill={color} />
    <rect x={0} y={28} width={58} height={6} fill="rgba(0,0,0,.18)" />
    <rect x={9} y={1.5} width={6} height={3} rx={1.5} fill="rgba(255,255,255,.35)" />
    <rect x={35} y={1.5} width={6} height={3} rx={1.5} fill="rgba(255,255,255,.35)" />
  </svg>
);

export type CaptionLine = { text: string; from: number; to: number; /** 第二说话人（电台、设备、旁白之外的声音）的标签 */ speaker?: string };

const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

/**
 * 字幕：底部常驻的深色圆角胶囊（62% 不透明），左边一块黄色小积木，白字。换句只换字，不做进出场。
 * 第二说话人（line.speaker 有值）用红色积木图标，胶囊上方加一个小标签。
 * 每句至少停 max(1.8 秒, 说话时长 + 0.6 秒)（最后一句）。
 */
export const BrickCaptions: React.FC<{ lines: CaptionLine[] }> = ({ lines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { k, width, height, portrait } = useK();
  const t = frame / fps;
  let cur: CaptionLine | null = null;
  lines.forEach((l, i) => {
    const holdTo = i < lines.length - 1 ? lines[i + 1].from : Math.max(l.from + 1.8, l.to + 0.6);
    if (t >= l.from && t < holdTo) cur = l;
  });
  const line = cur as CaptionLine | null;
  const text = line ? clean(line.text) : "";
  const fs = 46 * k;
  const maxW = Math.min(width * (portrait ? 0.86 : 0.72), SAFE.left + SAFE.right ? width - SAFE.left - SAFE.right - 24 * k : Infinity);
  const tw = text ? measureText({ text, fontFamily: FONT.family, fontSize: fs, fontWeight: "700" }).width : 0;
  const wrap = tw > maxW - 170 * k;
  const pw = Math.min(maxW, Math.max(220 * k, tw + 170 * k));
  const ph = (wrap ? 136 : 84) * k;
  // Above a short-video app's bottom UI when a safe zone is set (pill bottom = bottom - 84k from the frame edge)
  const bottom = Math.max(portrait ? 0.16 * height : 150 * k, SAFE.bottom ? SAFE.bottom + 24 * k + 84 * k : 0);
  const second = !!line?.speaker;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: safeCenterX(width) - pw / 2,
          top: height - bottom - ph + 84 * k,
          width: pw,
          height: ph,
          borderRadius: 42 * k,
          background: UI.pill,
          display: "flex",
          alignItems: "center",
          boxSizing: "border-box",
          padding: `0 ${40 * k}px 0 ${30 * k}px`,
          gap: 22 * k,
        }}
      >
        <BrickIcon size={58 * k} color={second ? UI.second : UI.accent} style={{ flexShrink: 0 }} />
        <div
          style={{
            fontFamily: FONT.family,
            fontWeight: 700,
            fontSize: wrap ? fs * 0.86 : fs,
            lineHeight: 1.25,
            color: UI.text,
            letterSpacing: 1 * k,
            WebkitTextStroke: `${1.2 * k}px rgba(255,255,255,0.35)`,
            overflow: "hidden",
            whiteSpace: wrap ? "normal" : "nowrap",
          }}
        >
          {text}
        </div>
        {second ? (
          <div
            style={{
              position: "absolute",
              left: 40 * k,
              top: -40 * k,
              height: 36 * k,
              borderRadius: 18 * k,
              background: UI.tag,
              display: "flex",
              alignItems: "center",
              padding: `0 ${18 * k}px`,
              gap: 10 * k,
              fontFamily: FONT.family,
              fontWeight: 700,
              fontSize: 22 * k,
              color: UI.text,
              letterSpacing: 2 * k,
            }}
          >
            <div style={{ width: 12 * k, height: 12 * k, borderRadius: 6 * k, background: UI.second }} />
            {line?.speaker}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export type BrickTitleProps = {
  title: string;
  /** 副标题（积木黄，全大写或短句） */
  sub?: string;
  /** 出现、消失的时刻（秒，相对镜头开头） */
  from: number;
  to: number;
  /** 中心位置（占画面比例），默认 [0.5, 0.185] */
  at?: [number, number];
  /** 字号（1080p 像素），默认 104 */
  size?: number;
  /** 副标题颜色 */
  subColor?: string;
};

/** 片名：按 12fps 步进弹出（0.25 秒从 0.6 倍弹到 1.1 再落回 1），像一块积木被放下；最后 0.25 秒淡出 */
export const BrickTitle: React.FC<BrickTitleProps> = ({ title, sub, from, to, at = [0.5, 0.185], size = 112, subColor = UI.accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { k, width, height, portrait } = useK();
  const t = frame / fps;
  if (t < from || t >= to) return null;
  const u = seg(stepT(t), from, from + 0.25);
  const s = u < 1 ? 0.6 + 0.5 * Math.sin(u * Math.PI * 0.75) : 1;
  const a = 1 - seg(t, to - 0.25, to);
  const fs = size * k * (portrait ? 0.8 : 1);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          width,
          top: at[1] * height,
          transform: `translateY(-50%) scale(${s})`,
          transformOrigin: `${at[0] * width}px 50%`,
          opacity: a,
          textAlign: "center",
          fontFamily: FONT.family,
        }}
      >
        <div
          style={{
            fontSize: fs,
            fontWeight: 900,
            color: "#fff",
            lineHeight: 1.1,
            letterSpacing: 2 * k,
            WebkitTextStroke: `${5 * k}px #fff`,
            paintOrder: "stroke fill",
            textShadow: `0 ${6 * k}px ${24 * k}px rgba(0,0,0,.55), 0 ${2 * k}px ${4 * k}px rgba(0,0,0,.35)`,
            padding: `0 ${width * 0.06}px`,
          }}
        >
          {title}
        </div>
        {sub ? (
          <div style={{ marginTop: 18 * k, fontSize: 40 * k, fontWeight: 700, color: subColor, letterSpacing: 6 * k, textShadow: `0 ${3 * k}px ${12 * k}px rgba(0,0,0,.5)` }}>
            {sub}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

/** 片尾压暗：0.5 秒从上到下压暗（顶 25%、底 80%），上面放片名、积木图标、一句话 */
export const EndDim: React.FC<{ from: number; children?: React.ReactNode }> = ({ from, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = ss(seg(frame / fps, from, from + 0.5));
  if (a <= 0) return null;
  return (
    <AbsoluteFill style={{ background: `linear-gradient(rgba(10,12,16,${0.25 * a}), rgba(10,12,16,${0.8 * a}))` }}>
      <AbsoluteFill style={{ opacity: a, alignItems: "center", justifyContent: "center", flexDirection: "column" }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};
