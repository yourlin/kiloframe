// 字幕：图纸上的"注释框"（NOTE / n 格 + 双线框），常驻在底部字幕区，换句只换字，新句 0.35 秒写出。
// 分句用 @remotion/captions 的 createTikTokStyleCaptions：中文没有空格，按句末标点打 pageBreakAfter 分页。
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { Caption, createTikTokStyleCaptions, TikTokPage } from "@remotion/captions";
import { measureText } from "@remotion/layout-utils";
import { WriteOn } from "./Ink";
import { TIMING } from "./motion";
import { BP, FONT, INK_GLOW, LAYOUT } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

const SENTENCE_END = /[。！？；!?;…]$/;

/** 逐字/逐词的 Caption[] → 按句分页（句末标点处分页） */
export const captionPages = (captions: Caption[]): TikTokPage[] => {
  const marked = captions.map((c) => ({ ...c, pageBreakAfter: c.pageBreakAfter ?? SENTENCE_END.test(c.text.trim()) }));
  return createTikTokStyleCaptions({ captions: marked, combineTokensWithinMilliseconds: 10 * 60 * 1000 }).pages;
};

/**
 * 只有整句时间时，生成 Caption[]：[{ text: '这是一台四缸发动机。', from: 0.4, to: 2.6 }]（秒，相对镜头开头）
 * 一句一页。
 */
export const sentenceCaptions = (lines: { text: string; from: number; to: number }[]): Caption[] =>
  lines.map((l) => ({
    text: l.text,
    startMs: Math.round(l.from * 1000),
    endMs: Math.round(l.to * 1000),
    timestampMs: Math.round(((l.from + l.to) / 2) * 1000),
    confidence: null,
    pageBreakAfter: true,
  }));

/** 显示时去掉句末的句号、逗号（问号、叹号保留） */
const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

export type BlueprintCaptionsProps = {
  /** Caption[]（时间相对所在 Sequence 的开头，毫秒） */
  captions: Caption[];
  /** NOTE 格里的编号（一般写镜头号） */
  note?: number | string;
};

const BOX_H = 108;
const CELL_W = 104;
const PAD = 30;

export const BlueprintCaptions: React.FC<BlueprintCaptionsProps> = ({ captions, note = 1 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pages = useMemo(() => captionPages(captions), [captions]);
  const tMs = (frame / fps) * 1000;
  let idx = -1;
  pages.forEach((p, i) => {
    if (tMs >= p.startMs) idx = i;
  });
  let text = "";
  let startF = 0;
  if (idx >= 0) {
    const p = pages[idx];
    const lastTo = p.tokens.length ? p.tokens[p.tokens.length - 1].toMs : p.startMs;
    // 最后一句停留 ≥ max(1.8 s, 说话时长 + 0.6 s)
    const holdTo = idx < pages.length - 1 ? Infinity : Math.max(p.startMs + 1800, lastTo + 600);
    if (tMs < holdTo) {
      text = clean(p.text);
      startF = Math.round((p.startMs / 1000) * fps);
    }
  }
  // 版面是 1920×1080 像素（u = 1）；设了安全区时框宽收进左右边距、按安全区中线居中、框底抬到 SAFE.bottom + 24 以上
  const W = Math.min(LAYOUT.caption.width, SAFE.left + SAFE.right ? 1920 - SAFE.left - SAFE.right - 24 : Infinity);
  const boxL = safeCenterX(1920) - W / 2;
  const boxBottom = 1080 - Math.max(1080 - LAYOUT.caption.bottom, SAFE.bottom ? SAFE.bottom + 24 : 0);
  const avail = W - CELL_W - PAD * 2;
  let size = 40;
  let wrap = false;
  if (text) {
    const w = measureText({ text, fontFamily: FONT.hand, fontSize: 40, letterSpacing: "2px" }).width;
    if (w > avail) {
      size = Math.max(32, Math.floor((40 * avail) / w));
      const w2 = measureText({ text, fontFamily: FONT.hand, fontSize: size, letterSpacing: "2px" }).width;
      if (w2 > avail) {
        size = 30;
        wrap = true;
      }
    }
  }
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: boxL,
          top: boxBottom - BOX_H,
          width: W,
          height: BOX_H,
          boxSizing: "border-box",
          background: BP.boxBgStrong,
          border: `1.6px solid rgba(232,240,250,0.92)`,
          outline: `1px solid rgba(232,240,250,0.5)`,
          outlineOffset: -8,
          display: "flex",
          color: BP.line,
          textShadow: INK_GLOW,
        }}
      >
        <div
          style={{
            width: CELL_W,
            margin: "16px 0",
            borderRight: `1.2px solid rgba(232,240,250,0.8)`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: FONT.tech,
            flexShrink: 0,
          }}
        >
          {/* nosemgrep: jsx-not-internationalized -- on-screen text of a video frame (the scene's content), not UI copy */}
          <div style={{ fontSize: 15, letterSpacing: 3, fontWeight: 700 }}>NOTE</div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 2 }}>{note}</div>
        </div>
        <div style={{ flex: 1, display: "flex", alignItems: "center", padding: `0 ${PAD}px`, overflow: "hidden" }}>
          {text ? (
            wrap ? (
              <div style={{ fontFamily: FONT.hand, fontSize: size, lineHeight: "40px", letterSpacing: 2 }}>{text}</div>
            ) : (
              <WriteOn
                key={`${idx}`}
                text={text}
                start={startF}
                dur={Math.round(TIMING.write * fps)}
                style={{ fontSize: size, letterSpacing: 2 }}
              />
            )
          ) : null}
        </div>
      </div>
      {/* 注释框的引线小折角 */}
      <svg width={1920} height={1080} style={{ position: "absolute", left: 0, top: 0 }}>
        <line
          x1={boxL}
          y1={boxBottom - BOX_H}
          x2={boxL - 16}
          y2={boxBottom - BOX_H - 16}
          stroke={BP.line}
          strokeWidth={1.2}
          opacity={0.8}
        />
      </svg>
    </AbsoluteFill>
  );
};
