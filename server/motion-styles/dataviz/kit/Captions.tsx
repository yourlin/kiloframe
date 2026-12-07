// 字幕 = 图注：思源黑体墨色，和图表左对齐，最多两行；上方一条细线和一个小 kicker（已画到的范围），
// 下面垫一条纸色渐变底带。底带、细线和 kicker 在字幕期间常驻，换句只换字；字按时间戳逐个出现（0.125 秒）。
// 第一句之前和最后一句说完 0.6 秒之后整条不画。
import React, { useMemo } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { Caption, createTikTokStyleCaptions, TikTokPage } from "@remotion/captions";
import { measureText } from "@remotion/layout-utils";
import { clamp } from "./math";
import { useView } from "./camera";
import { FONT, P } from "./theme";
import { SAFE } from "../../slate/captions";

const SENTENCE_END = /[。！？；!?;…]$/;

/** 逐字/逐词的 Caption[] → 按句分页 */
export const captionPages = (captions: Caption[]): TikTokPage[] => {
  const marked = captions.map((c) => ({ ...c, pageBreakAfter: c.pageBreakAfter ?? SENTENCE_END.test(c.text.trim()) }));
  return createTikTokStyleCaptions({ captions: marked, combineTokensWithinMilliseconds: 10 * 60 * 1000 }).pages;
};

/** 只有整句时间时：[{ text, from, to }]（秒，相对镜头开头）→ Caption[]，一句一页 */
export const sentenceCaptions = (lines: { text: string; from: number; to: number }[]): Caption[] =>
  lines.map((l) => ({ text: l.text, startMs: Math.round(l.from * 1000), endMs: Math.round(l.to * 1000), timestampMs: Math.round(((l.from + l.to) / 2) * 1000), confidence: null, pageBreakAfter: true }));

const clean = (s: string) => s.replace(/[。，、；,;]+$/, "");

/** 字幕区（屏幕像素）：横屏基线在 91% 高处、左边 9.4%；竖屏基线在 86% 高处、左边 7% */
export const captionBox = (W: number, H: number) => {
  const portrait = H > W, k = Math.min(W, H) / 1080;
  const x = portrait ? W * 0.07 : W * 0.094;
  // A short-video safe zone lifts the caption above the app's bottom UI and keeps it clear of the side buttons
  const lift = SAFE.bottom ? Math.max(0, (portrait ? H * 0.86 : H * 0.912) - (H - SAFE.bottom - 24 * k)) : 0;
  const xl = Math.max(x, SAFE.left), xr = Math.max(x, SAFE.right);
  return { x: xl, y: (portrait ? H * 0.86 : H * 0.912) - lift, maxW: portrait ? W - xl - xr : Math.min(1380 * k, W - xl - xr), size: 42 * k, k, bandTop: (portrait ? H * 0.74 : H * 0.787) - lift };
};

export type DatavizCaptionsProps = {
  /** Caption[]（毫秒，相对镜头开头） */
  captions: Caption[];
  /** 细线上方的小字（已画到的范围，如 "1926–1958"），可不填 */
  kicker?: string;
  /** 内部用：DatavizFrame 把底带画在铅笔下面、字画在铅笔上面 */
  part?: "band" | "text" | "all";
};

