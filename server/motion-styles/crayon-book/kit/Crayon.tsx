// 蜡笔的基本笔：线、涂色、点涂、垫白纸、部件、蜡笔字。都放在 <Layer> 里（坐标是世界坐标）。
import React from "react";
import { measureText } from "@remotion/layout-utils";
import { useStroke } from "./context";
import { ellipse, handCircle, Pt } from "./geom";
import { clamp, hash } from "./noise";
import { fillGeom, FillOpts, lineGeom, LineOpts } from "./strokes";
import { FONT, K, PAPER } from "./theme";

export type CrayonLineProps = LineOpts & {
  pts: Pt[];
  /** 颜色，默认靛蓝 ink */
  col?: string;
  /** 抖动倍数（再乘 Layer 的） */
  boil?: number;
};

/** 一笔蜡笔线：两端收细的带子（笔压×0.62）+ 中芯（×0.45）+ 细纹（×0.3） */
export const CrayonLine: React.FC<CrayonLineProps> = ({ pts, col = K.ink, boil = 1, ...o }) => {
  const { step, amp, S, camS } = useStroke(boil);
  const g = lineGeom(pts, o, S, camS, step, amp);
  if (!g) return null;
  const p = o.p ?? 0.8;
  return (
    <g>
      <path d={g.ribbon} fill={col} opacity={p * 0.62} />
      <path d={g.core} fill={col} opacity={p * 0.45} />
      {g.streaks.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={col} strokeWidth={g.streakW} strokeLinecap="round" opacity={p * 0.3} />
      ))}
    </g>
  );
};

export type CrayonFillProps = FillOpts & {
  poly: Pt[];
  col?: string;
  boil?: number;
};

/** 涂色：之字形来回排线，行间留缝，每趟深浅不同，出界几像素 */
export const CrayonFill: React.FC<CrayonFillProps> = ({ poly, col = K.yellow, boil = 1, ...o }) => {
  const { step, amp, S, camS } = useStroke(boil);
  const g = fillGeom(poly, o, S, camS, step, amp);
  const cross = o.cross ? (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <CrayonFill poly={poly} col={col} boil={boil} {...o} cross={false} ang={(o.ang ?? 0.62) + (o.crossAng ?? 1.25)} seed={(o.seed ?? 1) + 101} p={(o.p ?? 0.62) * (o.crossP ?? 0.7)} />
  ) : null;
  if (!g) return null;
  return (
    <g>
      {g.buckets.map((b, i) => (
        <g key={i}>
          <path d={b.d} fill="none" stroke={col} strokeWidth={g.w} strokeLinecap="round" opacity={b.alpha * 0.62} />
          <path d={b.d} fill="none" stroke={col} strokeWidth={g.core} strokeLinecap="round" opacity={b.alpha * 0.3} />
        </g>
      ))}
      {cross}
    </g>
  );
};

/** 小面积实心软涂（腮红、眼珠、花心）：打圈涂满 */
export const Dab: React.FC<{ x: number; y: number; r: number; col?: string; p?: number; seed?: number; sq?: number; boil?: number; draw?: number }> = ({
  x, y, r, col = K.pink, p = 0.7, seed = 1, sq = 1, boil = 1, draw = 1,
}) => {
  const poly = handCircle(x, y, r, seed, 0, 20).map(([px, py]) => [px, y + (py - y) * sq] as Pt);
  return <CrayonFill poly={poly} col={col} p={p} gap={4.5} w={6} over={1.5} seed={seed} ang={0.5} boil={boil} draw={draw} />;
};

/** 垫白纸：在轮廓里把后面画过的线和色擦掉（先画人物、再在周围涂色的那种"留白"） */
export const Knock: React.FC<{ poly: Pt[] }> = ({ poly }) => (
  <path d={"M" + poly.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("L") + "Z"} fill={PAPER} />
);

