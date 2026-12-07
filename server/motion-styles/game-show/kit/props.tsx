// 道具和"游戏化数据"：记分台、计数器、价签、跟拍长高的柱状图、抢答按钮、棋子、任务图标、
// 下一关彩蛋、成绩单，以及"缩成底部小格"的位置函数。
import React from "react";
import { E, GRID, countPast, hitSq, hopY, lerp, nearestIn, seg, useT, type Grid } from "./beat";
import { GText, Typewriter, textWidth } from "./text";
import { PopIn, starPath } from "./ui";
import { FONT, K, SHADOW, SO } from "./theme";

/** 计数到目标：t0～t1 之间按 steps 级阶梯跳（每级一个拍点），返回当前数 */
export const countTo = (t: number, t0: number, t1: number, from: number, to: number, steps = 8) => {
  if (t < t0) return from;
  if (t >= t1) return to;
  const k = Math.floor(seg(t, t0, t1) * steps) / steps;
  return Math.round(lerp(from, to, E.out(k)));
};
/** 千分位 */
export const fmt = (n: number) => n.toLocaleString("en-US");

/** 记分台：梯形台身 + 墨色屏（青柠数字）+ 灯条 + 名字。原点在台底中心，高 220 */
export const Podium: React.FC<{ color: string; label: string; score: string; lit?: boolean; x?: number; y?: number; scale?: number }> = ({
  color,
  label,
  score,
  lit = false,
  x = 0,
  y = 0,
  scale = 1,
}) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    <path d="M -130 0 L 130 0 L 110 -220 L -110 -220 Z" fill={color} {...SO} />
    <rect x={-95} y={-200} width={190} height={70} rx={12} fill={K.ol} />
    <GText text={score} y={-150} size={46} fill={K.lime} stroke="none" family={FONT.round} />
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    <rect x={-110} y={-110} width={220} height={26} rx={8} fill={lit ? K.yellow : "#444"} {...SO} strokeWidth={5} />
    <GText text={label} y={-30} size={38} sw={6} family={FONT.round} />
  </g>
);

/** 计数器：墨底白边的长条，左边标签、右边青柠大数字。(x, y) 是中心 */
export const Counter: React.FC<{ label: string; value: string; x: number; y: number; w?: number; tilt?: number }> = ({
  label,
  value,
  x,
  y,
  w = 500,
  tilt = 2,
}) => (
  <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
    <rect x={-w / 2} y={-60} width={w} height={120} rx={26} fill={K.ol} stroke={K.white} strokeWidth={5} />
    <GText text={label} x={-w / 2 + 30} y={18} size={40} stroke="none" anchor="start" />
    <GText text={value} x={w / 2 - 25} y={22} size={60} fill={K.lime} stroke="none" anchor="end" family={FONT.round} />
  </g>
);

/**
 * 价签：奶油吊牌 + 穿孔 + 绳。prices 依次显示，每到一个 hits 拍点换下一个价并被"锤"一下（挤压 + 划掉旧价）。
 * (x, y) 是吊牌中心
 */
export const PriceTag: React.FC<{ prices: string[]; hits: number[]; x: number; y: number; color?: string; size?: number }> = ({
  prices,
  hits,
  x,
  y,
  color = K.cream,
  size = 90,
}) => {
  const t = useT();
  const n = Math.min(prices.length - 1, countPast(hits, t));
  const sq = hitSq(t, nearestIn(hits, t, 0, 0.35), 0.35);
  const price = prices[n];
  const w = Math.max(260, textWidth(price, size, 900, FONT.round) + 120);
  const h = size * 1.9;
  return (
    <g transform={`translate(${x} ${y}) rotate(-8) scale(${1 / Math.sqrt(sq)} ${sq})`}>
      <line x1={-w / 2 + 40} y1={0} x2={-w / 2 - 40} y2={-h} stroke={K.ol} strokeWidth={6} />
      <path
        d={`M${-w / 2 + SHADOW.banner} ${-h / 2 + 40 + SHADOW.banner} L${-w / 2 + 50 + SHADOW.banner} ${-h / 2 + SHADOW.banner} H${w / 2 + SHADOW.banner} V${h / 2 + SHADOW.banner} H${-w / 2 + 50 + SHADOW.banner} L${-w / 2 + SHADOW.banner} ${h / 2 - 40 + SHADOW.banner} Z`}
        fill={K.ol}
      />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <path d={`M${-w / 2} ${-h / 2 + 40} L${-w / 2 + 50} ${-h / 2} H${w / 2} V${h / 2} H${-w / 2 + 50} L${-w / 2} ${h / 2 - 40} Z`} fill={color} {...SO} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <circle cx={-w / 2 + 40} cy={0} r={12} fill={K.white} {...SO} strokeWidth={5} />
      <GText text={price} x={20} y={size * 0.36} size={size} fill={K.red} sw={size * 0.12} family={FONT.round} />
      {n > 0 ? (
        <GText text={prices[n - 1]} x={20} y={-h / 2 - 20} size={size * 0.42} fill={K.ol} stroke="none" family={FONT.round} />
      ) : null}
      {n > 0 ? <line x1={-60} y1={-h / 2 - 34} x2={100} y2={-h / 2 - 34} stroke={K.red} strokeWidth={8} strokeLinecap="round" /> : null}
    </g>
  );
};

