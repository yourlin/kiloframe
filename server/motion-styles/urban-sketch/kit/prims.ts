// 图元：knock（纸色遮挡）/ wash（淡彩）/ ink（墨线）/ fn（自定义）。
// 动态物体（人物、帽子、道具）先生成图元列表，再每帧用 drawPrims 画；同一套图元也能烘进静态页。
import { INK, PAPER, Poly, RGB, TAU, n2, pathPoly, rgba } from "./core";
import { Stroke, drawPen, penStroke } from "./pen";
import { wash } from "./wash";

export type Prim =
  | { k: "knock"; poly: Poly; a?: number }
  | { k: "wash"; poly: Poly; col: RGB; a?: number; j?: number; layers?: number; edge?: number; seed?: number; dx?: number; dy?: number; step?: number; edgeW?: number }
  | { k: "ink"; st: Stroke; col?: RGB; alpha?: number }
  | { k: "fn"; fn: (ctx: CanvasRenderingContext2D, o: DrawOpts) => void };
export type Prims = Prim[] & { head?: { c: number[]; r: number; fwd: number[] }; hand?: { L: number[]; R: number[] } };

export type DrawOpts = {
  /** 淡彩到了多少 0..1（0 = 纯线稿，1 = 全彩） */
  color?: number;
  /** 墨线进度：数字，或按图元给（见 inkProgress） */
  ink?: number | ((p: Prim) => number);
  /** 颜色的剪裁路径（bloomClip 生成：颜色从一点长出来） */
  clip?: ((ctx: CanvasRenderingContext2D) => void) | null;
  noKnock?: boolean;
  knock?: number;
};

export function drawPrims(ctx: CanvasRenderingContext2D, prims: Prim[], o: DrawOpts = {}) {
  const colorAmt = o.color ?? 1, inkP = o.ink ?? 1, clip = o.clip;
  for (const p of prims) {
    if (p.k === "knock") {
      if (o.noKnock) continue;
      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = rgba(PAPER, (p.a ?? 0.93) * (o.knock ?? 1));
      pathPoly(ctx, p.poly);
      ctx.fill();
      ctx.restore();
    } else if (p.k === "wash") {
      if (colorAmt <= 0) continue;
      ctx.save();
      if (clip) {
        clip(ctx);
        ctx.clip();
      }
      wash(ctx, p.poly, p.col, { a: (p.a ?? 0.6) * Math.min(1, colorAmt), j: p.j ?? 2.5, layers: p.layers ?? 2, edge: p.edge ?? 0.35, seed: p.seed ?? 1, dx: p.dx ?? 0, dy: p.dy ?? 0, step: p.step, edgeW: p.edgeW ?? 1.2 });
      ctx.restore();
    } else if (p.k === "ink") {
      const pp = typeof inkP === "function" ? inkP(p) : inkP;
      if (pp <= 0) continue;
      drawPen(ctx, p.st, pp, p.col ?? INK, p.alpha ?? 1);
    } else if (p.k === "fn") p.fn(ctx, o);
  }
}

/** 动态物体"被画出来"：t0→t1 之间墨线按图元顺序依次出现（相邻两笔重叠 25%） */
export function inkProgress(prims: Prim[], t: number, t0: number, t1: number) {
  const inks = prims.filter((p) => p.k === "ink"), n = inks.length;
  const u = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  const map = new Map<Prim, number>();
  inks.forEach((p, i) => map.set(p, Math.max(0, Math.min(1, u * n - i * 0.75))));
  return (p: Prim) => map.get(p) ?? 1;
}

/** 颜色 bloom 的剪裁：从 (cx,cy) 长出来的噪声圆，R 随上色进度变大 */
export const bloomClip = (cx: number, cy: number, R: number, seed: number) => (ctx: CanvasRenderingContext2D) => {
  ctx.beginPath();
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, r = R * (0.8 + 0.4 * n2(Math.cos(a) * 2 + seed, Math.sin(a) * 2, seed));
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
};

export type SketchShapeOpts = {
  /** 墨线线宽（像素） */
  ink?: number;
  /** 淡彩浓度 */
  wash?: number;
  /** 颜色和线的错位（像素），默认 0.8 × 线宽 */
  offset?: number;
  /** 留白强度（先把底下擦回纸色），0 = 不擦 */
  reserve?: number;
  jitter?: number;
  seed?: number;
  smooth?: boolean;
};
/** 任意闭合形状 → 钢笔淡彩图元（留白 + 错位的淡彩 + 不封口的墨线）。画用 drawPrims(ctx, prims, {color, ink}) */
export function sketchShape(poly: Poly, col: RGB, o: SketchShapeOpts = {}): Prim[] {
  const lw = o.ink ?? 2.4, off = o.offset ?? lw * 0.8, seed = o.seed ?? 1;
  const out: Prim[] = [];
  if ((o.reserve ?? 0.9) > 0) out.push({ k: "knock", poly, a: o.reserve ?? 0.9 });
  out.push({ k: "wash", poly, col, a: o.wash ?? 0.6, dx: off, dy: off * 0.5, seed, j: o.jitter ?? lw * 1.2, layers: 3, edge: 0.35 });
  out.push({ k: "ink", st: penStroke([...poly, poly[0], poly[1]], { w: lw, wob: lw * 0.4, seed, over: lw * 2, gap: 0.5, smooth: o.smooth ?? true }) });
  return out;
}
/** 一条开放的墨线图元 */
export const inkLine = (pts: Poly, o: { w?: number; wob?: number; over?: number; gap?: number; seed?: number; smooth?: boolean; alpha?: number } = {}): Prim => ({
  k: "ink",
  st: penStroke(pts, { w: o.w ?? 2.4, wob: o.wob ?? (o.w ?? 2.4) * 0.4, over: o.over ?? 5, gap: o.gap ?? 0.4, seed: o.seed ?? 1, smooth: o.smooth }),
  alpha: o.alpha,
});