export type PartProps = {
  poly: Pt[];
  /** 涂色参数（不给就不涂） */
  fill?: Omit<CrayonFillProps, "poly">;
  /** 描边参数（不给就不描） */
  line?: Omit<CrayonLineProps, "pts">;
  /** 挡住前面画过的（垫白纸），默认 true */
  knock?: boolean;
};

/** 一个部件：垫白纸（挡住后面的）→ 涂色 → 描边。按从后到前的顺序摆 */
export const Part: React.FC<PartProps> = ({ poly, fill, line, knock = true }) => (
  <g>
    {knock ? <Knock poly={poly} /> : null}
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    {fill ? <CrayonFill poly={poly} {...fill} /> : null}
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    {line ? <CrayonLine pts={[...poly, poly[1] ?? poly[0]]} {...line} /> : null}
  </g>
);

export type HandTextProps = {
  text: string;
  /** 基线位置（世界坐标） */
  x: number;
  y: number;
  /** 字号（世界单位），默认 56 */
  size?: number;
  weight?: number;
  col?: string;
  align?: "left" | "center" | "right";
  /** 逐字写出进度 0..1 */
  reveal?: number;
  /** 笔压（透明度），默认 1 */
  p?: number;
  seed?: number;
  boil?: number;
  /** 字距（世界单位） */
  track?: number;
  /** 每字歪斜幅度倍数，默认 1（±2°） */
  tilt?: number;
  /** 描一圈同色细边加粗笔画（世界单位），默认 size*0.03 */
  stroke?: number;
};

/** 蜡笔字：每个字歪一点、上下错一点，每 2 帧微抖，逐字写出 */
export const HandText: React.FC<HandTextProps> = ({
  text, x, y, size = 56, weight = 700, col = K.ink, align = "left", reveal = 1, p = 1, seed = 7, boil = 1, track = 0, tilt = 1, stroke,
}) => {
  const { step, amp } = useStroke(boil);
  const chars = [...text];
  const widths = chars.map((c) => measureText({ text: c, fontFamily: FONT.hand, fontSize: size, fontWeight: String(weight) }).width);
  const tw = widths.reduce((a, b) => a + b, 0) + track * Math.max(0, chars.length - 1);
  let cx = align === "left" ? x : align === "right" ? x - tw : x - tw / 2;
  const nShow = reveal * chars.length;
  const sw = stroke ?? size * 0.03;
  const unit = size / 56;
  return (
    <g>
      {chars.map((ch, i) => {
        const vis = clamp(nShow - i);
        const x0 = cx;
        cx += widths[i] + track;
        if (vis <= 0 || ch === " ") return null;
        const jx = (hash(seed + i * 3.3 + step * 1.1) - 0.5) * 1.4 * amp * unit, jy = (hash(seed + i * 7.1 + step * 2.3) - 0.5) * 1.4 * amp * unit;
        const rot = ((hash(seed + i * 1.9) - 0.5) * 0.07 * tilt + (hash(seed + i + step * 0.7) - 0.5) * 0.02 * amp) * (180 / Math.PI);
        const by = (hash(seed + i * 5.5) - 0.5) * size * 0.05;
        return (
          <text
            key={i}
            x={0}
            y={0}
            transform={`translate(${(x0 + widths[i] / 2 + jx).toFixed(2)} ${(y + by + jy).toFixed(2)}) rotate(${rot.toFixed(2)})`}
            textAnchor="middle"
            fontFamily={FONT.hand}
            fontSize={size}
            fontWeight={weight}
            fill={col}
            stroke={col}
            strokeWidth={sw}
            strokeLinejoin="round"
            opacity={p * vis}
          >
            {ch}
          </text>
        );
      })}
    </g>
  );
};

/** 手画椭圆轮廓的简写 */
export const ovalPts = (cx: number, cy: number, rx: number, ry: number, n = 48) => ellipse(cx, cy, rx, ry, n);
