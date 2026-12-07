// 字幕：直接写在纸上，不加框。底部居中，细体斜体 36（最多两行，平衡折行），可带第二语言行（24，墨 78%），纸色光晕。
// 字幕区常驻：一句显示到下一句开始，换句只换字；最后一句说完 0.6 秒后消失。
import React from "react";
import { AbsoluteFill } from "remotion";
import { useFrameInfo } from "./Canvas";
import { FONT, INK, LAYOUT, PAPER } from "./theme";
import { SAFE } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number; sub?: string };

const BREAK = /[，。、；：！？,.;:!?\s]/;
/** 平衡折成两行：在最靠近中点的标点或空格后断开；没有就在中点断 */
export function balanceLines(text: string, maxChars: number): string[] {
  const s = text.trim().replace(/[。，、；,;]+$/, "");
  const len = [...s].length;
  if (len <= maxChars) return [s];
  const chars = [...s], mid = len / 2;
  let best = -1, bd = 1e9;
  chars.forEach((ch, i) => { if (BREAK.test(ch) && i > 2 && i < len - 2) { const d = Math.abs(i + 1 - mid); if (d < bd) { bd = d; best = i + 1; } } });
  if (best < 0 || bd > len * 0.25) best = Math.ceil(mid);
  return [chars.slice(0, best).join("").trim(), chars.slice(best).join("").trim()];
}

/** 当前该显示哪一句（不含淡入淡出：常驻、只换字；最后一句 to + 0.6 秒后为 null） */
export function currentCaption(lines: CaptionLine[], t: number): CaptionLine | null {
  let cur: CaptionLine | null = null;
  for (const l of lines) if (t >= l.from - 0.15) cur = l;
  if (!cur) return null;
  const next = lines.find((l) => l.from > cur!.from);
  // 最后一句：说完 0.6 秒后消失（镜头末帧会在跨镜转场里定住，字幕不能留在上面）
  if (!next && t > cur.to + 0.6) return null;
  return cur;
}

/**
 * 水彩字幕。captions 用 captionsOf("NN") 的分句（{text, from, to}，秒）；要第二语言行时在每句加 sub。
 * 开了字幕时，画面最下方 12% 不要放别的字。
 */
export const WatercolorCaptions: React.FC<{ captions: CaptionLine[]; size?: number }> = ({ captions, size = LAYOUT.subSize }) => {
  const { t, u, Wd, Hd, portrait } = useFrameInfo();
  const cur = currentCaption(captions, t);
  if (!cur) return null;
  const sz = portrait ? size * 1.25 : size;
  const maxChars = Math.floor((portrait ? Wd * 0.84 : 1400) / sz);
  const lines = balanceLines(cur.text, maxChars);
  // Above a short-video app's bottom UI when a safe zone is set (base is in design units)
  const base = Math.min(portrait ? Hd * 0.86 : LAYOUT.subBase, SAFE.bottom ? Hd - SAFE.bottom / u - 24 : Infinity);
  const y0 = lines.length > 1 ? base - sz * 1.06 : base;
  const halo = `0 0 ${18 * u}px ${PAPER}, 0 0 ${18 * u}px ${PAPER}, 0 0 ${8 * u}px ${PAPER}`;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {lines.map((ln, i) => (
        <div key={i} style={{ position: "absolute", left: 0, width: "100%", top: (y0 + i * sz * 1.06) * u, transform: "translateY(-100%)", textAlign: "center", fontFamily: FONT.family, fontStyle: "italic", fontWeight: 400, fontSize: sz * u, lineHeight: 1, color: INK, textShadow: halo }}>{ln}</div>
      ))}
      {cur.sub ? <div style={{ position: "absolute", left: 0, width: "100%", top: (base + 42 * (sz / 36)) * u, transform: "translateY(-100%)", textAlign: "center", fontFamily: FONT.family, fontWeight: 300, fontSize: LAYOUT.sub2Size * (sz / 36) * u, lineHeight: 1, color: INK, opacity: 0.78, textShadow: halo }}>{cur.sub}</div> : null}
    </AbsoluteFill>
  );
};
