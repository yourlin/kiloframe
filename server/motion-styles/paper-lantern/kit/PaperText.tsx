// 灯盒里的纸字：标题、诗、信都是剪成纸的字（金色题签纸），竖排一列一列从顶边长出来；可以配一枚小红印章。
import React from "react";
import { Sheet } from "./Sheet";
import { ACCENT, FONT, clamp, eo, seg } from "./theme";

export type PaperTitleProps = {
  /** 每一列（竖排）或每一行（横排）的文字，从右往左排（竖排）/ 从上往下排（横排） */
  lines: string[];
  /** 第一列（最右）的顶端中心，世界坐标（米） */
  x: number;
  y: number;
  z: number;
  /** 字高（米），旧版片名 .02 */
  size?: number;
  vertical?: boolean;
  /** 字的颜色（纸色），默认金色题签纸 */
  fill?: string;
  /** 字重，默认 900 */
  weight?: number;
  /** 每列开始长出的时刻（秒，镜头内）；只给一个数就是所有列一起 */
  at: number | number[];
  /** 当前时间（秒） */
  t: number;
  /** 每列长出的时长，默认 1.25 秒 */
  dur?: number;
  /** 列距倍数，默认 1.35 */
  gap?: number;
  /** 背光透光，默认 .25 */
  trans?: number;
  lit?: number;
  /** 衬底纸条颜色（给了就把字放在一条剪纸条上，背景亮时用，比如 ACCENT.boxRed、深棕） */
  paper?: string;
  /** 小红印章：文字（1–2 个字）、出现时刻 */
  seal?: { text: string; at: number };
};

/** 纸字标题：每列一张纸，从锚边（竖排是顶边、横排是左边）长出来 */
export const PaperTitle: React.FC<PaperTitleProps> = (p) => {
  const size = p.size ?? 0.02, gap = p.gap ?? 1.35, v = p.vertical !== false, dur = p.dur ?? 1.25;
  const fill = p.fill ?? ACCENT.goldPaper;
  const ats = p.lines.map((_, i) => (Array.isArray(p.at) ? p.at[i] ?? p.at[p.at.length - 1] : p.at));
  const sheets = p.lines.map((s, i) => {
    const n = [...s].length;
    const len = n * size * 1.04 + size * 0.3;
    const k = eo(seg(p.t, ats[i], ats[i] + dur));
    const w = v ? size * 1.3 : len, h = v ? len : size * 1.3;
    const cx = v ? p.x - i * size * gap : p.x + len / 2;
    const cy = v ? p.y - len / 2 : p.y - i * size * gap;
    return (
      <Sheet key={i} z={p.z} x={cx} y={cy} w={w} h={h} trans={p.trans ?? 0.25} lit={p.lit} shadow={!!p.paper}
        finish={{ rim: 0.6 }} reveal={{ from: v ? "top" : "left", k }}
        opacity={p.t >= ats[i] - 0.02 ? 1 : 0}
        draw={(x) => {
          if (p.paper) { x.fillStyle = p.paper; x.fillRect(-w / 2, -h / 2, w, h); }
          if (v) x.vtext(s, 0, len / 2 - size * 0.65, size, { fill, gap: 1.04, weight: p.weight ?? 900, font: FONT.title });
          else x.text(s, -len / 2 + size * 0.15, 0, size, { fill, weight: p.weight ?? 900, font: FONT.title, anchor: "start" });
        }} />
    );
  });
  let seal: React.ReactNode = null;
  if (p.seal) {
    const last = p.lines.length - 1;
    const n = [...p.lines[last]].length;
    const sz = size * 1.0;
    const sx = v ? p.x - last * size * gap : p.x + n * size * 1.04 + sz;
    const sy = v ? p.y - n * size * 1.04 - sz * 1.1 : p.y - last * size * gap;
    const k = eo(seg(p.t, p.seal.at, p.seal.at + 0.3));
    const chars = [...p.seal.text];
    seal = (
      <Sheet z={p.z} x={sx} y={sy} w={sz * 1.2} h={sz * 1.2} trans={0.2} lit={p.lit} shadow={false} sx={clamp(k, 0.001)} sy={clamp(k, 0.001)}
        opacity={p.t >= p.seal.at ? 1 : 0}
        draw={(x) => {
          x.fillStyle = ACCENT.seal; x.fillRect(-sz / 2, -sz / 2, sz, sz);
          const cs = chars.length > 1 ? sz * 0.4 : sz * 0.68;
          chars.forEach((c, j) => x.text(c, 0, chars.length > 1 ? sz * 0.21 - j * sz * 0.42 : 0, cs, { fill: "#f7e6c8", weight: 700, font: FONT.title }));
        }} />
    );
  }
  return (
    <>
      {sheets}
      {seal}
    </>
  );
};
