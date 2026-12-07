// 字幕 = 题跋：墨色小字、无框，放在画面留白处，句首一枚朱砂小方印；每句 0.35 秒由湿到干（先洇开再收紧）。
// 位置在一镜之内固定（常驻），换句只换字。
import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { INK, VERMILION } from "./theme";
import { SAFE } from "../../slate/captions";

export type InkCaption = { text: string; /** 秒，相对镜头开头 */ from: number; to: number };
export type InkCaptionsProps = {
  /** 分句（可直接传 captionsOf("01")） */
  captions: InkCaption[];
  /** 字幕块左上角，占画面宽高的比例。默认横屏 [0.07, 0.8]、竖屏 [0.08, 0.78]；放在这一镜的留白里 */
  at?: [number, number];
  /** 字号占 min(宽,高) 的比例，默认 0.043（1080p 约 46px） */
  size?: number;
  /** 最多占画面宽度的比例（超过折行，最多两行） */
  maxWidth?: number;
};

export const InkCaptions: React.FC<InkCaptionsProps> = ({ captions, at, size = 0.043, maxWidth }) => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = f / fps, portrait = height > width;
  const px = Math.min(width, height) * size;
  let cur: InkCaption | null = null;
  for (const c of captions) if (t >= c.from && t < Math.max(c.to, c.from + 1.8)) cur = c;
  const [ax, ay] = at ?? (portrait ? [0.08, 0.78] : [0.07, 0.8]);
  const k = cur ? interpolate(t - cur.from, [0, 0.35], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
  const text = cur ? cur.text.trim().replace(/[。，、；,;]+$/, "") : "";
  // Kept inside a short-video safe zone when one is set (block is at most two lines of px * 1.32)
  const u = Math.min(width, height) / 1080;
  const left = Math.max(ax * width, SAFE.left ? SAFE.left + 24 * u : 0);
  const top = Math.min(ay * height, SAFE.bottom ? height - SAFE.bottom - 24 * u - px * 1.32 * 2 : Infinity);
  const maxW = Math.min((maxWidth ?? (portrait ? 0.84 : 0.6)) * width, SAFE.left + SAFE.right ? width - left - SAFE.right - 24 * u : Infinity);
  return (
    <div style={{ position: "absolute", left, top, maxWidth: maxW, display: "flex", alignItems: "flex-start", gap: px * 0.4, pointerEvents: "none" }}>
      {cur ? (
        <>
          <div style={{ width: px * 0.32, height: px * 0.32, marginTop: px * 0.42, background: VERMILION, opacity: 0.92 * k, flex: "none" }} />
          <div style={{
            fontSize: px, lineHeight: 1.32, fontWeight: 300, letterSpacing: px * 0.04, color: INK.text,
            opacity: 0.15 + 0.75 * k, filter: `blur(${(1 - k) * px * 0.08}px)`, textShadow: `0 0 ${(1 - k) * px * 0.25}px rgba(26,23,20,${0.5 * (1 - k)})`,
            display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
          }}>{text}</div>
        </>
      ) : null}
    </div>
  );
};
