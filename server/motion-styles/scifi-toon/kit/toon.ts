// toon.ts — 2D 卡通矢量引擎（Canvas 2D）
// 1) 自己维护仿射矩阵：形状先变换到屏幕坐标再描边 → 任何景别线宽恒定（特写不会把线放粗）
// 2) line boil：屏幕空间按 ~7px 重采样，沿法向做低频噪声位移；boil 状态 12fps 在 3 张之间循环
// 3) 平涂：fill → clip 内画硬边阴影块 → 最后描边
// 舞台坐标是 1920×1080 的"世界"，地面约 y=900；画布尺寸和横竖屏由 ToonCanvas 处理（cam() 把世界放进画布）。
import { clamp, lerp, hash, vnoise, TAU } from "./lib";

export type Pt = number[];
export type Mat = [number, number, number, number, number, number];

/** 近黑偏紫的墨线色（所有世界不变） */
export const INK = "#1b1422";

/** 每帧的全局状态（begin() 重置） */
export const S = {
  g: null as CanvasRenderingContext2D | null,
  /** 画布像素宽高 */
  W: 1920, H: 1080,
  /** 分辨率比例：min(W,H)/1080，线宽、字号都乘它 */
  k: 1,
  /** 当前秒 */
  t: 0,
  boil: 0, amp: 1.7, sid: 0, lw: 7,
};
let M: Mat = [1, 0, 0, 1, 0, 0];
const ST: Mat[] = [];

export const g = () => S.g as CanvasRenderingContext2D;
export const push = () => { ST.push(M.slice() as Mat); };
export const pop = () => { M = ST.pop() || [1, 0, 0, 1, 0, 0]; };
export const reset = () => { M = [1, 0, 0, 1, 0, 0]; ST.length = 0; };
export function translate(x: number, y: number) { M = [M[0], M[1], M[2], M[3], M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; }
export function rotate(a: number) { const c = Math.cos(a), s = Math.sin(a); M = [M[0] * c + M[2] * s, M[1] * c + M[3] * s, -M[0] * s + M[2] * c, -M[1] * s + M[3] * c, M[4], M[5]]; }
export function scale(sx: number, sy = sx) { M = [M[0] * sx, M[1] * sx, M[2] * sy, M[3] * sy, M[4], M[5]]; }
export const tx = (x: number, y: number): Pt => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
export const zoom = () => Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2]));
export const mirrored = () => M[0] * M[3] - M[1] * M[2] < 0;
export const getM = () => M.slice() as Mat;
export const setM = (m: Mat) => { M = m.slice() as Mat; };

