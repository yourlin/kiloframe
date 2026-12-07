// 字幕：底部 12% 里一块常驻的米白圆角标签（90% 不透明），深色字，左下角一小段强调色马克笔短划。换句只换字；
// 第一句之前和最后一句说完 0.6 秒之后不画。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { BOARD, FONT, INK } from "./theme";
import { SAFE, safeCenterX } from "../../slate/captions";

export type CaptionLine = { text: string; from: number; to: number };

export type WhiteboardCaptionsProps = {
  /** 这一镜的分句（秒，相对镜头开头），一般直接给 captionsOf("NN") */
  captions: CaptionLine[];
  /** 短划的颜色（用片子的强调色） */
  accent?: string;
  /** 字色 */
  ink?: string;
};

const clean = (s: string) => s.trim().replace(/[。，、；,;]+$/, "");

export const WhiteboardCaptions: React.FC<WhiteboardCaptionsProps> = ({ captions, accent = INK.orange, ink = INK.black }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = frame / fps;
  let text = "";
  for (let i = 0; i < captions.length; i++) {
    const c = captions[i];
    const next = captions[i + 1];
    // 每句停到下一句开始（至少 max(1.8 秒, 说话时长 + 0.6 秒)）；最后一句说完 0.6 秒后整块标签消失
    // （镜头末帧会在跨镜转场里被定住，字幕不能留在上面）
    const hold = Math.max(c.from + 1.8, c.to + 0.6);
    const until = next ? Math.min(hold, next.from) : c.to + 0.6;
    if (t >= c.from && t < Math.max(until, c.to)) text = clean(c.text);
  }
  if (!text) return null;
  const u = Math.min(W, H) / 1080;
  const portrait = H > W;
  const boxW = Math.min(portrait ? W * 0.88 : W * 0.72, SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u : Infinity);
  const fs0 = 44 * u;
  // 一行放不下就缩小，再放不下就两行
  const est = [...text].reduce((a, ch) => a + (/[\x00-\xff]/.test(ch) ? 0.55 : 1), 0) * fs0;
  const avail = boxW - 120 * u;
  let fs = fs0;
  let two = false;
  if (est > avail) {
    fs = Math.max(34 * u, (fs0 * avail) / est);
    if ((est * fs) / fs0 > avail) {
      two = true;
      fs = Math.max(34 * u, Math.min(fs0, (fs0 * avail * 2) / est));
    }
  }
  const boxH = (two ? fs * 2.6 : fs * 1.75) + 24 * u;
  // Above a short-video app's bottom UI when a safe zone is set
  const bottom = Math.max(H * 0.03, SAFE.bottom ? SAFE.bottom + 24 * u : 0);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: safeCenterX(W) - boxW / 2,
          width: boxW,
          bottom,
          height: boxH,
          borderRadius: 22 * u,
          background: BOARD.caption,
          boxShadow: `0 ${4 * u}px ${14 * u}px rgba(40,40,50,0.12)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: `0 ${60 * u}px`,
          boxSizing: "border-box",
        }}
      >
        <svg width={56 * u} height={14 * u} style={{ position: "absolute", left: 26 * u, bottom: 16 * u }} viewBox="0 0 56 14">
          <path d="M3,8 C14,5.5 30,9 53,6.5" stroke={accent} strokeWidth={6} strokeLinecap="round" fill="none" opacity={0.92} />
        </svg>
        <div
          style={{
            fontFamily: FONT.cjk,
            fontSize: fs,
            fontWeight: 500,
            color: ink,
            lineHeight: 1.3,
            textAlign: "center",
            letterSpacing: 1.5 * u,
            // 不截断、不出现省略号：最多自然换成两行（分句本来就 ≤16 字）
            overflow: "visible",
          }}
        >
          {text}
        </div>
      </div>
    </AbsoluteFill>
  );
};
