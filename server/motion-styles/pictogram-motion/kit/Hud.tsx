// 广播式 HUD：四个角的小号等宽字 + 底部 N 个刻度的进度条（当前项高刻度、已过 75%、未到 28%）。
// 每张项目卡和章节卡都叠一层；N 从条目清单算出来，不要写死。
import React from "react";
import { AbsoluteFill } from "remotion";
import { lerp } from "./motion";
import { META_STYLE, rgba, useGrid } from "./theme";

export type HudProps = {
  /** 前景色（跟当前卡的色系走） */
  fg: string;
  /** 左上两行、右上两行 */
  tl?: [string, string?];
  tr?: [string, string?];
  /** 进度：共 total 项，当前第 current 项（1 起；0 = 章节卡，没有当前项） */
  total?: number;
  current?: number;
  opacity?: number;
};

export const Hud: React.FC<HudProps> = ({ fg, tl, tr, total = 0, current = 0, opacity = 0.8 }) => {
  const { W, H, k } = useGrid();
  const px = 17 * k, m = 64 * k;
  const line = (s: string | undefined, y: number, right: boolean) =>
    s ? (
      <div key={`${right}${y}`} style={{ position: "absolute", top: y - px * 0.88, [right ? "right" : "left"]: m, ...META_STYLE, fontSize: px, lineHeight: 1, letterSpacing: 3 * k, color: rgba(fg, opacity), whiteSpace: "pre" }}>
        {s}
      </div>
    ) : null;
  const ticks: React.ReactNode[] = [];
  const y = H - 58 * k, x0 = m, x1 = W - m;
  for (let i = 1; i <= total; i++) {
    const x = total > 1 ? lerp(x0, x1, (i - 1) / (total - 1)) : (x0 + x1) / 2;
    const now = i === current, done = i < current;
    ticks.push(
      <div
        key={i}
        style={{
          position: "absolute", left: Math.round(x) - (now ? 2 : 1) * k, top: y - (now ? 14 : 6) * k, width: (now ? 4 : 2) * k, height: (now ? 20 : 12) * k,
          background: rgba(fg, now ? 1 : done ? 0.75 : 0.28),
        }}
      />,
    );
  }
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {line(tl?.[0], 70 * k, false)}
      {line(tl?.[1], 96 * k, false)}
      {line(tr?.[0], 70 * k, true)}
      {line(tr?.[1], 96 * k, true)}
      {ticks}
    </AbsoluteFill>
  );
};
