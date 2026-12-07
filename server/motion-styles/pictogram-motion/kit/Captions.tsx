// 字幕：底部一条章节色的实色带，上面一行等宽字（全片统一用它）。
// 字幕带常驻，换句只换字；不压在标题上。开字幕时 HUD 的进度刻度会被字幕带盖住，所以开字幕的镜头 Hud 不传 total。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT, rgba, useGrid } from "./theme";
import { fitPx } from "./Type";
import { SAFE, safeCenterX } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };

export type PictoCaptionsProps = {
  /** 分句（秒，相对镜头开头）：做片时用 captionsOf("NN") */
  lines: CaptionLine[];
  /** 带子颜色：当前章节色系的 t[0]（浅色系用 t[4]） */
  band: string;
  /** 字色：章节色系的 fg */
  color: string;
};

export const PictoCaptions: React.FC<PictoCaptionsProps> = ({ lines, band, color }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H, k, portrait } = useGrid();
  const t = f / fps;
  let text = "";
  lines.forEach((l, i) => {
    const last = i === lines.length - 1;
    const hold = last ? Math.max(l.from + 1.8, l.to + 0.6) : Infinity;
    if (t >= l.from && t < hold) text = l.text;
  });
  text = text.replace(/[。，、；,;]+$/, "");
  const bh = 92 * k;
  const bottom = Math.max((portrait ? 220 : 44) * k, SAFE.bottom ? SAFE.bottom + 24 * k : 0);
  // 设了安全区时带子收进左右边距、按安全区中线居中；没设时和原来一样（左右各 64k）
  const bw = Math.min(W - 2 * 64 * k, SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * k : Infinity);
  const bl = safeCenterX(W) - bw / 2;
  const maxW = bw - 2 * 56 * k;
  const px = Math.max(30 * k, Math.min(40 * k, fitPx(text, 40 * k, maxW, 500, 0.06)));
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: bl, width: bw, top: H - bottom - bh, height: bh, background: band, boxShadow: `0 0 0 ${2 * k}px ${rgba(color, 0.08)} inset` }} />
      <div
        style={{
          position: "absolute", left: bl, width: bw, top: H - bottom - bh, height: bh, display: "flex", alignItems: "center", justifyContent: "center",
          fontFamily: FONT.family, fontWeight: 500, fontVariantNumeric: "tabular-nums", fontSize: px, letterSpacing: px * 0.06, color, whiteSpace: "nowrap",
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
