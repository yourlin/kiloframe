// 叙事内的标题：标题只作为界面的一部分出现（空状态大标题、窗口标题、通知），以及片尾"卡拉 OK 跳字"。
import React from "react";
import { EASE, seg } from "./motion";
import { usePalette } from "./Stage";
import { Box, FONT } from "./theme";

/**
 * 空状态大标题（衬线 96、字重 340，居中）：逐字上浮 40 → 0（每字错开 0.06 进度，eo 缓动），副标题陶土色淡入。
 * p 0→1 约 0.5 秒。y 是标题行顶边（世界坐标）。角色落在字上：titleBox() 给出字行的盒子。
 */
export const EmptyTitle: React.FC<{ text: string; sub?: string; p: number; subOp?: number; cx: number; y: number; size?: number }> = ({ text, sub, p, subOp = 0, cx, y, size = 96 }) => {
  const P = usePalette();
  if (p <= 0) return null;
  return (
    <div style={{ position: "absolute", left: cx - 1000, width: 2000, top: y, textAlign: "center" }}>
      <div style={{ fontFamily: FONT.serif, fontSize: size, fontWeight: 340, letterSpacing: "-.02em", color: P.ink, lineHeight: 1.2 }}>
        {Array.from(text).map((ch, i) => { const k = Math.max(0, Math.min(1, p * 1.6 - i * 0.06)); return <span key={i} style={{ display: "inline-block", opacity: k, transform: `translateY(${(1 - EASE.out(k)) * 40}px)`, whiteSpace: "pre" }}>{ch}</span>; })}
      </div>
      {sub ? <div style={{ fontSize: size * 0.27, fontWeight: 500, color: P.clay2, marginTop: 4, opacity: subOp }}>{sub}</div> : null}
    </div>
  );
};
/** 标题字行的盒子（按字数估宽：中文字 = size，拉丁字 ≈ 0.5 size） */
export const titleBox = (text: string, cx: number, y: number, size = 96): Box => {
  const w = Array.from(text).reduce((a, ch) => a + (/[\u0000-ÿ]/.test(ch) ? size * 0.5 : size), 0);
  return { x: cx - w / 2, y: y + size * 0.14, w, h: size };
};

/**
 * 卡拉 OK 跳字（片尾口号）：每个词在 times[i] 前 0.08 秒到后 0.12 秒回弹上浮 18 出现；最后一个词陶土色（可斜体）。
 * 角色按 times 在 wordBoxes() 给出的词上跳。
 */
export const KaraokeWords: React.FC<{ words: string[]; times: number[]; t: number; cx: number; y: number; size?: number; gap?: number; italicLast?: boolean }> = ({ words, times, t, cx, y, size = 64, gap = 28, italicLast = true }) => {
  const P = usePalette();
  return (
    <div style={{ position: "absolute", left: cx - 1200, width: 2400, top: y, textAlign: "center", fontFamily: FONT.serif, fontSize: size, fontWeight: 400, letterSpacing: "-.01em", whiteSpace: "nowrap", lineHeight: 1.2 }}>
      {words.map((w, i) => { const p = seg(t, times[i] - 0.08, times[i] + 0.12); const last = i === words.length - 1;
        return <span key={i} style={{ display: "inline-block", margin: `0 ${gap / 2}px`, opacity: p, transform: `translateY(${(1 - EASE.back(p)) * 18}px)`, color: last ? P.clay2 : P.ink, fontStyle: last && italicLast ? "italic" : undefined }}>{w}</span>; })}
    </div>
  );
};
/** 跳字每个词的盒子（估宽，同 titleBox） */
export const wordBoxes = (words: string[], cx: number, y: number, size = 64, gap = 28): Box[] => {
  const ws = words.map((w) => Array.from(w).reduce((a, ch) => a + (/[\u0000-ÿ]/.test(ch) ? size * 0.5 : size), 0));
  const total = ws.reduce((a, b) => a + b, 0) + gap * words.length;
  let x = cx - total / 2 + gap / 2;
  return ws.map((w) => { const b = { x, y: y + size * 0.12, w, h: size }; x += w + gap; return b; });
};
