// 文字：大字用刀铺（buildTitlePlate → Painter.plate 的 appear 扫入），小字和字幕是清晰的 DOM 文字。
import React from "react";
import { useVideoConfig } from "remotion";
import { FONT, PAL } from "./theme";
import { buildPlate, Plate } from "./painter";
import { lin } from "./math";
import { SAFE, safeCenterX } from "../../slate/captions";

export interface TitleOpts {
  /** 画板宽高（场景单位），字居中 */
  w?: number;
  h?: number;
  /** 字号（场景单位） */
  size?: number;
  weight?: number;
  /** 字面的上下两色 */
  cols?: [string, string];
  seed?: number;
  /** 铺入扫向：'ltr' 从左到右（默认）、'rtl'、'center' 从中间向两边 */
  sweep?: "ltr" | "rtl" | "center";
  /** 扫完用多少秒（每笔再铺 0.14 秒） */
  sweepDur?: number;
}
/** 刀铺的大字画板：字形由 3～7 单位的小刀笔铺成。铺入时 painter.plate(pl, {appear: t0, appDur: 1.1, noUnder: true, grey: 0}) */
export function buildTitlePlate(text: string, { w = 1500, h = 330, size = 176, weight = 700, cols = ["#fff6e2", "#f2d8a8"], seed = 21, sweep = "ltr", sweepDur = 0.9 }: TitleOpts = {}): Plate {
  const base = h * 0.5 + size * 0.36;
  return buildPlate(
    w,
    h,
    1,
    (R) => {
      R.text(text, w / 2, base, `${weight} ${size}px ${FONT}`, lin(0, base - size, 0, base + size * 0.15, [[0, cols[0]], [1, cols[1]]]), { dir: "edge", fallback: 20, maxR: 6, group: "t" });
    },
    {
      R: [7, 3.5, 2],
      T: 10,
      seed,
      app: (x, y) => {
        const u = sweep === "rtl" ? 1 - x / w : sweep === "center" ? Math.abs(x / w - 0.5) * 2 : x / w;
        return u * sweepDur + (y / h) * 0.05;
      },
    },
  );
}

/** 清晰的小字（署名、数据、说明）：叠在画上，带一点投影。x、y 是画面宽高的比例（0～1），size 是画面高的比例 */
export const CrispText: React.FC<{ x: number; y: number; size?: number; color?: string; weight?: number; align?: "left" | "center" | "right"; opacity?: number; letterSpacing?: string; children: React.ReactNode }> = ({ x, y, size = 0.03, color = PAL.cream, weight = 300, align = "center", opacity = 1, letterSpacing = "0.08em", children }) => {
  const { width, height } = useVideoConfig();
  const tx = align === "center" ? "-50%" : align === "right" ? "-100%" : "0";
  return (
    <div
      style={{
        position: "absolute", left: x * width, top: y * height, transform: `translate(${tx}, -50%)`, fontFamily: FONT, fontWeight: weight,
        fontSize: size * height, color, opacity, letterSpacing, whiteSpace: "nowrap", textShadow: "0 2px 6px rgba(0,0,0,.5)", textAlign: align,
      }}
    >
      {children}
    </div>
  );
};

export interface Caption {
  text: string;
  /** 秒 */
  from: number;
  to: number;
}
/** 字幕：底部一块常驻的平静暗色块，只换字（最多两行）。t 是镜头内秒数；captions 用 captionsOf("NN") */
export const ImpastoCaptions: React.FC<{ t: number; captions: Caption[] }> = ({ t, captions }) => {
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  const cur = captions.find((c) => t >= c.from && t < c.to);
  const fs = Math.round(height * (portrait ? 0.026 : 0.04));
  const u = Math.min(width, height) / 1080;
  // Kept inside a short-video safe zone when one is set
  const boxW = Math.min(width * (portrait ? 0.86 : 0.7), SAFE.left + SAFE.right ? width - SAFE.left - SAFE.right - 24 * u : Infinity);
  const bottom = Math.max(height * (portrait ? 0.14 : 0.06), SAFE.bottom ? SAFE.bottom + 24 * u : 0);
  return (
    <div
      style={{
        position: "absolute", left: safeCenterX(width), transform: "translateX(-50%)", bottom,
        width: boxW, minHeight: fs * 2.9, display: "flex", alignItems: "center", justifyContent: "center",
        background: "rgba(24,22,30,.55)", borderRadius: fs * 0.25, padding: `${fs * 0.35}px ${fs * 0.9}px`, boxSizing: "border-box",
      }}
    >
      <div style={{ fontFamily: FONT, fontWeight: 400, fontSize: fs, lineHeight: 1.35, color: PAL.cream, textAlign: "center", letterSpacing: "0.04em", textShadow: "0 1px 3px rgba(0,0,0,.6)" }}>{cur ? cur.text : ""}</div>
    </div>
  );
};
