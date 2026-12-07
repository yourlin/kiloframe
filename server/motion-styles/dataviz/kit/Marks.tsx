// 数据标记：数据点、点→条变形、条纹、任意形状画成数据（世界坐标）。
import React, { useId } from "react";
import { clamp, lerp } from "./math";
import { Pt, resample, toD } from "./geometry";
import { P, RampOpts, SIZE, valueColor } from "./theme";
import { InkLine, PencilStroke } from "./Ink";

const cleanId = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "");

export type DotOpts = {
  /** 落下后过了几秒（负数 = 还没落下）。0.25 秒弹出 ×1.55，0.6 秒涟漪 */
  fresh?: number;
  ring?: string;
  ringW?: number;
  alpha?: number;
  /** 涟漪大小倍数，0 = 不要涟漪（点与点间隔 < 0.1 秒时设 0） */
  ripple?: number;
  /** 强调色：绕过色带（只给不是数据的标记） */
  accent?: string;
};
/** 数据点：数值色填充 + 细墨圈（浅的值在纸上也看得见），落下时弹一下、荡一圈涟漪 */
export const DataDot: React.FC<DotOpts & { x: number; y: number; r?: number; fill: string }> = ({ x, y, r = SIZE.dotR, fill, fresh = 9, ring = P.ink, ringW = SIZE.dotRing, alpha = 1, ripple = 1, accent }) => {
  if (fresh < 0 || alpha <= 0) return null;
  const pop = fresh < 0.25 ? 1 + 0.55 * Math.sin(clamp(fresh / 0.25) * Math.PI) * (1 - (fresh / 0.25) * 0.4) : 1;
  const col = accent || fill;
  const k = fresh / 0.6;
  return (
    <g opacity={alpha}>
      {ripple && fresh < 0.6 ? <circle cx={x} cy={y} r={r * (1.2 + k * 2.4 * ripple)} fill="none" stroke={col} strokeWidth={1.2} opacity={(1 - k) * 0.55} /> : null}
      <circle cx={x} cy={y} r={r * pop} fill={col} stroke={ringW ? ring : "none"} strokeWidth={ringW} />
    </g>
  );
};

/** 点 → 条变形，u 0..1：前 45% 落到带中心（smoothstep），30% 以后拉成整条（easeOutCubic），墨圈淡掉 */
export const MorphMark: React.FC<{ u: number; dot: { x: number; y: number; r: number }; box: { x0: number; x1: number; y0: number; y1: number }; fill: string }> = ({ u, dot, box, fill }) => {
  const e = clamp(u);
  const fall = e < 0.45 ? e / 0.45 : 1, grow = e < 0.3 ? 0 : (e - 0.3) / 0.7;
  const fe = fall * fall * (3 - 2 * fall), ge = 1 - Math.pow(1 - grow, 3);
  const cx = lerp(dot.x, (box.x0 + box.x1) / 2, ge), cy = lerp(dot.y, (box.y0 + box.y1) / 2, fe);
  const w = lerp(dot.r * 2, box.x1 - box.x0 + 0.6, ge), h = lerp(dot.r * 2, box.y1 - box.y0, ge);
  const rad = lerp(dot.r, 0, Math.min(1, ge * 1.5));
  return <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={Math.min(rad, w / 2)} fill={fill} stroke={P.ink} strokeWidth={1.5} strokeOpacity={1 - ge} />;
};

/** 一条条纹（右边多 0.6 防缝） */
export const Stripe: React.FC<{ x0: number; x1: number; y0: number; y1: number; fill: string; alpha?: number }> = ({ x0, x1, y0, y1, fill, alpha = 1 }) =>
  <rect x={x0} y={y0} width={x1 - x0 + 0.6} height={y1 - y0} fill={fill} opacity={alpha} />;

/** 用条纹填满任意闭合形状：每个值一条竖带，裁在形状里，配手绘轮廓 */
export const StripesFill: React.FC<RampOpts & { path: Pt[]; values: number[]; accent?: string; accentIndex?: number; outline?: boolean; progress?: number }> = ({ path, values, accent, accentIndex, outline = true, progress = 1, ...ramp }) => {
  const id = "dvf" + cleanId(useId());
  const xs = path.map((p) => p[0]), ys = path.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = (x1 - x0) / values.length, n = Math.round(values.length * clamp(progress));
  return (
    <g>
      <clipPath id={id}><path d={toD(path, true)} /></clipPath>
      <g clipPath={`url(#${id})`}>
        {values.slice(0, n).map((v, i) => <Stripe key={i} x0={x0 + i * w} x1={x0 + (i + 1) * w} y0={y0} y1={y1} fill={accent && accentIndex === i ? accent : valueColor(v, ramp)} />)}
      </g>
      {outline ? <PencilStroke pts={[...path, path[0]]} width={1.4} color={P.ink} passes={1} wobble={0.3} progress={progress} /> : null}
    </g>
  );
};

/** 把任意路径采样成 n 个点，画成点线序列（values 给点上色；accent 绕过色带） */
export const plotPoints = (path: Pt[], n: number): Pt[] => {
  const R = resample(path, 1), pts: Pt[] = [];
  for (let i = 0; i < n; i++) { const L = (R.total * i) / (n - 1); let j = 0; while (j < R.len.length - 1 && R.len[j] < L) j++; pts.push(R.pts[j]); }
  return pts;
};
export const PlotShape: React.FC<RampOpts & { path: Pt[]; n?: number; r?: number; values?: number[]; accent?: string; progress?: number; line?: boolean; t?: number; dt?: number }> = ({ path, n = 24, r = SIZE.dotR, values, accent, progress = 1, line = true, t = 9, dt = 0.04, ...ramp }) => {
  const pts = plotPoints(path, n), m = Math.floor(clamp(progress) * n);
  return (
    <g>
      {line ? <InkLine pts={pts.slice(0, Math.max(1, m))} width={2} /> : null}
      {pts.slice(0, m).map((p, i) => <DataDot key={i} x={p[0]} y={p[1]} r={r} fill={accent || valueColor(values ? values[i] : (i / (n - 1)) * 1.4 - 0.4, ramp)} fresh={t - i * dt} />)}
    </g>
  );
};

/** 渐细的点尾巴（光标尾巴、彗星）：越往尾巴越小越淡 */
export const DotTrail: React.FC<{ pts: Pt[]; color?: string; r0?: number; r1?: number; ring?: boolean }> = ({ pts, color = P.ink, r0 = 6, r1 = 1.5, ring = true }) => {
  const n = pts.length;
  return (
    <g>
      {pts.map((p, i) => { const f = i / Math.max(1, n - 1); return <DataDot key={i} x={p[0]} y={p[1]} r={lerp(r1, r0, f)} fill={color} alpha={0.25 + 0.75 * f} ring={ring ? P.ink : color} ringW={ring ? 1.2 : 0} ripple={0} />; })}
    </g>
  );
};
