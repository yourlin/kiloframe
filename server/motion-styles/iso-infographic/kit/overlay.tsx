// 覆盖层（屏幕空间）的信息图部件：标注针、引线、术语卡、大数字、Isotype 图标阵、进度条、路线图、
// 跟踪圈、圆形放大窗、剖切虚线、页眉、图例卡。每个部件自己是一张全画幅透明 SVG，可以放在任何地方；
// 用 pos（世界坐标）时要放在 <IsoScene> 里，用 screen（像素坐标）时随便放。
import React, { useId } from "react";
import { IsoCamera, V2, partial, pstr } from "./engine";
import { cnFont, numFont, textWidth } from "./fonts";
import { ICONS, IconName, IconProps, CubeIcon } from "./icons";
import { EASE, Reveal, TIMING, clamp, countUp, fmtNum, lerp, part, prog, reveal, useSceneTime } from "./motion";
import { Place, renderWorld, usePlace, useIso, HatchDefs } from "./scene";
import { useVideoConfig } from "remotion";
import { C30, CN, ColorInput, H, HALO, INK, INK_SOFT, NUM, PAL, PAPER, SAFE, TAU, Tri, TYPE, W, toTri } from "./theme";

const sid = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "");
/** 全画幅透明 SVG 容器 */
export const OverlaySvg: React.FC<{ children?: React.ReactNode; opacity?: number }> = ({ children, opacity }) => (
  <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, overflow: "visible", opacity, pointerEvents: "none" }}>
    {children}
  </svg>
);

// ---------------------------------------------------------------------
// 文字
// ---------------------------------------------------------------------
export type HaloTextProps = {
  x: number;
  y: number;
  children: string;
  size?: number;
  weight?: number;
  /** cn 中文（默认）/ num 数字英文（Jost） */
  font?: "cn" | "num";
  color?: string;
  anchor?: "start" | "middle" | "end";
  /** 字距（px） */
  track?: number;
  /** 米色光晕宽度（px），0 关闭；默认约字号的 0.2 */
  halo?: number;
  opacity?: number;
};
/** SVG 文字 + 米色光晕（压在任何颜色上都看得清）。只能放在 SVG 里 */
export const HaloText: React.FC<HaloTextProps> = ({ x, y, children, size = TYPE.label, weight = 500, font = "cn", color = INK, anchor = "start", track = 0, halo, opacity }) => {
  const hw = halo ?? Math.max(6, size * 0.2);
  return (
    <text x={x} y={y} fontFamily={font === "num" ? NUM : CN} fontWeight={weight} fontSize={size} textAnchor={anchor} letterSpacing={track} fill={color} opacity={opacity} stroke={hw > 0 ? HALO : "none"} strokeWidth={hw} strokeLinejoin="round" paintOrder="stroke">
      {children}
    </text>
  );
};

/** 小等距立方（图例色块） */
export const LegendCube: React.FC<{ x: number; y: number; s?: number; color?: ColorInput }> = ({ x, y, s = 11, color = PAL.red }) => {
  const T = toTri(color), c = s * C30;
  return (
    <g>
      <polygon points={`${x},${y - s} ${x + c},${y - s / 2} ${x},${y} ${x - c},${y - s / 2}`} fill={T[0]} />
      <polygon points={`${x - c},${y - s / 2} ${x},${y} ${x},${y + s} ${x - c},${y + s / 2}`} fill={T[1]} />
      <polygon points={`${x + c},${y - s / 2} ${x},${y} ${x},${y + s} ${x + c},${y + s / 2}`} fill={T[2]} />
    </g>
  );
};

// ---------------------------------------------------------------------
// 标注针
// ---------------------------------------------------------------------
export type IsoLabelProps = Place &
  Reveal & {
    /** 标题（关键词，不抄整句旁白） */
    title?: string;
    /** 数字（字符串，自己格式化；要滚动用 count） */
    num?: string;
    /** 数字滚动：从 0 数到 to（at 开始，dur 秒） */
    count?: { to: number; decimals?: number; dur?: number; from?: number };
    unit?: string;
    /** 1 文字在右、-1 在左；按镜头选，别让文字盖住主体 */
    dir?: 1 | -1;
    /** 竖引线长度（px），默认 120；负数 = 向下 */
    up?: number;
    /** 横线长度（px），默认 56 */
    len?: number;
    /** 圆点中心色，默认墨色；主体用 PAL.red[1] */
    dot?: string;
    titleSize?: number;
    numSize?: number;
    /** 文字下方再放一排 Isotype 图标 */
    icons?: Omit<IsotypeRowProps, "x" | "y" | "dir">;
  };
