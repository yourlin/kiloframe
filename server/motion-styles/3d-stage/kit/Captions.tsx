// 字幕：底部居中的深色玻璃胶囊，左边一道强调色短杠。用 @remotion/captions 分页（句末必断、逗号处放不下才断）。
// 框在整段字幕期间常驻、宽度固定只换字；最后一句 to 之后 0.4 秒开始退、0.3 秒退完（≤ 0.7 秒），赶在跨镜转场前消失。
import React from "react";
import { createTikTokStyleCaptions, type Caption } from "@remotion/captions";
import { measureText } from "@remotion/layout-utils";
import { FONT, PAL, TYPE, rgba, useAccent, useStage } from "./theme";
import { clamp, ei, eo, seg, useShotTime } from "./motion";
import { SAFE, safeCenterX } from "../../slate/captions";

/** captionsOf("NN") 的一句：秒，相对镜头开头 */
export type CaptionLine = { text: string; from: number; to: number };

const HARD = /[。？！?!…]$/;
const SOFT = /[，；：、,;:]$/;
const STRIP = /[，。；：、,.;:]/g;

/** 整句 → 逐字 Caption[]（句内均分时间；句末没标点的补句号，保证分页时断在句末） */
function toCaptions(lines: CaptionLine[]): Caption[] {
  const out: Caption[] = [];
  for (const l of lines) {
    const chars = [...l.text.trim()];
    if (!chars.length) continue;
    if (!HARD.test(chars[chars.length - 1]) && !SOFT.test(chars[chars.length - 1])) chars.push("。");
    const step = (l.to - l.from) / chars.length;
    chars.forEach((ch, i) => {
      const s = l.from + i * step;
      out.push({ text: ch, startMs: Math.round(s * 1000), endMs: Math.round((s + step) * 1000), timestampMs: Math.round(s * 1000), confidence: null });
    });
  }
  return out;
}
export type CaptionPage = { text: string; startMs: number; endMs: number };
/** 分页：句末（。？！）必断；逗号处只在一页放不下 maxChars 时断。每页显示到下一页开始 */
export function buildCaptionPages(lines: CaptionLine[], maxChars = 22): CaptionPage[] {
  const caps = toCaptions(lines);
  if (!caps.length) return [];
  const marked: Caption[] = caps.map((c) => ({ ...c }));
  let run = 0;
  for (let i = 0; i < caps.length; i++) {
    const ch = caps[i].text;
    const punct = HARD.test(ch) || SOFT.test(ch);
    if (!punct) run++;
    const last = i === caps.length - 1;
    // 下一个小句的长度
    let next = 0;
    if (SOFT.test(ch)) for (let j = i + 1; j < caps.length; j++) { if (HARD.test(caps[j].text) || SOFT.test(caps[j].text)) break; next++; }
    if (!last && (HARD.test(ch) || (SOFT.test(ch) && run + next > maxChars) || (!punct && run >= maxChars))) {
      marked[i] = { ...marked[i], pageBreakAfter: true } as Caption;
      run = 0;
    }
  }
  const { pages } = createTikTokStyleCaptions({ captions: marked, combineTokensWithinMilliseconds: 1e9 });
  const out = pages.map((p) => ({ text: p.text.replace(STRIP, " ").replace(/\s+/g, " ").trim(), startMs: p.startMs, endMs: p.startMs + p.durationMs })).filter((p) => p.text.length);
  for (let i = 0; i < out.length - 1; i++) out[i].endMs = Math.max(out[i].endMs, out[i + 1].startMs);
  return out;
}

export type StageCaptionsProps = {
  /** 这一镜的分句，做片时传 captionsOf("NN") */
  captions: CaptionLine[];
  /** 最后一句 to 之后再停多少秒再开始退（默认 0.4；退场 0.3 秒） */
  tail?: number;
  maxChars?: number;
  /** 字号，默认 40u */
  size?: number;
};
/**
 * 镜头字幕：放在 StageShot 里所有层之上。深色玻璃胶囊常驻只换字，最后一句说完 ≤0.7 秒内消失。
 * 字幕出现时面板内容别压到底部 160u 以内。
 */
