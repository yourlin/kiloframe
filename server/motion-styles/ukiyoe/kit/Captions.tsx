// 字幕：横式题签签条（奶油色、粗细双框、左侧小印），常驻底部，只换字
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { measureText } from "@remotion/layout-utils";
import { PAL, FONT, clamp } from "./theme";
import { useSheet } from "./sheet";
import { Block } from "./Print";
import { Seal } from "./Seal";
import { SAFE, safeCenterX } from "../../slate/captions";

export type Caption = { text: string; from: number; to: number };
export type PrintCaptionsProps = {
  /** 这一镜的字幕分句（秒），一般直接传 captionsOf("NN") */
  captions: Caption[];
  /** 签条左侧小印的字 */
  sealChar?: string;
  /** 字号（设计单位），默认 42 */
  size?: number;
};
/** 字幕签条：第一句开始时 0.22 秒印出来，之后常驻，只换字。底边离画面底 72，高 74，占底部约 150 */
export const PrintCaptions: React.FC<PrintCaptionsProps> = ({ captions, sealChar = "旅", size = 42 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H, portrait, unit } = useSheet();
  if (!captions.length) return null;
  const t = frame / fps;
  const cur = captions.find((c) => t >= c.from - 0.05 && t < c.to) ?? null;
  const widest = Math.max(...captions.map((c) => measureText({ text: c.text, fontFamily: FONT, fontSize: size, fontWeight: "500" }).width));
  // SAFE is in pixels; the sheet is in design units (unit px each)
  const maxW = Math.min(W * (portrait ? 0.86 : 0.8), SAFE.left + SAFE.right ? W - (SAFE.left + SAFE.right) / unit - 24 : Infinity);
  const fs = widest + 150 > maxW ? (size * (maxW - 150)) / widest : size;
  const w = Math.min(maxW, Math.max(widest * (fs / size) + 150, W * 0.3)), h = portrait ? 84 : 74;
  const x0 = safeCenterX(W * unit) / unit - w / 2, y0 = H - Math.max(portrait ? 150 : 72, SAFE.bottom ? SAFE.bottom / unit + 24 : 0) - h;
  const p = clamp((t - captions[0].from + 0.05) / 0.22);
  if (p <= 0) return null;
  return (
    <g>
      <Block g={0} reveal={p} reg={[0, 0]} shift={[0, 0]} speck={0.08}>
        <rect x={x0} y={y0} width={w} height={h} fill="rgba(243,231,198,.96)" />
        <rect x={x0} y={y0} width={w} height={h} fill="none" stroke={PAL.sumi} strokeWidth={2.6} />
        <rect x={x0 + 5} y={y0 + 5} width={w - 10} height={h - 10} fill="none" stroke={PAL.sumi} strokeWidth={1} />
      </Block>
      <Seal chars={sealChar} x={x0 + 50} y={y0 + h / 2} size={40} p={p} seed={17} />
      {cur ? (
        <text x={x0 + 96 + (w - 96 - 54) / 2} y={y0 + h / 2 + 2} fontFamily={FONT} fontWeight={500} fontSize={fs} fill={PAL.sumi} textAnchor="middle" dominantBaseline="central">{cur.text}</text>
      ) : null}
    </g>
  );
};
