// 钉在数据上的手写批注：先画不闭合的圈（18%），再拉弯曲引线（12%），再写字（70%）。
// 位置钉在数据坐标里（点的位置 + 偏移），改刻度时版面跟着数据走。
import React from "react";
import { clamp, eio, lerp, seg } from "./math";
import { heartPath, leaderPath, Pt, ringPath, wavePath } from "./geometry";
import { P, SIZE } from "./theme";
import { HandText, handLayout, PencilStroke, strokeTip } from "./Ink";

export type AnnotationSpec = {
  /** 被批注的数据点（世界坐标） */
  dot: Pt;
  /** 文字，"\n" 换行 */
  text: string;
  /** 文字基线的锚点：左对齐时是左端，右对齐时是右端 */
  at: Pt;
  align?: "left" | "right";
  /** 蓝 = 回忆、人的故事；红 = 纪录、警告 */
  color?: string;
  /** 书写时间窗 [t0, t1]（秒） */
  t0: number;
  t1: number;
  size?: number;
  /** 圈半径，默认 6 × 2.3 */
  r?: number;
  /** 句尾小涂鸦和它的时间窗 */
  doodle?: "wave" | "heart";
  doodleT?: [number, number];
  seed?: number;
};

const HOP = 0.16; // 右对齐：笔先跳到第一个字，占文字阶段的 16%

/** 批注几何 */
export const annotationGeom = (a: AnnotationSpec) => {
  const size = a.size ?? SIZE.hand, r = a.r ?? SIZE.dotR * 2.3, LH = size * 1.08;
  const lines = a.text.split("\n");
  const L = lines.map((ln, i) => handLayout(ln, a.at[0], a.at[1] + i * LH, { size, align: a.align === "right" ? "right" : "left", seed: (a.seed ?? 0) + i }));
  const tw = Math.max(...L.map((l) => l.tw));
  const left = a.align === "right" ? a.at[0] - tw : a.at[0];
  const above = a.at[1] < a.dot[1];
  const la: Pt = a.align === "right" ? [a.at[0] + 8, a.at[1] - size * 0.32] : above ? [left - 2, a.at[1] + (lines.length - 1) * LH + size * 0.12] : [left - 4, a.at[1] - size * 0.78];
  const ang = Math.atan2(la[1] - a.dot[1], la[0] - a.dot[0]);
  const lb: Pt = [a.dot[0] + Math.cos(ang) * r * 1.1, a.dot[1] + Math.sin(ang) * r];
  const nch = lines.map((l) => Array.from(l).length), tot = nch.reduce((x, y) => x + y, 0);
  const last = L[L.length - 1];
  const ring = ringPath(a.dot[0], a.dot[1], r, a.seed ?? 1);
  const lead = leaderPath(lb, la);
  const d = a.t1 - a.t0;
  const ph = { ring: [a.t0, a.t0 + d * 0.18], lead: [a.t0 + d * 0.18, a.t0 + d * 0.3], text: [a.t0 + d * 0.3, a.t1] } as const;
  const doodle = a.doodle === "wave" ? wavePath(last.left + last.tw + 14, a.at[1] + (lines.length - 1) * LH - 4, 1)
    : a.doodle === "heart" ? heartPath(last.left + last.tw + 26, a.at[1] + (lines.length - 1) * LH - 12, 1) : null;
  return { size, LH, lines, L, la, lb, nch, tot, ring, lead, ph, doodle };
};

const textU = (a: AnnotationSpec, t: number, ph: { text: readonly [number, number] }) => {
  const u = seg(t, ph.text[0], ph.text[1]);
  return a.align === "right" ? clamp((u - HOP) / (1 - HOP)) : u;
};
const lineProg = (nch: number[], tot: number, u: number) => { let acc = 0; return nch.map((n) => { const p = clamp((u * tot - acc) / n); acc += n; return p; }); };

/** 批注书写时笔尖在哪、抬多高（给 Pencil 编排用）。返回 null = 不在书写窗内 */
export const annotationTip = (a: AnnotationSpec, t: number): { p: Pt; lift: number } | null => {
  const G = annotationGeom(a), ph = G.ph;
  const end = a.doodleT ? a.doodleT[1] : a.t1;
  if (t < a.t0 || t > end) return null;
  if (a.doodleT && t >= a.doodleT[0] && G.doodle) return { p: strokeTip(G.doodle, seg(t, a.doodleT[0], a.doodleT[1]), { width: 1.7 }), lift: 0.04 };
  if (t > a.t1) return { p: G.doodle ? G.doodle[0] : G.L[G.L.length - 1].tipAt(1), lift: 0.08 };
  if (t < ph.ring[1]) return { p: strokeTip(G.ring, seg(t, ph.ring[0], ph.ring[1]), { width: 1.6 }), lift: 0.04 };
  if (t < ph.lead[1]) { const u = seg(t, ph.lead[0], ph.lead[1]); return { p: [lerp(G.lb[0], G.la[0], u), lerp(G.lb[1], G.la[1], u)], lift: 0.05 }; }
  const u0 = seg(t, ph.text[0], ph.text[1]);
  if (a.align === "right" && u0 < HOP) {
    const q = eio(u0 / HOP), st: Pt = [G.L[0].left, a.at[1] - G.size * 0.3];
    return { p: [lerp(G.la[0], st[0], q), lerp(G.la[1], st[1], q) - Math.sin(q * Math.PI) * 12], lift: 0.04 + 0.3 * Math.sin(q * Math.PI) };
  }
  const lp = lineProg(G.nch, G.tot, textU(a, t, ph));
  let i = lp.findIndex((p) => p < 1);
  if (i < 0) i = lp.length - 1;
  return { p: G.L[i].tipAt(lp[i]), lift: 0.04 + 0.05 * Math.abs(Math.sin(t * 31)) };
};

/** 批注：圈 + 引线 + 手写字（+ 涂鸦）。alpha 用来在变形时淡出 */
export const Annotation: React.FC<AnnotationSpec & { t: number; alpha?: number }> = ({ t, alpha = 1, ...a }) => {
  if (t < a.t0 || alpha <= 0) return null;
  const G = annotationGeom(a), ph = G.ph, col = a.color ?? P.blue;
  const lp = lineProg(G.nch, G.tot, textU(a, t, ph));
  return (
    <g opacity={alpha}>
      <PencilStroke pts={G.ring} color={col} width={1.6} progress={seg(t, ph.ring[0], ph.ring[1])} seed={a.seed ?? 1} passes={1} />
      {t >= ph.lead[0] ? <PencilStroke pts={G.lead} color={col} width={1.4} wobble={0.4} passes={1} progress={seg(t, ph.lead[0], ph.lead[1])} seed={(a.seed ?? 1) + 3} /> : null}
      {t >= ph.text[0] ? G.lines.map((ln, i) => lp[i] > 0 ? <HandText key={i} text={ln} x={a.at[0]} y={a.at[1] + i * G.LH} size={G.size} color={col} progress={lp[i]} align={a.align === "right" ? "right" : "left"} seed={(a.seed ?? 0) + i} /> : null) : null}
      {G.doodle && a.doodleT && t >= a.doodleT[0] ? <PencilStroke pts={G.doodle} color={col} width={1.7} passes={1} progress={seg(t, a.doodleT[0], a.doodleT[1])} seed={(a.seed ?? 1) + 9} /> : null}
    </g>
  );
};
