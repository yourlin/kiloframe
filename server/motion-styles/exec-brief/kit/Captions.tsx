// 字幕：底部居中的墨色胶囊，象牙白字，左边一道强调色短杠。镜头里常驻、只换字；宽度取这一镜最长的一句，不跳动。
import React from "react";
import { measureText } from "@remotion/layout-utils";
import { FONT, PAL, useAccent, useStage } from "./theme";
import { clamp, eo, seg } from "./motion";
import { useShotTime } from "./motion";
import { SAFE, safeCenterX } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };
const clean = (s: string) => s.trim().replace(/[。，、；,;.]+$/, "");

/** 字幕不截断：按最长一句量宽（measureText 量不到 CJK 字体时按字数估），装不下就缩字号；永远不出现省略号 */
const fitCaption = (texts: string[], fs: number, fontFamily: string, innerMax: number) => {
  const est = (s: string) => Array.from(s).reduce((a, ch) => a + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1.0 : 0.56), 0) * fs;
  const need = Math.max(...texts.map((s) => Math.max(measureText({ text: s, fontFamily, fontSize: fs, fontWeight: "500" }).width, est(s))), 1);
  const k = need > innerMax ? innerMax / need : 1;
  return { fs: fs * k, textW: need * k };
};

export type PillProps = { text: string; a?: number; /** 这一镜全部句子（量最长的一句定宽；不给就只按本句） */ all?: string[]; px?: number };
export const CaptionPill: React.FC<PillProps> = ({ text, a = 1, all, px }) => {
  const acc = useAccent();
  const { W, H, u, portrait } = useStage();
  if (a <= 0) return null;
  const fs0 = px ?? 40 * u;
  const maxW = Math.min(W * (portrait ? 0.9 : 0.86), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity);
  const fit = fitCaption((all ?? [text]).map(clean), fs0, FONT.sans, maxW - fs0 * 2.3);
  const fs = fit.fs;
  const h = fs0 * 1.85, w = Math.min(maxW, fit.textW + fs0 * 2.3);
  // Above a short-video app's bottom UI when a safe zone is set
  const bottom = Math.max((portrait ? 220 : 72) * u, SAFE.bottom ? SAFE.bottom + 24 * u : 0);
  const e = eo(a);
  return (
    <div style={{ position: "absolute", left: safeCenterX(W) - w / 2, top: H - bottom - h + (1 - e) * 12 * u, width: w, height: h, opacity: e, borderRadius: 8 * u, boxSizing: "border-box",
      background: "rgba(22,24,30,0.9)", boxShadow: `0 ${10 * u}px ${30 * u}px rgba(30,26,18,0.25)` }}>
      <div style={{ position: "absolute", left: fs0 * 0.8, top: h / 2 - fs0 * 0.32, width: fs0 * 0.1, height: fs0 * 0.64, background: acc, borderRadius: 1 }} />
      <div style={{ position: "absolute", left: fs0 * 1.35, right: fs0 * 0.9, top: 0, height: h, lineHeight: `${h}px`, fontSize: fs, fontWeight: 500, color: PAL.paper, whiteSpace: "nowrap", overflow: "visible", fontFamily: FONT.sans, textAlign: "center" }}>
        {clean(text)}
      </div>
    </div>
  );
};

export type BriefCaptionsProps = { captions: CaptionLine[] };
/** 镜头字幕：框常驻、只换字；最后一句说完 0.6 秒后消失（镜头末帧会被转场定住，字幕不能留在上面） */
export const BriefCaptions: React.FC<BriefCaptionsProps> = ({ captions }) => {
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
