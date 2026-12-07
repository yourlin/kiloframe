// 闭路字幕（仿录像带时代的 CEA-608）：白字、每行一条实心黑底块、每行 ≤ 16 个汉字（≤ 32 个拉丁字符），
// 在 4:3 画幅内居中、OSD 时钟上方。电视解码出来的字，不吃磁带噪点和畸变。
// 说话人：[广播] 前缀 = 广播；操作者（摄像的人）= 斜体；环境声 = 方括号描述（[日光灯嗡嗡作响]、[静默]）。
// 字幕常驻：一句结束后保留到下一句开始（同一镜内不闪空），切换时不做进出场动画。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { BR } from "./theme";
import type { TapeFrame } from "./TapeShot";
import { SAFE, safeCenterX } from "../../slate/captions";

export type Cap = {
  text: string;
  /** 开始、结束（秒，镜头内时间） */
  from: number;
  to: number;
  /** 操作者的话：斜体 */
  operator?: boolean;
};

/** 按 608 的行宽折行：汉字算 2 列，拉丁算 1 列，每行 ≤ 32 列；标点不放行首 */
export function wrap608(s: string, cols = 32): string[] {
  const out: string[] = [];
  let cur = "";
  let w = 0;
  const cw = (ch: string) => (ch.charCodeAt(0) > 0x2e80 ? 2 : 1);
  const tokens = s.match(/[A-Za-z0-9'.,:!?\-]+ ?|./gu) ?? [];
  for (const tk of tokens) {
    const tw = [...tk].reduce((a, ch) => a + cw(ch), 0);
    if (w + tw > cols && cur && !"，。、；：？！）》”".includes(tk)) {
      out.push(cur.trimEnd());
      cur = tk.trimStart();
      w = [...cur].reduce((a, ch) => a + cw(ch), 0);
    } else {
      cur += tk;
      w += tw;
    }
  }
  if (cur.trim()) out.push(cur.trimEnd());
  return out;
}

export type CaptionsProps = {
  /** useTapeFrame() 的结果 */
  frame: TapeFrame;
  captions: Cap[];
  /** 字号（px，1080 高的画面），默认 42 */
  size?: number;
  /** 最后一句保留到镜头结束（默认 true） */
  hold?: boolean;
};

export const Captions608: React.FC<CaptionsProps> = ({ frame: tf, captions, size = 42, hold = true }) => {
  const f = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const t = f / fps;
  const rect = tf.rect;
  const sorted = [...captions].sort((a, b) => a.from - b.from);
  let cur: Cap | null = null;
  for (const c of sorted) if (t >= c.from && (hold || t < c.to)) cur = c;
  if (!cur) return null;
  const fs = size * tf.capScale;
  const u = Math.min(W, H) / 1080;
  // Short-video safe zone: narrower block (fewer 608 columns), centred in the safe area, lifted above the bottom UI
  const zoned = SAFE.left + SAFE.right > 0;
  const boxW = zoned ? Math.min(rect.w, W - SAFE.left - SAFE.right - 24 * u) : rect.w;
  const boxX = zoned ? safeCenterX(W) - boxW / 2 : rect.x;
  const cols = zoned ? Math.max(8, Math.min(32, Math.floor((boxW - fs * 1.2) / (fs * 0.52)))) : 32;
  const rows = wrap608(cur.text, cols);
  const rh = fs * 1.29;
  const yb = Math.min(tf.capY, SAFE.bottom ? H - SAFE.bottom - 24 * u - rh / 2 : Infinity);
  return (
    <div style={{ position: "absolute", left: boxX, width: boxW, top: 0, height: "100%", pointerEvents: "none" }}>
      {rows.map((r, i) => {
        const y = yb - (rows.length - 1 - i) * rh;
        const it = cur!.operator && !r.startsWith("[");
        return (
          <div key={i} style={{ position: "absolute", left: 0, width: "100%", top: y - rh / 2, height: rh, display: "flex", justifyContent: "center" }}>
            <div
              style={{
                background: BR.capBg,
                color: BR.capFg,
                fontFamily: BR.font,
                fontWeight: 500,
                fontSize: fs,
                lineHeight: `${rh}px`,
                padding: `0 ${fs * 0.6}px`,
                whiteSpace: "pre",
                letterSpacing: fs * 0.02,
              }}
            >
              <span style={{ display: "inline-block", transform: it ? "skewX(-11deg)" : undefined }}>{r}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** 把平台的分句（captionsOf 的 {text, from, to}）转成 608 字幕；operator = 哪些句子是操作者说的（按序号） */
export function fromSentences(s: { text: string; from: number; to: number }[], operator: number[] = []): Cap[] {
  return s.map((c, i) => ({ ...c, operator: operator.includes(i) }));
}
