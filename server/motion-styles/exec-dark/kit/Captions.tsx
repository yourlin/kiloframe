// 字幕：底部居中、半透明黑底白字（原片 ASS 样式），每一镜常驻、只换字；宽度取这一镜最长的一句，不跳动。
import React from "react";
import { measureText } from "@remotion/layout-utils";
import { FONT, PAL, useStage } from "./theme";
import { clamp, eo, seg, useShotTime } from "./motion";
import { SAFE, safeCenterX } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };
const clean = (s: string) => s.trim().replace(/[。，、；,;.]+$/, "");

/** 字幕不截断：按最长一句量宽（measureText 量不到 CJK 字体时按字数估），装不下就缩字号；永远不出现省略号 */
const fitCaption = (texts: string[], fs: number, fontFamily: string, innerMax: number) => {
  const est = (s: string) => Array.from(s).reduce((a, ch) => a + (/[　-鿿＀-￯]/.test(ch) ? 1.0 : 0.56), 0) * fs;
  const need = Math.max(...texts.map((s) => Math.max(measureText({ text: s, fontFamily, fontSize: fs, fontWeight: "500" }).width, est(s))), 1);
  const k = need > innerMax ? innerMax / need : 1;
  return { fs: fs * k, textW: need * k };
};

export type PillProps = { text: string; a?: number; all?: string[]; px?: number };
/** 单个字幕框：半透明黑底 rgba(0,0,0,.55)、8u 圆角、白字 40u / 500、无短杠无描边 */
export const CaptionPill: React.FC<PillProps> = ({ text, a = 1, all, px }) => {
  const { W, H, u, portrait } = useStage();
  if (a <= 0) return null;
  const fs0 = px ?? 40 * u;
  const maxW = Math.min(W * (portrait ? 0.9 : 0.86), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity);
  const fit = fitCaption((all ?? [text]).map(clean), fs0, FONT.sans, maxW - fs0 * 1.6);
  const fs = fit.fs;
  const h = fs0 * 1.75, w = Math.min(maxW, fit.textW + fs0 * 1.6);
  const bottom = Math.max((portrait ? 220 : 58) * u, SAFE.bottom ? SAFE.bottom + 24 * u : 0);
  const e = eo(a);
  return (
    <div style={{ position: "absolute", left: safeCenterX(W) - w / 2, top: H - bottom - h + (1 - e) * 12 * u, width: w, height: h, opacity: e, borderRadius: 8 * u, boxSizing: "border-box", background: "rgba(0,0,0,0.55)" }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: h, lineHeight: `${h}px`, fontSize: fs, fontWeight: 500, color: PAL.text, whiteSpace: "nowrap", overflow: "visible", fontFamily: FONT.sans, textAlign: "center", textShadow: `0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.6)` }}>
        {clean(text)}
      </div>
    </div>
  );
};

export type DarkCaptionsProps = { captions: CaptionLine[] };
/** 镜头字幕：框常驻、只换字；最后一句说完 0.6 秒后消失（镜头末帧会被转场定住，字幕不能留在上面） */
export const DarkCaptions: React.FC<DarkCaptionsProps> = ({ captions }) => {
  const T = useShotTime();
  const { u } = useStage();
  if (!captions.length) return null;
  const fs = 40 * u;
  const first = captions[0].from;
  let idx = -1;
  captions.forEach((c, i) => { if (T.t >= c.from) idx = i; });
  if (idx < 0) return null;
  const last = captions[captions.length - 1];
  if (idx === captions.length - 1 && T.t > last.to + 0.6) return null;
  const a = clamp(seg(T.t, first, first + 0.25));
  return <CaptionPill text={captions[idx].text} a={a} all={captions.map((c) => c.text)} px={fs} />;
};
