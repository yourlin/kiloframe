// 字幕：版面的一部分，不是底部的字幕条。像博物馆展签：左下第 0 栏一条 1px 细线常驻，
// 线下一行字，换句只换字——新句逐字（逐词）从基线下方升起，旧句向上离开。
import React from "react";
import { E8, MIN_MOVE, snap, useT } from "./motion";
import { tokenize } from "./Type";
import { FONT, TYPE, useSwiss, useTheme } from "./theme";
import { SAFE } from "../../slate/captions";

export type SwissCaption = { text: string; from: number; to: number };
export type SwissCaptionsProps = {
  /** 分句（秒，相对镜头开头）：captionsOf("01") 的结果可以直接给 */
  captions: SwissCaption[];
  /** 起始栏（默认 0）和跨几栏（默认横屏 8、竖屏 6） */
  col?: number;
  cols?: number;
  /** 字号（像素），默认 40u */
  size?: number;
};

const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

export const SwissCaptions: React.FC<SwissCaptionsProps> = ({ captions, col = 0, cols, size }) => {
  const t = useT();
  const g = useSwiss();
  const th = useTheme();
  const S = size ?? TYPE.caption * g.u;
  // 齐左落在栏线上；设了安全区时左缘不进左边距、宽度不进右边距、整块抬到 SAFE.bottom + 24u 以上
  const X = Math.max(g.x(col), SAFE.left ? SAFE.left + 12 * g.u : 0);
  const span = Math.min(g.span(col, cols ?? (g.portrait ? 6 : 8)), SAFE.left + SAFE.right ? g.W - SAFE.right - 12 * g.u - X : Infinity);
  const ruleY = g.H - Math.max(54 * g.u, SAFE.bottom ? SAFE.bottom + 24 * g.u : 0) - S * 1.6;
  let idx = -1;
  captions.forEach((c, i) => {
    if (t >= c.from - 0.05) idx = i;
  });
  const cur = idx >= 0 ? captions[idx] : null;
  const next = idx + 1 < captions.length ? captions[idx + 1] : null;
  // 一句一直留到下一句开始（至少 1.8 秒），没有下一句就留到结束
  const leave = next ? next.from - 0.05 : Infinity;
  const toks = cur ? tokenize(clean(cur.text)) : [];
  const per = cur ? Math.min(E8, Math.max(0.03, (cur.to - cur.from) * 0.5 / Math.max(1, toks.length))) : MIN_MOVE;
  const t0 = cur ? cur.from - 0.05 : 0; // 新句从显示的那一帧起升（不能比它早起步，否则出现时已经升了一截）
  return (
    <>
      <div style={{ position: "absolute", left: X, top: ruleY, width: span, height: 1, background: th.ink }} />
      {cur ? (
        <div style={{ position: "absolute", left: X, top: ruleY + 18 * g.u, width: span, display: "flex", flexWrap: "wrap", fontFamily: FONT, fontSize: S, fontWeight: 500, color: th.ink, lineHeight: `${S * 1.3}px` }}>
          {toks.map((tk, i) => {
            const p = snap(t, t0 + i * per + MIN_MOVE, MIN_MOVE);
            const q = snap(t, leave, E8);
            return (
              <span key={i} style={{ display: "inline-block", overflow: "hidden", height: S * 1.3, marginRight: tk.space ? "0.28em" : 0 }}>
                <span style={{ display: "inline-block", transform: `translateY(${(1 - p) * S * 1.3 - q * S * 1.3}px)` }}>{tk.s}</span>
              </span>
            );
          })}
        </div>
      ) : null}
    </>
  );
};
