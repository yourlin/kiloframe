// 手写字：写在页面上（跟着镜头走），从左到右写出来。平台只有 Noto Sans CJK SC，用细字重 + 每个字轻微的转角、基线起伏、墨色深浅模拟手写。
import { INK, RGB, clamp, n2, rgba } from "./core";

export const HAND_FONT = '"Noto Sans CJK SC", sans-serif';

export type HandOpts = {
  /** 字重：注记 300，标题 400～500 */
  weight?: number;
  col?: RGB;
  alpha?: number;
  /** 整行的倾斜（弧度），注记常用 -0.03 */
  rot?: number;
  align?: "left" | "center" | "right";
  /** 每个字的抖动强度（0 = 端正，1 = 默认） */
  jitter?: number;
  /** 字距（em） */
  tracking?: number;
  seed?: number;
};

/** 量一行手写字的宽度 */
export function measureHand(ctx: CanvasRenderingContext2D, text: string, size: number, o: HandOpts = {}) {
  ctx.save();
  ctx.font = `${o.weight ?? 300} ${size}px ${HAND_FONT}`;
  let w = 0;
  for (const ch of text) w += ctx.measureText(ch).width + size * (o.tracking ?? 0.02);
  ctx.restore();
  return w;
}
/**
 * 在页面上写一行字。p = 写到百分之几（0..1，按字宽从左到右揭开，笔尖处有一个半字宽的淡入）。
 * 原片的写字速度：注记 0.8 秒一行，标题 1.3 秒一行。返回这一行的宽度。
 */
export function handwrite(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, p: number, o: HandOpts = {}) {
  const total = measureHand(ctx, text, size, o);
  if (p <= 0) return total;
  const jit = o.jitter ?? 1, seed = o.seed ?? 3, track = size * (o.tracking ?? 0.02);
  const x0 = o.align === "right" ? -total : o.align === "center" ? -total / 2 : 0;
  ctx.save();
  ctx.translate(x, y);
  if (o.rot) ctx.rotate(o.rot);
  ctx.font = `${o.weight ?? 300} ${size}px ${HAND_FONT}`;
  ctx.textBaseline = "alphabetic";
  const reveal = total * clamp(p) * 1.04;
  let cx = x0, i = 0;
  for (const ch of text) {
    const w = ctx.measureText(ch).width;
    const pos = cx - x0;
    const vis = clamp((reveal - pos) / (w * 0.5 + 1));
    if (vis <= 0) break;
    const r = (n2(i * 1.7, 2, seed) - 0.5) * 0.09 * jit, dy = (n2(i * 0.9, 5, seed) - 0.5) * size * 0.07 * jit, dk = 0.82 + 0.18 * n2(i * 2.3, 9, seed);
    ctx.save();
    ctx.translate(cx + w / 2, dy);
    ctx.rotate(r);
    ctx.fillStyle = rgba(o.col ?? INK, (o.alpha ?? 0.92) * dk * vis);
    ctx.fillText(ch, -w / 2, 0);
    ctx.restore();
    cx += w + track;
    i++;
  }
  ctx.restore();
  return total;
}
/** 手写下划线 / 删除线：一笔从左到右的墨线（用 pen.ts 的 penStroke 画出来更像，这里给最常用的一种） */
export const underline = (x: number, y: number, w: number): [number, number][] => [
  [x - 6, y + 2],
  [x + w * 0.5, y - 3],
  [x + w + 10, y + 1],
];
