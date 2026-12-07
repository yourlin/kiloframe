// 字幕：底部常驻的 telop 字幕条（墨底 + 粉色硬影 + 白色黑体字）。框常驻、只换字，不做逐句进出场。
import React from "react";
import { useStage } from "./stage";
import { useT } from "./beat";
import { GText, fitSize } from "./text";
import { FONT, K } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };

const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

/**
 * 字幕条。lines 是这一镜的分句（秒，相对镜头开头；做片时直接传 captionsOf("NN")）。
 * 最后一句停留到 max(起点 + 1.8 秒, 终点 + 0.6 秒)。shadow 是硬影颜色（默认粉，可换成布景的对比色）
 */
export const GameCaptions: React.FC<{ lines: CaptionLine[]; shadow?: string }> = ({ lines, shadow = K.pink }) => {
  const t = useT();
  const s = useStage();
  let idx = -1;
  lines.forEach((l, i) => {
    if (t >= l.from) idx = i;
  });
  let text = "";
  if (idx >= 0) {
    const l = lines[idx];
    const hold = idx < lines.length - 1 ? Infinity : Math.max(l.from + 1.8, l.to + 0.6);
    if (t < hold) text = clean(l.text);
  }
  const u = Math.min(s.W, s.H) / 1080;
  const maxW = Math.min(s.W * (s.portrait ? 0.84 : 0.66), SAFE.left + SAFE.right ? s.W - SAFE.left - SAFE.right - 24 * u - 68 : Infinity);
  const size = Math.max(30, fitSize(text || "字", Math.round(s.H * (s.portrait ? 0.026 : 0.043)), maxW));
  const h = size * 1.7;
  const w = maxW + 68;
  const bottom = Math.max(s.safe.y + (s.portrait ? s.H * 0.02 : 0), SAFE.bottom ? SAFE.bottom + 24 * u : 0);
  const cy = s.H - bottom - h / 2;
  return (
    <svg width={s.W} height={s.H} style={{ position: "absolute", inset: 0 }}>
      <g transform={`translate(${safeCenterX(s.W)} ${cy}) rotate(-0.6)`}>
        <rect x={-w / 2 + 8} y={-h / 2 + 8} width={w} height={h} rx={14} fill={shadow} />
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={14} fill={K.ol} />
        {text ? <GText text={text} y={size * 0.36} size={size} fill={K.white} stroke="none" family={FONT.sans} /> : null}
      </g>
    </svg>
  );
};
