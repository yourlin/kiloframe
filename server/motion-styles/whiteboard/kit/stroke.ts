// 马克笔笔画：重采样、手抖、过冲、按"慢-快-慢"的手速画出；以及手绘图形（线、弧、圆、矩形、箭头、虚线、排线）。
// 世界坐标：缩放 1 时 1 单位 ≈ 1080p 画面的 1 像素。全部确定，同样的输入得到同样的笔画。
import { TAU, clamp, hash, lerp, vnoise } from "./rand";

let SEED = 1;
/** 重置笔画种子（buildBoard 开头会自动调用，保证每次渲染得到同样的抖动） */
export const resetSeed = (n = 1) => {
  SEED = n;
};
export const nextSeed = (step = 1) => (SEED += step);

export type Pt = [number, number];

export type StrokeKind = "line" | "text" | "dash" | "hatch" | "cjk";

export type StrokeOpts = {
  /** 墨色（不写就用画它的那支笔的颜色） */
  color?: string;
  /** 笔宽，世界单位。画图 6～11，写字约字高的 13% */
  w?: number;
  /** 手抖强度，1 = 低频 ±2.6 单位 */
  jitter?: number;
  /** 手抖波长（单位），默认 220 */
  wav?: number;
  seed?: number;
  /** 结尾过冲长度（单位），带一个小勾 */
  over?: number;
  /** 墨水不透明度，默认 0.94 */
  alpha?: number;
  kind?: StrokeKind;
  /** Chaikin 平滑次数 */
  smooth?: number;
  /** 只在这个圆角矩形里显示：[x, y, w, h, r]（比如手机屏幕里的地图） */
  clip?: [number, number, number, number, number];
};

export type CjkGlyph = { ch: string; x: number; y: number; size: number; rot: number; weight: number };

function resample(p: number[], step: number): number[] {
  const o = [p[0], p[1]];
  let carry = 0;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1];
    const d = Math.hypot(bx - ax, by - ay);
    if (d === 0) continue;
    let s = step - carry;
    while (s <= d) {
      o.push(ax + ((bx - ax) * s) / d, ay + ((by - ay) * s) / d);
      s += step;
    }
    carry = d - (s - step);
  }
  const n = p.length;
  if (Math.hypot(o[o.length - 2] - p[n - 2], o[o.length - 1] - p[n - 1]) > step * 0.25) o.push(p[n - 2], p[n - 1]);
  return o;
}

function chaikin(p: number[], it: number): number[] {
  for (let k = 0; k < it; k++) {
    const o = [p[0], p[1]];
    for (let i = 0; i < p.length - 2; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
      o.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
    }
    o.push(p[p.length - 2], p[p.length - 1]);
    p = o;
  }
  return p;
}

/** 手速曲线：u − sin(2πu)/2π × 0.8（落笔慢、中段快、收笔慢） */
export const handSpeed = (u: number) => u - (Math.sin(TAU * u) / TAU) * 0.8;

export class Stroke {
  color: string | null;
  w: number;
  alpha: number;
  kind: StrokeKind;
  seed: number;
  clip: StrokeOpts["clip"] | null;
  pts: Float32Array;
  cum: Float32Array;
  len: number;
  box: [number, number, number, number];
  /** 由 Timeline 排定：开始和结束时间（秒） */
  t0 = 1e9;
  t1 = 1e9;
  /** 画它之前已经有几次擦除（只有之后的擦除能擦到它） */
  epoch = 0;
  penId = "";
  /** 中文字：这一笔扫过的字（揭示用） */
  cjk: CjkGlyph | null = null;

