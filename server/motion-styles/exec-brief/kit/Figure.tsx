// 图：放用户图片、AI 生成图或截图的框——细边、柔影、下面一行图注。图在本画风里是配角，裁成固定比例、略降饱和。
import React from "react";
import { Img } from "remotion";
import { FONT, PAL, labelStyle, useStage } from "./theme";
import { TIMING, eo, rise, seg } from "./motion";

export type FigureProps = {
  src: string;
  x: number; y: number; w: number; h: number;
  /** 图注（可空） */
  caption?: string;
  t: number; t0?: number;
  /** 图内慢推（1 → 1 + push，默认 0.06），让图自己也在动 */
  push?: number;
  /** 降饱和 0~1（默认 0.15） */
  desat?: number;
  /** 圆角（默认 10u） */
  r?: number;
};
/** 带框的图：升起淡入、图内慢推、下面图注 */
export const Figure: React.FC<FigureProps> = ({ src, x, y, w, h, caption, t, t0 = 0, push = 0.06, desat = 0.15, r }) => {
  const { u } = useStage();
  const ri = rise(t, t0, 0.8, 30 * u);
  const p = seg(t, t0, t0 + 1e9);
  const scale = 1 + push * Math.min(1, (t - t0) / 8);
  const rc = rise(t, t0 + 0.5, TIMING.reveal, 12 * u);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, opacity: ri.a, transform: `translateY(${ri.dy}px)` }}>
      <div style={{ width: w, height: h, overflow: "hidden", borderRadius: r ?? 10 * u, border: `1px solid ${PAL.rule}`, boxShadow: `0 ${16 * u}px ${44 * u}px ${PAL.shadow}`, background: PAL.card }}>
        <Img src={src} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale.toFixed(4)})`, filter: `saturate(${1 - desat})`, display: "block" }} />
      </div>
      {caption ? <div style={{ marginTop: 14 * u, ...labelStyle(16 * u, 600, 0.14), color: PAL.mute, opacity: rc.a, transform: `translateY(${rc.dy}px)`, textTransform: "none", fontFamily: FONT.sans }}>{caption}</div> : null}
    </div>
  );
};
