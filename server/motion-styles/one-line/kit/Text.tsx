// 字：像线一样"写"出来。字幕底部居中、无底框，从左到右写出，背后一圈纸色光晕让经过的墨线不压字；
// 片名写在空白纸上，1.6 秒写出，副标稍后淡入。字体只用思源黑体（Noto Sans CJK SC）。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { measureText } from "@remotion/layout-utils";
import { clamp, ss } from "./noise";
import { FONT } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

const HALO = (px: number) =>
  [0.35, 0.7, 1].map((m) => `0 0 ${(px * m).toFixed(1)}px rgba(244,239,228,0.95)`).join(", ");
const ink = (a: number) => `rgba(29,26,23,${a})`;

/** 字幕的一句：from/to = 这句话的起止（秒，相对所在 Sequence） */
export type LineCaption = { text: string; from: number; to: number };

/** 只有整句时间时直接用；有 captionsOf("01") 的 {text, from, to} 也可直接传 */
export const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

/** 写出时长：0.2 秒 + 每字 17 毫秒，最多 0.85 秒 */
export const writeDur = (text: string) => Math.min(0.85, 0.2 + text.length * 0.017);

export const OneLineCaptions: React.FC<{ captions: LineCaption[] }> = ({ captions }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  let idx = -1;
  captions.forEach((c, i) => { if (t >= c.from - 0.01) idx = i; });
  const unit = Math.min(W, H) / 1080;
  const portrait = H > W;
  // Above a short-video app's bottom UI when a safe zone is set
  const bottom = Math.max(H * (portrait ? 0.12 : 0.093), SAFE.bottom ? SAFE.bottom + 24 * unit : 0);
  let node: React.ReactNode = null;
  if (idx >= 0) {
    const c = captions[idx], next = captions[idx + 1];
    // 停留 ≥ max(1.8 秒, 说话时长 + 0.6 秒)；下一句一来就换字
    const end = next ? Math.min(next.from, Math.max(c.from + 1.8, c.to + 0.6)) : Math.max(c.from + 1.8, c.to + 0.6);
    const fadeOut = next && next.from <= end + 0.01 ? 1 : 1 - clamp((t - end) / 0.45);
    const text = clean(c.text);
    if (fadeOut > 0 && text) {
      // Text (plus its 24u side padding) kept inside the safe zone when one is set
      const maxW = Math.min(W * 0.84, SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * unit - 48 * unit : Infinity);
      let size = 46 * unit;
      const w = measureText({ text, fontFamily: FONT.family, fontSize: size, fontWeight: "300", letterSpacing: "0.06em" }).width;
      if (w > maxW) size = Math.max(34 * unit, (size * maxW) / w);
      const write = ss((t - c.from) / writeDur(text));
      node = (
        <div style={{ position: "absolute", left: safeCenterX(W) - W / 2, width: W, bottom, display: "flex", justifyContent: "center", opacity: fadeOut }}>
          <span
            style={{
              fontFamily: FONT.family, fontWeight: 300, fontSize: size, letterSpacing: "0.06em", lineHeight: 1.35,
              color: ink(0.84), textShadow: HALO(14 * unit), padding: `0 ${24 * unit}px`, maxWidth: maxW, textAlign: "center",
              clipPath: `inset(-40% ${((1 - write) * 100).toFixed(2)}% -40% 0)`,
            }}
          >
            {text}
          </span>
        </div>
      );
    }
  }
  return <AbsoluteFill style={{ pointerEvents: "none" }}>{node}</AbsoluteFill>;
};

export type OneLineTitleProps = {
  text: string;
  sub?: string;
  /** 开始写的时刻、开始淡出的时刻（秒，相对所在 Sequence） */
  from: number;
  to: number;
  /** 位置：x、y 是画面宽高的比例（0～1），align 是 x 对齐哪一边 */
  x?: number; y?: number; align?: "left" | "right" | "center";
  /** 字号（1080 短边下的像素），默认 84 */
  size?: number;
};

/** 片名：写在空白纸上（离开当前的小画），1.6 秒从左往右写出；副标 1.2 秒后 0.6 秒淡入；to 之后 0.7 秒淡出 */
export const OneLineTitle: React.FC<OneLineTitleProps> = ({ text, sub, from, to, x = 0.95, y = 0.15, align = "right", size = 84 }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  if (t < from || t > to + 0.7) return null;
  const unit = Math.min(W, H) / 1080;
  const write = clamp((t - from) / 1.6), fade = 1 - clamp((t - to) / 0.7);
  const subA = clamp((t - from - 1.2) / 0.6);
  const tx = align === "left" ? "0" : align === "right" ? "-100%" : "-50%";
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: W * x, top: H * y, transform: `translate(${tx}, -50%)`, opacity: fade, textAlign: align === "center" ? "center" : align }}>
        <div style={{ fontFamily: FONT.family, fontWeight: 300, fontSize: size * unit, letterSpacing: "0.08em", color: ink(0.6), textShadow: HALO(16 * unit), whiteSpace: "nowrap", padding: `0 ${30 * unit}px`, clipPath: `inset(-30% ${((1 - write) * 100).toFixed(2)}% -30% 0)` }}>
          {text}
        </div>
        {sub ? (
          <div style={{ fontFamily: FONT.family, fontWeight: 400, fontSize: 28 * unit, letterSpacing: "0.3em", color: ink(0.62), textShadow: HALO(10 * unit), opacity: subA, marginTop: 10 * unit, padding: `0 ${30 * unit}px`, whiteSpace: "nowrap" }}>
            {sub}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