/** 标注针：圆点 → 竖引线 → 横线 → 标题 / 数字 + 单位，依次画出（at 秒开始，约 0.5 秒） */
export const IsoLabel: React.FC<IsoLabelProps> = (p) => {
  const { t } = useSceneTime();
  const [ax, ay] = usePlace(p, "IsoLabel");
  const id = sid(useId());
  const { a, fade, alive } = reveal(t, p, TIMING.pin);
  if (!alive) return null;
  const up = p.up ?? 120, dir = p.dir ?? 1, len = p.len ?? 56;
  // 四段各占 pin 的 35%～40%（0.7 秒下 0.25～0.28 秒），互相重叠：圆点 → 竖线 → 横线 → 文字
  const s1 = part(a, 0, 0.36, EASE.out), s2 = part(a, 0.2, 0.6, EASE.out), s3 = part(a, 0.45, 0.8, EASE.out), s4 = part(a, 0.6, 1, EASE.soft);
  const ts = p.titleSize ?? TYPE.label, ns = p.numSize ?? TYPE.num;
  const tx = ax + dir * (len + 12), ty = ay - up;
  const pts: number[][] = [[ax, ay]];
  if (s2 > 0) pts.push([ax, ay - up * s2]);
  if (s3 > 0) pts.push([ax + dir * len * s3, ay - up]);
  const R = Math.max(0, 7 * EASE.back(s1));
  const num = p.count ? fmtNum(countUp(t, p.count.to, p.at ?? 0, p.count.dur ?? TIMING.count, p.count.from ?? 0), p.count.decimals ?? 0) : p.num;
  const uSize = Math.round(ns * 0.5);
  const nw = num ? textWidth(num, numFont(ns)) : 0;
  const uw = p.unit ? textWidth(p.unit, cnFont(uSize, 500)) + 10 : 0;
  const anchor = dir > 0 ? "start" : "end";
  const titleY = up >= 0 ? ty - 12 : ty + ts + 4;
  const numY = up >= 0 ? ty + ns + 2 : ty + ts + ns + 14;
  const wv = 900 * s4;
  return (
    <OverlaySvg opacity={fade}>
      {s2 > 0 ? <polyline points={pstr(pts)} fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /> : null}
      <circle cx={ax} cy={ay} r={R} fill={PAPER} stroke={INK} strokeWidth={2} />
      <circle cx={ax} cy={ay} r={R * 0.42} fill={p.dot ?? INK} />
      {s4 > 0 ? (
        <g>
          <defs>
            <clipPath id={`${id}c`}>
              <rect x={dir > 0 ? tx - 6 : tx + 6 - wv} y={ty - 90} width={wv} height={260 + (p.icons ? 200 : 0)} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${id}c)`}>
            {p.title ? <HaloText x={tx} y={titleY} size={ts} weight={700} anchor={anchor} track={1}>{p.title}</HaloText> : null}
            {num ? <HaloText x={dir > 0 ? tx : tx - uw} y={numY} size={ns} weight={400} font="num" anchor={anchor}>{num}</HaloText> : null}
            {p.unit ? <HaloText x={dir > 0 ? tx + nw + 10 : tx} y={numY} size={uSize} weight={500} anchor={anchor}>{p.unit}</HaloText> : null}
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            {p.icons ? <IsotypeRowInner {...p.icons} x={tx} y={numY + 18} dir={dir} t={t} /> : null}
          </g>
        </g>
      ) : null}
    </OverlaySvg>
  );
};

export type LeaderProps = Reveal & { from: Place; to: V2; dot?: boolean };
/** 引线：从世界点（带圆点）画到屏幕点，先于它引出的东西出现 */
export const Leader: React.FC<LeaderProps> = (p) => {
  const { t } = useSceneTime();
  const [ax, ay] = usePlace(p.from, "Leader");
  const { a, fade, alive } = reveal(t, p, 0.4);
  if (!alive) return null;
  const l = EASE.out(a);
  return (
    <OverlaySvg opacity={fade}>
      <line x1={ax} y1={ay} x2={lerp(ax, p.to[0], l)} y2={lerp(ay, p.to[1], l)} stroke={INK} strokeWidth={2} strokeLinecap="round" />
      {p.dot !== false ? (
        <>
          <circle cx={ax} cy={ay} r={6 * EASE.back(clamp(a * 3))} fill={PAPER} stroke={INK} strokeWidth={2} />
          <circle cx={ax} cy={ay} r={2.6} fill={INK} />
        </>
      ) : null}
    </OverlaySvg>
  );
};

// ---------------------------------------------------------------------
// 术语卡
// ---------------------------------------------------------------------
export type TermCardProps = Reveal & {
  /** 术语 */
  term: string;
  /** 一句白话解释（≤ 15 字） */
  plain?: string;
  /** 卡片位置：x, y（像素）；anchor 决定这是哪个点，默认 center */
  x: number;
  y: number;
  anchor?: "center" | "left" | "right";
  /** 图例小方块的颜色 = 这个术语在画面里的颜色角色 */
  chip?: ColorInput;
  /** 引线指向画面里的东西（先画引线再出卡） */
  pointTo?: Place;
  /** 术语字号，默认 50 */
  size?: number;
};
/** 术语卡：米色圆角卡 + 墨线边框（先画边框）+ 小方块图例 + 术语 + 一句白话（从左到右擦出） */
export const TermCard: React.FC<TermCardProps> = (p) => {
  const { t } = useSceneTime();
  const iso = useIso();
  const id = sid(useId());
  const lead = p.pointTo ? 0.3 : 0;
  const { a, fade, alive } = reveal(t, { at: (p.at ?? 0) + lead, out: p.out }, TIMING.card);
  const la = p.pointTo ? prog(t, p.at ?? 0, 0.35, EASE.out) : 0;
  if (!alive && la <= 0) return null;
  if (p.plain && [...p.plain].length > 15) console.warn(`[iso-kit] TermCard「${p.term}」的白话超过 15 字：${p.plain}`);
  const ts = p.size ?? 50, ms = TYPE.body;
  const w1 = textWidth(p.term, cnFont(ts, 700)), w2 = p.plain ? textWidth(p.plain, cnFont(ms, 500)) : 0;
  const w = Math.max(w1 + 86, w2 + 52), h = p.plain ? 150 : 92;
  const x = p.anchor === "left" ? p.x : p.anchor === "right" ? p.x - w : p.x - w / 2, y = p.y - h / 2;
  const b = part(a, 0, 0.35, EASE.out), tx = part(a, 0.25, 0.9, EASE.soft), per = 2 * (w + h);
  const qy = p.plain ? y + 50 : y + h / 2;
  let target: V2 | null = null;
  if (p.pointTo) target = p.pointTo.screen ?? (p.pointTo.pos && iso ? iso.P(...p.pointTo.pos) : null);
  // 引线从卡片最近的边中点出发
  let edge: V2 = [x + w / 2, y + h];
  if (target) {
    const c: V2 = [x + w / 2, y + h / 2];
    const dx = target[0] - c[0], dy = target[1] - c[1];
    edge = Math.abs(dx) / w > Math.abs(dy) / h ? [dx > 0 ? x + w : x, c[1]] : [c[0], dy > 0 ? y + h : y];
  }
  return (
    <OverlaySvg opacity={fade}>
      {target && la > 0 ? (
        <g>
          <line x1={target[0]} y1={target[1]} x2={lerp(target[0], edge[0], la)} y2={lerp(target[1], edge[1], la)} stroke={INK} strokeWidth={2} />
          <circle cx={target[0]} cy={target[1]} r={6} fill={PAPER} stroke={INK} strokeWidth={2} />
          <circle cx={target[0]} cy={target[1]} r={2.6} fill={INK} />
        </g>
      ) : null}
      {a > 0 ? (
        <g opacity={clamp(a * 4)}>
          <rect x={x + 5} y={y + 7} width={w} height={h} rx={11} fill="rgba(46,37,34,.10)" />
          <rect x={x} y={y} width={w} height={h} rx={11} fill={PAPER} />
          <rect x={x} y={y} width={w} height={h} rx={11} fill="none" stroke={INK} strokeWidth={2} strokeDasharray={`${per * b} ${per}`} />
          <defs>
            <clipPath id={`${id}c`}>
              <rect x={x} y={y} width={w * tx + 1} height={h} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${id}c)`}>
            <LegendCube x={x + 30} y={qy} s={13} color={p.chip ?? PAL.red} />
            <text x={x + 54} y={qy + ts * 0.36} fontFamily={CN} fontWeight={700} fontSize={ts} fill={INK}>{p.term}</text>
            {p.plain ? <text x={x + 26} y={y + h - 30} fontFamily={CN} fontWeight={500} fontSize={ms} fill={INK_SOFT}>{p.plain}</text> : null}
          </g>
        </g>
      ) : null}
    </OverlaySvg>
  );
};

