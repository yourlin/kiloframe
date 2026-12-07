// 转场：近景祥云幕（两半前缘正好相接）、圆形扩散（iris）、光弧（从窗口长向光源的虚线光）。
// 叠化和灯灭 / 灯亮不需要组件：叠化用 LightBox 的 grade.fade（或者在整片层面交叉淡化），灯灭灯亮用 lampOff / lampOn。
import React from "react";
import { AbsoluteFill } from "remotion";
import { useLamp } from "./LightBox";
import { Sheet } from "./Sheet";
import { Pen } from "./pen";
import { TAU, clamp, mulberry } from "./theme";

export type CloudCurtainProps = {
  /** 0 = 完全拉开（看不见），1 = 合上（两半前缘相接） */
  close: number;
  /** 幕布离相机的距离（米），默认 .4（一定在所有纸层前面） */
  dist?: number;
  /** 幕布颜色，默认 #cfc4dc（浅紫灰纸） */
  col?: string;
};

const half = (x: Pen, side: 1 | -1, s: number, col: string) => {
  const R = mulberry(side > 0 ? 3 : 7), edge = side > 0 ? -0.03 * s : 0.03 * s;
  x.fillStyle = col;
  if (side > 0) x.fillRect(edge, -0.2 * s, 0.25 * s - edge, 0.4 * s); else x.fillRect(-0.25 * s, -0.2 * s, 0.25 * s + edge, 0.4 * s);
  x.beginPath();
  for (let i = 0; i < 12; i++) { const y = (-0.2 + i * 0.036) * s, r = (0.024 + R() * 0.01) * s; x.circle(edge - side * 0.004 * s, y, r); }
  x.fill();
  x.cut(() => {
    x.lineCap = "round";
    for (let i = 0; i < 12; i++) {
      const cy = (-0.2 + i * 0.036) * s, cx = edge - side * 0.004 * s, r = 0.02 * s;
      x.lineWidth = 0.0022 * s; x.beginPath();
      for (let k = 0; k <= 30; k++) {
        const u = k / 30, th = -side * u * 1.7 * TAU + 1, rr = r * (0.15 + 0.6 * u);
        if (k) x.lineTo(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr); else x.moveTo(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr);
      }
      x.stroke();
    }
  });
};

/** 近景祥云幕：镜头最后 1.2 秒合上（close 0→1, eio），下一镜头开头 1.3 秒拉开（1→0） */
export const CloudCurtain: React.FC<CloudCurtainProps> = (p) => {
  const L = useLamp();
  const k = clamp(p.close);
  if (k <= 0.001) return null;
  const dist = p.dist ?? 0.4;
  const z = L.cam.z - dist;
  const s = dist / 0.41; // 尺寸按旧版（距离 .41 m 时半幅 .25 × .4 m）等比放大
  const col = p.col ?? "#cfc4dc";
  const off = (0.035 + (1 - k) * 0.35) * s;
  const cx = L.cam.x, cy = L.cam.y;
  return (
    <>
      <Sheet z={z} x={cx + off} y={cy} w={0.5 * s} h={0.4 * s} trans={0.45} shadow={false} maxBlur={2} draw={(x) => half(x, 1, s, col)} />
      <Sheet z={z} x={cx - off} y={cy} w={0.5 * s} h={0.4 * s} trans={0.45} shadow={false} maxBlur={2} draw={(x) => half(x, -1, s, col)} />
    </>
  );
};

/** 圆形扩散：k 0→1 从 center（画面比例）把里面的画面圆形打开 */
export const Iris: React.FC<{ k: number; center?: [number, number]; children: React.ReactNode }> = ({ k, center = [0.5, 0.5], children }) => {
  const r = clamp(k) * 120;
  return (
    <AbsoluteFill style={{ clipPath: k >= 1 ? undefined : `circle(${r.toFixed(2)}% at ${center[0] * 100}% ${center[1] * 100}%)` }}>{children}</AbsoluteFill>
  );
};

export type LightArcsProps = {
  /** 每道光弧：起点（窗口）、控制点、终点（光源边上），世界坐标 */
  arcs: { from: [number, number]; ctrl: [number, number]; to: [number, number] }[];
  /** 光源中心（光弧从外往里长向它） */
  center: [number, number];
  z: number;
  /** 0..1 生长进度 */
  k: number;
  col?: string;
  glowCol?: string;
};

/** 光弧：从两扇窗长向同一个月亮的虚线光（“两扇窗，一个光”） */
export const LightArcs: React.FC<LightArcsProps> = (p) => {
  const L = useLamp();
  if (p.k <= 0.001) return null;
  const w = L.box.w - 0.002, h = L.box.h - 0.002;
  const draw = (c: Pen, col: string) => {
    c.strokeStyle = col; c.lineCap = "round"; c.setLineDash([0.0025, 0.004]); c.lineWidth = 0.0012;
    for (const a of p.arcs) { c.beginPath(); c.moveTo(a.from[0], a.from[1]); c.quadraticCurveTo(a.ctrl[0], a.ctrl[1], a.to[0], a.to[1]); c.stroke(); }
  };
  return (
    <Sheet z={p.z} w={w} h={h} trans={0} shadow={false} finish={{ rim: 0, under: 0, grain: false }} glow={3} glowCol={p.glowCol ?? "#ffd990"}
      clipCircle={{ cx: p.center[0], cy: p.center[1], r: (1 - clamp(p.k)) * 0.3, inside: false }}
      draw={(c) => draw(c, p.col ?? "#f6dca0")} glowDraw={(g) => draw(g, "#fff")} />
  );
};