export const StageCaptions: React.FC<StageCaptionsProps> = ({ captions, tail = 0.4, maxChars = 22, size }) => {
  const T = useShotTime();
  const { W, H, u, portrait } = useStage();
  const acc = useAccent();
  const pages = React.useMemo(() => buildCaptionPages(captions, maxChars), [captions, maxChars]);
  if (!pages.length) return null;
  const ms = T.t * 1000;
  const first = pages[0].startMs, end = pages[pages.length - 1].endMs + tail * 1000;
  if (ms < first - 100 || ms > end + 300) return null;
  let idx = 0;
  for (let i = 0; i < pages.length; i++) if (ms >= pages[i].startMs) idx = i;
  const page = pages[idx];
  const fs = size ?? TYPE.caption * u;
  const pillMax = Math.min(W * (portrait ? 0.9 : 0.86), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity);
  // 不截断：按最长一句量宽（量不到 CJK 字体时按字数估），装不下就缩字号，永远不出现省略号
  const est = (s: string) => Array.from(s).reduce((a, ch) => a + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1.0 : 0.56), 0) * fs;
  const need = Math.max(...pages.map((p) => Math.max(measureText({ text: p.text, fontFamily: FONT.ui, fontSize: fs, fontWeight: "500" }).width, est(p.text))));
  const fsFit = need > pillMax - fs * 2.6 ? fs * (pillMax - fs * 2.6) / need : fs;
  const h = fs * 1.9, w = Math.min(pillMax, need * (fsFit / fs) + fs * 2.6);
  // Above a short-video app's bottom UI when a safe zone is set
  const bottom = Math.max((portrait ? 220 : 72) * u, SAFE.bottom ? SAFE.bottom + 24 * u : 0);
  const inA = eo(seg(T.t, first / 1000, first / 1000 + 0.25));
  const out = ei(seg(ms, end, end + 300));
  const a = inA * (1 - out);
  const wipe = eo(seg(ms, page.startMs, page.startMs + 300));
  const prev = idx > 0 ? pages[idx - 1] : null;
  const prevA = prev ? 1 - clamp(seg(ms, page.startMs, page.startMs + 200)) : 0;
  const textStyle: React.CSSProperties = { position: "absolute", left: fs * 1.5, right: fs * 1.0, top: 0, height: h, lineHeight: `${h}px`, fontFamily: FONT.ui, fontSize: fsFit, fontWeight: 500, color: PAL.text, whiteSpace: "nowrap", overflow: "visible", textAlign: "center" };
  return (
    <div style={{ position: "absolute", left: safeCenterX(W) - w / 2, top: H - bottom - h + (1 - inA) * 12 * u + out * 8 * u, width: w, height: h, opacity: a, borderRadius: fs * 0.45, boxSizing: "border-box",
      background: "rgba(10,12,18,0.74)", border: "1px solid rgba(255,255,255,0.09)", boxShadow: "0 10px 40px rgba(0,0,0,0.5)" }}>
      <div style={{ position: "absolute", left: fs * 0.8, top: h / 2 - fs * 0.45, width: fs * 0.12, height: fs * 0.9, borderRadius: fs * 0.06, background: acc, boxShadow: `0 0 10px ${rgba(acc, 0.8)}` }} />
      <div style={textStyle}><span style={{ display: "inline-block", clipPath: `inset(-12px ${(1 - wipe) * 100}% -12px -4px)` }}>{page.text}</span></div>
      {prev && prevA > 0 ? <div style={{ ...textStyle, opacity: prevA * 0.85 }}><span style={{ display: "inline-block", clipPath: `inset(-12px -4px -12px ${wipe * 100}%)` }}>{prev.text}</span></div> : null}
    </div>
  );
};