/** 每帧开头调用（ToonCanvas 已经替你调了）。amp：boil 振幅（px，默认 1.7） */
export function begin(ctx: CanvasRenderingContext2D, t: number, W: number, H: number, { amp = 1.7 } = {}) {
  S.g = ctx; S.W = W; S.H = H; S.k = Math.min(W, H) / 1080; S.t = t;
  S.boil = Math.floor(t * 12 + 1e-6) % 3; S.amp = amp * S.k; S.sid = 0; reset();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/**
 * 镜头：世界坐标 (cx, cy) 放在画布中心，z 是景别倍数（1 = 1920 宽的全景；2.5 = 特写），
 * rot 弧度，shake 屏幕抖动像素（24fps 换一次位置）。
 */
export function cam(cx: number, cy: number, z: number, rot = 0, shake = 0) {
  reset(); translate(S.W / 2, S.H / 2);
  if (shake) { const f = Math.floor(S.t * 24); translate((hash(f) - .5) * shake * 2 * S.k, (hash(f + 77) - .5) * shake * 2 * S.k); }
  scale(z * S.k); if (rot) rotate(rot); translate(-cx, -cy);
}
/** 屏幕层（标签、字幕、转场）：坐标按"短边 = 1080"的设计单位，左上角为原点；宽高用 sw()、sh()（横屏 1920×1080，竖屏 1080×1920） */
export function screenSpace() { reset(); scale(S.k); }
export const sw = () => S.W / S.k;
export const sh = () => S.H / S.k;
export const portrait = () => S.H > S.W;

// —— 局部坐标下的形状点 ——
export function ell(cx: number, cy: number, rx: number, ry: number, n = 0, a0 = 0): Pt[] {
  if (!n) n = Math.max(16, Math.min(90, Math.round((rx + ry) * zoom() * .25)));
  const p: Pt[] = []; for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU; p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); } return p;
}
export function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 24): Pt[] {
  const p: Pt[] = []; for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); } return p;
}
/** Catmull-Rom 样条（c 是控制点；closed 闭合；k 每段采样数） */
export function spline(c: Pt[], closed = true, k = 8): Pt[] {
  const n = c.length, out: Pt[] = [], P = (i: number) => closed ? c[(i + n) % n] : c[clamp(i, 0, n - 1)];
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (d: number) => .5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(c[n - 1]);
  return out;
}
/** 圆角矩形 */
export function rr(x: number, y: number, w: number, h: number, r: number): Pt[] {
  r = Math.min(r, w / 2, h / 2); const p: Pt[] = [];
  const c: [number, number, number][] = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]];
  for (const [cx, cy, a] of c) for (let i = 0; i <= 6; i++) { const b = a + i / 6 * Math.PI / 2; p.push([cx + Math.cos(b) * r, cy + Math.sin(b) * r]); }
  return p;
}
export const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
/** 二次曲线 a → (控制点 c) → b */
export function quad(a: Pt, c: Pt, b: Pt, n = 16): Pt[] {
  const p: Pt[] = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; p.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); } return p;
}
/** 面条肢体：a→b 二次曲线，bend 为垂直偏移，w0→w1 渐细，两端圆头 */
export function noodle(a: Pt, b: Pt, bend: number, w0: number, w1 = w0): Pt[] {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  const c: Pt = [(a[0] + b[0]) / 2 + nx * bend, (a[1] + b[1]) / 2 + ny * bend];
  const mid = quad(a, c, b, 14), L1: Pt[] = [], R1: Pt[] = [];
  for (let i = 0; i < mid.length; i++) {
    const p = mid[i], q2 = mid[Math.min(mid.length - 1, i + 1)], o = mid[Math.max(0, i - 1)];
    let tx_ = q2[0] - o[0], ty_ = q2[1] - o[1]; const l = Math.hypot(tx_, ty_) || 1; tx_ /= l; ty_ /= l;
    const w = lerp(w0, w1, i / (mid.length - 1)) / 2;
    L1.push([p[0] - ty_ * w, p[1] + tx_ * w]); R1.push([p[0] + ty_ * w, p[1] - tx_ * w]);
  }
  const endA = Math.atan2(mid[mid.length - 1][1] - mid[mid.length - 2][1], mid[mid.length - 1][0] - mid[mid.length - 2][0]);
  const begA = Math.atan2(mid[1][1] - mid[0][1], mid[1][0] - mid[0][0]);
  const capB = arc(b[0], b[1], w1 / 2, w1 / 2, endA + Math.PI / 2, endA - Math.PI / 2, 8);
  const capA = arc(a[0], a[1], w0 / 2, w0 / 2, begA - Math.PI / 2, begA - Math.PI * 1.5, 8);
  return [...L1, ...capB, ...R1.reverse(), ...capA];
}

