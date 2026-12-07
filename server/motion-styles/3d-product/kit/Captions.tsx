// 字幕：底部居中的深色（白棚：白色）半透明圆角框，左边一个强调色说话点；框常驻只换字。
// 分句用 @remotion/captions 的 createTikTokStyleCaptions：一句超过 maxChars 时在逗号处分页。
// 最后一句 to 之后 0.4 秒开始退场、0.3 秒退完（≤ 0.7 秒），赶在跨镜转场定住末帧之前。
import React from "react";
import { createTikTokStyleCaptions, type Caption } from "@remotion/captions";
import { measureText } from "@remotion/layout-utils";
import { FONT, TYPE, rgba, useAccent, usePal, useShot, useStage } from "./theme";
import { eo, seg, useShotTime } from "./motion";
import { SAFE, safeCenterX } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };
export type CaptionPage = { text: string; from: number; to: number };

const SOFT = /[，；：、,;:]$/;
const STRIP = /[，。；：、,.;:]+$/;
const cleanTxt = (s: string) => s.trim().replace(STRIP, "").replace(/[，、,]/g, " ");

/** captionsOf("NN") 的整句 → 显示页：短句原样，长句（> maxChars）在逗号处分页、时间按字数均分 */
export function buildPages(lines: CaptionLine[], maxChars = 22): CaptionPage[] {
  const out: CaptionPage[] = [];
  for (const l of lines) {
    const chars = [...l.text.trim()];
    if (!chars.length) continue;
    if (chars.length <= maxChars) { out.push({ text: cleanTxt(l.text), from: l.from, to: l.to }); continue; }
    const step = ((l.to - l.from) * 1000) / chars.length;
    const toks: Caption[] = chars.map((ch, i) => ({ text: ch, startMs: Math.round(l.from * 1000 + i * step), endMs: Math.round(l.from * 1000 + (i + 1) * step), timestampMs: Math.round(l.from * 1000 + i * step), confidence: null }));
    // 在逗号处断：从上一次断点数起超过 maxChars 的下一个逗号；没有逗号就硬断
    let run = 0;
    toks.forEach((c, i) => {
      run++;
      const soft = SOFT.test(c.text), next = toks.slice(i + 1).findIndex((x) => SOFT.test(x.text));
      const nextRun = next < 0 ? toks.length - 1 - i : next + 1;
      if (i < toks.length - 1 && ((soft && run + nextRun > maxChars) || run >= maxChars)) { toks[i] = { ...c, text: soft ? " " : c.text, pageBreakAfter: true } as Caption; run = 0; }
    });
    const { pages } = createTikTokStyleCaptions({ captions: toks, combineTokensWithinMilliseconds: 1e9 });
    pages.forEach((p) => out.push({ text: cleanTxt(p.text), from: p.startMs / 1000, to: (p.startMs + p.durationMs) / 1000 }));
  }
  for (let i = 0; i < out.length - 1; i++) out[i].to = Math.max(out[i].to, out[i + 1].from);
  return out.filter((p) => p.text.length);
}

export type ProductCaptionsProps = {
  /** 这一镜的分句（秒，相对镜头开头）：captionsOf("NN") */
  captions: CaptionLine[];
  maxChars?: number;
  /** 字号，默认 40 */
  size?: number;
};
/** 镜头字幕：框常驻、只换字；第一句升起 12px + 淡入 0.25 秒；最后一句说完 0.4 秒后 0.3 秒退场 */
export const ProductCaptions: React.FC<ProductCaptionsProps> = ({ captions, maxChars = 22, size = TYPE.caption }) => {
  const pal = usePal(); const acc = useAccent();
  const { variant } = useShot();
  const { W, H, u, portrait } = useStage();
  const T = useShotTime();
  const pages = React.useMemo(() => buildPages(captions, maxChars), [captions, maxChars]);
  if (!pages.length) return null;
  const first = pages[0].from, lastTo = pages[pages.length - 1].to + 0.4;
  if (T.t < first || T.t > lastTo + 0.3) return null;
  let idx = 0;
  for (let i = 0; i < pages.length; i++) if (T.t >= pages[i].from) idx = i;
  const fs = size * u;
  const maxW = Math.min(W * (portrait ? 0.9 : 0.86), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity);
  // 不截断：按最长一句量宽（量不到 CJK 字体时按字数估），装不下就缩字号，永远不出现省略号
  const est = (s: string) => Array.from(s).reduce((a, ch) => a + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1.0 : 0.56), 0) * fs;
  const need = Math.max(...pages.map((p) => Math.max(measureText({ text: p.text, fontFamily: FONT, fontSize: fs, fontWeight: "500" }).width, est(p.text))));
  const fsFit = need > maxW - fs * 2.6 ? fs * (maxW - fs * 2.6) / need : fs;
  const h = fs * 1.9, w = Math.min(maxW, need * (fsFit / fs) + fs * 2.6);
  // Above a short-video app's bottom UI when a safe zone is set
  const bottom = Math.max((portrait ? 220 : 72) * u, SAFE.bottom ? SAFE.bottom + 24 * u : 0);
  const a = eo(seg(T.t, first, first + 0.25)), out = eo(seg(T.t, lastTo, lastTo + 0.3));
  const op = a * (1 - out);
  return (
    <div style={{ position: "absolute", left: safeCenterX(W) - w / 2, top: H - bottom - h + (1 - a) * 12 * u + out * 8 * u, width: w, height: h, opacity: op, borderRadius: 14 * u, boxSizing: "border-box",
      background: pal.panel, border: `1px solid ${pal.line}`, boxShadow: variant === "dark" ? "0 10px 40px rgba(0,0,0,0.45)" : "0 10px 30px rgba(20,24,40,0.12)", backdropFilter: "blur(8px)" }}>
      <div style={{ position: "absolute", left: fs * 0.9, top: h / 2 - fs * 0.15, width: fs * 0.3, height: fs * 0.3, borderRadius: "50%", background: acc, boxShadow: `0 0 ${10 * u}px ${rgba(acc, 0.8)}` }} />
      <div style={{ position: "absolute", left: fs * 1.6, right: fs * 1.0, top: 0, height: h, lineHeight: `${h}px`, fontSize: fsFit, fontWeight: 500, color: pal.text, whiteSpace: "nowrap", overflow: "visible", fontFamily: FONT, textAlign: "center" }}>
        {pages[idx].text}
      </div>
    </div>
  );
};
