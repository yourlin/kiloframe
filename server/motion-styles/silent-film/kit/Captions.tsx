// 常驻字幕条（讲解片配旁白时用）：片窗下沿一张小黑字卡，细双线框 + 两端菱形，字是暖白斜体。
// 框常驻、换句只换字（新句 0.25 秒淡入）。默片本身的"对白"用 Intertitle 字卡，不用它。
import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Caption, createTikTokStyleCaptions, TikTokPage } from "@remotion/captions";
import { measureText } from "@remotion/layout-utils";
import { FONT, SF, useGate } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

const SENTENCE_END = /[。！？；!?;…]$/;

/** 逐字/逐词的 Caption[] → 按句分页 */
export const captionPages = (captions: Caption[]): TikTokPage[] => {
  const marked = captions.map((c) => ({ ...c, pageBreakAfter: c.pageBreakAfter ?? SENTENCE_END.test(c.text.trim()) }));
  return createTikTokStyleCaptions({ captions: marked, combineTokensWithinMilliseconds: 10 * 60 * 1000 }).pages;
};

/** 整句时间 → Caption[]：[{ text, from, to }]（秒，相对镜头开头），一句一页 */
export const sentenceCaptions = (lines: { text: string; from: number; to: number }[]): Caption[] =>
  lines.map((l) => ({
    text: l.text,
    startMs: Math.round(l.from * 1000),
    endMs: Math.round(l.to * 1000),
    timestampMs: Math.round(((l.from + l.to) / 2) * 1000),
    confidence: null,
    pageBreakAfter: true,
  }));

const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

export type SilentCaptionsProps = {
  /** Caption[]（时间相对所在 Sequence 的开头，毫秒） */
  captions: Caption[];
};

/** 字幕条：放在 SilentFilm 之后（最上层） */
export const SilentCaptions: React.FC<SilentCaptionsProps> = ({ captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const g = useGate();
  const pages = useMemo(() => captionPages(captions), [captions]);
  const tMs = (frame / fps) * 1000;
  let idx = -1;
  pages.forEach((p, i) => {
    if (tMs >= p.startMs) idx = i;
  });
  let text = "";
  let startMs = 0;
  if (idx >= 0) {
    const p = pages[idx];
    const lastTo = p.tokens.length ? p.tokens[p.tokens.length - 1].toMs : p.startMs;
    const holdTo = idx < pages.length - 1 ? Infinity : Math.max(p.startMs + 1800, lastTo + 600);
    if (tMs < holdTo) {
      text = clean(p.text);
      startMs = p.startMs;
    }
  }
  const s = g.portrait ? g.W / 1080 : g.scale;
  const boxW = Math.min(g.captionW, SAFE.left + SAFE.right ? g.W - SAFE.left - SAFE.right - 24 * s : Infinity);
  const boxH = 96 * s;
  const pad = 70 * s;
  let size = 40 * s;
  if (text) {
    const w = measureText({ text, fontFamily: FONT.body, fontSize: size, letterSpacing: `${2 * s}px` }).width;
    if (w > boxW - pad * 2) size = Math.max(28 * s, (size * (boxW - pad * 2)) / w);
  }
  const op = interpolate(tMs - startMs, [0, 250], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const left = SAFE.left + SAFE.right ? safeCenterX(g.W) - boxW / 2 : (g.W - boxW) / 2;
  // Above a short-video app's bottom UI when a safe zone is set
  const top = Math.min(g.captionY - boxH / 2, SAFE.bottom ? g.H - SAFE.bottom - 24 * s - boxH : Infinity);
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left,
          top,
          width: boxW,
          height: boxH,
          background: "rgba(14,13,11,0.9)",
          border: `${2 * s}px solid ${SF.cardFg}`,
          outline: `${1 * s}px solid rgba(236,229,213,0.55)`,
          outlineOffset: -7 * s,
          boxSizing: "border-box",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 0 ${18 * s}px rgba(0,0,0,0.6)`,
        }}
      >
        {[0, 1].map((i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              top: boxH / 2 - 8 * s,
              left: i ? undefined : 22 * s,
              right: i ? 22 * s : undefined,
              width: 16 * s,
              height: 16 * s,
              background: SF.cardFg,
              transform: "rotate(45deg) scale(0.8, 0.8)",
            }}
          />
        ))}
        {text ? (
          <div
            style={{
              fontFamily: FONT.body,
              fontStyle: "italic",
              fontSize: size,
              letterSpacing: 2 * s,
              color: SF.cardFg,
              opacity: op,
              whiteSpace: "nowrap",
            }}
          >
            {text}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