// ---------------------------------------------------------------------
// 大数字
// ---------------------------------------------------------------------
export type StatNumberProps = Reveal & {
  /** 目标数值；数字从 from（默认 0）滚动到 value */
  value: number;
  from?: number;
  decimals?: number;
  /** 不滚动，直接显示 */
  static?: boolean;
  prefix?: string;
  unit?: string;
  /** 上方的小标题（关键词） */
  label?: string;
  /** 下方一行说明（可选） */
  note?: string;
  x: number;
  y: number;
  /** 数字字号，默认 120 */
  size?: number;
  align?: "left" | "center" | "right";
  color?: string;
  /** 滚动时长（秒） */
  countDur?: number;
  /** 强调：这些时间点数字轻轻放大一下 */
  emph?: number | number[];
  /** 数字下方的色条（颜色 = 这个数代表的角色） */
  bar?: ColorInput;
};
/** 数字和统计强调：大号 Jost 数字 + 半号单位，数字滚动，落定时轻弹 */
export const StatNumber: React.FC<StatNumberProps> = (p) => {
  const { t } = useSceneTime();
  const at = p.at ?? 0, dur = p.countDur ?? TIMING.count;
  const { a, fade, alive } = reveal(t, p, 0.5);
  if (!alive) return null;
  const v = p.static ? p.value : countUp(t, p.value, at, dur, p.from ?? 0);
  const num = (p.prefix ?? "") + fmtNum(v, p.decimals ?? 0);
  const size = p.size ?? TYPE.bigNum, us = Math.round(size * 0.4);
  const finalNum = (p.prefix ?? "") + fmtNum(p.value, p.decimals ?? 0);
  const nw = textWidth(finalNum, numFont(size)), uw = p.unit ? textWidth(p.unit, cnFont(us, 700)) + 14 : 0;
  const total = nw + uw;
  const x0 = p.align === "center" ? p.x - total / 2 : p.align === "right" ? p.x - total : p.x;
  // 落定时轻弹；emph 时再弹
  let pulse = 0;
  const hits = [at + dur, ...(p.emph === undefined ? [] : Array.isArray(p.emph) ? p.emph : [p.emph])];
  for (const e of hits) { const q = prog(t, e, 0.35); if (q > 0 && q < 1) pulse = Math.max(pulse, Math.sin(q * Math.PI) * 0.06); }
  const rise = (1 - EASE.out(a)) * 24;
  const lw = p.label ? textWidth(p.label, cnFont(TYPE.label, 700)) : 0;
  const lx = p.align === "center" ? p.x - lw / 2 : p.align === "right" ? p.x - lw : p.x;
  return (
    <OverlaySvg opacity={fade * clamp(a * 2.5)}>
      <g transform={`translate(0 ${rise})`}>
        {p.label ? (
          <g>
            <HaloText x={lx} y={p.y - size * 1.02} weight={700} track={1}>{p.label}</HaloText>
            <line x1={lx} y1={p.y - size * 1.02 + 16} x2={lx + Math.min(lw, 70) * EASE.out(a)} y2={p.y - size * 1.02 + 16} stroke={INK} strokeWidth={2.5} />
          </g>
        ) : null}
        <g transform={`translate(${x0 + total / 2} ${p.y - size * 0.35}) scale(${1 + pulse}) translate(${-(x0 + total / 2)} ${-(p.y - size * 0.35)})`}>
          <HaloText x={x0} y={p.y} size={size} weight={400} font="num" color={p.color ?? INK} halo={9}>{num}</HaloText>
          {p.unit ? <HaloText x={x0 + nw + 14} y={p.y} size={us} weight={700}>{p.unit}</HaloText> : null}
        </g>
        {p.bar ? <rect x={x0} y={p.y + 18} width={total * part(t, at, at + dur, EASE.out)} height={10} fill={toTri(p.bar)[1]} /> : null}
        {p.note ? <HaloText x={p.align === "center" ? p.x : p.align === "right" ? p.x : x0} y={p.y + (p.bar ? 70 : 56)} size={TYPE.small + 2} weight={500} color={INK_SOFT} anchor={p.align === "center" ? "middle" : p.align === "right" ? "end" : "start"}>{p.note}</HaloText> : null}
      </g>
    </OverlaySvg>
  );
};

