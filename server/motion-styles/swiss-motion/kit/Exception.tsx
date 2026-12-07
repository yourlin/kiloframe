// 例外：全片唯一用信号色的元素。它不吸附、线性移动，中途停一个八分音符（回头看一眼），边走边变大；
// 离开后原位留下一圈细线空环和一条轨迹线，网格消失时一起收走。
import React from "react";
import { E, E8, lerp, lin, snap, useT } from "./motion";
import { useTheme } from "./theme";

export type Circle = { cx: number; cy: number; d: number };
export type ExceptionPath = {
  from: Circle;
  to: Circle;
  /** 出发时刻（秒） */
  depart: number;
  /** 中途停顿的起止（秒），默认停一个八分音符 */
  pause?: [number, number];
  /** 停顿时走完的比例，默认 0.4 */
  pauseAt?: number;
  /** 落地时刻（秒） */
  land: number;
};

/** 例外这一帧的位置（线性，不吸附） */
export const exceptionState = (t: number, P: ExceptionPath): Circle & { a: number } => {
  const pa = P.pauseAt ?? 0.4;
  const pause = P.pause ?? [lerp(P.depart, P.land, pa), lerp(P.depart, P.land, pa) + E8];
  const a = lin(t, P.depart, pause[0]) * pa + lin(t, pause[1], P.land) * (1 - pa);
  return { cx: lerp(P.from.cx, P.to.cx, a), cy: lerp(P.from.cy, P.to.cy, a), d: lerp(P.from.d, P.to.d, a), a };
};

export type ExceptionProps = {
  path: ExceptionPath;
  /** 进场：从这个位置用一拍的精确缓动落到 from（比如从纸的上边沿着自己的列落下） */
  enter?: { from: Circle; at: number; dur?: number };
  /** 犹豫：这个时刻往右抽动 0.25 个直径再弹回原位（精确缓动，各一个十六分音符） */
  hesitate?: number;
  /** 留下的空环和轨迹线（1.5px 信号色），这个时刻收走 */
  trailUntil?: number;
  /** 形状：圆（默认）或方块 */
  shape?: "circle" | "square";
  /** 被击中：一圈信号色细线向外扩散（0→1 的进度） */
  pulse?: number;
  color?: string;
};

export const Exception: React.FC<ExceptionProps> = ({ path, enter, hesitate, trailUntil, shape = "circle", pulse = 0, color }) => {
  const t = useT();
  const th = useTheme();
  const col = color ?? th.signal;
  let c: Circle = exceptionState(t, path);
  if (t < path.depart) {
    c = { ...path.from };
    if (enter) {
      const p = snap(t, enter.at, enter.dur ?? 0.5);
      if (t < enter.at - (enter.dur ?? 0.5)) return null;
      c = { cx: lerp(enter.from.cx, c.cx, p), cy: lerp(enter.from.cy, c.cy, p), d: lerp(enter.from.d, c.d, p) };
    }
    if (hesitate !== undefined) c.cx += 0.125 * c.d * (snap(t, hesitate, 0.125) - snap(t, hesitate + 0.375, 0.125));
  }
  const r = shape === "circle" ? "50%" : 0;
  const trail = trailUntil !== undefined && t > path.depart && t < trailUntil + E8;
  const k = trailUntil === undefined ? 1 : 1 - snap(t, trailUntil + E8, E8);
  const f = path.from;
  return (
    <>
      {trail ? (
        <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={1} height={1}>
          <circle cx={f.cx} cy={f.cy} r={(f.d / 2) * k} fill="none" stroke={col} strokeWidth={1.5} />
          <line x1={lerp(f.cx, c.cx, 1 - k)} y1={lerp(f.cy, c.cy, 1 - k)} x2={c.cx} y2={c.cy} stroke={col} strokeWidth={1.5} />
        </svg>
      ) : null}
      <div style={{ position: "absolute", left: c.cx - c.d / 2, top: c.cy - c.d / 2, width: c.d, height: c.d, borderRadius: r, background: col }} />
      {pulse > 0 && pulse < 1 ? (
        <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={1} height={1}>
          <circle cx={c.cx} cy={c.cy} r={c.d / 2 + 70 * E(pulse)} fill="none" stroke={col} strokeWidth={6 * (1 - pulse)} />
        </svg>
      ) : null}
    </>
  );
};
