// 纸张和块：纸张竖向擦出；块从上往下长出、用精确缓动落到新位置；删除是刀切。
import React from "react";
import { BEAT, E16, E8, lerp, lin, snap, useT } from "./motion";
import { SW, useTheme } from "./theme";

export type PaperProps = {
  w: number;
  h: number;
  /** 擦出落位的时刻（秒）：提前 dur 起步，从上往下 */
  at: number;
  /** 擦出用时（秒），默认一拍：纸有一千像素高，一个八分音符擦完每帧要走近三百像素，看着是闪不是擦 */
  dur?: number;
  color?: string;
  /** 纸里的内容（作品局部坐标），被纸边裁掉——出血就靠这个 */
  children?: React.ReactNode;
  /** 不裁内容（比如网格延伸要画到纸外时，把延伸线放在 Paper 外面） */
  clip?: boolean;
};

/** 一张纸（作品）。放在 Artifact 里，局部坐标 (0,0) 是左上角 */
export const Paper: React.FC<PaperProps> = ({ w, h, at, dur = BEAT, color = SW.paper, children, clip = true }) => {
  const t = useT();
  const p = snap(t, at, dur);
  if (p <= 0) return null;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h * p, background: color, overflow: clip ? "hidden" : "visible" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h }}>{children}</div>
    </div>
  );
};

type R4 = [number, number, number, number];
export type BlockProps = {
  /** 起始矩形 [x, y, w, h]（局部像素） */
  rect: R4;
  /** 出现落位的时刻（秒）：从上往下长出，一个十六分音符 */
  at: number;
  /** 移到这个矩形 */
  to?: R4;
  /** 移动落位的时刻（秒）与时长（默认一个八分音符），精确缓动 */
  moveAt?: number;
  moveDur?: number;
  color?: string;
  /** 长出方向：down 从上往下（默认），right 从左往右 */
  grow?: "down" | "right";
};

/** 平涂的块（条、方块）。没有圆角、阴影、渐变 */
export const Block: React.FC<BlockProps> = ({ rect, at, to, moveAt, moveDur = E8, color, grow = "down" }) => {
  const t = useT();
  const th = useTheme();
  const pin = snap(t, at, E16);
  if (pin <= 0) return null;
  let R = rect;
  if (to && moveAt !== undefined) {
    const pf = snap(t, moveAt, moveDur);
    R = rect.map((v, j) => lerp(v, to[j], pf)) as R4;
  }
  const [x, y, w, h] = R;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: grow === "right" ? w * pin : w, height: grow === "down" ? h * pin : h, background: color ?? th.ink }} />
  );
};

export type KnifeCutProps = {
  /** 刀线划完的时刻（秒）：一条 2px 线在之前的十六分音符里线性划过 */
  at: number;
  /** 被切元素的中线 y（局部像素）；元素在刀线划完后一个八分音符里压扁到这条线 */
  midY: number;
  /** 刀线的起止 x */
  x0: number;
  x1: number;
  color?: string;
  children: React.ReactNode;
};

/** 刀切删除：一条线划过，元素压扁到中线，消失 */
export const KnifeCut: React.FC<KnifeCutProps> = ({ at, midY, x0, x1, color, children }) => {
  const t = useT();
  const th = useTheme();
  const k = 1 - snap(t, at + E8, E8);
  if (k <= 0) return null;
  const line = t > at - E16 && t < at + E8 ? lin(t, at - E16, at) : 0;
  return (
    <>
      <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", transformOrigin: `0px ${midY}px`, transform: `scaleY(${Math.max(0.001, k)})` }}>
        {children}
      </div>
      {line > 0 ? <div style={{ position: "absolute", left: x0, top: midY - 1, width: (x1 - x0) * line, height: 2, background: color ?? th.ink }} /> : null}
    </>
  );
};
