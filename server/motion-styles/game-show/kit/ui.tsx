// 游戏 UI：硬影卡片、星爆、判定字、年份横幅、关卡卡、名牌、印章、对话气泡。
// 所有时间参数都是秒（从所在 Sequence 开头算）。
import React from "react";
import { E, GRID, hopY, lerp, seg, useT, type Grid } from "./beat";
import { useStage, Stripes } from "./stage";
import { GText, textWidth, fitSize } from "./text";
import { FONT, K, SHADOW, SO, SETS, type SetLook, type SetName } from "./theme";

/** n 角星路径（外半径 r1，内半径 r2） */
export const starPath = (n: number, r1: number, r2: number) => {
  let d = "";
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    d += `${i ? "L" : "M"}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  }
  return d + "Z";
};

/** 心形路径 */
export const heartPath = (s = 1) =>
  `M0 ${30 * s}C${-40 * s} 0 ${-50 * s} ${-30 * s} ${-25 * s} ${-45 * s}C${-10 * s} ${-52 * s} 0 ${-40 * s} 0 ${-30 * s}C0 ${-40 * s} ${10 * s} ${-52 * s} ${25 * s} ${-45 * s}C${50 * s} ${-30 * s} ${40 * s} 0 0 ${30 * s}Z`;

/** 硬影圆角框：先画偏移 shadow 的墨色块，再画描边的色块。x, y 是左上角 */
export const ShadowBox: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  fill: string;
  shadow?: number;
  sw?: number;
}> = ({ x, y, w, h, r = 24, fill, shadow = SHADOW.banner, sw = 7 }) => (
  <g>
    {shadow ? <rect x={x + shadow} y={y + shadow} width={w} height={h} rx={r} fill={K.ol} /> : null}
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} {...SO} strokeWidth={sw} />
  </g>
);

/** 打击星爆：8 角星 + 扩散白环 + 8 条墨色速度线，t0 起 0.3 秒 */
export const Burst: React.FC<{ x: number; y: number; t0: number; color?: string; size?: number }> = ({
  x,
  y,
  t0,
  color = K.yellow,
  size = 1,
}) => {
  const t = useT();
  const p = (t - t0) / 0.3;
  if (p < 0 || p > 1) return null;
  return (
    <g transform={`translate(${x} ${y}) rotate(${p * 30}) scale(${size * (0.55 + 0.7 * E.out(p))})`} opacity={1 - p * p}>
      <circle r={50 + 60 * p} fill="none" stroke={K.white} strokeWidth={10 * (1 - p)} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <path d={starPath(8, 70, 28)} fill={color} {...SO} strokeWidth={6} />
      <g stroke={K.ol} strokeWidth={7} strokeLinecap="round">
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2 + 0.2;
          return <line key={i} x1={Math.cos(a) * 90} y1={Math.sin(a) * 90} x2={Math.cos(a) * 130} y2={Math.sin(a) * 130} />;
        })}
      </g>
    </g>
  );
};

/** 判定字：t0 起 0.25 秒回弹弹出，倾斜 -6°，dur 秒内上漂 20px，最后 0.2 秒淡出 */
export const Judge: React.FC<{
  word: string;
  t0: number;
  x?: number;
  y?: number;
  color?: string;
  dur?: number;
  size?: number;
  tilt?: number;
}> = ({ word, t0, x, y, color = K.pink, dur = 1.0, size = 120, tilt = -6 }) => {
  const t = useT();
  const s = useStage();
  if (t < t0 || t > t0 + dur) return null;
  const sz = fitSize(word, size, s.W * 0.86);
  return (
    <g
      transform={`translate(${x ?? s.cx} ${(y ?? s.judgeY) - 20 * E.out(seg(t, t0, t0 + dur))}) rotate(${tilt}) scale(${E.back(seg(t, t0, t0 + 0.25))})`}
      opacity={1 - seg(t, t0 + dur - 0.2, t0 + dur)}
    >
      <GText text={word} y={sz * 0.36} size={sz} fill={color} sw={sz * 0.15} family={FONT.round} />
    </g>
  );
};

/** 年份横幅：左上的贴纸。t0 起从左回弹滑入（0.35 秒，-6°→-1.5°），t1 前 0.2 秒向上抬出 */
export const Banner: React.FC<{
  year: string;
  name: string;
  sub?: string;
  color: string;
  t0: number;
  t1: number;
  x?: number;
  y?: number;
}> = ({ year, name, sub = "", color, t0, t1, x, y }) => {
  const t = useT();
  const s = useStage();
  if (t < t0 || t >= t1) return null;
  const k = s.portrait ? 0.8 : 1;
  const yw = textWidth(year, 64, 900, FONT.round);
  const nw = textWidth(name, 54);
  const sw = textWidth(sub, 34);
  const W = Math.max(yw + 26 + nw, sw) + 64;
  const H = sub ? 158 : 110;
  const pin = E.back(seg(t, t0, t0 + 0.35));
  const pout = E.in(seg(t, t1 - 0.2, t1));
  const bx = x ?? s.banner.x;
  const by = y ?? s.banner.y;
  return (
    <g transform={`translate(${lerp(-W - 200, bx, pin)} ${by - 260 * pout}) rotate(${lerp(-6, -1.5, pin)}) scale(${k})`}>
      <ShadowBox x={0} y={0} w={W} h={H} r={24} fill={color} />
      <GText text={year} x={32} y={74} size={64} sw={12} anchor="start" family={FONT.round} />
      <GText text={name} x={32 + yw + 26} y={72} size={54} sw={12} anchor="start" />
      {sub ? <GText text={sub} x={34} y={128} size={34} fill={K.ol} stroke="none" anchor="start" /> : null}
    </g>
  );
};

/** 名牌药丸：墨底白字，白色 4px 边。(x, y) 是药丸顶边中点 */
export const NameTag: React.FC<{ name: string; x?: number; y?: number; color?: string; size?: number }> = ({
  name,
  x = 0,
  y = 16,
  color = K.ol,
  size = 34,
}) => {
  const w = textWidth(name, size, 900, FONT.round) + size * 1.06;
  const h = size * 1.47;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={-w / 2} y={0} width={w} height={h} rx={h / 2} fill={color} stroke={K.white} strokeWidth={4} />
      <GText text={name} y={h * 0.72} size={size} stroke="none" family={FONT.round} />
    </g>
  );
};

/** 药丸标签（GAME N 一类）：色底描边 + 白色描边字。(x, y) 是中心 */
export const Pill: React.FC<{ text: string; x?: number; y?: number; color: string; size?: number }> = ({
  text,
  x = 0,
  y = 0,
  color,
  size = 52,
}) => {
  const w = textWidth(text, size, 900, FONT.round) + 60;
  const h = size * 1.54;
  return (
    <g transform={`translate(${x} ${y})`}>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill={color} {...SO} />
      <GText text={text} y={size * 0.36} size={size} sw={size * 0.19} family={FONT.round} />
    </g>
  );
};

export type LevelCardProps = {
  /** 药丸里的字："GAME 1"、"ROUND 2"、"第 3 关" */
  num: string;
  /** 关卡名（按 720 像素宽自动缩，最大 150） */
  name: string;
  /** 年份或标签（关卡色描边字） */
  tag?: string;
  /** 布景（卡片色 = 布景色） */
  set: SetName | SetLook;
  /** 左侧跟拍跳的小图标（SVG，原点在中心，约 200×200） */
  icon?: React.ReactNode;
  /** 卡片飞入时间、离开时间（秒）；一般正好一小节 */
  t0?: number;
  t1?: number;
  grid?: Grid;
};

/**
 * 关卡卡（1 小节）：整屏布景 + 滚动斜条纹，奶油卡片从右侧回弹飞入（0.25 秒，8°→-2°），
 * 最后 0.18 秒向左加速飞出；每拍卡片轻轻一胀，图标每拍小跳。
 */
export const LevelCard: React.FC<LevelCardProps> = ({ num, name, tag, set, icon, t0 = 0, t1 = 1.6, grid = GRID }) => {
  const t = useT();
  const s = useStage();
  const look: SetLook = typeof set === "string" ? SETS[set] : set;
  const k = Math.min(1, (s.W * 0.9) / 1240);
  const pin = E.back(seg(t, t0, t0 + 0.25));
  const pout = E.in(seg(t, t1 - 0.18, t1));
  const px = lerp(s.W + 1640, s.cx, pin) - (s.W + 280) * pout;
  const sc = k * (1 + 0.03 * Math.exp(-grid.frac(t) * 7));
  const nsz = Math.min(150, fitSize(name, 150, icon ? 720 : 1000));
  const nx = icon ? 150 : 0;
  return (
    <g>
      <rect x={0} y={0} width={s.W} height={s.H} fill={look.bg} />
      <Stripes color={look.pattern.startsWith("rgba") ? "rgba(255,255,255,0.18)" : look.pattern} w={70} angle={-25} scroll={300} />
      <g transform={`translate(${px} ${s.cy}) rotate(${lerp(8, -2, pin)}) scale(${sc})`}>
        <rect x={-620 + SHADOW.card} y={-230 + SHADOW.card} width={1240} height={460} rx={50} fill={K.ol} />
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        <rect x={-620} y={-230} width={1240} height={460} rx={50} fill={K.cream} {...SO} strokeWidth={10} />
        <Pill text={num} y={-230} color={look.bg} />
        {icon ? (
          <g transform={`translate(-450 ${30 + hopY(t, 26, grid)}) rotate(${Math.sin((t / grid.B) * Math.PI) * 6})`}>{icon}</g>
        ) : null}
        <GText text={name} x={nx} y={tag ? 40 : 60} size={nsz} fill={K.ol} stroke="none" />
        {tag ? <GText text={tag} x={nx} y={140} size={56} fill={look.bg} sw={5} family={FONT.round} /> : null}
      </g>
    </g>
  );
};

/** 印章：t0 前 0.09 秒从 2.6 倍砸下（ease-in），落下后小回弹；红色双线框 */
export const Stamp: React.FC<{ text: string; t0: number; x: number; y: number; rot?: number; size?: number; color?: string }> = ({
  text,
  t0,
  x,
  y,
  rot = -12,
  size = 90,
  color = K.red,
}) => {
  const t = useT();
  if (t < t0 - 0.09) return null;
  const p = seg(t, t0 - 0.09, t0);
  const after = Math.max(0, t - t0);
  const bounce = 1 + 0.05 * Math.sin(after * 30) * Math.exp(-after * 9);
  const bw = Math.max(8, size * 0.07);
  const w = textWidth(text, size) + size * 0.5;
  const h = size * 1.5;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${lerp(2.6, 1, E.in(p)) * bounce})`} opacity={p < 1 ? 0.3 + 0.7 * p : 0.95}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={size * 0.2} fill="none" stroke={color} strokeWidth={bw} />
      <rect
        x={-w / 2 + bw * 1.8}
        y={-h / 2 + bw * 1.8}
        width={w - bw * 3.6}
        height={h - bw * 3.6}
        rx={size * 0.1}
        fill="none"
        stroke={color}
        strokeWidth={bw * 0.35}
      />
      <GText text={text} y={size * 0.36} size={size} fill={color} stroke="none" />
    </g>
  );
};

