// 字幕 = 一个 UI 组件：底部居中的深色半透明胶囊（toast），1px 浅描边，左边一个强调色"说话点"。
// 镜头里常驻：第一句开始时升起（12px 上升 + 淡入 0.25 秒），之后只换字；宽度取这一镜最长的一句，不跳动。
import React from "react";
import { measureText } from "@remotion/layout-utils";
import { FONT, PAL, rgba, useAccent, useStage } from "./theme";
import { TIMING, eo, seg, clamp } from "./motion";
import { useShotTime } from "./motion";
import { SAFE, safeCenterX } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };

/** 显示时去掉句末的句号、逗号（问号、叹号保留） */
const clean = (s: string) => s.trim().replace(/[。，、；,;.]+$/, "");

/** 字幕不截断：按最长一句量宽（measureText 量不到 CJK 字体时按字数估），装不下就缩字号；永远不出现省略号 */
const fitCaption = (texts: string[], fs: number, fontFamily: string, innerMax: number) => {
  const est = (s: string) => Array.from(s).reduce((a, ch) => a + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1.0 : 0.56), 0) * fs;
  const need = Math.max(...texts.map((s) => Math.max(measureText({ text: s, fontFamily, fontSize: fs, fontWeight: "500" }).width, est(s))), 1);
  const k = need > innerMax ? innerMax / need : 1;
  return { fs: fs * k, textW: need * k };
};

export type ToastProps = {
  text: string;
  /** 0~1 进场进度 */
  a?: number;
  /** 0~1：画面很乱时加深底色（.72 → .88） */
  dense?: number;
  /** 固定宽度（px）；不给就按文字 */
  width?: number;
  /** 字号（默认 40 × u） */
  px?: number;
};
/** 单个字幕气泡（需要自己控制时用；一般用 KeynoteCaptions） */
export const Toast: React.FC<ToastProps> = ({ text, a = 1, dense = 0, width, px }) => {
  const acc = useAccent();
  const { W, H, u, portrait } = useStage();
  if (a <= 0) return null;
  const fs0 = px ?? 40 * u;
  const maxW = Math.min(W * (portrait ? 0.9 : 0.86), SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity);
  // width 是这一镜最长一句量出来的宽（KeynoteCaptions 传）；装不下就缩字号，不截断
  const fit = fitCaption([clean(text)], fs0, FONT.ui, maxW - fs0 * 2.4);
  const need = Math.max(width ?? 0, fit.textW);
  const fs = need > maxW - fs0 * 2.4 ? fs0 * (maxW - fs0 * 2.4) / need : fit.fs;
  const h = fs0 * 1.9, w = Math.min(maxW, need + fs0 * 2.4);
  // Above a short-video app's bottom UI when a safe zone is set
  const bottom = Math.max((portrait ? 220 : 72) * u, SAFE.bottom ? SAFE.bottom + 24 * u : 0);
  const e = eo(a);
  return (
    <div style={{ position: "absolute", left: safeCenterX(W) - w / 2, top: H - bottom - h + (1 - e) * 12 * u, width: w, height: h, opacity: e, borderRadius: h / 2, boxSizing: "border-box",
      background: `rgba(12,14,19,${0.72 + 0.16 * dense})`, border: "1px solid rgba(255,255,255,0.09)", boxShadow: "0 10px 40px rgba(0,0,0,0.5)" }}>
      <div style={{ position: "absolute", left: fs0 * 0.95 - fs0 * 0.14, top: h / 2 - fs0 * 0.14, width: fs0 * 0.28, height: fs0 * 0.28, borderRadius: "50%", background: acc, boxShadow: `0 0 10px ${rgba(acc, 0.8)}` }} />
      <div style={{ position: "absolute", left: fs0 * 1.5, right: fs0 * 0.9, top: 0, height: h, lineHeight: `${h}px`, fontSize: fs, fontWeight: 500, color: PAL.text, whiteSpace: "nowrap", overflow: "visible", fontFamily: FONT.ui, textAlign: "center" }}>
        {clean(text)}
      </div>
    </div>
  );
};

export type KeynoteCaptionsProps = {
  /** 这一镜的分句（秒，相对镜头开头），做片时传 captionsOf("NN") */
  captions: CaptionLine[];
  /** 0~1：画面很乱时加深底色 */
  dense?: number;
};
/**
 * 镜头字幕：框常驻、只换字。最后一句说完 0.6 秒后消失。
 * 字幕出现时，把产品内容往上抬约 25px（× u），别让气泡压住内容；大数字那一屏不放字幕
 */
export const KeynoteCaptions: React.FC<KeynoteCaptionsProps> = ({ captions, dense = 0 }) => {
  const T = useShotTime();
  const { u } = useStage();
  if (!captions.length) return null;
  const fs = 40 * u;
  const first = captions[0].from;
  let idx = -1;
  captions.forEach((c, i) => { if (T.t >= c.from) idx = i; });
  if (idx < 0) return null;
  const last = captions[captions.length - 1];
  // 最后一句说完 0.6 秒后胶囊消失：镜头末帧会在跨镜转场里被定住，字幕不能留在上面
  if (idx === captions.length - 1 && T.t > last.to + 0.6) return null;
  const width = fitCaption(captions.map((c) => clean(c.text)), fs, FONT.ui, 1e9).textW;
  const a = clamp(seg(T.t, first, first + TIMING.toastIn));
  return <Toast text={captions[idx].text} a={a} dense={dense} width={width} />;
};
