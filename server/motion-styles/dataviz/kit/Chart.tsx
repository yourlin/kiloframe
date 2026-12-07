// 图表骨架：网格线、坐标轴、刻度、被冲破的顶线、冻结刻度条（屏幕坐标）。
// 轴不是一开始就在：旁白第一次说出单位时才长出来（progress 从 0 到 1）。
import React from "react";
import { clamp, eo, lerp } from "./math";
import { Cam, View, useView, w2s } from "./camera";
import { FONT, P, SIZE } from "./theme";
import { SetType } from "./Ink";

/** 横向网格线：从 x0 往右长到 x1（progress），zero 那条用零线色加粗；超出 [top, bottom] 的线淡掉 */
export const GridLines: React.FC<{ values: number[]; y: (v: number) => number; x0: number; x1: number; progress?: number; zero?: number; top?: number; bottom?: number; alpha?: number }> = ({ values, y, x0, x1, progress = 1, zero = 0, top = -1e9, bottom = 1e9, alpha = 1 }) => {
  if (progress <= 0) return null;
  const xe = lerp(x0, x1, eo(progress));
  return (
    <g opacity={alpha}>
      {values.map((v, i) => {
        const yy = y(v);
        if (yy < top - 0.5 || yy > bottom) return null;
        const z = Math.abs(v - zero) < 1e-6;
        return <line key={i} x1={x0} y1={yy} x2={xe} y2={yy} stroke={z ? P.zero : P.rule} strokeWidth={z ? SIZE.zeroLine : SIZE.grid} opacity={clamp((yy - top + 40) / 40)} />;
      })}
    </g>
  );
};

/** 坐标轴（直墨线），从 from 长到 to；dashed = 灰色竖虚线（点下的落线、空列） */
export const AxisLine: React.FC<{ from: [number, number]; to: [number, number]; progress?: number; width?: number; color?: string; dashed?: boolean; alpha?: number }> = ({ from, to, progress = 1, width = SIZE.axis, color, dashed, alpha = 1 }) => {
  if (progress <= 0) return null;
  const e = eo(progress);
  return <line x1={from[0]} y1={from[1]} x2={lerp(from[0], to[0], e)} y2={lerp(from[1], to[1], e)} stroke={color || (dashed ? P.inkSoft : P.ink)} strokeWidth={dashed ? 1 : width} strokeDasharray={dashed ? "3 5" : undefined} opacity={dashed ? 0.8 * alpha : alpha} strokeLinecap="round" />;
};

/** x 轴刻度：短竖线 + 数字（逐字排出）。strong = 首尾两个用墨色 */
export const XTick: React.FC<{ x: number; y: number; label: string; progress?: number; strong?: boolean; alpha?: number; size?: number }> = ({ x, y, label, progress = 1, strong, alpha = 1, size = SIZE.tick }) =>
  progress <= 0 ? null : (
    <g opacity={alpha}>
      <line x1={x} y1={y} x2={x} y2={y + 7} stroke={P.ink} strokeWidth={1.2} />
      <SetType text={label} x={x} y={y + 30} size={size} align="center" progress={progress} color={strong ? P.ink : P.inkSoft} />
    </g>
  );

/** 顶线（图框的天花板）：gaps 是被数据冲破的位置，留 ±11 的缺口和撕口小刺，伤疤一直留着 */
export const Ceiling: React.FC<{ x0: number; x1: number; y: number; progress?: number; gaps?: number[]; alpha?: number }> = ({ x0, x1, y, progress = 1, gaps = [], alpha = 1 }) => {
  if (progress <= 0) return null;
  const xe = lerp(x0, x1, eo(progress));
  const segs: [number, number][] = [];
  let cx = x0;
  for (const gx of [...gaps].sort((a, b) => a - b)) { segs.push([cx, Math.min(xe, gx - 11)]); cx = gx + 11; }
  segs.push([cx, xe]);
  return (
    <g opacity={alpha} stroke={P.ink} fill="none">
      {segs.filter(([a, b]) => b > a).map(([a, b], i) => <line key={i} x1={a} y1={y} x2={b} y2={y} strokeWidth={1.4} />)}
      {gaps.map((gx, i) => (
        <path key={"g" + i} strokeWidth={1} d={[-1, 1].map((s) => `M${gx + s * 11} ${y}L${gx + s * 7} ${y - 6}M${gx + s * 11} ${y}L${gx + s * 14} ${y - 5}`).join("")} />
      ))}
    </g>
  );
};

export type FrozenTick = { y: number; label: string; strong?: boolean };
/**
 * 冻结刻度（屏幕层）：真实 y 轴（世界 x = axisX）滚出画面左边时，刻度字钉到左边的纸条上；
 * 轴还在画面里时，刻度字跟着轴走。note 写在 strong 那条刻度旁（如"0 = 1951–80 平均"）。
 */
export const FrozenLabels: React.FC<{ cam: Cam; axisX: number; ticks: FrozenTick[]; note?: string; alpha?: number; top?: number }> = ({ cam, axisX, ticks, note, alpha = 1, top = 20 }) => {
  const v: View = useView();
  if (alpha <= 0) return null;
  const k = v.k, strip = 118 * k;
  const ax = w2s(v, cam, axisX, 0)[0];
  const fz = clamp((150 * k - ax) / (60 * k)) * alpha;
  const bottom = v.H - 200 * k;
  return (
    <g>
      {fz > 0 ? (
        <g opacity={fz}>
          <defs>
            <linearGradient id="dv-frz" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor={P.paper} stopOpacity={0.96} /><stop offset="1" stopColor={P.paper} stopOpacity={0} /></linearGradient>
          </defs>
          <rect x={0} y={0} width={strip} height={v.H} fill={P.paper} opacity={0.96} />
          <rect x={strip} y={0} width={57 * k} height={v.H} fill="url(#dv-frz)" />
          <line x1={strip + 6.5 * k} y1={0} x2={strip + 6.5 * k} y2={v.H} stroke={P.rule} strokeWidth={k} />
        </g>
      ) : null}
      {ticks.map((t, i) => {
        const A = w2s(v, cam, cam.x - 3000, t.y), B = w2s(v, cam, cam.x + 3000, t.y), axS = w2s(v, cam, axisX, t.y);
        const sxRight = Math.max(112 * k, axS[0] - 10 * k);
        const f = (sxRight - A[0]) / (B[0] - A[0] || 1), sy = lerp(A[1], B[1], f);
        if (sy < top * k || sy > bottom) return null;
        const sz = 18 * k;
        return (
          <g key={i} opacity={alpha}>
            <rect x={sxRight - 62 * k} y={sy - 13 * k} width={66 * k} height={22 * k} fill={P.paper} />
            <SetType text={t.label} x={sxRight} y={sy + 6 * k} size={sz} align="right" color={t.strong ? P.ink : P.inkSoft} />
            {t.strong && note ? (
              <g>
                <rect x={sxRight + 10 * k} y={sy - 26 * k} width={note.length * 15 * k + 14 * k} height={20 * k} fill={P.paper} />
                <text x={sxRight + 14 * k} y={sy - 10 * k} fontFamily={FONT.mono} fontSize={15 * k} fill={P.inkSoft}>{note}</text>
              </g>
            ) : null}
          </g>
        );
      })}
    </g>
  );
};
