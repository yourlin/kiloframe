// 字幕 = 地图标签：米色圆角卡 + 2px 墨线边 + 小等距方块图例，底部居中、离底边 64px。
// 用 @remotion/captions 的 createTikTokStyleCaptions 分句（在标点处 pageBreakAfter）；
// 字幕框在整段字幕期间常驻、宽度固定，只换字：第一次出现时先画边框，之后每句文字从左到右擦出。
import React from "react";
import { createTikTokStyleCaptions, type Caption, type TikTokPage } from "@remotion/captions";
import { z } from "zod";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { cnFont, textWidth } from "./fonts";
import { EASE, clamp, prog } from "./motion";
import { C30, CN, ColorInput, H, INK, PAL, TYPE, W, toTri } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

export type { Caption };

/** 逐字时间（配音对齐结果常见格式）：t = 秒，v = 一个字或一个标点 */
export const charTimingSchema = z.array(z.object({ t: z.number(), v: z.string() }));
export type CharTiming = z.infer<typeof charTimingSchema>[number];
/** 只有整句时间时：每句 text + start/end 秒 */
export const lineTimingSchema = z.array(z.object({ text: z.string(), start: z.number(), end: z.number() }));
export type LineTiming = z.infer<typeof lineTimingSchema>[number];

const BREAK = /[，。？！；：、,.?!;:…]$/;
/** 句末：一定断句 */
const HARD = /[。？！?!…]$/;
/** 句中：只在一页放不下时断句 */
const SOFT = /[，；：、,;:]$/;
/** 显示时去掉的标点（保留问号叹号） */
const STRIP = /[，。；：、,.;:]/g;
const STRIP_ALL = /[，。？！；：、,.?!;:…\s]/g;

/** 逐字时间 → Caption[]（时间加上 offset 秒，变成整片时间轴） */
export function captionsFromChars(chars: CharTiming[], offset = 0, endSec?: number): Caption[] {
  const out: Caption[] = [];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const next = chars[i + 1]?.t ?? endSec ?? c.t + 0.25;
    out.push({ text: c.v, startMs: Math.round((c.t + offset) * 1000), endMs: Math.round((next + offset) * 1000), timestampMs: Math.round((c.t + offset) * 1000), confidence: null });
  }
  return out;
}
/** 整句时间 → Caption[]：句内按字均分时间（句末自动断句） */
export function captionsFromLines(lines: LineTiming[], offset = 0): Caption[] {
  const out: Caption[] = [];
  for (const l of lines) {
    const chars = [...l.text];
    const step = (l.end - l.start) / Math.max(1, chars.length);
    chars.forEach((ch, i) => {
      const s = l.start + offset + i * step;
      out.push({ text: ch, startMs: Math.round(s * 1000), endMs: Math.round((s + step) * 1000), timestampMs: Math.round(s * 1000), confidence: null });
    });
    if (out.length && !BREAK.test(out[out.length - 1].text)) out[out.length - 1] = { ...out[out.length - 1], text: out[out.length - 1].text + "。" };
  }
  return out;
}

export type CaptionPage = { text: string; startMs: number; endMs: number };
/**
 * 分句：句末（。？！）一定 pageBreakAfter；逗号处只在一页放不下（> maxChars）时断；
 * ≤ 2 字的短句并到下一句；单个小句超过 maxChars 时在 maxChars 处硬断。交给 createTikTokStyleCaptions 分页。
 * 显示时去掉逗号句号，保留问号叹号。每句一直显示到下一句开始（句与句不重叠）。
 */
export function buildCaptionPages(captions: Caption[], maxChars = 22): CaptionPage[] {
  // 先按标点切成小句，记下每个小句的字数，用来决定逗号处要不要断
  const clauses: number[][] = [];
  let cur: number[] = [];
  captions.forEach((c, i) => {
    cur.push(i);
    if (SOFT.test(c.text) || HARD.test(c.text) || i === captions.length - 1) { clauses.push(cur); cur = []; }
  });
  const len = (ids: number[]) => ids.reduce((a, i) => a + [...captions[i].text.replace(STRIP_ALL, "")].length, 0);
  const marked: Caption[] = captions.map((c) => ({ ...c }));
  let count = 0;
  clauses.forEach((ids, k) => {
    const n = len(ids);
    // 一个小句本身超长：在 maxChars 处硬断
    let run = count;
    for (const i of ids) {
      run += [...captions[i].text.replace(STRIP_ALL, "")].length;
      if (run >= maxChars && i !== ids[ids.length - 1]) { marked[i] = { ...marked[i], pageBreakAfter: true } as Caption; run = 0; }
    }
    count = run;
    const last = ids[ids.length - 1];
    const next = clauses[k + 1] ? len(clauses[k + 1]) : 0;
    const hard = HARD.test(captions[last].text);
    // 句末（。？！）必断；逗号处只在“加上下一小句会超长”时断；≤2 字的短句不单独成页
    const brk = k < clauses.length - 1 && count > 2 && (hard || count + next > maxChars);
    if (brk) { marked[last] = { ...marked[last], pageBreakAfter: true } as Caption; count = 0; }
    else if (SOFT.test(captions[last].text) || hard) marked[last] = { ...marked[last], text: marked[last].text.replace(STRIP, " ") };
  });
  const { pages } = createTikTokStyleCaptions({ captions: marked, combineTokensWithinMilliseconds: 1e9 });
  const clean = (p: TikTokPage) => p.text.replace(STRIP, " ").replace(/\s+/g, " ").trim();
  const out = pages.map((p) => ({ text: clean(p), startMs: p.startMs, endMs: p.startMs + p.durationMs })).filter((p) => p.text.length);
  for (let i = 0; i < out.length - 1; i++) out[i].endMs = Math.max(out[i].endMs, out[i + 1].startMs);
  return out;
}