// ---------------------------------------------------------------------
// Isotype 图标阵
// ---------------------------------------------------------------------
export type IsotypeRowProps = Reveal & {
  /** 左上角（dir = -1 时为右上角） */
  x: number;
  y: number;
  /** 图标总数（含未点亮的） */
  count: number;
  /** 点亮几个：固定数字；不给则从 at 开始每 step 秒点亮一个（默认十六分音符 0.15 s）直到 lit */
  lit?: number;
  step?: number;
  /** 每行几个 */
  cols?: number;
  /** 格距（px），图标大小约 0.86 × gap */
  gap?: number;
  icon?: IconName | React.FC<IconProps>;
  /** 第 i 个图标的颜色（默认用 color） */
  color?: ColorInput;
  colorOf?: (i: number) => ColorInput;
  dir?: 1 | -1;
  /** 图例说明（显示在最后一行下方），如「1 个 = 1,000 台」 */
  legend?: string;
};
const IsotypeRowInner: React.FC<IsotypeRowProps & { t: number }> = (p) => {
  const cols = p.cols ?? Math.min(p.count, 10), gap = p.gap ?? 40, dir = p.dir ?? 1;
  const Icon = typeof p.icon === "function" ? p.icon : ICONS[p.icon ?? "cube"];
  const at = p.at ?? 0, step = p.step ?? TIMING.iconStep;
  const target = p.lit ?? p.count;
  // m：已经点亮的数量（可以是小数，小数部分就是正在弹出的那个）
  const m = Math.min(target, Math.max(0, (p.t - at) / step + 1));
  const els: React.ReactNode[] = [];
  for (let i = 0; i < p.count; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    const px = p.x + dir * (c * gap + gap / 2), py = p.y + r * gap + gap / 2;
    const on = i < m;
    const pop = on ? EASE.back(clamp(m - i)) : 1;
    els.push(
      <g key={i} transform={`translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${pop.toFixed(3)})`}>
        <Icon s={gap * 0.86} lit={on} color={p.colorOf ? p.colorOf(i) : p.color} />
      </g>,
    );
  }
  const rows = Math.ceil(p.count / cols);
  return (
    <g>
      {els}
      {p.legend ? <HaloText x={p.x} y={p.y + rows * gap + 30} size={TYPE.small} weight={500} color={INK_SOFT} anchor={dir > 0 ? "start" : "end"}>{p.legend}</HaloText> : null}
    </g>
  );
};
/** Isotype：重复的同一个图标代表数量，按十六分音符依次弹出（带过冲），数字滚动可以和它同步 */
export const IsotypeRow: React.FC<IsotypeRowProps> = (p) => {
  const { t } = useSceneTime();
  const fade = p.out === undefined ? 1 : 1 - prog(t, p.out, TIMING.out, EASE.in);
  if (t < (p.at ?? 0) - 0.001 || fade <= 0) return null;
  return (
    <OverlaySvg opacity={fade}>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <IsotypeRowInner {...p} t={t} />
    </OverlaySvg>
  );
};

