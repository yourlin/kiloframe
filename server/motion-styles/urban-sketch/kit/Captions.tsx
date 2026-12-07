// 字幕：写进页面下边距的一条"手写字幕条"——纸色的毛边带 + 一道钢笔底线常驻，只换字。不是通用的半透明黑框。
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { INK, PAPER, n2, rgba } from "./core";
import { HAND_FONT } from "./text";
import { unitOf } from "./camera";
import { SAFE } from "../../slate/captions";

export type SketchCaption = { text: string; from: number; to: number };
export type SketchCaptionsProps = {
  /** 分句（秒，镜头内时间）：captionsOf("01") 的结果可以直接传 */
  captions: SketchCaption[];
  /** 字号倍数（默认 1：横屏 44 px / 1080p） */
  scale?: number;
  /** 对齐：左对齐写在页边距里（默认），或居中 */
  align?: "left" | "center";
};

/** 字幕框常驻；每句至少停 max(1.8 秒, 句长 + 0.6 秒)，由分句时间保证 */
export const SketchCaptions: React.FC<SketchCaptionsProps> = ({ captions, scale = 1, align = "left" }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps, u = unitOf(width, height), portrait = height > width;
  const cur = captions.find((c) => t >= c.from && t < c.to);
  const fs = 44 * u * scale * (portrait ? 1.1 : 1);
  const bandH = fs * 2.6, bottom = height * (portrait ? 0.12 : 0.045), padX = width * (portrait ? 0.08 : 0.07);
  // Band lifted above a short-video app's bottom UI, text kept inside the safe zone's sides, when one is set
  const lift = Math.max(bottom, SAFE.bottom ? SAFE.bottom + 24 * u : 0);
  const textL = Math.max(padX, SAFE.left ? SAFE.left + 24 * u : 0), textR = Math.max(padX, SAFE.right ? SAFE.right + 24 * u : 0);
  const edge = useMemo(() => {
    // 纸色带的毛边（上沿）和一道钢笔底线：确定性
    const pts: string[] = [];
    for (let i = 0; i <= 48; i++) {
      const x = (i / 48) * width, y = (n2(i * 0.7, 1, 4) - 0.5) * fs * 0.35 + (n2(i * 2.9, 3, 4) - 0.5) * fs * 0.12;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const line: string[] = [];
    const x0 = padX - fs * 0.3, x1 = width - padX + fs * 0.2;
    for (let i = 0; i <= 24; i++) {
      const x = x0 + ((x1 - x0) * i) / 24, y = (n2(i * 0.5, 7, 9) - 0.5) * 3 * u;
      line.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return { band: `M0,${bandH} L${pts.join(" L")} L${width},${bandH} Z`, line: `M${line.join(" L")}` };
  }, [width, fs, bandH, padX, u]);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg width={width} height={bandH + fs * 0.4} style={{ position: "absolute", left: 0, bottom: lift, overflow: "visible" }} viewBox={`0 ${-fs * 0.4} ${width} ${bandH + fs * 0.4}`}>
        <path d={edge.band} fill={rgba(PAPER, 0.8)} />
        <g transform={`translate(0 ${bandH * 0.8})`}>
          <path d={edge.line} stroke={rgba(INK, 0.55)} strokeWidth={1.6 * u} fill="none" strokeLinecap="round" />
        </g>
      </svg>
      <div
        style={{
          position: "absolute",
          left: textL,
          right: textR,
          bottom: lift + bandH * 0.26,
          fontFamily: HAND_FONT,
          fontWeight: 400,
          fontSize: fs,
          lineHeight: 1.25,
          color: rgba(INK, 0.92),
          textAlign: align,
          letterSpacing: "0.02em",
          whiteSpace: "pre-wrap",
        }}
      >
        {cur?.text ?? ""}
      </div>
    </AbsoluteFill>
  );
};
