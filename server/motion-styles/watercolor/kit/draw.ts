// 画布里常用的几步：放一株画好的东西、太阳印、刷一道色票、画一块区域（地图、色块）。
import { clamp, drawList, drawS, eo, mk, qcurve, rgba, rnd, ss, sway as swayAt, washPoly, withSeed, strokeAlong, type Pt, type Sprite, type Stroke } from "./engine";
import { ACCENT, INK2, PAPER } from "./theme";

/**
 * 在 (X,Y)（设计单位，根部）放一株：p<1 逐笔画入，p≥1 贴缓存；完成后按 swayAmt 轻摇。
 * c 要先 c.scale(u,u)。u 传 Frame.u（用于恢复变换）。
 */
export function drawThing(c: CanvasRenderingContext2D, g: { S: Stroke[]; spr: Sprite }, X: number, Y: number, p: number, o: { u: number; t?: number; sway?: number; ph?: number; alpha?: number; scale?: number } ) {
  if (p <= 0) return;
  const sk = o.sway && p >= 1 ? swayAt(o.t ?? 0, o.sway, o.ph ?? 0) : 0, s = o.scale ?? 1;
  c.save();
  c.setTransform(o.u * s, 0, sk * o.u * s, o.u * s, X * o.u, Y * o.u);
  c.globalAlpha = o.alpha ?? 1;
  if (p >= 1) c.drawImage(g.spr.cv, g.spr.x0, g.spr.y0, g.spr.x1 - g.spr.x0, g.spr.y1 - g.spr.y0);
  else drawList(c, g.S, p);
  c.restore();
}

/**
 * 朱红太阳印（像一方印章）：半径 r 的实心圆（82%）+ 7 道深色干笔横纹。
 * k = 出现进度（0～1，原版 0.5 秒淡入 + 0.6 秒从 1.12 缩回 1，eo）。c 已在设计单位。
 */
export function drawSeal(c: CanvasRenderingContext2D, x: number, y: number, r: number, k: number, col: string = ACCENT.vermilion, bar: string = ACCENT.vermilionDark, seed = 77) {
  const a = ss(clamp(k / 0.45));
  if (a <= 0) return;
  const pop = 1 + 0.12 * (1 - eo(k));
  withSeed(seed, () => {
    c.save(); c.translate(x, y); c.scale(pop, pop);
    c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fillStyle = rgba(col, 0.82 * a); c.fill();
    for (let i = 0; i < 7; i++) {
      const yy = -r * 0.79 + i * r * 0.26, hw = Math.sqrt(Math.max(0, r * r - yy * yy));
      drawS(c, mk(qcurve(-hw + 4, yy, hw - 4, yy + rnd(-2, 2), 0, 8), r * 0.1, bar, { prof: "even", nb: 3, a: 0.35 }), 1, null, a);
    }
    c.restore();
  });
}

/** 刷一道短色票（区块卡、图例）：从 (x,y) 向右 len 单位，宽 w，p 刷出进度 */
export function drawSwatch(c: CanvasRenderingContext2D, x: number, y: number, len: number, w: number, col: string, p: number, seed = 40) {
  if (p <= 0) return;
  withSeed(seed, () => drawS(c, mk(qcurve(x, y, x + len * eo(p), y, 0, 5), w, col, { prof: "even", nb: 3, a: 0.9 })));
}

/** 预建一条墨笔描边（海岸线、轮廓线）：沿折线每 segLen 一笔。放在 useStrokes 里 */
export const outlineStrokes = (ring: Pt[], w = 3.2, col: string = INK2, segLen = 160) => strokeAlong(ring, w, col, { segLen, nb: 3, a: 0.85 });

/**
 * 画一块平涂区域（地图上的国家/区块、示意图的色块）：fill 色 3 遍积色平涂；reveal<1 时以 (cx,cy) 为圆心径向揭开。
 * outline 是预建的描边笔（outlineStrokes），按 draw 进度逐笔画出。c 已在设计单位。
 */
export function drawRegion(c: CanvasRenderingContext2D, ring: Pt[], fill: string, o: { a?: number; reveal?: number; center?: Pt; outline?: Stroke[]; draw?: number; seed?: number } = {}) {
  const rv = o.reveal ?? 1;
  if (rv > 0) {
    c.save();
    if (rv < 1) {
      const [cx, cy] = o.center ?? ring.reduce<Pt>((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0]);
      const R = Math.max(...ring.map((p) => Math.hypot(p[0] - cx, p[1] - cy))) * 1.1 * rv;
      c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.clip();
    }
    withSeed(o.seed ?? 5, () => washPoly(c, ring, fill, o.a ?? 0.7, 3, 2));
    c.restore();
  }
  if (o.outline) drawList(c, o.outline, o.draw ?? 1);
}

/** 纸色光晕（让字和标注浮在画面上）：在 (x,y,w,h) 画一块纸色柔光 */
export function paperHalo(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, a = 0.8) {
  const g = c.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.max(w, h) / 2);
  g.addColorStop(0, rgba(PAPER, a)); g.addColorStop(1, rgba(PAPER, 0));
  c.fillStyle = g; c.fillRect(x, y, w, h);
}

/** 雨：斜向细线（I 强度 0～1），c 已在设计单位 */
export function drawRain(c: CanvasRenderingContext2D, Wd: number, Hd: number, t: number, I: number, col = "#7d93a0") {
  if (I <= 0) return;
  c.strokeStyle = rgba(col, 0.32); c.lineWidth = 1.4; c.lineCap = "round"; c.beginPath();
  const N = Math.round(170 * I * (Wd * Hd) / (1920 * 1080)), hsh = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < N; i++) {
    const x = (((hsh(i) * (Wd + 380) - t * 120) % (Wd + 380)) + Wd + 380) % (Wd + 380) - 150, y = ((hsh(i + 0.37) * (Hd + 170) + t * (900 + hsh(i + 2) * 300)) % (Hd + 170)) - 100;
    c.moveTo(x, y); c.lineTo(x - 6, y + 26 + hsh(i + 5) * 14);
  }
  c.stroke();
}