// ---------------------------------------------------------------------
// 进度条 / Isotype 条
// ---------------------------------------------------------------------
export type BarSegment = { value: number; color: ColorInput; label?: string };
export type ProgressBarProps = Reveal & {
  x: number;
  y: number;
  w: number;
  /** 条高，默认 26 */
  h?: number;
  /** 分段（按比例着色），例如 [{value: 500, color: PAL.mustard, label: "公路 500"}, …] */
  segments?: BarSegment[];
  /** 单一进度 0..1（不给 segments 时用） */
  value?: number;
  color?: ColorInput;
  /** 切成 n 格（Isotype 条），不给就是连续条 */
  cells?: number;
  /** 填充时长（秒） */
  dur?: number;
  /** 左上方标题 */
  label?: string;
  /** 右侧显示百分比 / 文字（"auto" = 当前百分比） */
  valueText?: string | "auto";
  /** 下方图例：每格代表多少，例如「= 1,000 km」 */
  unitLegend?: string;
  /** 显示分段图例 */
  legend?: boolean;
};
/** 进度条：连续条或 Isotype 格子条，按比例分色，从左到右填充 */
export const ProgressBar: React.FC<ProgressBarProps> = (p) => {
  const { t } = useSceneTime();
  const { a, fade, alive } = reveal(t, p, 0.4);
  if (!alive) return null;
  const h = p.h ?? 26, dur = p.dur ?? TIMING.count;
  const segs: BarSegment[] = p.segments ?? [{ value: p.value ?? 1, color: p.color ?? PAL.red }];
  const total = p.segments ? segs.reduce((s, q) => s + q.value, 0) : 1;
  const fill = prog(t, p.at ?? 0, dur, EASE.inOut) * (p.segments ? 1 : p.value ?? 1);
  const els: React.ReactNode[] = [];
  if (p.cells) {
    const n = p.cells, g = 6, cw = (p.w - g * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const cx = p.x + i * (cw + g);
      els.push(<rect key={"b" + i} x={cx} y={p.y} width={cw} height={h} fill={PAL.off[0]} />);
      const f = clamp(fill * n - i);
      if (f > 0) {
        // 一格里也可能跨两个分段：按格中心取色，分段边界落在格内时拆开画
        const u0 = i / n, u1 = (i + f) / n;
        let acc = 0;
        for (const s of segs) {
          const s0 = acc, s1 = acc + s.value / total;
          acc = s1;
          const lo = Math.max(u0, s0), hi = Math.min(u1, s1);
          if (hi <= lo) continue;
          const x0 = cx + ((lo - u0) / (1 / n)) * cw, x1 = cx + ((hi - u0) / (1 / n)) * cw;
          els.push(<rect key={`f${i}-${s0}`} x={x0} y={p.y} width={Math.max(0, x1 - x0)} height={h} fill={toTri(s.color)[1]} />);
        }
      }
    }
  } else {
    els.push(<rect key="bg" x={p.x} y={p.y} width={p.w} height={h} rx={h / 2} fill={PAL.off[0]} />);
    let acc = 0;
    segs.forEach((s, i) => {
      const s0 = acc / total, s1 = (acc + s.value) / total;
      acc += s.value;
      const hi = Math.min(fill, s1);
      if (hi <= s0) return;
      els.push(<rect key={"s" + i} x={p.x + s0 * p.w} y={p.y} width={(hi - s0) * p.w} height={h} fill={toTri(s.color)[1]} />);
    });
  }
  const pct = p.valueText === "auto" ? `${Math.round(fill * 100)}%` : p.valueText;
  return (
    <OverlaySvg opacity={fade * clamp(a * 3)}>
      {p.label ? <HaloText x={p.x} y={p.y - 18} weight={700} track={1}>{p.label}</HaloText> : null}
      <g>{els}</g>
      {!p.cells ? <rect x={p.x} y={p.y} width={p.w} height={h} rx={h / 2} fill="none" stroke={INK} strokeWidth={2} /> : null}
      {pct ? <HaloText x={p.x + p.w + 18} y={p.y + h * 0.5 + 13} size={TYPE.label} weight={400} font="num">{pct}</HaloText> : null}
      {p.legend || p.unitLegend ? (
        <g>
          {(() => {
            let lx = p.x;
            const out: React.ReactNode[] = [];
            const ly = p.y + h + 40;
            if (p.unitLegend) {
              out.push(<rect key="u" x={lx} y={ly - 20} width={22} height={18} fill={toTri(segs[segs.length - 1].color)[1]} />);
              out.push(<HaloText key="ut" x={lx + 30} y={ly} size={TYPE.small} weight={500}>{p.unitLegend}</HaloText>);
              lx += 44 + textWidth(p.unitLegend, cnFont(TYPE.small)) + 26;
            }
            if (p.legend)
              segs.forEach((s, i) => {
                if (!s.label) return;
                out.push(<rect key={"l" + i} x={lx} y={ly - 20} width={18} height={18} fill={toTri(s.color)[1]} />);
                out.push(<HaloText key={"lt" + i} x={lx + 26} y={ly} size={TYPE.small} weight={500}>{s.label}</HaloText>);
                lx += 26 + textWidth(s.label, cnFont(TYPE.small)) + 30;
              });
            return out;
          })()}
        </g>
      ) : null}
    </OverlaySvg>
  );
};