export type BarItem = { label: string; value: number; color: string; t0: number };

/** 柱状图：每根柱在自己的拍点 t0 回弹长到 value（0～1 × maxH），柱顶标数字。(x, y) 是基线中心 */
export const BarChart: React.FC<{
  items: BarItem[];
  x: number;
  y: number;
  maxH?: number;
  barW?: number;
  gap?: number;
  valueText?: (v: number, i: number) => string;
}> = ({ items, x, y, maxH = 420, barW = 130, gap = 60, valueText }) => {
  const t = useT();
  const total = items.length * barW + (items.length - 1) * gap;
  return (
    <g transform={`translate(${x - total / 2} ${y})`}>
      {items.map((it, i) => {
        const p = t < it.t0 ? 0 : E.back(seg(t, it.t0, it.t0 + 0.3));
        const h = Math.max(0, it.value * maxH * p);
        const bx = i * (barW + gap);
        return (
          <g key={i}>
            {h > 1 ? <rect x={bx + SHADOW.banner} y={-h + SHADOW.banner} width={barW} height={h} rx={16} fill={K.ol} /> : null}
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            {h > 1 ? <rect x={bx} y={-h} width={barW} height={h} rx={16} fill={it.color} {...SO} /> : null}
            {t >= it.t0 && valueText ? (
              <GText text={valueText(it.value, i)} x={bx + barW / 2} y={-h - 26} size={54} sw={9} family={FONT.round} />
            ) : null}
            <GText text={it.label} x={bx + barW / 2} y={66} size={40} sw={8} />
          </g>
        );
      })}
      <line x1={-30} y1={0} x2={total + 30} y2={0} stroke={K.ol} strokeWidth={8} strokeLinecap="round" />
    </g>
  );
};

/** 抢答按钮：红色圆顶 + 灰蓝底座，presses 拍点按下（圆顶压扁）。原点在底座底边中心 */
export const Buzzer: React.FC<{ presses?: number[]; color?: string; x?: number; y?: number; scale?: number }> = ({
  presses = [],
  color = K.red,
  x = 0,
  y = 0,
  scale = 1,
}) => {
  const t = useT();
  const sq = hitSq(t, nearestIn(presses, t, 0, 0.35), 0.4);
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <g transform={`translate(0 -90) scale(${1 / Math.sqrt(sq)} ${sq})`}>
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <path d="M -100 0 C -100 -120 100 -120 100 0 Z" fill={color} {...SO} />
        <ellipse cx={-40} cy={-60} rx={18} ry={10} fill={K.white} opacity={0.8} transform="rotate(-30 -40 -60)" />
      </g>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect x={-140} y={-100} width={280} height={100} rx={20} fill={K.gray} {...SO} />
    </g>
  );
};

/** 棋子（兵 / 王） */
export const Pawn: React.FC<{ color?: string; king?: boolean; x?: number; y?: number; scale?: number }> = ({
  color = K.white,
  king = false,
  x = 0,
  y = 0,
  scale = 1,
}) => {
  const h = king ? 1.35 : 1;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path
        d={`M -26 0 L 26 0 L 20 -14 L 10 -18 C 16 ${-40 * h} 10 ${-52 * h} 0 ${-52 * h} C -10 ${-52 * h} -16 ${-40 * h} -10 -18 L -20 -14 Z`}
        fill={color}
        // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
        {...SO}
        strokeWidth={5}
      />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <circle cx={0} cy={-58 * h} r={13} fill={color} {...SO} strokeWidth={5} />
      {king ? <path d="M 0 -92 L 0 -72 M -9 -84 L 9 -84" stroke={K.ol} strokeWidth={6} strokeLinecap="round" /> : null}
    </g>
  );
};