/** 放在 DatavizFrame 的 caption 里 */
export const DatavizCaptions: React.FC<DatavizCaptionsProps> = ({ captions, kicker, part = "all" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H } = useView();
  const pages = useMemo(() => captionPages(captions), [captions]);
  const tMs = (frame / fps) * 1000;
  const B = captionBox(W, H);
  let idx = -1;
  pages.forEach((p, i) => { if (tMs >= p.startMs - 50) idx = i; });
  let page: TikTokPage | null = null;
  if (idx >= 0) {
    const p = pages[idx], lastTo = p.tokens.length ? p.tokens[p.tokens.length - 1].toMs : p.startMs;
    // 最后一句说完 0.6 秒后整条字幕（底带、细线、字）消失：镜头末帧会在跨镜转场里被定住，字幕不能留在上面
    const holdTo = idx < pages.length - 1 ? Infinity : lastTo + 600;
    if (tMs < holdTo) page = p;
  }
  if (!page) return null;
  // 排版：按字测宽折行，最多两行，放不下就缩小字号（不小于 34）
  let size = B.size;
  const layout = (sz: number, maxW: number = B.maxW) => {
    const lines: { text: string; from: number; x: number }[][] = [[]];
    let lw = 0;
    if (!page) return { lines, n: 0 };
    page.tokens.forEach((tk, ti) => {
      const txt = ti === page!.tokens.length - 1 ? clean(tk.text) : tk.text;
      for (const ch of Array.from(txt)) {
        const w = measureText({ text: ch, fontFamily: FONT.title, fontSize: sz, fontWeight: "400" }).width;
        if (lw + w > maxW && lines[lines.length - 1].length && !/[，。、；：？！,.;:?!）」』]/.test(ch)) { lines.push([]); lw = 0; }
        lines[lines.length - 1].push({ text: ch, from: tk.fromMs, x: lw });
        lw += w;
      }
    });
    return { lines, n: lines.length };
  };
  let L = layout(size);
  while (L.n > 2 && size > 34 * B.k) { size -= 2 * B.k; L = layout(size); }
  if (L.n === 2) {
    // 两行时尽量等长，不留孤零零的短第二行
    const total = L.lines.reduce((a, ln) => a + (ln.length ? ln[ln.length - 1].x + size : 0), 0);
    const L2 = layout(size, Math.min(B.maxW, total / 2 + size * 1.5));
    if (L2.n === 2) L = L2;
  }
  const lh = size * 1.22, top = B.y - (Math.min(L.n, 2) - 1) * lh, ruleY = B.y - lh - size * 1.05;
  if (part === "band")
    return (
      <g>
        <defs>
          <linearGradient id="dv-capband" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={P.paper} stopOpacity={0} /><stop offset="1" stopColor={P.paper} stopOpacity={0.94} /></linearGradient>
        </defs>
        <rect x={0} y={B.bandTop} width={W} height={75 * B.k} fill="url(#dv-capband)" />
        <rect x={0} y={B.bandTop + 75 * B.k - 0.5} width={W} height={H - B.bandTop} fill={P.paper} opacity={0.94} />
      </g>
    );
  return (
    <g>
      {part === "all" ? <defs>
        <linearGradient id="dv-capband" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={P.paper} stopOpacity={0} /><stop offset="1" stopColor={P.paper} stopOpacity={0.94} /></linearGradient>
      </defs> : null}
      {part === "all" ? <rect x={0} y={B.bandTop} width={W} height={75 * B.k} fill="url(#dv-capband)" /> : null}
      {part === "all" ? <rect x={0} y={B.bandTop + 75 * B.k - 0.5} width={W} height={H - B.bandTop} fill={P.paper} opacity={0.94} /> : null}
      <line x1={B.x} y1={ruleY} x2={B.x + B.maxW} y2={ruleY} stroke={P.ink} strokeWidth={B.k} opacity={0.9} />
      {kicker ? <text x={B.x} y={ruleY - 10 * B.k} fontFamily={FONT.mono} fontSize={18 * B.k} fill={P.inkSoft} style={{ fontVariantNumeric: "tabular-nums" }}>{kicker}</text> : null}
      {L.lines.slice(0, 2).map((ln, li) => ln.map((c, ci) => {
        const kk = clamp((tMs - c.from) / 125);
        return kk > 0 ? <text key={`${li}-${ci}`} x={B.x + c.x} y={top + li * lh + (1 - kk) * 6 * B.k} fontFamily={FONT.title} fontSize={size} fill={P.ink} opacity={kk}>{c.text}</text> : null;
      }))}
    </g>
  );
};
