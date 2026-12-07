// 光标 = 用户。平滑的弧线路径（inOut 缓动 + 侧向弧度），点击时缩到 0.82 倍、放出一个陶土色圆环；快速移动时带 4 个残影。
// 光标按屏幕尺寸恒定（系统大小的 1.6 倍，录屏软件常用），不随镜头放大。放在精灵层。
import React from "react";
import { EASE, lerp, seg } from "./motion";
import { useStage, usePalette } from "./Stage";
import { Pt } from "./theme";

export type CursorMove = { t0: number; t1: number; to: Pt; arc?: number };
export type CursorTrack = {
  /** 显示的时间段 [[t0, t1]]，进 0.15 秒、出 0.2 秒 */
  show: [number, number][];
  /** 移动：第一项是起点（t0=t1 也行），后面依次移动；arc 是侧向弧度（世界单位，默认 40） */
  moves: CursorMove[];
  /** 点击时刻 */
  clicks?: number[];
};

export function cursorAt(c: CursorTrack, t: number) {
  let op = 0;
  for (const [a, b] of c.show) op = Math.max(op, Math.min(seg(t, a, a + 0.15), 1 - seg(t, b - 0.2, b)));
  if (op <= 0 || !c.moves.length) return null;
  let p: Pt = c.moves[0].to, sp = 0;
  for (let i = 1; i < c.moves.length; i++) {
    const m = c.moves[i], from = c.moves[i - 1].to;
    if (t < m.t0) break;
    const k = seg(t, m.t0, m.t1), e = EASE.inOut(k), arc = m.arc ?? 40;
    const dx = m.to.x - from.x, dy = m.to.y - from.y, L = Math.hypot(dx, dy) || 1;
    p = { x: lerp(from.x, m.to.x, e) - (dy / L) * arc * Math.sin(Math.PI * e), y: lerp(from.y, m.to.y, e) + (dx / L) * arc * Math.sin(Math.PI * e) };
    sp = k < 1 ? (Math.abs(Math.sin(Math.PI * k)) * L) / (m.t1 - m.t0) : 0;
    if (k < 1) break;
  }
  let sc = 1, ring = 0;
  for (const ck of c.clicks ?? []) { if (t >= ck && t < ck + 0.1) sc = 0.82; if (t >= ck && t < ck + 0.45) ring = seg(t, ck, ck + 0.45); }
  return { ...p, op, sc, ring, sp };
}

const Arrow: React.FC<{ x: number; y: number; s: number; op: number; z: number }> = ({ x, y, s, op, z }) => (
  <svg width={22 * s} height={30 * s} viewBox="0 0 22 30" style={{ position: "absolute", left: x - 2 * s, top: y - 2 * s, opacity: op, overflow: "visible", filter: `drop-shadow(0 ${2 / z}px ${3 / z}px rgba(0,0,0,.3))` }}>
    <path d="M2 2 L2 24 L7.5 18.5 L11 27 L15 25.2 L11.6 17 L19 17 Z" fill="#000" stroke="#fff" strokeWidth={1.6} strokeLinejoin="round" />
  </svg>
);

/** 画光标（t 用 useShot().t） */
export const Cursor: React.FC<{ track: CursorTrack; t: number }> = ({ track, t }) => {
  const { cam } = useStage();
  const pal = usePalette();
  const c = cursorAt(track, t);
  if (!c) return null;
  const z = cam.z, s = (1.6 * c.sc) / z;
  const ghosts = c.sp > 900 ? [1, 2, 3, 4].map((i) => { const g = cursorAt(track, t - i * 0.012); return g ? <Arrow key={i} x={g.x} y={g.y} s={1.6 / z} op={(c.op * 0.16 * (5 - i)) / 4} z={z} /> : null; }) : null;
  const R = 26 * c.ring;
  return (
    <>
      {ghosts}
      {c.ring > 0 ? <div style={{ position: "absolute", left: c.x - R - 4, top: c.y - R - 4, width: 2 * R + 8, height: 2 * R + 8, borderRadius: "50%", border: `${3 / z}px solid ${pal.clay}`, opacity: (1 - c.ring) * 0.8 }} /> : null}
      <Arrow x={c.x} y={c.y} s={s} op={c.op} z={z} />
    </>
  );
};
