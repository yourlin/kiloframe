// 巨型章节数字：分 4 级一格一格升上来（默认一拍半，连续、每级减速一次），换下一条规则时向下沉走。底边贴住一条网格线，光学齐左。
import React from "react";
import { BEAT, E8, MIN_MOVE, snap, steps, useT } from "./motion";
import { FONT, useTheme } from "./theme";

/** 思源黑体数字的字高约 0.667 em（实测）；数字左侧的空白约 0.05 em（光学齐左时减掉） */
export const NUMERAL_ASC = 0.667;
export const NUMERAL_LSB = 0.05;

export type NumeralProps = {
  /** 数字或很短的字（"1"、"07"、"%"） */
  n: string;
  /** 左边 x：通常是第 0 栏（像素），自动减去字形左侧空白 */
  x: number;
  /** 底边（基线）y，通常和作品底边对齐（像素） */
  base: number;
  /** 字高（像素），旧版 700（65% 画面高） */
  height: number;
  /** 开始升起的时刻（秒） */
  start: number;
  /** 升完用时（秒），默认一拍半：4 级各 0.19 秒再互相重叠，30 fps 下每级有 8 帧过渡。一拍（0.5）也行，再短就蹦了 */
  dur?: number;
  /** 开始沉下的时刻（秒），两个八分音符 */
  end?: number;
  /** 升起的级数，默认 4 */
  levels?: number;
  color?: string;
  weight?: number;
};

export const Numeral: React.FC<NumeralProps> = ({ n, x, base, height, start, dur = BEAT * 1.5, end, levels = 4, color, weight = 700 }) => {
  const t = useT();
  const th = useTheme();
  if (t < start) return null;
  const size = height / NUMERAL_ASC;
  const pad = height * 0.06;
  const up = steps(t, start, start + Math.max(dur, MIN_MOVE), levels);
  const down = end === undefined ? 0 : snap(t, end + E8 * 2, E8 * 2);
  if (down >= 1) return null;
  const travel = height + pad;
  return (
    <div style={{ position: "absolute", left: 0, top: base - height - pad, width: "100%", height: height + pad, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute", left: x - size * NUMERAL_LSB, top: height + pad - size * 1.03, fontFamily: FONT, fontSize: size, fontWeight: weight,
          lineHeight: `${size * 1.3}px`, letterSpacing: "-0.04em", color: color ?? th.ink, whiteSpace: "pre",
          transform: `translateY(${(1 - up) * travel + down * travel}px)`,
        }}
      >
        {n}
      </div>
    </div>
  );
};