export type TaskKind = "bug" | "mail" | "chart" | "code" | "play" | "star";
/** 任务图标：糖果色圆角方块 + 图形；doneAt 拍点盖上绿色对勾 */
export const TaskIcon: React.FC<{ kind: TaskKind; doneAt?: number; x?: number; y?: number; scale?: number }> = ({
  kind,
  doneAt,
  x = 0,
  y = 0,
  scale = 1,
}) => {
  const t = useT();
  const col = { bug: K.lime, mail: K.sky, chart: K.yellow, code: K.pink, play: K.orange, star: K.green }[kind];
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x={-62 + SHADOW.banner} y={-62 + SHADOW.banner} width={124} height={124} rx={24} fill={K.ol} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect x={-62} y={-62} width={124} height={124} rx={24} fill={col} {...SO} />
      {kind === "bug" ? (
        <>
          <ellipse cx={0} cy={6} rx={26} ry={32} fill={K.ol} />
          <path
            d="M -26 -4 L -44 -14 M 26 -4 L 44 -14 M -26 16 L -44 22 M 26 16 L 44 22 M -10 -26 L -18 -40 M 10 -26 L 18 -40"
            stroke={K.ol}
            strokeWidth={6}
            strokeLinecap="round"
          />
        </>
      ) : null}
      {kind === "mail" ? (
        <>
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <rect x={-40} y={-26} width={80} height={54} rx={6} fill={K.white} {...SO} strokeWidth={5} />
          <path d="M -40 -26 L 0 6 L 40 -26" fill="none" stroke={K.ol} strokeWidth={5} />
        </>
      ) : null}
      {kind === "chart"
        ? [
            [-26, 30],
            [0, 50],
            [26, 70],
          ].map(([bx, h]) => <rect key={bx} x={bx - 10} y={36 - h} width={20} height={h} fill={K.ol} />)
        : null}
      {kind === "code" ? <GText text="</>" y={18} size={50} fill={K.ol} stroke="none" family={FONT.round} /> : null}
      {kind === "play" ? <path d="M -18 -30 L 30 0 L -18 30 Z" fill={K.ol} /> : null}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      {kind === "star" ? <path d={starPath(5, 38, 16)} fill={K.white} {...SO} strokeWidth={5} /> : null}
      {doneAt !== undefined && t >= doneAt ? (
        <g transform={`translate(40 -40) scale(${E.back(seg(t, doneAt, doneAt + 0.2))})`}>
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <circle r={30} fill={K.green} {...SO} strokeWidth={5} />
          <path d="M -14 0 L -4 12 L 16 -12" fill="none" stroke={K.white} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ) : null}
    </g>
  );
};

/**
 * 下一关彩蛋：奶油蛋每个 cracks 拍点晃一下、多一道裂纹；hatchAt 拍点蛋壳顶飞走，children（新角色）跳出来。
 * 原点在蛋底中心，蛋高 280
 */
