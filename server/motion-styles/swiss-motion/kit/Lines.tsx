// 线条和网格：线沿长度线性长出；网格竖线每八分音符一条、横线每十六分音符一条。
import React from "react";
import { AbsoluteFill } from "remotion";
import { BEAT, E16, E8, lin, MIN_MOVE, snap, useT } from "./motion";
import { SW, useSwiss, useTheme } from "./theme";

export type RuleProps = {
  x: number;
  y: number;
  /** 长度（像素） */
  len: number;
  /** 粗细（像素），默认 1 */
  thick?: number;
  color?: string;
  /** 开始长出（秒） */
  start: number;
  /** 长出用时（秒，线性），默认一个八分音符，最短 MIN_MOVE */
  dur?: number;
  /** 方向：h 从左往右，v 从上往下，h-rev 从右往左，v-rev 从下往上 */
  dir?: "h" | "v" | "h-rev" | "v-rev";
  /** 退场：这个时刻开始从起点一端收走（秒），用 E8×2 精确缓动 */
  out?: number;
  outDur?: number;
};

/** 一条线：长出是线性，收走是精确缓动（旧版开场的红线：3px、0.5 秒划过画面） */
export const Rule: React.FC<RuleProps> = ({ x, y, len, thick = 1, color, start, dur = E8, dir = "h", out, outDur = E8 * 2 }) => {
  const t = useT();
  const th = useTheme();
  const d = Math.max(dur, MIN_MOVE);
  const p = lin(t, start + dur - d, start + dur); // 落位时刻不变，起步提前
  const o = out === undefined ? 0 : snap(t, out + outDur, outDur);
  if (p <= 0 || o >= 1) return null;
  const a = len * o;
  const b = len * p;
  const horiz = dir === "h" || dir === "h-rev";
  const rev = dir === "h-rev" || dir === "v-rev";
  const s0 = rev ? len - b : a;
  const s1 = rev ? len - a : b;
  const style: React.CSSProperties = horiz
    ? { left: x + s0, top: y, width: Math.max(0, s1 - s0), height: thick }
    : { left: x, top: y + s0, width: thick, height: Math.max(0, s1 - s0) };
  return <div style={{ position: "absolute", background: color ?? th.ink, ...style }} />;
};

export type ColumnBandsProps = {
  /** 色带从这条水平线向上下同时长出（像素），开场的红线位置 */
  y: number;
  /** 第一栏开始的时刻（秒）；之后每栏晚一个十六分音符 */
  start: number;
  /** 收起：从最右一栏开始，每栏间隔 1/64 音符（秒） */
  end?: number;
  color?: string;
  /** 只画前 n 栏（默认全部） */
  count?: number;
};

/** 画面栏色带：浅灰竖条贯穿画面，让画面网格看得见（开场、段落间隙） */
export const ColumnBands: React.FC<ColumnBandsProps> = ({ y, start, end, color = SW.band, count }) => {
  const t = useT();
  const g = useSwiss();
  const n = count ?? g.cols;
  return (
    <AbsoluteFill>
      {Array.from({ length: n }, (_, c) => {
        const pin = snap(t, start + c * E16 + E16, E16);
        const pout = end === undefined ? 0 : snap(t, end + (n - 1 - c) * E16 * 0.25 + BEAT, BEAT); // 整栏高的色带收起用一拍，不然每帧跳几百像素
        const p = pin * (1 - pout);
        if (p <= 0) return null;
        return (
          <div key={c} style={{ position: "absolute", left: g.x(c), top: y - y * p, width: g.colW, height: y * p + (g.H - y) * p, background: color }} />
        );
      })}
    </AbsoluteFill>
  );
};