// ---------------------------------------------------------------------
// 路线图（站点进度）
// ---------------------------------------------------------------------
export type RoadMapProps = Reveal & {
  /** 站名（关键词，2–4 字） */
  stations: string[];
  /** 当前站（从 1 开始）；之前的为已完成 */
  current: number;
  /** 中心 x、立方所在 y */
  x: number;
  y: number;
  w: number;
  /** 米色底板 */
  panel?: boolean;
  /** 已完成站的颜色 */
  doneColor?: ColorInput;
  /** 当前站颜色，默认 subject 红 */
  hereColor?: ColorInput;
  /** 当前站从上一站“走过来”的时间（秒）：给了就在这时把当前点从上一站移过来 */
  advanceAt?: number;
  labelSize?: number;
};
/** 路线图：虚线串起的等距小方块，已完成 / 当前（红 + 旋转虚线圈）/ 未到。章节进度、流程总览用 */
export const RoadMap: React.FC<RoadMapProps> = (p) => {
  const { t } = useSceneTime();
  const at = p.at ?? 0;
  const fade = p.out === undefined ? 1 : 1 - prog(t, p.out, TIMING.out, EASE.in);
  if (t < at || fade <= 0) return null;
  const n = p.stations.length, x0 = p.x - p.w / 2, gap = n > 1 ? p.w / (n - 1) : 0;
  const lp = prog(t, at, 0.8, EASE.out);
  const adv = p.advanceAt === undefined ? 1 : prog(t, p.advanceAt, 0.6, EASE.inOut);
  const cur = p.current - (1 - adv);
  const ls = p.labelSize ?? 30;
  const els: React.ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const k = i + 1, px = x0 + i * gap;
    const pop = EASE.back(prog(t, at + 0.15 + i * 0.06, 0.35));
    if (pop <= 0) continue;
    const done = k < Math.round(cur) || (k < p.current && adv >= 1), here = k === p.current && adv >= 0.5;
    const t3: Tri = here ? toTri(p.hereColor ?? PAL.red) : k < p.current ? toTri(p.doneColor ?? PAL.slate) : PAL.off;
    const cs = (here ? 20 : 13) * pop;
    els.push(
      <g key={i}>
        <polygon points={pstr([[px, p.y - cs * 1.5], [px + cs * C30, p.y - cs], [px, p.y - cs * 0.5], [px - cs * C30, p.y - cs]])} fill={t3[0]} />
        <polygon points={pstr([[px - cs * C30, p.y - cs], [px, p.y - cs * 0.5], [px, p.y + cs * 0.5], [px - cs * C30, p.y]])} fill={t3[1]} />
        <polygon points={pstr([[px + cs * C30, p.y - cs], [px, p.y - cs * 0.5], [px, p.y + cs * 0.5], [px + cs * C30, p.y]])} fill={t3[2]} />
        <HaloText x={px} y={p.y + 50} size={here ? ls + 2 : ls} weight={here ? 700 : 500} anchor="middle" color={here ? INK : done ? "#3E3430" : "#6E645B"} opacity={clamp(pop)}>
          {p.stations[i]}
        </HaloText>
      </g>,
    );
  }
  const hx = x0 + (cur - 1) * gap, R = 20 * 1.6;
  return (
    <OverlaySvg opacity={fade}>
      {p.panel !== false ? <rect x={x0 - 60} y={p.y - 56} width={p.w + 120} height={128} rx={13} fill={PAPER} opacity={0.92 * lp} stroke="rgba(46,37,34,.35)" strokeWidth={1.5} /> : null}
      <line x1={x0} y1={p.y} x2={x0 + p.w * lp} y2={p.y} stroke={INK} strokeWidth={2} strokeDasharray="10 8" strokeDashoffset={-t * 20} />
      {els}
      {lp > 0.5 ? <circle cx={hx} cy={p.y - 10} r={R} fill="none" stroke={INK} strokeWidth={2.2} strokeDasharray="9 6" strokeDashoffset={-t * 16} opacity={part(lp, 0.5, 1)} /> : null}
    </OverlaySvg>
  );
};

// ---------------------------------------------------------------------
// 跟踪圈 / 放大窗 / 剖切虚线 / 剖面
// ---------------------------------------------------------------------
export type TrackRingProps = Place & Reveal & { r?: number; tag?: string; /** 标签方向（弧度），默认右上 */ angle?: number; color?: string };
/** “你在这里”：缓慢转动的虚线圈 + 标签。跟踪主体时每帧传入主体的位置 */
export const TrackRing: React.FC<TrackRingProps> = (p) => {
  const { t } = useSceneTime();
  const [x, y] = usePlace(p, "TrackRing");
  const { a, fade, alive } = reveal(t, p, 0.45);
  if (!alive) return null;
  const r = p.r ?? 56, R = r * EASE.out(a), ang = p.angle ?? -0.8;
  const px = x + Math.cos(ang) * r, py = y + Math.sin(ang) * r, dx = Math.cos(ang) >= 0 ? 1 : -1, qx = px + dx * 26, qy = py - 26;
  const c = p.color ?? INK;
  return (
    <OverlaySvg opacity={fade * clamp(a * 3)}>
      <circle cx={x} cy={y} r={R} fill="none" stroke={c} strokeWidth={2.6} strokeDasharray={`${r * 0.35} ${r * 0.22}`} strokeDashoffset={-t * r * 0.6} />
      {p.tag && a > 0.5 ? (
        <g opacity={part(a, 0.5, 1)}>
          <polyline points={`${px},${py} ${qx},${qy} ${qx + dx * 18},${qy}`} fill="none" stroke={c} strokeWidth={2.4} />
          <HaloText x={qx + dx * 24} y={qy + 11} size={TYPE.small + 2} weight={700} anchor={dx > 0 ? "start" : "end"}>{p.tag}</HaloText>
        </g>
      ) : null}
    </OverlaySvg>
  );
};

