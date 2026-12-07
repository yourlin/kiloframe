// 钢笔：细褐色签字笔，抖动 + 两头出头 + 轻微粗细变化 + 偶尔断笔，可以按进度画出来、从尾巴擦掉。
import { INK, Poly, RGB, clamp, lerp, n2, resample, rgba, rng, spline } from "./core";

export type PenOpts = {
  /** 线宽（页面像素），近景 2.4～3.4，远景 1.3～1.6 */
  w?: number;
  /** 抖动幅度（像素），约 0.4 × 线宽，0.9～1.3 */
  wob?: number;
  /** 出头长度（像素），3～8 */
  over?: number;
  /** 断笔概率 0..1：长线的 30～60% 有一处 3～9 px 的小缺口 */
  gap?: number;
  seed?: number;
  /** 是否先做 Catmull-Rom 平滑（折线、楼的边线传 false） */
  smooth?: boolean;
  step?: number;
  freq?: number;
  /** 墨的不透明度 0..1 */
  alpha?: number;
};
export type Stroke = { P: Poly; W: number[]; S: number[]; L: number; gaps: [number, number][]; alpha: number };

export function penStroke(pts: Poly, o: PenOpts = {}): Stroke {
  const w = o.w ?? 2.4, wob = o.wob ?? 1.1, seed = o.seed ?? 1, r = rng(seed);
  let P = pts.length > 2 && o.smooth !== false ? spline(pts, 6) : pts;
  const step = o.step ?? Math.max(2, w * 1.4);
  P = resample(P, step);
  if (P.length < 2) P = [pts[0], pts[pts.length - 1]];
  // 出头：两端沿切线延长一点（速写的"不封口"）
  const over = (o.over ?? 4) * (0.4 + r());
  const ext = (a: number[], b: number[], d: number): [number, number] => {
    const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
    return [a[0] + ((a[0] - b[0]) / l) * d, a[1] + ((a[1] - b[1]) / l) * d];
  };
  P = [ext(P[0], P[1], over * 0.5), ...P, ext(P[P.length - 1], P[P.length - 2], over)];
  const n = P.length, out: Poly = [], W: number[] = [], S = [0];
  const ph = r() * 100, f = (o.freq ?? 0.018) * (0.7 + r() * 0.6);
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const s = i * step, d = (n2(s * f + ph, 0, seed) - 0.5) * 2 * wob + (n2(s * f * 5 + ph, 3, seed) - 0.5) * wob * 0.35;
    out.push([P[i][0] + nx * d, P[i][1] + ny * d]);
    const u = i / (n - 1);
    W.push(w * (0.55 + 0.45 * Math.pow(Math.sin(Math.PI * clamp(u * 1.1 - 0.02)), 0.35)) * (0.85 + 0.3 * n2(s * 0.01 + 5, ph, seed)));
    if (i) S.push(S[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  }
  const gaps: [number, number][] = [];
  if (o.gap && S[n - 1] > 60 && r() < o.gap) {
    const g0 = 0.25 + r() * 0.5;
    gaps.push([g0, g0 + (3 + r() * 6) / S[n - 1]]);
  }
  return { P: out, W, S, L: S[n - 1], gaps, alpha: o.alpha ?? 1 };
}
const inGap = (st: Stroke, u: number) => st.gaps.some((g) => u > g[0] && u < g[1]);

/** 画一笔：p = 画到百分之几（画出来），from = 从尾巴擦掉到百分之几 */
export function drawPen(ctx: CanvasRenderingContext2D, st: Stroke, p = 1, col: RGB = INK, alpha = 1, from = 0) {
  if (p <= 0 || from >= p) return;
  const end = st.L * clamp(p), beg = st.L * clamp(from);
  ctx.strokeStyle = rgba(col, alpha * st.alpha);
  ctx.lineCap = "round";
  for (let i = 1; i < st.P.length; i++) {
    if (st.S[i - 1] > end) break;
    if (st.S[i] < beg) continue;
    const u = st.S[i] / st.L;
    if (inGap(st, u)) continue;
    let [x1, y1] = st.P[i];
    if (st.S[i] > end) {
      const k = (end - st.S[i - 1]) / (st.S[i] - st.S[i - 1] || 1);
      x1 = lerp(st.P[i - 1][0], x1, k);
      y1 = lerp(st.P[i - 1][1], y1, k);
    }
    ctx.lineWidth = st.W[i];
    ctx.beginPath();
    ctx.moveTo(st.P[i - 1][0], st.P[i - 1][1]);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
}

/** 烘进静态层：ink 画布（不透明 = 覆盖度）+ time 画布（灰度 = 这一段被画到的时刻，darken 取最早） */
export function rasterPen(inkCtx: CanvasRenderingContext2D, timeCtx: CanvasRenderingContext2D, st: Stroke, t0: number, dur: number, win: [number, number]) {
  inkCtx.strokeStyle = "#000";
  inkCtx.lineCap = "round";
  timeCtx.lineCap = "round";
  for (let i = 1; i < st.P.length; i++) {
    const u = st.S[i] / st.L;
    if (inGap(st, u)) continue;
    const a = st.P[i - 1], b = st.P[i];
    inkCtx.globalAlpha = st.alpha;
    inkCtx.lineWidth = st.W[i];
    inkCtx.beginPath();
    inkCtx.moveTo(a[0], a[1]);
    inkCtx.lineTo(b[0], b[1]);
    inkCtx.stroke();
    const tt = t0 + dur * (st.S[i - 1] / st.L), v = Math.round(1 + clamp((tt - win[0]) / win[1]) * 253);
    timeCtx.strokeStyle = `rgb(${v},${v},${v})`;
    timeCtx.lineWidth = st.W[i] + 3;
    timeCtx.beginPath();
    timeCtx.moveTo(a[0], a[1]);
    timeCtx.lineTo(b[0], b[1]);
    timeCtx.stroke();
  }
  inkCtx.globalAlpha = 1;
}