export const Egg: React.FC<{
  cracks: number[];
  hatchAt: number;
  label?: string;
  x?: number;
  y?: number;
  grid?: Grid;
  children?: React.ReactNode;
}> = ({ cracks, hatchAt, label = "NEXT", x = 0, y = 0, grid = GRID, children }) => {
  const t = useT();
  const n = countPast(cracks, t);
  const hatched = t >= hatchAt;
  const wob = !hatched && cracks.length && t >= cracks[0] ? Math.sin(((t - cracks[0]) / grid.B) * Math.PI * 2) * (4 + n * 2) * Math.exp(-grid.frac(t) * 4) : 0;
  const crackPaths = ["M -40 -200 L -20 -170 L -44 -140", "M 30 -220 L 50 -180 L 26 -150 L 46 -120", "M -90 -100 L -50 -110 L -30 -80 L 10 -100 L 40 -76 L 90 -96"];
  const shown = Math.min(3, Math.ceil((n / Math.max(1, cracks.length)) * 3));
  const hp = seg(t, hatchAt, hatchAt + 0.5);
  return (
    <g transform={`translate(${x} ${y})`}>
      {!hatched ? (
        <g transform={`rotate(${wob}) scale(${1 + 0.04 * Math.exp(-grid.frac(t) * 10)})`}>
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <ellipse cx={0} cy={-140} rx={110} ry={140} fill={K.cream} {...SO} />
          {crackPaths.slice(0, shown).map((d, i) => (
            <path key={i} d={d} fill="none" stroke={K.ol} strokeWidth={7} strokeLinejoin="round" />
          ))}
          <GText text={label} y={-100} size={56} fill={K.orange} sw={8} family={FONT.round} />
        </g>
      ) : (
        <>
          <g transform={`translate(0 ${-40 * E.back(seg(t, hatchAt, hatchAt + 0.3)) + hopY(t, 20, grid)})`}>{children}</g>
          {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
          <path d="M -110 -130 L -90 -100 L -50 -110 L -30 -80 L 10 -100 L 40 -76 L 90 -96 L 110 -130 C 110 -40 70 0 0 0 C -70 0 -110 -40 -110 -130 Z" fill={K.cream} {...SO} />
          {hp < 1 ? (
            <path
              d="M -110 -130 C -110 -240 110 -240 110 -130 L 90 -96 L 40 -76 L 10 -100 L -30 -80 L -50 -110 L -90 -100 Z"
              fill={K.cream}
              // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
              {...SO}
              transform={`translate(${300 * hp} ${-500 * Math.sin(hp * Math.PI * 0.8)}) rotate(${hp * 200})`}
            />
          ) : null}
        </>
      )}
    </g>
  );
};

/**
 * 成绩单：奶油大卡（1520×600，r40，描 10）+ 标题 + 打字机逐行（每字 1/8 拍）+ 星形评级章。
 * lineAt[i] 是第 i 行开始打字的时间；gradeAt 评级章弹出。(x, y) 是卡片中心
 */
export const ReportCard: React.FC<{
  title: string;
  lines: string[];
  lineAt: number[];
  grade: string;
  gradeAt: number;
  t0: number;
  t1?: number;
  x: number;
  y: number;
  scale?: number;
  grid?: Grid;
}> = ({ title, lines, lineAt, grade, gradeAt, t0, t1 = Infinity, x, y, scale = 1, grid = GRID }) => {
  const t = useT();
  return (
    <PopIn t0={t0} t1={t1} x={x} y={y} rot={-1}>
      <g transform={`scale(${scale})`}>
        <rect x={-760 + SHADOW.card} y={-300 + SHADOW.card} width={1520} height={600} rx={40} fill={K.ol} />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <rect x={-760} y={-300} width={1520} height={600} rx={40} fill={K.cream} {...SO} strokeWidth={10} />
        <GText text={title} x={-700} y={-210} size={64} fill={K.ol} stroke="none" anchor="start" />
        <line x1={-700} y1={-180} x2={700} y2={-180} stroke={K.ol} strokeWidth={6} strokeLinecap="round" strokeDasharray="2 18" />
        {lines.map((l, i) => (
          <Typewriter key={i} text={l} t0={lineAt[i] ?? Infinity} per={grid.B / 8} x={-700} y={-90 + i * 90} size={50} />
        ))}
        {t >= gradeAt ? (
          <g transform={`translate(560 170) rotate(-10) scale(${E.back(seg(t, gradeAt, gradeAt + 0.25)) * (1 + 0.03 * Math.sin(t * 6))})`}>
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            <path d={starPath(12, 190, 140)} fill={K.yellow} {...SO} strokeWidth={9} />
            <GText text={grade} y={grade.length > 3 ? 34 : 44} size={grade.length > 3 ? 100 : 130} fill={K.red} sw={18} family={FONT.round} />
          </g>
        ) : null}
      </g>
    </PopIn>
  );
};

/**
 * 缩成小格：一个片段在 [t1-0.2, t1] 里从 from 缩到 slot（0.27 倍，easeInOut），之后停在格子里每拍小跳。
 * 返回 {x, y, s}，给 <g transform> 用；t1 之前停在 from、1 倍
 */
export const toSlot = (t: number, t1: number, from: [number, number], slot: [number, number], s = 0.27, hop = 12, grid: Grid = GRID) => {
  if (t < t1 - 0.2) return { x: from[0], y: from[1], s: 1 };
  if (t < t1) {
    const q = E.io(seg(t, t1 - 0.2, t1));
    return { x: lerp(from[0], slot[0], q), y: lerp(from[1], slot[1], q), s: lerp(1, s, q) };
  }
  return { x: slot[0], y: slot[1] + hopY(t, hop, grid), s };
};

/**
 * 透视桌台：梯形木桌面（近大远小）+ 前沿厚边 + 两条桌腿，给道具一个"站在桌上"的纵深。
 * (x, y) 是桌面前沿中点；w 是前沿宽度。返回的桌面四角可以用 tablePoint 取点放道具
 */
export const Table: React.FC<{ x: number; y: number; w?: number; depth?: number; top?: string; edge?: string; children?: React.ReactNode }> = ({
  x,
  y,
  w = 880,
  depth = 200,
  top = K.woodD,
  edge = K.wood,
  children,
}) => {
  const tw = w * 0.91;
  return (
    <g transform={`translate(${x} ${y})`}>
      {[-w / 2 + 50, w / 2 - 80].map((lx) => (
        // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
        <rect key={lx} x={lx} y={40} width={30} height={120} fill={K.woodD} {...SO} />
      ))}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <polygon points={`${-tw / 2},${-depth} ${tw / 2},${-depth} ${w / 2},0 ${-w / 2},0`} fill={top} {...SO} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect x={-w / 2} y={0} width={w} height={40} fill={edge} {...SO} />
      {children}
    </g>
  );
};
/** 桌面上的点：u 横向 0～1，v 纵深 0（后沿）～1（前沿），返回相对桌子原点的坐标 */
export const tablePoint = (u: number, v: number, w = 880, depth = 200): [number, number] => {
  const tw = w * 0.91;
  const half = lerp(tw, w, v) / 2;
  return [lerp(-half, half, u), lerp(-depth, 0, v)];
};
