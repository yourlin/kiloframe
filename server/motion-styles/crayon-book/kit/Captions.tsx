// 书上印的字（字幕）：底部居中、靛蓝蜡笔字，每字歪一点、12 fps 微抖，0.35 秒从左写到右；
// 底下垫一块撕边的空白纸（不用深色框）。字幕区常驻，换句只换字。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { measureText } from "@remotion/layout-utils";
import { PageContext } from "./context";
import { HandText } from "./Crayon";
import { CrayonDefs } from "./Page";
import { hash } from "./noise";
import { DRAW_FPS, FONT, K, PAPER } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

export type PageLine = { text: string; from: number; to: number };

export type PageWordsProps = {
  /** 分句（秒，相对镜头开头）：可以直接传 captionsOf("01") */
  captions: PageLine[];
  /** 字号（1080p 像素），默认 54（50~56） */
  size?: number;
  col?: string;
  /** 一句写完要几秒，默认 0.35 */
  writeIn?: number;
  /** 离底边多远（画面高的比例），默认横屏 0.075、竖屏 0.12 */
  bottom?: number;
};

const SENT_END = /[。，、；,;.]+$/;

const wrap = (text: string, size: number, maxW: number): string[] => {
  const w = (s: string) => measureText({ text: s, fontFamily: FONT.hand, fontSize: size, fontWeight: "500" }).width;
  if (w(text) <= maxW) return [text];
  const chars = [...text];
  const half = Math.ceil(chars.length / 2);
  // 在中点附近找标点或空格断开
  let cut = half;
  for (let d = 0; d < half; d++) {
    if (/[，、,\s]/.test(chars[half + d] ?? "")) { cut = half + d + 1; break; }
    if (/[，、,\s]/.test(chars[half - d] ?? "")) { cut = half - d + 1; break; }
  }
  return [chars.slice(0, cut).join("").trim(), chars.slice(cut).join("").trim()];
};

/** 字幕：放在 CrayonPage 后面（屏幕坐标，不跟镜头走） */
export const PageWords: React.FC<PageWordsProps> = ({ captions, size = 54, col = K.ink, writeIn = 0.35, bottom }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  if (!captions.length) return null;
  const k = Math.min(W, H) / 1080;
  const RW = W / k, RH = H / k; // 参考坐标（短边 1080）
  const portrait = H > W;
  const t = frame / fps;
  const t12 = Math.floor(t * DRAW_FPS + 1e-6) / DRAW_FPS;
  let cur = -1;
  captions.forEach((c, i) => { if (t >= c.from) cur = i; });
  const c = cur >= 0 && t < captions[cur].to ? captions[cur] : null;
  const shown = c ?? captions[Math.max(0, cur)];
  const padX = size * 0.9, padY = size * 0.45;
  // Paper patch (text + padX on both sides) kept inside a short-video safe zone when one is set
  const lines = wrap(shown.text.trim().replace(SENT_END, ""), size, Math.min(RW * 0.8, SAFE.left + SAFE.right ? (W - SAFE.left - SAFE.right) / k - 24 - padX * 2 : Infinity));
  const lw = Math.max(...lines.map((l) => measureText({ text: l, fontFamily: FONT.hand, fontSize: size, fontWeight: "500" }).width));
  const lh = size * 1.3;
  const by = Math.min(RH * (1 - (bottom ?? (portrait ? 0.12 : 0.075))), SAFE.bottom ? RH - SAFE.bottom / k - 24 - padY - size * 0.25 : Infinity);
  const cx = safeCenterX(W) / k;
  const pw = Math.max(lw, size * 6) + padX * 2, ph = lh * lines.length + padY * 2;
  const px = cx - pw / 2, py = by - ph + padY + size * 0.25;
  // 撕边的空白纸
  const seed = 31;
  const patch: string[] = [];
  const N = 64;
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const per = 2 * (pw + ph);
    let d = u * per, x0: number, y0: number, nx = 0, ny = 0;
    if (d < pw) { x0 = px + d; y0 = py; ny = -1; }
    else if ((d -= pw) < ph) { x0 = px + pw; y0 = py + d; nx = 1; }
    else if ((d -= ph) < pw) { x0 = px + pw - d; y0 = py + ph; ny = 1; }
    else { d -= pw; x0 = px; y0 = py + ph - d; nx = -1; }
    const j = (hash(seed + i * 3.7) - 0.5) * size * 0.28;
    patch.push(`${(x0 + nx * j).toFixed(1)} ${(y0 + ny * j).toFixed(1)}`);
  }
  const reveal = c ? Math.min(1, (t12 - c.from) / writeIn) : 0;
  const total = lines.reduce((a, l) => a + [...l].length, 0);
  let before = 0;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${RW} ${RH}`} style={{ position: "absolute", inset: 0 }}>
      <CrayonDefs id="cap" S={k} region={{ x: px - 40, y: py - 40, width: pw + 80, height: ph + 80 }} />
      <PageContext.Provider value={{ cam: { x: RW / 2, y: RH / 2, s: 1 }, S: k, id: "cap" }}>
        <path d={"M" + patch.join("L") + "Z"} fill={PAPER} />
        <path d={"M" + patch.join("L") + "Z"} fill="#fff" filter="url(#cb-paper-cap)" style={{ mixBlendMode: "multiply" }} />
        <g filter="url(#cb-wax-cap)">
          {lines.map((l, i) => {
            const n = [...l].length;
            const r = Math.max(0, Math.min(1, (reveal * total - before) / n));
            before += n;
            return <HandText key={`${cur}-${i}`} text={l} x={cx} y={py + padY + size * 0.95 + i * lh} size={size} weight={500} col={col} align="center" reveal={r} seed={11 + cur * 7 + i} tilt={0.6} stroke={size * 0.02} />;
          })}
        </g>
      </PageContext.Provider>
    </svg>
  );
};