  constructor(pts: number[], o: StrokeOpts = {}) {
    this.color = o.color ?? null;
    this.w = o.w ?? 9;
    this.alpha = o.alpha ?? 0.94;
    this.kind = o.kind ?? "line";
    this.seed = o.seed ?? SEED++;
    this.clip = o.clip ?? null;
    const step = Math.max(3, this.w * 0.6);
    let p = resample(o.smooth ? chaikin(pts, o.smooth) : pts, step);
    const J = o.jitter ?? 1;
    const wav = o.wav ?? 220;
    if (J > 0 && p.length > 4) {
      // 手抖：沿法线的低频偏移 + 细颤
      const q = p.slice();
      let s = 0;
      for (let i = 0; i < p.length; i += 2) {
        const j = Math.min(i, p.length - 4);
        const tx = p[j + 2] - p[j], ty = p[j + 3] - p[j + 1];
        const tl = Math.hypot(tx, ty) || 1;
        if (i) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
        const off = J * 2.6 * ((vnoise(s / wav + this.seed * 7.31) - 0.5) * 2 + 0.45 * (vnoise(s / (wav * 0.23) + this.seed * 3.1) - 0.5));
        q[i] = p[i] - (ty / tl) * off;
        q[i + 1] = p[i + 1] + (tx / tl) * off;
      }
      p = q;
    }
    if (o.over && p.length > 4) {
      // 过冲 + 末端小勾
      const n = p.length;
      const tx = p[n - 2] - p[n - 4], ty = p[n - 1] - p[n - 3];
      const tl = Math.hypot(tx, ty) || 1;
      const hk = (hash(this.seed) - 0.5) * 0.5;
      for (let k = 1; k <= 4; k++) {
        const f = (o.over * k) / 4, a = (hk * k) / 4;
        p.push(
          p[n - 2] + ((tx / tl) * Math.cos(a) - (ty / tl) * Math.sin(a)) * f,
          p[n - 1] + ((ty / tl) * Math.cos(a) + (tx / tl) * Math.sin(a)) * f,
        );
      }
    }
    this.pts = Float32Array.from(p);
    const n = p.length / 2;
    this.cum = new Float32Array(n);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) {
      if (i) this.cum[i] = this.cum[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
      x0 = Math.min(x0, p[2 * i]); x1 = Math.max(x1, p[2 * i]);
      y0 = Math.min(y0, p[2 * i + 1]); y1 = Math.max(y1, p[2 * i + 1]);
    }
    this.len = this.cum[n - 1] || 0.001;
    this.box = [x0 - this.w, y0 - this.w, x1 + this.w, y1 + this.w];
  }
  /** 弧长 L 处的点 */
  at(L: number): Pt {
    const c = this.cum, p = this.pts;
    L = clamp(L, 0, this.len);
    let lo = 0, hi = c.length - 1;
    if (hi === 0) return [p[0], p[1]];
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (c[m] < L) lo = m;
      else hi = m;
    }
    const u = (L - c[lo]) / (c[hi] - c[lo] || 1);
    return [lerp(p[2 * lo], p[2 * hi], u), lerp(p[2 * lo + 1], p[2 * hi + 1], u)];
  }
  get start(): Pt {
    return [this.pts[0], this.pts[1]];
  }
  get end(): Pt {
    const n = this.pts.length;
    return [this.pts[n - 2], this.pts[n - 1]];
  }
  /** t 秒时画到了几成（0..1），按手速曲线 */
  prog(t: number) {
    if (t <= this.t0) return 0;
    if (t >= this.t1) return 1;
    return handSpeed((t - this.t0) / (this.t1 - this.t0));
  }
}

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** 笔画前 L 单位的轮廓（SVG path d）：凿形笔尖按方向变宽窄（0.8～1.0），起笔压力 0.72→1，收笔 12% 收细 */
export function ribbonPath(s: Stroke, L: number, k = 1): string {
  const p = s.pts, c = s.cum, n = c.length;
  if (L <= 0) return "";
  if (n < 2 || s.len < s.w * 1.2) {
    const r = s.w * 0.6 * k;
    const [x, y] = [p[0], p[1]];
    return `M${f1(x - r)},${f1(y)}a${f1(r)},${f1(r)} 0 1,0 ${f1(2 * r)},0a${f1(r)},${f1(r)} 0 1,0 ${f1(-2 * r)},0Z`;
  }
  let m = n;
  for (let i = 1; i < n; i++)
    if (c[i] > L) {
      m = i + 1;
      break;
    }
  const X = new Float32Array(m), Y = new Float32Array(m), H = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    if (i === m - 1 && c[Math.min(i, n - 1)] > L) {
      const q = s.at(L);
      X[i] = q[0];
      Y[i] = q[1];
    } else {
      X[i] = p[2 * i];
      Y[i] = p[2 * i + 1];
    }
  }
  const w = s.w * k;
  const nx = new Float32Array(m), ny = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1);
    const tx = X[b] - X[a], ty = Y[b] - Y[a];
    const tl = Math.hypot(tx, ty) || 1;
    nx[i] = -ty / tl;
    ny[i] = tx / tl;
    const th = Math.atan2(ty, tx);
    const d = c[Math.min(i, n - 1)];
    const pr = Math.min(1, 0.72 + d / (s.w * 2.2)) * (1 - 0.12 * clamp((d - (s.len - s.w * 2)) / (s.w * 2)));
    H[i] = w * 0.5 * (0.8 + 0.2 * Math.abs(Math.sin(th - 2.35))) * pr;
  }
  let d = `M${f1(X[0] + nx[0] * H[0])},${f1(Y[0] + ny[0] * H[0])}`;
  for (let i = 1; i < m; i++) d += `L${f1(X[i] + nx[i] * H[i])},${f1(Y[i] + ny[i] * H[i])}`;
  const he = H[m - 1];
  d += `A${f1(he)},${f1(he)} 0 0,1 ${f1(X[m - 1] - nx[m - 1] * he)},${f1(Y[m - 1] - ny[m - 1] * he)}`;
  for (let i = m - 2; i >= 0; i--) d += `L${f1(X[i] - nx[i] * H[i])},${f1(Y[i] - ny[i] * H[i])}`;
  d += `A${f1(H[0])},${f1(H[0])} 0 0,1 ${f1(X[0] + nx[0] * H[0])},${f1(Y[0] + ny[0] * H[0])}Z`;
  return d;
}

