// 玻璃裂开、铅条补上：锯齿裂纹从撞击点在约 0.28 秒内放射出去，裂缝里透出白光；
// 一道短促的白闪（0.45 秒）和 2 帧抖动；之后每条裂纹在"焊点"时刻变成补上的铅条（伤疤留下）。照旧版示范片的数字。
import { clamp, mulberry, seg } from './lib';
import { APEX, BOT, LW } from './window';
import type { Pass } from './glass';
import type { RGB } from './lib';

export type Crack = { pts: number[][]; delay: number; w: number };
/** 以撞击点 [x, y]（世界单位）生成一组裂纹，cx 是所在尖顶窗的中心（裂纹不出窗） */
export function makeCracks(impact: [number, number], cx: number, seed = 31, n = 9): Crack[] {
  const rnd = mulberry(seed), out: Crack[] = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + rnd() * .5; let x = impact[0], y = impact[1], ang = a; const pts = [[x, y]];
    const L = 70 + rnd() * 170;
    for (let l = 0; l < L; l += 14) { ang += (rnd() - .5) * .7; x += Math.cos(ang) * 14; y += Math.sin(ang) * 14; pts.push([x, y]); if (Math.abs(x - cx) > LW / 2 || y < APEX || y > BOT) break; }
    out.push({ pts, delay: rnd() * .12, w: 2.6 + rnd() * 2 });
    if (rnd() < .6) { const j = 2 + Math.floor(rnd() * (pts.length - 3)); let [bx, by] = pts[Math.max(0, Math.min(pts.length - 1, j))], ba = ang + (rnd() > .5 ? 1 : -1) * (.6 + rnd() * .5); const bp = [[bx, by]]; for (let l = 0; l < 90; l += 12) { ba += (rnd() - .5) * .6; bx += Math.cos(ba) * 12; by += Math.sin(ba) * 12; bp.push([bx, by]); } out.push({ pts: bp, delay: .1 + rnd() * .1, w: 1.2 }); }
  }
  return out;
}
/**
 * 裂纹画法，放进 LancetState.after。tBlow = 撞击的秒；welds = 每条裂纹补成铅条的秒（按 i % welds.length 取），不补就给 []
 */
export function crackPainter(cracks: Crack[], t: number, tBlow: number, welds: number[] = []) {
  return (P: Pass, base: DOMMatrix) => {
    if (t < tBlow) return;
    P.setTransform(base);
    const g = P.g, s = P.s, grow = seg(t, tBlow, tBlow + .28);
    cracks.forEach((c, i) => {
      const f = clamp((grow - c.delay) / (1 - c.delay)), n = Math.max(2, Math.ceil(c.pts.length * f)); if (f <= 0) return;
      const pts = c.pts.slice(0, n), path = new Path2D(); pts.forEach((q, k) => k ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]));
      const mended = welds.length > 0 && t >= welds[i % welds.length];
      if (!mended) {
        g.strokeStyle = 'rgba(255,248,232,.95)'; g.lineWidth = c.w; g.lineJoin = 'round'; g.stroke(path);
        if (P.mode === 'full') { s.strokeStyle = 'rgba(20,20,24,.55)'; s.lineWidth = c.w * .5; s.stroke(path); }
      } else P.lead(path, 3.2);
    });
  };
}
/** 撞击白闪：一个点光源，放进 SceneState.pts；不在闪光时间里返回 null */
export function crackFlash(t: number, tBlow: number, impact: [number, number]): [number, number, number, number, RGB] | null {
  const fl = seg(t, tBlow, tBlow + .45);
  if (fl <= 0 || fl >= 1) return null;
  return [impact[0], impact[1], 40 + 90 * fl, 7 * (1 - fl) * (1 - fl), [1, .95, .85]];
}
/** 撞击后 2 帧（约 0.1 秒）的抖动，加到相机或人物的 x 上 */
export const crackShake = (t: number, tBlow: number, amp = 3): number => (t > tBlow && t < tBlow + .1 ? amp : 0);

/**
 * 重新上铅：一组玻璃片在 at 之前 0.5 秒沿铅条滑到新位置，途中向外鼓出一点（amp 世界单位），到位那一下是焊点。
 * 返回 0～1 的阶梯化进度（u）和这一刻的鼓出偏移（bump，乘上方向向量用）
 */
export function releadStep(t: number, at: number, amp = 7, dur = .5): { u: number; bump: number } {
  const st = Math.floor(t * 8 + 1e-6) / 8;
  const x = clamp((st - (at - dur)) / dur), u = x * x * (3 - 2 * x);
  return { u, bump: Math.sin(u * Math.PI) * amp };
}
/** 焊花：焊点时刻在 [x, y] 亮一下（0.45 秒衰减），放进 SceneState.pts */
export function weldSpark(t: number, at: number, pos: [number, number]): [number, number, number, number, RGB] | null {
  const u = seg(t, at, at + .45);
  if (u <= 0 || u >= 1) return null;
  return [pos[0], pos[1], 14, 5 * (1 - u) * (1 - u), [1, .8, .5]];
}
