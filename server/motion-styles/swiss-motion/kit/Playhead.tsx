// 播放线：信号色 4px 横线。先在半拍内横向画出，再线性往下扫，扫完一个八分音符收走。
import React from "react";
import { BEAT, clamp, E8, seg, useT } from "./motion";
import { useTheme } from "./theme";

export type PlayheadProps = {
  /** 左端和长度（局部像素），通常比纸宽出两边各 24 */
  x: number;
  w: number;
  /** 扫描起止的 y（局部像素） */
  y0: number;
  y1: number;
  /** 扫描起止（秒，线性） */
  start: number;
  end: number;
  thick?: number;
};

/** 当前扫到第几行：(t - start) / 每行时长；在 [start, end] 外返回 null */
export const playRow = (t: number, start: number, end: number, rows: number) =>
  t >= start && t < end ? ((t - start) / (end - start)) * rows : null;

export const Playhead: React.FC<PlayheadProps> = ({ x, w, y0, y1, start, end, thick = 4 }) => {
  const t = useT();
  const th = useTheme();
  const ph = seg(t, start - BEAT / 2, start) * (1 - seg(t, end, end + E8));
  if (ph <= 0) return null;
  const y = y0 + (y1 - y0) * clamp((t - start) / (end - start));
  return <div style={{ position: "absolute", left: x, top: y - thick / 2, width: w * ph, height: thick, background: th.signal }} />;
};