/** 作品网格：从内容推出来的模块（Gerstner）。x0/y0 是左上角（作品局部坐标），cw×rh 一个模块 */
export type ModuleSpec = { x0: number; y0: number; cw: number; rh: number; cols: number; rows: number };
export const modX = (m: ModuleSpec, c: number) => m.x0 + c * m.cw;
export const modY = (m: ModuleSpec, r: number) => m.y0 + r * m.rh;
/** 一个块：第 c 列、第 r 行起、长 len 行。块宽 = 列宽 − 2×inset；相邻格合并时 merge 让上下多画 1px 防接缝 */
export const cellRect = (m: ModuleSpec, c: number, r: number, len = 1, inset = 4, vinset = 3): [number, number, number, number] => [
  modX(m, c) + inset, modY(m, r) + vinset, m.cw - 2 * inset, len * m.rh - 2 * vinset,
];

export type ModuleGridProps = {
  spec: ModuleSpec;
  /** 竖线开始的时刻（秒）：每条线性长出一个八分音符，依次晚一个八分音符 */
  start: number;
  /** 横线开始的时刻（秒），默认竖线全部开始后；依次晚一个十六分音符 */
  rowStart?: number;
  colStep?: number;
  rowStep?: number;
  /** 网格线收起的时刻（秒，0.5 秒线性收短） */
  end?: number;
  color?: string;
  /** 网格延伸出纸张、铺满画面：0→1 的进度（自己用 snap 算），延伸长度 extLen 像素 */
  extend?: number;
  extLen?: number;
  /** 纸张的宽高（延伸线从纸边往外画） */
  paper?: { w: number; h: number };
  extColor?: string;
};

/** 网格线（1px），在作品局部坐标里画 */
export const ModuleGrid: React.FC<ModuleGridProps> = ({
  spec: m, start, rowStart, colStep = E8, rowStep = E16, end, color = SW.gridBuild, extend = 0, extLen = 2600, paper, extColor = SW.grid,
}) => {
  const t = useT();
  const rs = rowStart ?? start + (m.cols + 1) * colStep - E8;
  const off = end === undefined ? 0 : lin(t, end, end + 0.5);
  const right = modX(m, m.cols);
  const bottom = modY(m, m.rows);
  const v = Array.from({ length: m.cols + 1 }, (_, c) => lin(t, start + c * colStep, start + c * colStep + E8) * (1 - off));
  const h = Array.from({ length: m.rows + 1 }, (_, r) => lin(t, rs + r * rowStep, rs + r * rowStep + E8) * (1 - off));
  const L = extLen * extend;
  const pw = paper?.w ?? right + m.x0;
  const ph = paper?.h ?? bottom + m.y0;
  return (
    <svg style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }} width={1} height={1}>
      {extend > 0 ? (
        <g stroke={extColor} strokeWidth={1}>
          {Array.from({ length: m.cols + 1 }, (_, c) => (
            <React.Fragment key={`e${c}`}>
              <line x1={modX(m, c) + 0.5} y1={0} x2={modX(m, c) + 0.5} y2={-L} />
              <line x1={modX(m, c) + 0.5} y1={ph} x2={modX(m, c) + 0.5} y2={ph + L} />
            </React.Fragment>
          ))}
          {Array.from({ length: m.rows + 1 }, (_, r) => (
            <React.Fragment key={`f${r}`}>
              <line x1={0} y1={modY(m, r) + 0.5} x2={-L} y2={modY(m, r) + 0.5} />
              <line x1={pw} y1={modY(m, r) + 0.5} x2={pw + L} y2={modY(m, r) + 0.5} />
            </React.Fragment>
          ))}
        </g>
      ) : null}
      <g stroke={color} strokeWidth={1}>
        {v.map((p, c) => (p > 0 ? <line key={`v${c}`} x1={modX(m, c) + 0.5} y1={m.y0} x2={modX(m, c) + 0.5} y2={m.y0 + (bottom - m.y0) * p} /> : null))}
        {h.map((p, r) => (p > 0 ? <line key={`h${r}`} x1={m.x0} y1={modY(m, r) + 0.5} x2={m.x0 + (right - m.x0) * p} y2={modY(m, r) + 0.5} /> : null))}
      </g>
    </svg>
  );
};
