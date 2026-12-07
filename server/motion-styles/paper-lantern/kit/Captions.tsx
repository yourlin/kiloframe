// 字幕：灯盒下方一行安静的暖白字（不加底框）。同一镜内位置固定，只换字，不做进出场动画。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT } from "./theme";
import { SAFE } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };

/** 显示用：去掉句末标点，句中的 ，。： 换成全角空格；超过 21 个字在最靠中间的逗号处断成两行 */
export const formatCaption = (s: string, max = 21) => {
  const t = s.trim().replace(/[。，、；：,.;:！!？?…]+$/, (m) => (/[！!？?]/.test(m) ? m.slice(-1) : ""));
  if ([...t].length <= max) return t.replace(/[，。：]/g, "　");
  const mid = t.length / 2;
  let best = -1;
  for (let i = 0; i < t.length; i++) if ("，。：；、".includes(t[i]) && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  if (best < 0) best = Math.round(mid) - 1;
  return `${t.slice(0, best + 1).replace(/[，。：；、]$/, "")}\n${t.slice(best + 1)}`.replace(/[，。：]/g, "　");
};

export type LanternCaptionsProps = {
  /** 字幕分句（秒，相对所在镜头；做片时用 captionsOf("NN")） */
  lines: CaptionLine[];
  /** 不出字幕的句子（画面里已经有纸字的句子，不要显示两遍）：传它们的 text */
  skip?: string[];
};

export const LanternCaptions: React.FC<LanternCaptionsProps> = ({ lines, skip = [] }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const px = Math.min(width, height) / 1080;
  const vis = lines.filter((l) => !skip.includes(l.text));
  let cur: CaptionLine | null = null;
  vis.forEach((l, i) => {
    const next = vis[i + 1];
    const hold = Math.max(l.from + 1.8, l.to + 0.3);
    const end = next ? Math.min(hold, next.from) : hold;
    if (t >= l.from - 0.15 && t < end) cur = l;
  });
  const text = cur ? formatCaption((cur as CaptionLine).text) : "";
  // Kept inside a short-video safe zone when one is set (line box W - left - right - 24u, centred in the safe area)
  const zone = SAFE.left + SAFE.right > 0;
  const bottom = Math.max((height > width ? 220 : 74) * px, SAFE.bottom ? SAFE.bottom + 24 * px : 0);
  return (
    <AbsoluteFill style={{ zIndex: 9000, pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute", left: zone ? SAFE.left + 12 * px : 0, right: zone ? SAFE.right + 12 * px : 0, bottom,
          textAlign: "center", whiteSpace: "pre-line", lineHeight: 1.45,
          fontFamily: FONT.body, fontWeight: 500, fontSize: 40 * px, letterSpacing: "0.06em",
          color: "#fbf3e4", textShadow: `0 ${2 * px}px ${10 * px}px rgba(0,0,0,.85), 0 0 ${3 * px}px rgba(0,0,0,.6)`,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