// —— 变换 + 重采样 + boil ——
function toScreen(pts: Pt[], closed: boolean): Pt[] {
  const s = pts.map((p) => tx(p[0], p[1]));
  const out: Pt[] = [], step = 7 * S.k; let acc = 0;
  const n = closed ? s.length : s.length - 1;
  out.push(s[0]);
  for (let i = 0; i < n; i++) {
    const a = s[i], b = s[(i + 1) % s.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let pos = step - acc;
    while (pos < d) { const u = pos / d; out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); pos += step; }
    acc = d - (pos - step);
  }
  if (!closed) out.push(s[s.length - 1]);
  return out;
}
function boilPts(s: Pt[], closed: boolean, amp: number, seed: number): Pt[] {
  if (amp <= 0 || s.length < 3) return s;
  const n = s.length, L = n * 7, out: Pt[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = s[i], ia = closed ? s[(i - 1 + n) % n] : s[Math.max(0, i - 1)], ib = closed ? s[(i + 1) % n] : s[Math.min(n - 1, i + 1)];
    let nx = -(ib[1] - ia[1]), ny = ib[0] - ia[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const x = i * 7 / 38;
    let v = vnoise(x + seed) * 2 - 1;
    if (closed) { const w = i / n; v = lerp(v, vnoise(x - L / 38 + seed) * 2 - 1, w); }
    const v2 = vnoise(x * 2.3 + seed * 1.7 + 50) * 2 - 1;
    const d = (v * .8 + v2 * .35) * amp;
    out[i] = [p[0] + nx * d, p[1] + ny * d];
  }
  return out;
}
function pathOf(s: Pt[], closed: boolean) {
  const P = new Path2D(); P.moveTo(s[0][0], s[0][1]);
  for (let i = 1; i < s.length; i++) P.lineTo(s[i][0], s[i][1]);
  if (closed) P.closePath(); return P;
}

export type ShapeOpts = {
  /** 平涂色 */
  fill?: string;
  /** 在形状内部（clip）画硬边阴影块、图案 */
  shade?: () => void;
  /** 描边宽度（屏幕 px @1080p，默认 7） */
  lw?: number;
  /** 描边颜色（默认 INK）；null = 不描边 */
  line?: string | null;
  /** false = 不描边 */
  stroke?: boolean;
  /** false = 开放折线 */
  closed?: boolean;
  /** boil 倍率（0 = 不抖，背景大色块用 0） */
  boil?: number;
  alpha?: number;
};
/** 主绘制：点列（局部坐标）→ 屏幕 → boil → 平涂 / 阴影 / 描边。返回屏幕空间 Path2D */
export function shape(pts: Pt[], o: ShapeOpts = {}) {
  const gg = g();
  const closed = o.closed !== false, id = S.sid++;
  const seed = hash(id * 1.37 + 3) * 90 + S.boil * 23.7;
  let s = toScreen(pts, closed);
  s = boilPts(s, closed, (o.boil ?? 1) * S.amp, seed);
  const P = pathOf(s, closed);
  gg.setTransform(1, 0, 0, 1, 0, 0);
  if (o.alpha != null) gg.globalAlpha = o.alpha;
  if (o.fill && closed) { gg.fillStyle = o.fill; gg.fill(P); }
  if (o.shade) { gg.save(); gg.clip(P); o.shade(); gg.restore(); }
  if (o.stroke !== false && o.line !== null) outline(P, o.lw ?? S.lw, o.line ?? INK);
  if (o.alpha != null) gg.globalAlpha = 1;
  return P;
}
export function outline(P: Path2D, lw = S.lw, col = INK) {
  const gg = g();
  gg.setTransform(1, 0, 0, 1, 0, 0);
  gg.lineWidth = lw * S.k; gg.lineJoin = "round"; gg.lineCap = "round"; gg.strokeStyle = col; gg.stroke(P);
}
export const fillOnly = (pts: Pt[], fill: string, o: ShapeOpts = {}) => shape(pts, { ...o, fill, stroke: false });
export const stroke = (pts: Pt[], lw = S.lw, o: ShapeOpts = {}) => shape(pts, { ...o, closed: false, lw });
export const dot = (x: number, y: number, r: number, col = INK) => {
  const gg = g(); const [a, b] = tx(x, y); gg.setTransform(1, 0, 0, 1, 0, 0);
  gg.fillStyle = col; gg.beginPath(); gg.arc(a, b, Math.max(1.5 * S.k, r * zoom()), 0, TAU); gg.fill();
};

/** 默认字体：系统 Noto Sans CJK SC（Black 900 当卡通粗圆体用） */
export const FONT = '"Noto Sans CJK SC", sans-serif';
export const font = (weight: number, px: number) => `${weight} ${px}px ${FONT}`;

export type TextOpts = { font?: string; fill?: string; align?: CanvasTextAlign; base?: CanvasTextBaseline; rot?: number; outlineW?: number; outlineCol?: string };
/** 世界坐标里写字（招牌、杯子上的字）：跟随镜头缩放 */
export function text(str: string, x: number, y: number, { font: f = font(900, 40), fill = INK, align = "center", base = "middle", rot = 0, outlineW = 0, outlineCol = INK }: TextOpts = {}) {
  const gg = g();
  gg.save(); gg.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
  gg.translate(x, y); if (rot) gg.rotate(rot); if (mirrored()) gg.scale(-1, 1);
  gg.font = f; gg.textAlign = align; gg.textBaseline = base;
  if (outlineW) { gg.lineWidth = outlineW; gg.lineJoin = "round"; gg.strokeStyle = outlineCol; gg.strokeText(str, 0, 0); }
  gg.fillStyle = fill; gg.fillText(str, 0, 0); gg.restore();
}

/**
 * 像素终端字（代替旧版的 VT323）：先在小画布上按 px/cell 的分辨率写字、把半透明边缘二值化，再按最近邻放大。
 * px 字高（局部坐标），cell 每个像素块的大小（默认 px/20，约 20 格一个字高）。
 */
export function pixelText(str: string, x: number, y: number, px: number, fill: string, { align = "left" as CanvasTextAlign, weight = 500, cell = 0 } = {}) {
  if (!str) return 0;
  const gg = g();
  const z = zoom(), c = Math.max(1, (cell || px / 20)), sp = Math.max(6, Math.round(px / c));
  const off = document.createElement("canvas"), oc = off.getContext("2d") as CanvasRenderingContext2D;
  oc.font = font(weight, sp);
  const w = Math.ceil(oc.measureText(str).width) + 2, h = Math.ceil(sp * 1.4);
  off.width = w; off.height = h;
  oc.font = font(weight, sp); oc.textBaseline = "middle"; oc.fillStyle = fill; oc.fillText(str, 1, h / 2);
  const img = oc.getImageData(0, 0, w, h), d = img.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] > 110 ? 255 : 0;
  oc.putImageData(img, 0, 0);
  const W2 = w * c, H2 = h * c, x0 = align === "center" ? x - W2 / 2 : align === "right" ? x - W2 : x;
  gg.save(); gg.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
  gg.imageSmoothingEnabled = false;
  gg.drawImage(off, x0, y - H2 / 2, W2, H2);
  gg.restore();
  return W2;
}
/** 像素字的宽度（局部坐标） */
export function pixelWidth(str: string, px: number, { weight = 500, cell = 0 } = {}) {
  const gg = g(); const c = Math.max(1, (cell || px / 20)), sp = Math.max(6, Math.round(px / c));
  gg.save(); gg.font = font(weight, sp); const w = Math.ceil(gg.measureText(str).width) + 2; gg.restore();
  return w * c;
}

// —— 屏幕空间工具 ——
export function screenRect(col: string, a = 1) { const gg = g(); gg.setTransform(1, 0, 0, 1, 0, 0); gg.globalAlpha = a; gg.fillStyle = col; gg.fillRect(0, 0, S.W, S.H); gg.globalAlpha = 1; }
/** 平涂硬边色带（卡通天空：不用渐变） */
export function bands(cols: string[], y0: number, y1: number, x0 = -4000, x1 = 6000) {
  const n = cols.length;
  for (let i = 0; i < n; i++) fillOnly(rect(x0, lerp(y0, y1, i / n), x1 - x0, (y1 - y0) / n + 2), cols[i], { boil: 0 });
}
export const wob = (t: number, f = 1, ph = 0) => Math.sin(t * TAU * f + ph);