export type InsetProps = Reveal & {
  /** 引线起点（被放大的东西） */
  from: Place;
  /** 放大窗圆心与半径（像素） */
  center: V2;
  r?: number;
  /** 背景色 */
  bg?: string;
  /** 给 camera 时，children 是世界部件，按这个相机画在窗里（圆心 = 相机中心）；否则 children 是 SVG 元素（屏幕坐标） */
  camera?: IsoCamera;
  desat?: number;
  children?: React.ReactNode;
  /** 窗下方的标题 */
  caption?: string;
};
/** 圆形放大窗：先长引线，再弹开圆窗（系统和个体同框）。窗里可以放另一个等距世界 */
export const Inset: React.FC<InsetProps> = (p) => {
  const { t, frame, fps } = useSceneTime();
  const [ax, ay] = usePlace(p.from, "Inset");
  const id = sid(useId());
  const { a, fade, alive } = reveal(t, p, TIMING.inset);
  if (!alive) return null;
  const [cx, cy] = p.center, r = p.r ?? 200;
  const l = part(a, 0, 0.35, EASE.out), c = part(a, 0.25, 0.8, EASE.backSoft), R = r * c;
  const ang = Math.atan2(cy - ay, cx - ax), ex = cx - Math.cos(ang) * R, ey = cy - Math.sin(ang) * R;
  let inner: React.ReactNode = p.children;
  if (p.camera && R > 1) {
    const { world } = renderWorld(p.children, { camera: { ...p.camera, k: p.camera.k * c }, t, fps, frame, desat: p.desat, id: id + "w", cx, cy });
    inner = (
      <>
        <HatchDefs id={id + "w"} />
        {world}
      </>
    );
  }
  return (
    <OverlaySvg opacity={fade}>
      <line x1={ax} y1={ay} x2={lerp(ax, ex, l)} y2={lerp(ay, ey, l)} stroke={INK} strokeWidth={2} />
      <circle cx={ax} cy={ay} r={6} fill={PAPER} stroke={INK} strokeWidth={2} />
      <circle cx={ax} cy={ay} r={2.6} fill={INK} />
      {R > 1 ? (
        <g>
          <circle cx={cx + 6} cy={cy + 9} r={R} fill="rgba(46,37,34,.14)" />
          <defs>
            <clipPath id={`${id}c`}>
              <circle cx={cx} cy={cy} r={R} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${id}c)`}>
            <rect x={cx - R} y={cy - R} width={2 * R} height={2 * R} fill={p.bg ?? "#F7EEDC"} />
            {inner}
          </g>
          <circle cx={cx} cy={cy} r={R} fill="none" stroke={INK} strokeWidth={3} />
          <circle cx={cx} cy={cy} r={R + 7} fill="none" stroke={INK} strokeWidth={1} strokeDasharray="3 5" />
          {p.caption ? <HaloText x={cx} y={cy + R + 48} weight={700} anchor="middle" opacity={part(a, 0.7, 1)}>{p.caption}</HaloText> : null}
        </g>
      ) : null}
    </OverlaySvg>
  );
};

export type CutLineProps = Reveal & { points: V2[]; dur?: number };
/** 屏幕空间剖切虚线：沿折线画出，线头一个墨点 */
export const CutLine: React.FC<CutLineProps> = (p) => {
  const { t } = useSceneTime();
  const { a, fade, alive } = reveal(t, p, p.dur ?? TIMING.cut);
  if (!alive) return null;
  const vis = partial(p.points, EASE.inOut(a));
  const head = vis[vis.length - 1];
  return (
    <OverlaySvg opacity={fade}>
      <polyline points={pstr(vis)} fill="none" stroke={INK} strokeWidth={2.5} strokeDasharray="10 7" />
      {a < 1 && head ? <circle cx={head[0]} cy={head[1]} r={5} fill={INK} /> : null}
    </OverlaySvg>
  );
};

export type HatchProps = Reveal & { points: V2[] };
/** 屏幕空间剖面：米色底 + 45° 墨线 + 墨线边 */
export const Hatch: React.FC<HatchProps> = (p) => {
  const { t } = useSceneTime();
  const id = sid(useId());
  const { a, fade, alive } = reveal(t, p, 0.3);
  if (!alive) return null;
  return (
    <OverlaySvg opacity={fade * a}>
      <HatchDefs id={id} />
      <polygon points={pstr(p.points)} fill={`url(#${id}-hatch)`} stroke={INK} strokeWidth={1.5} />
    </OverlaySvg>
  );
};

// ---------------------------------------------------------------------
// 页眉、标题、图例卡
// ---------------------------------------------------------------------
export type PageHeaderProps = Reveal & {
  /** 章号，如 "03" */
  no: string;
  /** 总章数，如 14；不给就只显示章号 */
  total?: number;
  title: string;
};
/** 页眉：左上角「03 / 14 — 章名」，标题卡以外的每一镜都放 */
export const PageHeader: React.FC<PageHeaderProps> = (p) => {
  const { t } = useSceneTime();
  const { a, fade, alive } = reveal(t, p, 0.5);
  if (!alive) return null;
  const x = SAFE.x, y = SAFE.y + 36, s = 32;
  const noText = p.total ? `${p.no} / ${p.total}` : p.no;
  const w = textWidth(noText, numFont(s, 600), 2);
  return (
    <OverlaySvg opacity={fade * EASE.out(a)}>
      <HaloText x={x} y={y} size={s} weight={600} font="num" track={2}>{noText}</HaloText>
      <line x1={x + w + 16} y1={y - 11} x2={x + w + 16 + 28 * EASE.out(a)} y2={y - 11} stroke={INK} strokeWidth={2} />
      <HaloText x={x + w + 58} y={y} size={s} weight={700}>{p.title}</HaloText>
    </OverlaySvg>
  );
};

export type ShotTitleProps = Reveal & {
  title: string;
  /** 小标题 / 问题 */
  sub?: string;
  /** 标题上方的小字（如「第 3 站」），红色 */
  kicker?: string;
  x: number;
  y: number;
  size?: number;
};
/** 屏幕标题：从左到右擦出 + 短墨线 + 副标题。章节卡和镜头标题用 */
export const ShotTitle: React.FC<ShotTitleProps> = (p) => {
  const { t } = useSceneTime();
  const id = sid(useId());
  const at = p.at ?? 0;
  const fade = p.out === undefined ? 1 : 1 - prog(t, p.out, TIMING.out, EASE.in);
  const p1 = prog(t, at, 0.6, EASE.soft), q = prog(t, at + 0.55, 0.6, EASE.out);
  if (t < at || fade <= 0) return null;
  const size = p.size ?? TYPE.title;
  return (
    <OverlaySvg opacity={fade}>
      <defs>
        <clipPath id={`${id}c`}>
          <rect x={p.x - 20} y={0} width={(W - p.x + 20) * p1 + 20} height={H} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}c)`}>
        {p.kicker ? <HaloText x={p.x} y={p.y - size - 14} size={38} weight={700} color={PAL.red[2]}>{p.kicker}</HaloText> : null}
        <HaloText x={p.x} y={p.y} size={size} weight={700} halo={10}>{p.title}</HaloText>
      </g>
      {p.sub ? (
        <g>
          <line x1={p.x} y1={p.y + 34} x2={p.x + 86 * q} y2={p.y + 34} stroke={INK} strokeWidth={2.5} />
          <HaloText x={p.x} y={p.y + 96} size={42} weight={500} color="#4A3F3A" opacity={q}>{p.sub}</HaloText>
        </g>
      ) : null}
    </OverlaySvg>
  );
};

export type LegendItem = { color: ColorInput; label: string };
export type LegendCardProps = Reveal & {
  title: string;
  subtitle?: string;
  /** 总数：大数字 */
  total?: { label: string; value: number; unit?: string; decimals?: number };
  /** 总数下方的 Isotype 条 */
  bar?: { segments: BarSegment[]; cells?: number; unitLegend?: string };
  items?: LegendItem[];
  /** 右上角小字，默认「示意 · 未按比例」 */
  note?: string;
  /** 卡片右下角位置，默认贴安全区和字幕区 */
  right?: number;
  bottom?: number;
  width?: number;
};
/** 图例卡（片尾 = 地图的图例）：标题、总数 + Isotype 条、颜色图例、「未按比例」。自上而下逐行排版 */
export const LegendCard: React.FC<LegendCardProps> = (p) => {
  const { t } = useSceneTime();
  const { a, fade, alive } = reveal(t, p, TIMING.card);
  if (!alive) return null;
  const at = p.at ?? 0;
  const w = p.width ?? 560, pad = 34;
  const nItems = p.items?.length ?? 0, itemRows = Math.ceil(nItems / 2);
  // 行高
  const rows = { title: 60, subtitle: p.subtitle ? 46 : 0, rule: 26, note: 44, total: p.total ? 140 : 0, bar: p.bar ? 96 : 0, items: itemRows ? itemRows * 44 - 14 : 0 };
  const h = pad * 2 + rows.title + rows.subtitle + rows.rule + rows.note + rows.total + rows.bar + rows.items;
  const x = (p.right ?? SAFE.r) - w, y = (p.bottom ?? H - 190) - h;
  const per = 2 * (w + h), b = part(a, 0, 0.4, EASE.out), c = part(a, 0.3, 1, EASE.out);
  const yTitle = y + pad + 48;
  const ySub = yTitle + rows.subtitle;
  const yRule = ySub + rows.rule - 8;
  const yNote = yRule + 36;
  const yTotal = yRule + rows.note + rows.total - 26;
  const yBar = yRule + rows.note + rows.total + 6;
  const yItems = yRule + rows.note + rows.total + rows.bar + 30;
  return (
    <>
      <OverlaySvg opacity={fade}>
        <rect x={x + 6} y={y + 8} width={w} height={h} rx={14} fill="rgba(46,37,34,.10)" opacity={b} />
        <rect x={x} y={y} width={w} height={h} rx={14} fill={PAPER} opacity={b} />
        <rect x={x} y={y} width={w} height={h} rx={14} fill="none" stroke={INK} strokeWidth={2} strokeDasharray={`${per * b} ${per}`} />
        <g opacity={c}>
          <text x={x + pad} y={yTitle} fontFamily={CN} fontWeight={700} fontSize={52} fill={INK}>{p.title}</text>
          {p.subtitle ? <text x={x + pad} y={ySub} fontFamily={CN} fontWeight={500} fontSize={32} fill={PAL.red[2]}>{p.subtitle}</text> : null}
          <line x1={x + pad} y1={yRule} x2={x + w - pad} y2={yRule} stroke={INK} strokeWidth={1.5} />
          <text x={x + w - pad} y={yNote} fontFamily={CN} fontWeight={500} fontSize={24} fill={INK_SOFT} textAnchor="end" letterSpacing={2}>{p.note ?? "示意 · 未按比例"}</text>
          {p.items?.map((it, i) => {
            const col = i % 2, row = Math.floor(i / 2);
            const ix = x + pad + col * ((w - pad * 2) / 2), iy = yItems + row * 44;
            return (
              <g key={i}>
                <LegendCube x={ix + 10} y={iy - 10} s={12} color={it.color} />
                <text x={ix + 30} y={iy} fontFamily={CN} fontWeight={500} fontSize={28} fill={INK}>{it.label}</text>
              </g>
            );
          })}
        </g>
      </OverlaySvg>
      {p.total ? <StatNumber at={at + 0.3} out={p.out} value={p.total.value} decimals={p.total.decimals} unit={p.total.unit} label={p.total.label} x={x + pad} y={yTotal} size={84} /> : null}
      {p.bar ? <ProgressBar at={at + 0.4} out={p.out} x={x + pad} y={yBar} w={w - pad * 2} h={22} segments={p.bar.segments} cells={p.bar.cells} unitLegend={p.bar.unitLegend} legend /> : null}
    </>
  );
};

export { TAU, CubeIcon };