/** 前 L 单位的中心线（SVG path d，用来做中文字的揭示遮罩） */
export function centerPath(s: Stroke, L: number): string {
  const p = s.pts, c = s.cum;
  let d = `M${f1(p[0])},${f1(p[1])}`;
  for (let i = 1; i < c.length && c[i] <= L; i++) d += `L${f1(p[2 * i])},${f1(p[2 * i + 1])}`;
  const q = s.at(L);
  return d + `L${f1(q[0] + 0.01)},${f1(q[1])}`;
}

// ───────────── 手绘图形（都返回 Stroke 或 Stroke[]）
export type Shape = Stroke | Shape[];
type LineOpts = StrokeOpts & { bow?: number };

/** 一笔直线，中段略弯（bow = 长度的比例，默认 1.2%） */
export const line = (x0: number, y0: number, x1: number, y1: number, o: LineOpts = {}) => {
  const L = Math.hypot(x1 - x0, y1 - y0) || 1;
  const bow = (o.bow ?? 0.012) * L * (hash(SEED * 1.7) - 0.5) * 2;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
  return new Stroke([x0, y0, mx + nx * bow, my + ny * bow, x1, y1], { smooth: 2, ...o });
};
/** 折线（一笔） */
export const poly = (pts: Pt[], o: StrokeOpts = {}) => new Stroke(pts.flat(), o);
/** 平滑曲线（一笔，过控制点平滑 3 次） */
export const curve = (pts: Pt[], o: StrokeOpts = {}) => new Stroke(pts.flat(), { smooth: 3, ...o });
/** 弧：从角 a0 到 a1（弧度，顺时针为正），ry 可以画椭圆 */
export function arc(cx: number, cy: number, r: number, a0: number, a1: number, o: StrokeOpts & { ry?: number } = {}) {
  const n = Math.max(8, Math.ceil((Math.abs(a1 - a0) * r) / 10));
  const ry = o.ry ?? r;
  const p: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * ry);
  }
  return new Stroke(p, { wav: 300, ...o });
}
/** 手画的圆：从 a0（默认 −2.2）起笔，转一圈后多画 lap（默认 0.22 弧度）——永远不正好闭合 */
export const circle = (cx: number, cy: number, r: number, o: StrokeOpts & { ry?: number; a0?: number; lap?: number; dir?: 1 | -1 } = {}) => {
  const a0 = o.a0 ?? -2.2;
  return arc(cx, cy, r, a0, a0 + (o.dir ?? 1) * (TAU + (o.lap ?? 0.22)), o);
};
/** 矩形：四笔，拐角略出头（over 默认 6） */
export function rect(x: number, y: number, w: number, h: number, o: LineOpts = {}): Stroke[] {
  const e = o.over ?? 6;
  const q = { ...o, over: undefined };
  return [line(x - e, y, x + w + e, y, q), line(x + w, y - e, x + w, y + h + e, q), line(x + w + e, y + h, x - e, y + h, q), line(x, y + h + e, x, y - e, q)];
}
/** 圆角矩形：一笔连续画完，末尾和起点交叠一点 */
export function roundRect(x: number, y: number, w: number, h: number, r: number, o: StrokeOpts = {}) {
  const p: number[] = [];
  const seg = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 8; i++) {
      const a = a0 + ((i / 8) * Math.PI) / 2;
      p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
  };
  seg(x + w - r, y + r, -Math.PI / 2);
  seg(x + w - r, y + h - r, 0);
  seg(x + r, y + h - r, Math.PI / 2);
  seg(x + r, y + r, Math.PI);
  p.push(p[0] + 14, p[1]);
  return new Stroke(p, { wav: 400, ...o });
}
/** 箭头：杆一笔（给 curve 就是过这个控制点的弯杆），箭头两笔；head 是箭头长度（默认 34） */
export function arrow(x0: number, y0: number, x1: number, y1: number, o: LineOpts & { curve?: Pt; head?: number } = {}): Stroke[] {
  const sh = o.curve ? curve([[x0, y0], o.curve, [x1, y1]], o) : line(x0, y0, x1, y1, o);
  const [ex, ey] = sh.end;
  const [px, py] = sh.at(sh.len - 30);
  const a = Math.atan2(ey - py, ex - px), hl = o.head ?? 34;
  const q = { ...o, bow: 0, over: undefined };
  const h1 = line(ex + Math.cos(a + 2.6) * hl, ey + Math.sin(a + 2.6) * hl, ex, ey, q);
  const h2 = line(ex, ey, ex + Math.cos(a - 2.6) * hl, ey + Math.sin(a - 2.6) * hl, q);
  return [sh, h1, h2];
}
/** 虚线：每一段是一笔（dash 默认 40、gap 26）。每段有自己很小的最短用时，不会拖慢 */
export function dashed(pts: Pt[], o: StrokeOpts & { dash?: number; gap?: number } = {}): Stroke[] {
  const base = new Stroke(pts.flat(), { jitter: 0, smooth: o.smooth ?? 3, w: 1 });
  const dash = o.dash ?? 40, gap = o.gap ?? 26;
  const out: Stroke[] = [];
  for (let s = 0; s < base.len - 4; s += dash + gap) {
    const e = Math.min(base.len, s + dash);
    const q: number[] = [];
    for (let u = s; u <= e; u += 6) q.push(...base.at(u));
    q.push(...base.at(e));
    out.push(new Stroke(q, { jitter: 0.5, kind: "dash", ...o }));
  }
  return out;
}
/** 排线填充：在（大致凸的）多边形里来回之字形涂一遍；默认笔宽 6、不透明度 0.55、间距 26、角度 −0.8 */
export function hatch(polygon: Pt[], o: StrokeOpts & { angle?: number; spacing?: number } = {}) {
  const ang = o.angle ?? -0.8, sp = o.spacing ?? 26, ca = Math.cos(ang), sa = Math.sin(ang);
  const P = polygon.map(([x, y]) => [x * ca + y * sa, -x * sa + y * ca]);
  const v0 = Math.min(...P.map((p) => p[1])), v1 = Math.max(...P.map((p) => p[1]));
  const pts: number[] = [];
  let flip = 0;
  for (let v = v0 + sp * 0.5; v < v1; v += sp) {
    const xs: number[] = [];
    for (let i = 0; i < P.length; i++) {
      const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length];
      if ((ay - v) * (by - v) < 0) xs.push(ax + ((v - ay) / (by - ay)) * (bx - ax));
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    const a = xs[0] + sp * 0.2, b = xs[xs.length - 1] - sp * 0.2;
    const seg = flip ? [b, a] : [a, b];
    flip ^= 1;
    for (const u of seg) pts.push(u * ca - v * sa, u * sa + v * ca);
  }
  return new Stroke(pts, { w: 6, alpha: 0.55, jitter: 0.6, kind: "hatch", ...o, smooth: 0 });
}
/** 盖住一个框的之字形路径（给板擦用）：n 来回次数 */
export function zigzag(x: number, y: number, w: number, h: number, n = 5, dir: 1 | -1 = 1): Pt[] {
  const p: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const yy = y + (h * i) / n;
    p.push(dir > 0 ? (i % 2 ? [x + w, yy] : [x, yy]) : i % 2 ? [x, yy] : [x + w, yy]);
  }
  return p;
}
/** 展平 Shape 树 */
export const flat = (a: Shape): Stroke[] => (Array.isArray(a) ? a.flatMap(flat) : [a]);
