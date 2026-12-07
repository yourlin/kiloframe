// 朱印：红色方印，白文（字刻掉）或朱文（红字红框），边缘磕损、印泥不匀；盖章动画 1.35 → 1
import React from "react";
import { PAL, clamp, lerp, mulberry, ss, FONT } from "./theme";
import { useUid } from "./Print";

export type SealProps = {
  chars: string;
  /** 中心位置和印面边长（设计单位） */
  x: number; y: number; size: number;
  /** 盖章进度 0～1：0.3 秒内从 1.35 倍压到 1 倍并显出（之后保持 1） */
  p?: number;
  seed?: number; rot?: number;
  /** false = 朱文（红字红框） */
  white?: boolean;
  /** 在深色底上用 true（不用正片叠底，否则会看不见） */
  normal?: boolean;
  color?: string;
};
export const Seal: React.FC<SealProps> = ({ chars, x, y, size, p = 1, seed = 1, rot = 0, white = true, normal = false, color = PAL.beni }) => {
  const id = useUid();
  if (p <= 0) return null;
  const R = mulberry(seed * 977 + 13);
  const q: [number, number][] = [[R() * 2, R() * 2], [size - R() * 2, R() * 2.5], [size - R() * 2, size - R() * 2], [R() * 2.5, size - R() * 2]];
  const quad = q.map((v, i) => `${i ? "L" : "M"}${v[0]} ${v[1]}`).join("") + "Z";
  const cs = [...chars], n = cs.length;
  const glyphs: { c: string; x: number; y: number; s: number }[] =
    n === 1 ? [{ c: cs[0], x: 0.5, y: 0.52, s: 0.74 }]
      : n === 2 ? [{ c: cs[0], x: 0.5, y: 0.29, s: 0.46 }, { c: cs[1], x: 0.5, y: 0.73, s: 0.46 }]
        : [[0.72, 0.28], [0.72, 0.73], [0.28, 0.28], [0.28, 0.73]].slice(0, n).map(([u, v], i) => ({ c: cs[i], x: u, y: v, s: 0.4 }));
  const chips: React.ReactNode[] = [];
  for (let i = 0; i < size * 1.6; i++) {
    const ed = R() < 0.5;
    const px = ed ? (R() < 0.5 ? R() * 4 : size - R() * 4) : R() * size;
    const py = ed ? R() * size : R() < 0.5 ? R() * 4 : size - R() * 4;
    chips.push(<circle key={"a" + i} cx={px} cy={py} r={0.5 + R() * 1.8} fill="#000" opacity={0.2 + R() * 0.6} />);
  }
  for (let i = 0; i < size * 2; i++) chips.push(<circle key={"b" + i} cx={R() * size} cy={R() * size} r={0.4 + R() * 1.1} fill="#000" opacity={0.12 + R() * 0.3} />);
  const s = p < 1 ? lerp(1.35, 1, ss(clamp(p / 0.55))) : 1, a = clamp(p / 0.35) * 0.93;
  const text = (fill: string) => glyphs.map((g, i) => (
    <text key={i} x={g.x * size} y={g.y * size} fontFamily={FONT} fontWeight={900} fontSize={g.s * size} fill={fill} textAnchor="middle" dominantBaseline="central">{g.c}</text>
  ));
  return (
    <g transform={`translate(${x} ${y}) rotate(${(rot * 180) / Math.PI}) scale(${s}) translate(${-size / 2} ${-size / 2})`} opacity={a} style={{ mixBlendMode: normal ? "normal" : "multiply" }}>
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x={-8} y={-8} width={size + 16} height={size + 16}>
          {white ? <path d={quad} fill="#fff" /> : <path d={quad} fill="none" stroke="#fff" strokeWidth={size * 0.07} />}
          {white ? <g filter="url(#uk-carve)">{text("#000")}</g> : <g filter="url(#uk-carve)">{text("#fff")}</g>}
          {chips}
        </mask>
      </defs>
      <rect x={-8} y={-8} width={size + 16} height={size + 16} fill={color} mask={`url(#${id})`} />
    </g>
  );
};
