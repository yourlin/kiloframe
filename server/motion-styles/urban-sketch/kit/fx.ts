// 画出来的"看不见的力"：风线、阵风、被风卷起的叶子、涟漪、声音线、热浪；以及纸色光环、地面影子。都画在页面坐标里（SketchShot 的 draw 回调）。
import { INK, LEAF, PALETTES, Pt, RGB, TAU, clamp, ei, ellipse, eo, lerp, n2, rgba, rough } from "./core";
import { drawPen, penStroke } from "./pen";
import { dab } from "./wash";
import { drawPrims } from "./prims";

/**
 * 一道"~@"风线：沿 dir 方向的一段波浪线，尾巴卷成一个圈。age = 出生后的秒数：
 * 0.4 秒画出来（easeOut），0.55 秒后从尾巴擦掉（0.75 秒，easeIn），1.3 秒后消失。
 * 原片在物体被风带走时每一拍在物体身后生一道（左右交替）。
 */
export function windCurl(ctx: CanvasRenderingContext2D, at: Pt, dir: Pt, age: number, o: { size?: number; side?: 1 | -1; seed?: number; w?: number } = {}) {
  if (age < 0 || age > 1.3) return;
  const l = Math.hypot(dir[0], dir[1]) || 1, dx = dir[0] / l, dy = dir[1] / l, side = o.side ?? 1, seed = o.seed ?? 1;
  const sz = o.size ?? 30 + 14 * n2(seed, 1), L = sz * 4.2, [ox, oy] = at;
  const pts: Pt[] = [];
  for (let i = 0; i <= 18; i++) {
    const u = i / 18, along = -L + u * L, wv = Math.sin(u * Math.PI * 1.5) * sz * 0.25 * side;
    pts.push([ox + dx * along - dy * wv, oy + dy * along + dx * wv]);
  }
  for (let i = 1; i <= 22; i++) {
    const a = (i / 22) * TAU * 1.15, r = sz * 0.5 * (1 - (i / 22) * 0.6);
    const cx = ox - dy * side * sz * 0.5, cy = oy + dx * side * sz * 0.5, lx = Math.sin(a) * r, ly = -Math.cos(a) * r;
    pts.push([cx + dx * lx + dy * side * ly, cy + dy * lx - dx * side * ly]);
  }
  const st = penStroke(pts, { w: o.w ?? 2.1, wob: 0.6, seed: 300 + seed, over: 1 });
  drawPen(ctx, st, eo(age / 0.4), INK, 0.8, ei(clamp((age - 0.55) / 0.75)));
}
/**
 * 一阵风：n 道长风线从 from 扫向 to（相邻错开 0.28 秒），每道 0.5 秒画出、0.5 秒后用 0.7 秒从尾巴擦掉，末端一个小圈。
 * 原片用它让风"先于物体被画出来"。
 */
