// 巨浪：泼墨浪身 + 几笔巨大的含墨笔（笔势就是浪势）+ 宋人水图式水纹线 + 浪头墨点水沫。
// 局部坐标：原点在浪脚水面，y 向上为负，浪高约 650 单位 × s。
import { mk, draw, mass, blot, InkCtx } from "./brush";
import { clamp, lerp, mulberry, Pt } from "./noise";

function cr(pts: Pt[], n = 8): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; const f = (j: number) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3); out.push([f(0), f(1)]); }
  }
  out.push(pts[pts.length - 1]); return out;
}

export type WaveOpts = { x?: number; y?: number; s?: number; /** 涌起 0..1 */ rise?: number; /** 浪头卷曲 0..1 */ curl?: number; /** 秒 */ t?: number; seed?: number; am?: number;
  /** 画出来的进度 0..1：浪身先铺、几笔含墨大笔依次从浪脚扫上去、再加水纹线、最后溅出水沫（默认 1） */ p?: number };

export function waveShape(o: WaveOpts) {
  const r = o.rise ?? 1, c = o.curl ?? 1, t = o.t ?? 0;
  const sway = Math.sin(t * 1.7) * 6;
  const face = [[-460, 0], [-310, -55 * r], [-165, -210 * r], [-70, -440 * r], [-10 + sway * 0.3, -610 * r]];
  const crest = [-10 + sway * 0.5, -650 * r];
  const lip = [[40, -600 * r], crest, [lerp(-10, -90, c), lerp(-690, -725, c) * r], [lerp(0, -200, c), lerp(-700, -728, c) * r], [lerp(10, -272, c), lerp(-680, -684, c) * r], [lerp(20, -290, c) + sway, lerp(-650, -618, c) * r]];
  const back = [crest, [130, -590 * r], [310, -420 * r], [540, -260 * r], [820, -150 * r], [1150, -70 * r], [1500, -20 * r]];
  return { face, crest, lip, back, r, c };
}

/** 画一道巨浪（面朝左卷）。返回浪形（crest 浪顶等，局部坐标） */
export function wave(L: InkCtx, o: WaveOpts) {
  const x0 = o.x ?? 0, y0 = o.y ?? 0, s = o.s ?? 1, am = o.am ?? 1, R = mulberry(o.seed ?? 21), t = o.t ?? 0;
  const W = waveShape(o);
  const T = (p: Pt): Pt => [x0 + p[0] * s, y0 + p[1] * s];
  const r = W.r; if (r <= 0.02) return W;
  const pp = o.p ?? 1, seg = (a: number, b: number) => clamp((pp - a) / (b - a));
  const body = [...W.face, W.crest, ...W.back.slice(1), [1500, 30], [-460, 30]].map(T);
  mass(L.wet, body, 0.32 * am * seg(0.05, 0.5), 8 * s, 3, [0, y0 - 650 * r * s, 0, y0 + 20 * s, 1, 0.15]);
  const guide = [...W.face, ...W.lip.slice(1)];
  const strokes = [
    { off: [0, 0], w: 130, tone: 0.85, dry: 0.42, k: 1 },
    { off: [90, 30], w: 110, tone: 0.7, dry: 0.5, k: 0.93 },
    { off: [190, 70], w: 95, tone: 0.55, dry: 0.55, k: 0.85 },
    { off: [300, 110], w: 80, tone: 0.45, dry: 0.6, k: 0.74 },
    { off: [-40, -10], w: 36, tone: 0.95, dry: 0.35, k: 1.03 },
  ];
  strokes.forEach((st, i) => {
    const pts = guide.map((p, j) => { const u = j / (guide.length - 1); return [p[0] * st.k + st.off[0] * (1 - u * 0.9), p[1] * st.k * (1 - (1 - st.k) * 0.2) + st.off[1] * (1 - u)]; });
    draw(L, mk(cr(pts, 4).map(T), { w: st.w * s, tone: st.tone, darkDir: [-1, -1], side: 0.9, brWet: true, body: 0.32, dry: st.dry, wet: 0.85, prof: "rise", rough: 0.2, nb: 56, seed: 300 + i }), seg(i * 0.1, i * 0.1 + 0.35), am);
  });
  for (let k = 0; k < 2; k++) {
    const pts = W.back.map((p) => [p[0] + 20 + k * 60, p[1] + 30 + k * 70 * r]);
    draw(L, mk(cr(pts, 3).map(T), { w: (70 - k * 20) * s, tone: 0.4 - k * 0.12, darkDir: [0, -1], side: 0.8, brWet: true, body: 0.3, dry: 0.55, wet: 0.9, prof: "lens", seed: 350 + k }), seg(0.45 + k * 0.08, 0.7 + k * 0.08), am);
  }
  for (let k = 0; k < 6; k++) {
    const f = k / 5, off = 60 + f * 380;
    const g = [[-420 + off * 0.5, -6], [-280 + off * 0.8, -70 * r * (1 - f * 0.5)], [-140 + off, -230 * r * (1 - f * 0.45)], [-50 + off * 0.9, -440 * r * (1 - f * 0.4)], [off * 0.75, -580 * r * (1 - f * 0.35)]];
    draw(L, mk(cr(g, 3).map(T), { w: 2.6 * s, tone: 0.8, dry: 0.6, wet: 0.2, prof: "tip", seed: 400 + k }), seg(0.55 + k * 0.04, 0.8 + k * 0.04), am * 0.8);
  }
  const n = Math.round(46 * W.c * seg(0.82, 1));
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI, d = 30 + R() * 160;
    const px = W.crest[0] - 120 + Math.cos(a) * d * 1.4 + Math.sin(t * 2 + i) * 6, py = W.crest[1] - Math.sin(a) * d * 0.8 - 20 + Math.cos(t * 1.7 + i) * 5;
    const p = T([px, py]); blot(L.wet, p[0], p[1], (2 + R() * 7) * s, 0.75 * am, R() * 3, 0.7 + R() * 0.3, i);
  }
  return W;
}

/** 宋人水图式的平行水纹线（静水面、远江）：n 条，越靠近 y 端越密 */
export function waveLines(L: InkCtx, x0: number, x1: number, y: number, n: number, s = 1, t = 0, seed = 41, am = 1) {
  const R = mulberry(seed);
  for (let i = 0; i < n; i++) {
    const f = i / Math.max(1, n - 1), yy = y + Math.pow(f, 1.6) * 120 * s, amp = (6 + f * 8) * s, ph = R() * 6 + t * 0.8;
    const pts: Pt[] = [];
    for (let k = 0; k <= 10; k++) { const u = k / 10; pts.push([lerp(x0, x1, u), yy + Math.sin(u * 9 + ph) * amp * (0.6 + 0.4 * Math.sin(u * 3 + i))]); }
    draw(L, mk(pts, { w: (1.6 + f * 1.4) * s, tone: 0.5 + f * 0.3, dry: 0.6, wet: 0.2, prof: "tip", seed: seed * 10 + i }), 1, am * (0.5 + f * 0.5));
  }
}
