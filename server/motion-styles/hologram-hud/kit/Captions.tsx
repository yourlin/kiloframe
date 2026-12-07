// 字幕：界面里的"语音转写"条。框常驻（这一镜里有字幕时一直在），只换字；左边 4 根声纹条随语音跳。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { theme } from "./theme";
import { FONT } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

export type HoloCaption = { text: string; from: number; to: number };

/**
 * <HoloCaptions captions={captionsOf("01")} hue={188} />：captions 的 from / to 是秒（这一镜内）。
 * 底部居中（基线约在 89% 高），近白 500 字重，字号 38u（横屏）/ 44u（竖屏）。句与句之间框不消失，没有字时声纹条停住。
 */
export const HoloCaptions: React.FC<{ captions: HoloCaption[]; hue?: number; bottom?: number }> = ({ captions, hue = 188, bottom }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  if (!captions || !captions.length) return null;
  const T = theme(hue, 38, W, H), u = T.u, t = frame / fps;
  const cur = captions.find((c) => t >= c.from - 0.1 && t < c.to) ?? null;
  const speaking = !!cur;
  const portrait = H > W;
  const fs = (portrait ? 44 : 38) * u;
  const bars = [0, 1, 2, 3].map((i) => (6 + 14 * (speaking ? Math.abs(Math.sin(t * 9 + i * 1.7)) : 0.15)) * u);
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", pointerEvents: "none" }}>
      <div style={{
        position: "relative", left: safeCenterX(W) - W / 2, marginBottom: Math.max(bottom ?? (portrait ? H * 0.12 : 86 * u), SAFE.bottom ? SAFE.bottom + 24 * u : 0),
        maxWidth: Math.min(portrait ? W * 0.84 : Math.min(1260 * u, W * 0.8), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity), minWidth: 420 * u,
        padding: `${12 * u}px ${30 * u}px ${12 * u}px ${58 * u}px`,
        background: "rgba(1,8,12,0.62)", boxSizing: "border-box",
      }}>
        {/* 两只斜对角括号 */}
        <div style={{ position: "absolute", left: 0, top: 0, width: 12 * u, height: 12 * u, borderLeft: `${1.2 * u}px solid ${T.line(0.55)}`, borderTop: `${1.2 * u}px solid ${T.line(0.55)}` }} />
        <div style={{ position: "absolute", right: 0, bottom: 0, width: 12 * u, height: 12 * u, borderRight: `${1.2 * u}px solid ${T.line(0.55)}`, borderBottom: `${1.2 * u}px solid ${T.line(0.55)}` }} />
        {/* 声纹条 */}
        <div style={{ position: "absolute", left: 16 * u, top: 0, bottom: 0, display: "flex", alignItems: "center", gap: 4 * u }}>
          {bars.map((h, i) => <div key={i} style={{ width: 3 * u, height: h, background: T.line(0.9) }} />)}
        </div>
        <div style={{
          fontFamily: FONT.ui, fontWeight: 500, fontSize: fs, lineHeight: 1.25, color: T.hi(0.96),
          textAlign: "left", minHeight: fs * 1.25, letterSpacing: 0.5 * u,
        }}>
          {cur ? cur.text : " "}
        </div>
      </div>
    </AbsoluteFill>
  );
};