export function gust(ctx: CanvasRenderingContext2D, t: number, t0: number, from: Pt, to: Pt, o: { n?: number; spacing?: number; seed?: number } = {}) {
  const n = o.n ?? 5, sp = o.spacing ?? 55;
  for (let k = 0; k < n; k++) {
    const tk = t0 + k * 0.28, age = t - tk;
    if (age < 0 || age > 1.2) continue;
    const yo = k * sp + 25 * n2(k, 2), x1 = from[0] - k * 40, x0 = to[0];
    const pts: Pt[] = [];
    for (let i = 0; i <= 30; i++) {
      const u = i / 30;
      pts.push([lerp(x1, x0, u), lerp(from[1], to[1], u) + yo + Math.sin(u * 5 + k) * 14 - u * 30]);
    }
    const cx = x0 + 10, cy = lerp(from[1], to[1], 1) + yo - 30;
    const dir = Math.sign(x0 - x1) || -1;
    for (let i = 1; i <= 16; i++) {
      const a = (i / 16) * TAU * 0.95, r = 34 * (1 - (i / 16) * 0.55);
      pts.push([cx + dir * Math.sin(a) * r, cy + 30 - Math.cos(a) * r]);
    }
    drawPen(ctx, penStroke(pts, { w: 2.2, wob: 0.7, seed: 600 + k + (o.seed ?? 0), over: 2 }), eo(age / 0.5), INK, 0.75, ei(clamp((age - 0.5) / 0.7)));
  }
}
/** 被风卷起、跟在物体后面的叶子：n 片淡彩色点 + 一笔墨，每片晚 0.09 秒。path(t) = 被跟的物体轨迹 */
export function leafTrail(ctx: CanvasRenderingContext2D, t: number, path: (t: number) => Pt, o: { n?: number; boil?: number; cols?: RGB[] } = {}) {
  const cols = o.cols ?? [LEAF.light, LEAF.mid, LEAF.sun];
  for (let i = 0; i < (o.n ?? 12); i++) {
    const tt = t - (0.25 + i * 0.09), c = path(tt);
    const x = c[0] + Math.sin(tt * 3.1 + i) * (40 + i * 6), y = c[1] + Math.cos(tt * 2.3 + i * 2) * (30 + i * 5) + i * 6, a = t * 5 + i, sz = 9 + (i % 3) * 3;
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    dab(ctx, x, y, sz, a, cols[i % cols.length], 0.75, i + (o.boil ?? 0) * 3);
    ctx.restore();
    drawPen(ctx, penStroke([[x - Math.cos(a) * sz, y - Math.sin(a) * sz], [x + Math.cos(a) * sz * 1.2, y + Math.sin(a) * sz * 1.2]], { w: 1.4, wob: 0.3, seed: i, over: 0 }), 1, INK, 0.7);
  }
}
/** 水面涟漪：t0 起 4 圈（间隔 0.22 秒），半径 20 + 140 px/s，2.2 秒淡出 */
export function ripples(ctx: CanvasRenderingContext2D, t: number, t0: number, c: Pt, o: { n?: number; flat?: number } = {}) {
  for (let k = 0; k < (o.n ?? 4); k++) {
    const a = t - t0 - k * 0.22;
    if (a < 0 || a > 2.2) continue;
    const r = 20 + a * 140;
    ctx.save();
    ctx.strokeStyle = rgba(INK, clamp(1 - a / 2.2) * 0.8);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(c[0], c[1], r, r * (o.flat ?? 0.22), 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}
/** 声音画成墨线：从 c 朝 ang 方向的三道弧，每道 0.3 秒画出、错开 0.12 秒，循环周期 period 秒（铃声、音乐、叫卖） */
export function soundArcs(ctx: CanvasRenderingContext2D, t: number, c: Pt, ang: number, o: { r?: number; period?: number; seed?: number } = {}) {
  const r0 = o.r ?? 40, per = o.period ?? 1.2;
  for (let k = 0; k < 3; k++) {
    const age = (((t - k * 0.12) % per) + per) % per;
    const r = r0 * (1 + k * 0.6), pts: Pt[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = ang - 0.5 + i / 8;
      pts.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
    }
    drawPen(ctx, penStroke(pts, { w: 2, wob: 0.5, seed: (o.seed ?? 7) + k, over: 2 }), eo(age / 0.3), INK, 0.8, ei(clamp((age - 0.6) / 0.4)));
  }
}
/** 热气、香味、蒸汽：从 base 往上的 n 条波浪线，波形随时间上移（1.6 秒一个周期） */
export function heatWaves(ctx: CanvasRenderingContext2D, t: number, base: Pt, o: { n?: number; h?: number; spread?: number; seed?: number } = {}) {
  const n = o.n ?? 3, h = o.h ?? 120, sp = o.spread ?? 40;
  for (let k = 0; k < n; k++) {
    const ph = ((t / 1.6 + k / n) % 1 + 1) % 1, x = base[0] + (k - (n - 1) / 2) * sp, pts: Pt[] = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      pts.push([x + Math.sin(u * 7 + t * 4 + k) * 9, base[1] - u * h - ph * 20]);
    }
    const st = penStroke(pts, { w: 1.8, wob: 0.4, seed: (o.seed ?? 3) + k, over: 0 });
    drawPen(ctx, st, clamp(ph * 3), INK, 0.7 * (1 - ph), clamp((ph - 0.5) * 2));
  }
}
/** 纸色光环：在繁忙的叶子上把小主角托出来（rough 的椭圆擦回纸色，a ≈ 0.32） */
export function paperHalo(ctx: CanvasRenderingContext2D, c: Pt, r: number, boil = 0, a = 0.32) {
  drawPrims(ctx, [{ k: "knock", poly: rough(ellipse(c[0], c[1] - r * 0.1, r * 1.12, r * 0.86, 20), r * 0.12, boil), a }], {});
}
/** 地面影子：脚下一块乘法叠色的扁椭圆（long 0..1 = 趴下时拉长） */
export function groundShadow(ctx: CanvasRenderingContext2D, x: number, y: number, S: number, a = 0.3, col: RGB = PALETTES.park.shadow, long = 0) {
  if (a <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = rgba(col, a);
  ctx.beginPath();
  ctx.ellipse(x + S * lerp(0.08, 0.32, long), y + S * lerp(0.005, 0.01, long), S * lerp(0.17, 0.55, long), S * lerp(0.035, 0.05, long), 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}
