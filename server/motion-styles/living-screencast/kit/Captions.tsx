// 字幕：底部居中的毛玻璃胶囊（33 号字、字重 500，圆角 16）。胶囊在这一镜里常驻，换句只换字；
// {花括号} 里的词用陶土色强调。亮色主题象牙白玻璃，暗色主题暖黑玻璃，跟着画面主题自动换。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { useStage } from "./Stage";
import { SAFE, safeCenterX } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };

/** 字幕胶囊。captions 用秒（相对这一镜开头），做片时传 captionsOf("NN") */
export const ScreencastCaptions: React.FC<{ captions: CaptionLine[]; bottom?: number }> = ({ captions, bottom }) => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { dark, W, H } = useStage();
  const t = f / fps;
  if (!captions.length || t < captions[0].from) return null;
  let cur = captions[0];
  for (const c of captions) if (t >= c.from) cur = c;
  const text = cur.text.trim().replace(/[。，、；,;]+$/, "");
  const parts = text.split(/(\{[^}]*\})/);
  const portrait = H > W;
  // 安全区是成片像素，HUD 是世界单位（像素 / k）
  const k = Math.min(width, height) / 1080;
  const sides = SAFE.left + SAFE.right;
  return (
    <div style={{ position: "absolute", left: safeCenterX(W * k) / k, bottom: Math.max(bottom ?? (portrait ? 200 : 52), SAFE.bottom ? SAFE.bottom / k + 24 : 0), transform: "translateX(-50%)", maxWidth: Math.min(W * (portrait ? 0.86 : 0.73), sides ? W - sides / k - 24 : Infinity), textAlign: "center",
      fontSize: portrait ? 38 : 33, fontWeight: 500, lineHeight: 1.3, padding: "12px 26px", borderRadius: 16, backdropFilter: "blur(14px)", whiteSpace: portrait ? "normal" : "nowrap",
      ...(dark ? { color: "#EEEAE2", background: "rgba(30,29,27,.82)", boxShadow: "0 0 0 1px rgba(255,255,255,.08), 0 8px 28px rgba(0,0,0,.4)" } : { color: "#1F1E1C", background: "rgba(250,249,245,.88)", boxShadow: "0 0 0 1px rgba(0,0,0,.06), 0 8px 28px rgba(60,40,20,.14)" }) }}>
      {parts.map((p, i) => (p.startsWith("{") ? <em key={i} style={{ fontStyle: "normal", color: dark ? "#EE9A7B" : "#BD5D3A" }}>{p.slice(1, -1)}</em> : <span key={i}>{p}</span>))}
    </div>
  );
};