export const isoCaptionsSchema = z.object({
  /** Caption[]（整片时间轴，毫秒） */
  captions: z.array(z.object({ text: z.string(), startMs: z.number(), endMs: z.number(), timestampMs: z.number().nullable(), confidence: z.number().nullable() })),
  /** 最后一句之后再留多少秒（默认 0.4，加 0.3 秒退场 = 0.7 秒内消失，赶在跨镜转场前）；给 hold = "end" 则一直留到结尾（单镜 composition 预览才用） */
  tail: z.number().optional(),
  hold: z.literal("end").optional(),
  maxChars: z.number().optional(),
});
export type IsoCaptionsProps = {
  captions: Caption[];
  tail?: number;
  hold?: "end";
  maxChars?: number;
  /** 图例小方块颜色，默认 subject 红 */
  chip?: ColorInput;
  /** 字号，默认 42 */
  size?: number;
};
/** 字幕轨：放在 <IsoFrame> 里、所有镜头之上。最后一句结束后 0.7 秒内消失（镜头末帧在跨镜转场里会被定住，字幕框不能留在上面） */
export const IsoCaptions: React.FC<IsoCaptionsProps> = ({ captions, tail = 0.4, hold, maxChars = 22, chip = PAL.red, size = TYPE.caption }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const ms = (frame / fps) * 1000;
  const pages = React.useMemo(() => buildCaptionPages(captions, maxChars), [captions, maxChars]);
  if (!pages.length) return null;
  const first = pages[0].startMs, lastEnd = pages[pages.length - 1].endMs + tail * 1000;
  const endMs = hold === "end" ? (durationInFrames / fps) * 1000 + 1000 : lastEnd;
  if (ms < first - 100 || ms > endMs + 300) return null;
  let idx = 0;
  for (let i = 0; i < pages.length; i++) if (ms >= pages[i].startMs) idx = i;
  const page = pages[idx];
  const font = cnFont(size, 500);
  const maxW = Math.max(...pages.map((p) => textWidth(p.text, font)));
  const icon = 46, pad = 30;
  const boxW = Math.min(W * 0.9, SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 : Infinity, Math.ceil(maxW + pad * 2 + icon)), boxH = Math.round(size * 1.82);
  const t = ms / 1000;
  const border = prog(t, first / 1000 - 0.1, 0.25, EASE.out);
  const wipe = prog(t, page.startMs / 1000, 0.35, EASE.soft);
  const prev = idx > 0 ? pages[idx - 1] : null; // 上一句在新句擦出的同时淡走（0.2 秒），不是一帧消失
  const prevFade = prev ? 1 - prog(t, page.startMs / 1000, 0.2, EASE.in) : 0;
  const exit = prog(t, endMs / 1000, 0.3, EASE.in);
  const T = toTri(chip), cs = 12;
  const ix = pad + 14, iy = boxH / 2;
  return (
    <div style={{ position: "absolute", left: safeCenterX(W) - boxW / 2, top: H - Math.max(64, SAFE.bottom ? SAFE.bottom + 24 : 0) - boxH, width: boxW, height: boxH, opacity: 1 - exit, translate: `0px ${exit * 8}px` }}>
      <svg width={boxW} height={boxH} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <rect x={0} y={0} width={boxW} height={boxH} rx={10} fill="rgba(251,244,230,.96)" opacity={clamp(border * 3)} />
        <rect x={1} y={1} width={boxW - 2} height={boxH - 2} rx={10} fill="none" stroke={INK} strokeWidth={2} pathLength={1} strokeDasharray={`${border} 1`} />
        <g opacity={clamp(border * 2)}>
          <polygon points={`${ix},${iy - cs} ${ix + cs * C30},${iy - cs / 2} ${ix},${iy} ${ix - cs * C30},${iy - cs / 2}`} fill={T[0]} />
          <polygon points={`${ix - cs * C30},${iy - cs / 2} ${ix},${iy} ${ix},${iy + cs} ${ix - cs * C30},${iy + cs / 2}`} fill={T[1]} />
          <polygon points={`${ix + cs * C30},${iy - cs / 2} ${ix},${iy} ${ix},${iy + cs} ${ix + cs * C30},${iy + cs / 2}`} fill={T[2]} />
        </g>
      </svg>
      <div
        style={{
          position: "absolute",
          left: pad + icon,
          right: pad,
          top: 0,
          height: boxH,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: CN,
          fontWeight: 500,
          fontSize: size,
          lineHeight: 1,
          color: INK,
          whiteSpace: "nowrap",
        }}
      >
        <span style={{ display: "inline-block", clipPath: `inset(-12px ${(1 - wipe) * 100}% -12px -4px)` }}>{page.text}</span>
      </div>
      {prev && prevFade > 0 ? (
        <div style={{ position: "absolute", left: pad + icon, right: pad, top: 0, height: boxH, display: "flex", alignItems: "center", justifyContent: "center",
          fontFamily: CN, fontWeight: 500, fontSize: size, lineHeight: 1, color: INK, whiteSpace: "nowrap", opacity: prevFade * 0.85, pointerEvents: "none" }}>
          <span style={{ display: "inline-block", clipPath: `inset(-12px -4px -12px ${wipe * 100}%)` }}>{prev.text}</span>
        </div>
      ) : null}
    </div>
  );
};
