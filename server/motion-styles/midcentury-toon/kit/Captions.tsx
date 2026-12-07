// 字幕卡：纸色圆角卡 + 细墨边（色版错开）+ 两端转动的小星，底部居中。
// 同一镜里卡片常驻（宽度按本镜最长的一句定），只换字；只在第一句出现时 0.16 秒淡入上浮一次。
import React from "react";
import { Ctx, measure, fit, FONT } from "./toon";
import { captionCard, Theme, THEME } from "./manual";
import { ToonCanvas } from "./ToonCanvas";

export type ToonCaption = { text: string; from: number; to: number };
/** 去掉句末的句号、逗号（问号、叹号保留） */
const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

/** 每句至少停 max(1.8 秒, 说话时长 + 0.6 秒, 字数/12 + 1 秒) */
export const holdOf = (c: ToonCaption) => Math.max(1.8, c.to - c.from + 0.6, c.text.length / 12 + 1);

export function drawCaptions(ctx: Ctx, W: number, H: number, t: number, captions: ToonCaption[], theme: Theme = THEME) {
  if (!captions.length) return;
  const first = captions[0].from, lastC = captions[captions.length - 1], end = lastC.from + holdOf(lastC);
  if (t < first || t > end) return;
  let cur = "";
  captions.forEach((c) => { if (t >= c.from) cur = clean(c.text); });
  let w = 0;
  for (const c of captions) {
    const f = fit(ctx, clean(c.text), (p) => FONT.sans(p), 42, Math.min(1280, W - 260), 1, 30);
    w = Math.max(w, measure(ctx, f.lines[0], f.font) + 120);
  }
  const a = Math.min(1, (t - first) / 0.16, (end - t) / 0.16);
  captionCard(ctx, W, H, cur, Math.max(0, a), t, theme, w);
}

/** 叠在镜头最上层：<ToonCaptions captions={captionsOf("01")} /> */
export const ToonCaptions: React.FC<{ captions: ToonCaption[]; theme?: Theme }> = ({ captions, theme }) => (
  <ToonCanvas finish={0} draw={(ctx, f) => drawCaptions(ctx, f.W, f.H, f.t, captions, theme)} />
);