/** 对话气泡：白底描边圆角框 + 小尾巴，t0 起回弹弹出。(x, y) 是中心；tail 是尾巴方向 */
export const Bubble: React.FC<{
  text: string;
  t0: number;
  t1?: number;
  x: number;
  y: number;
  size?: number;
  fill?: string;
  tail?: "left" | "right" | "down";
  tilt?: number;
}> = ({ text, t0, t1 = Infinity, x, y, size = 70, fill = K.white, tail = "left", tilt = -4 }) => {
  const t = useT();
  if (t < t0 || t >= t1) return null;
  const w = textWidth(text, size) + size * 1.2;
  const h = size * 1.6;
  const tp =
    tail === "left"
      ? `M${-w / 2 + 30} ${h / 2 - 6} L${-w / 2 - 30} ${h / 2 + 40} L${-w / 2 + 80} ${h / 2 - 6} Z`
      : tail === "right"
        ? `M${w / 2 - 30} ${h / 2 - 6} L${w / 2 + 30} ${h / 2 + 40} L${w / 2 - 80} ${h / 2 - 6} Z`
        : `M-30 ${h / 2 - 6} L0 ${h / 2 + 50} L30 ${h / 2 - 6} Z`;
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${E.back(seg(t, t0, t0 + 0.2))})`}>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <path d={tp} fill={fill} {...SO} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h * 0.28} fill={fill} {...SO} />
      <path d={tp} fill={fill} />
      <GText text={text} y={size * 0.36} size={size} fill={K.ol} stroke="none" />
    </g>
  );
};

/** 一个"出现"包装：t0 起 d 秒回弹放大到 1，t1 前 0.18 秒加速缩没（没有淡入） */
export const PopIn: React.FC<{ t0: number; t1?: number; x?: number; y?: number; rot?: number; d?: number; children?: React.ReactNode }> = ({
  t0,
  t1 = Infinity,
  x = 0,
  y = 0,
  rot = 0,
  d = 0.3,
  children,
}) => {
  const t = useT();
  if (t < t0 || t >= t1) return null;
  const sc = E.back(seg(t, t0, t0 + d)) * (Number.isFinite(t1) ? 1 - E.in(seg(t, t1 - 0.18, t1)) : 1);
  return <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${sc})`}>{children}</g>;
};

