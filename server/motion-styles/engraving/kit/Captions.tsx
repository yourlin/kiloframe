// 字幕：底部居中的一张毛边纸条（#f4eddb，柔和投影），手写体墨色 #2b1e14，最多两行。
// 纸条常驻，换句只换字；新的一句从左到右"写出"（0.4 秒的湿边遮罩，不是淡入）。
import React, { useMemo } from "react";
import { AbsoluteFill, random, useCurrentFrame, useVideoConfig } from "remotion";
import { sheetOf } from "./stage";
import { SAFE, safeCenterX } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };
export type EngravingCaptionsProps = {
  /** 这一镜的分句（秒，相对镜头开头），一般是 captionsOf("NN") */
  captions: CaptionLine[];
  /** 纸条宽度占画面宽度的比例上限（默认横屏 0.45、竖屏 0.86） */
  maxWidth?: number;
};

const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

/** 毛边纸条的轮廓（SVG path，0～w × 0～h），带种子，逐帧不变 */
function deckle(w: number, h: number, seed: string) {
  const pts: string[] = [];
  let i = 0;
  const j = (a: number) => (random(`${seed}-${i++}`) - 0.5) * a;
  for (let x = 0; x <= w; x += 14) pts.push(`${x},${j(2.2)}`);
  for (let y = 0; y <= h; y += 12) pts.push(`${w + j(2)},${y}`);
  for (let x = w; x >= 0; x -= 14) pts.push(`${x},${h + j(2.2)}`);
  for (let y = h; y >= 0; y -= 12) pts.push(`${j(2)},${y}`);
  return "M" + pts.join(" L") + " Z";
}

export const EngravingCaptions: React.FC<EngravingCaptionsProps> = ({ captions, maxWidth }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const v = sheetOf(width, height);
  const t = frame / fps;
  let idx = -1;
  captions.forEach((c, i) => { if (t >= c.from - 0.1) idx = i; });
  const cur = idx >= 0 ? captions[idx] : null;
  const text = cur ? clean(cur.text) : "";
  const size = 38 * v.k * (v.portrait ? 1.25 : 1);
  const maxW = (maxWidth ?? (v.portrait ? 0.86 : 0.45)) * width;
  const boxW = Math.min(maxW + 70 * v.k, SAFE.left + SAFE.right ? width - SAFE.left - SAFE.right - 24 * v.k : Infinity), boxH = size * 1.25 * 2 + 30 * v.k;
  const path = useMemo(() => deckle(boxW, boxH, "slip"), [boxW, boxH]);
  const p = cur ? Math.min(1, Math.max(0, (t - (cur.from - 0.1)) / 0.4)) : 0;
  const edge = -10 + p * 130;
  const mask = `linear-gradient(90deg, #000 ${edge - 12}%, transparent ${edge}%)`;
  // Above a short-video app's bottom UI when a safe zone is set
  const bottom = Math.max((v.portrait ? 160 : 22) * v.k, SAFE.bottom ? SAFE.bottom + 24 * v.k : 0);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: safeCenterX(width) - boxW / 2, bottom, width: boxW, height: boxH }}>
        <svg width={boxW} height={boxH} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", filter: `drop-shadow(0 ${4 * v.k}px ${7 * v.k}px rgba(60,40,20,0.28))` }}>
          <path d={path} fill="#f4eddb" />
        </svg>
        <div style={{
          position: "absolute", left: 35 * v.k, right: 35 * v.k, top: 0, bottom: 0, display: "flex", alignItems: "center", justifyContent: "center",
          textAlign: "center", fontFamily: '"Noto Sans CJK SC"', fontWeight: 400, fontStyle: /[\u2e80-\u9fff]/.test(text) ? "normal" : "italic", fontSize: size, lineHeight: 1.25,
          color: "#2b1e14", letterSpacing: "0.04em", WebkitMaskImage: mask, maskImage: mask, textWrap: "balance" as React.CSSProperties["textWrap"],
        }}>
          {text}
        </div>
      </div>
    </AbsoluteFill>
  );
};
