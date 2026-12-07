// 摄像机 OSD：● REC（左上）、电池（右上）、时间码和日期（右下）、磁带计数（左下，可选）、字幕机片名（中间，大号点阵，逐字出现）。
// 点阵字、黑描边。OSD 是电子叠加，不经过镜头（没有桶形畸变和暗角），但和画面一起糊一点、跟着跟踪撕裂错一下。
import React from "react";
import { useFontsReady } from "./fonts";
import { CJK_ADV, CJK_DOT, dotWidth, glyph } from "./bitmap";
import { BR } from "./theme";
import { hash } from "./util";
import type { Rect } from "./TapeCanvas";

/** 一行点阵字（坐标单位 = 磁带像素，720×540 画布） */
const DotText: React.FC<{ s: string; x: number; y: number; dot: number; color?: string; outline?: boolean }> = ({ s, x, y, dot, color = BR.osd, outline = true }) => {
  const rects: React.ReactNode[] = [];
  let cx = x;
  let k = 0;
  for (const ch of s) {
    const g = glyph(ch);
    const d = g.cjk ? dot * CJK_DOT : dot;
    const oy = g.cjk ? y - dot * 2 : y;
    for (const r of g.runs) rects.push(<rect key={k++} x={cx + r.c * d} y={oy + r.r * d} width={r.n * d} height={d} />);
    cx += g.cjk ? dot * CJK_ADV : dot * 6;
  }
  const o = Math.max(1, dot * 0.5);
  return (
    <g>
      {outline
        ? [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]].map(([dx, dy], i) => (
            <g key={i} transform={`translate(${dx * o},${dy * o})`} fill="rgba(0,0,0,.85)">
              {rects}
            </g>
          ))
        : null}
      <g fill={color}>{rects}</g>
    </g>
  );
};

export type OSDProps = {
  /** 磁带画面的位置（和 TapeShot 给的一致） */
  rect: Rect;
  /** 显示 OSD（开机前、REC 熄灭 0.22 s 后不显示） */
  on: boolean;
  /** 正在录：显示 ● REC */
  rec: boolean;
  /** 时间码，例 "PM 11:58"；点阵只有大写字母、数字和 : . - / ( ) % ! ? , + # ×，中文会栅格化 */
  clock?: string;
  /** 日期，例 "SEP.27.1996" */
  date?: string;
  /** 电量格数 0～3；blink = 每 0.5 s 闪一次（快没电） */
  battery?: number;
  batteryBlink?: boolean;
  /** 磁带计数（左下），例 "0:12:41" */
  counter?: string;
  /** 字幕机片名：每行一项（拉丁 ≤ 18 字符，中文 ≤ 8 字） */
  title?: string[];
  /** 片名已经打出几个字（逐字出现，原片 16 字/秒），不写 = 全部 */
  titleChars?: number;
  /** 当前秒（电池闪烁用） */
  t: number;
  /** 跟踪撕裂强度 0～1（OSD 跟着横向错一下） */
  track?: number;
  noiseFrame?: number;
};

export const OSD: React.FC<OSDProps> = (p) => {
  useFontsReady();
  if (!p.on) return null;
  const W = BR.tapeW;
  const H = BR.tapeH;
  const s = 3;
  const jx = (p.track ?? 0) > 0.05 ? (hash((p.noiseFrame ?? 0) * 3.3) - 0.5) * 18 * (p.track ?? 0) : 0;
  const showBat = p.battery != null && !(p.batteryBlink && Math.floor(p.t * 2) % 2);
  const sc = p.rect.w / W;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width={p.rect.w}
      height={p.rect.h}
      style={{ position: "absolute", left: p.rect.x, top: p.rect.y, filter: `blur(${(0.55 * sc).toFixed(2)}px)`, overflow: "hidden" }}
    >
      <g transform={`translate(${jx},0)`}>
        {p.rec ? (
          <g>
            <circle cx={58} cy={55} r={10} fill="rgba(0,0,0,.85)" />
            <circle cx={58} cy={55} r={8.5} fill={BR.rec} />
            <DotText s="REC" x={76} y={45} dot={s} />
          </g>
        ) : null}
        {showBat ? (
          <g>
            <rect x={W - 120} y={42} width={58} height={26} fill="rgba(0,0,0,.85)" />
            <rect x={W - 64} y={49} width={8} height={12} fill="rgba(0,0,0,.85)" />
            <rect x={W - 118} y={44} width={54} height={22} fill={BR.osd} />
            <rect x={W - 64} y={51} width={5} height={8} fill={BR.osd} />
            <rect x={W - 115} y={47} width={48} height={16} fill="#111" />
            {Array.from({ length: Math.max(0, Math.min(3, p.battery ?? 0)) }, (_, k) => (
              <rect key={k} x={W - 113 + k * 16} y={49} width={12} height={12} fill={BR.osd} />
            ))}
          </g>
        ) : null}
        {p.clock ? <DotText s={p.clock} x={W - 50 - dotWidth(p.clock) * s} y={H - 92} dot={s} /> : null}
        {p.date ? <DotText s={p.date} x={W - 50 - dotWidth(p.date) * s} y={H - 58} dot={s} /> : null}
        {p.counter ? <DotText s={p.counter} x={48} y={H - 58} dot={s} /> : null}
        {p.title
          ? (() => {
              const ts = 7;
              const n = p.titleChars ?? 999;
              let k = 0;
              return p.title.map((ln, i) => {
                const chars = [...ln];
                const vis = chars.slice(0, Math.max(0, Math.min(chars.length, n - k))).join("");
                k += chars.length;
                const w = dotWidth(ln) * ts;
                return <DotText key={i} s={vis} x={(W - w) / 2} y={H * 0.36 + i * 96 - (p.title!.length - 1) * 48} dot={ts} color="#fbfbf2" />;
              });
            })()
          : null}
      </g>
    </svg>
  );
};
