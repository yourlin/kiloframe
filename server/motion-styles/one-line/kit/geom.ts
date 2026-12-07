// 一条路径：把各段 SVG path（各自的局部变换）按弧长采样，自动补切线连续的连接段，
// 再按"段时间窗 + 曲率减速 + 卡点/停笔"给每个点分配时间。整片只有这一条线。
import { parsePath, reduceInstructions } from "@remotion/paths";
import { lerp } from "./noise";
import type { Voice, VoiceName } from "./theme";

export const STEP = 0.6; // 采样间距（纸面单位）
type Pt = [number, number];

/** 一个部件的局部变换：x/y 平移，s 缩放，r 旋转（度），fx = -1 左右镜像 */
export type PartTf = { x?: number; y?: number; s?: number; r?: number; fx?: number };
/** 卡点：段内弧长比例 f，或位置 at（第 n 次经过 at 附近、半径 r），t = 笔尖到达的时刻（秒） */
export type Mark = { f?: number; at?: Pt; n?: number; r?: number; t: number };
/** 停笔：在段内比例 f 处，从 t 秒起停 dur 秒，并洇出泪滴墨点（blot=false 不出墨点） */
export type Hold = { f: number; t: number; dur: number; blot?: boolean };
export type Seg = {
  id: string;
  /** 这段线的笔性：VOICES 里的名字或自定义 */
  voice?: VoiceName | Voice;
  /** 时间窗 [起, 止]（秒，相对镜头时间轴） */
  t: [number, number];
  /** 一个或多个 SVG path 字符串（每个 d 只用一个 M，笔不离纸） */
  parts: { d: string; tf?: PartTf }[];
  marks?: Mark[];
  holds?: Hold[];
  /** 拐弯减速系数，默认 2.2（越大拐弯越慢） */
  slowK?: number;
  /** 这一段变成强调色：从段内比例 f（默认 0）起 34 单位渐变；下一段开头 30 单位回到墨色 */
  accent?: { f?: number };
};

export type OneLinePath = {
  X: Float64Array; Y: Float64Array; S: Float64Array; T: Float64Array; V: Float64Array; TURN: Float64Array;
  SEG: Int32Array; N: number; range: [number, number][]; segs: Seg[];
};

// ---- SVG 路径 → 折线 → 等弧长采样 ----
const bez = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, u: number): Pt => {
  const v = 1 - u;
  return [
    v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0],
    v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1],
  ];
};
const flatten = (d: string): Pt[] => {
  const ins = reduceInstructions(parsePath(d));
  const out: Pt[] = [];
  let cur: Pt = [0, 0], start: Pt = [0, 0];
  for (const c of ins) {
    if (c.type === "M") {
      cur = [c.x, c.y]; start = cur;
      out.push(cur);
    } else if (c.type === "L") {
      cur = [c.x, c.y]; out.push(cur);
    } else if (c.type === "C") {
      const p1: Pt = [c.cp1x, c.cp1y], p2: Pt = [c.cp2x, c.cp2y], p3: Pt = [c.x, c.y];
      const est = Math.hypot(p1[0] - cur[0], p1[1] - cur[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
      const n = Math.max(4, Math.ceil(est / 0.25));
      for (let i = 1; i <= n; i++) out.push(bez(cur, p1, p2, p3, i / n));
      cur = p3;
    } else if (c.type === "Z") {
      cur = start; out.push(cur);
    }
  }
  return out;
};
const resample = (poly: Pt[], step: number): Pt[] => {
  const cum = [0];
  for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const L = cum[cum.length - 1];
  const n = Math.max(2, Math.ceil(L / step));
  const out: Pt[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (j < poly.length - 2 && cum[j + 1] < s) j++;
    const seg = cum[j + 1] - cum[j], u = seg > 1e-9 ? (s - cum[j]) / seg : 0;
    out.push([lerp(poly[j][0], poly[j + 1][0], u), lerp(poly[j][1], poly[j + 1][1], u)]);
  }
  return out;
};

/** 采样一个 SVG path（带局部变换），返回间距约 STEP 的点 */
export const sampleD = (d: string, tf: PartTf = {}, step = STEP): Pt[] => {
  const s = tf.s ?? 1, r = ((tf.r ?? 0) * Math.PI) / 180, fx = tf.fx ?? 1, ox = tf.x ?? 0, oy = tf.y ?? 0;
  const c = Math.cos(r), sn = Math.sin(r);
  const poly = flatten(d).map(([x0, y0]): Pt => {
    const x = x0 * s * fx, y = y0 * s;
    return [ox + x * c - y * sn, oy + x * sn + y * c];
  });
  if (poly.length < 2) return [poly[0] ?? [0, 0], poly[0] ?? [0, 0]];
  return resample(poly, step);
};

const tangent = (pts: Pt[], atEnd: boolean): Pt => {
  const n = pts.length, k = Math.min(8, n - 1);
  const a = atEnd ? pts[n - 1 - k] : pts[0], b = atEnd ? pts[n - 1] : pts[k];
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
};
// 连接段：三次 Hermite，端点切线与两段一致
const connector = (a: Pt, ta: Pt, b: Pt, tb: Pt): Pt[] => {
  const D = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (D < 1.2) return [];
  const h = D * 0.42;
  const d = `M${a[0]},${a[1]} C${a[0] + ta[0] * h},${a[1] + ta[1] * h} ${b[0] - tb[0] * h},${b[1] - tb[1] * h} ${b[0]},${b[1]}`;
  return sampleD(d).slice(1, -1);
};

const cache = new WeakMap<Seg[], OneLinePath>();

/** 建整条线（同一个 segs 数组只算一次）。segs 要写成模块级常量。 */
export const buildPath = (segs: Seg[]): OneLinePath => {
  const hit = cache.get(segs);
  if (hit) return hit;
  const X: number[] = [], Y: number[] = [], SEG: number[] = [];
  let prev: Pt[] | null = null;
  segs.forEach((sg, si) => {
    let pts: Pt[] = [];
    for (const pt of sg.parts) {
      const q = sampleD(pt.d, pt.tf || {});
      if (pts.length) pts = pts.concat(connector(pts[pts.length - 1], tangent(pts, true), q[0], tangent(q, false)));
      pts = pts.concat(pts.length ? q.slice(1) : q);
    }
    if (prev) pts = connector(prev[prev.length - 1], tangent(prev, true), pts[0], tangent(pts, false)).concat(pts);
    const last: Pt | null = prev ? prev[prev.length - 1] : null;
    const skip = last && Math.hypot(pts[0][0] - last[0], pts[0][1] - last[1]) < 0.05 ? 1 : 0;
    for (let i = skip; i < pts.length; i++) { X.push(pts[i][0]); Y.push(pts[i][1]); SEG.push(si); }
    prev = pts;
  });
  const N = X.length, S = new Float64Array(N);
  for (let i = 1; i < N; i++) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
  const range: [number, number][] = segs.map(() => [Infinity, -1]);
  for (let i = 0; i < N; i++) { const r = range[SEG[i]]; r[0] = Math.min(r[0], i); r[1] = Math.max(r[1], i); }
  // 转角：前后 6 个点的方向差
  const TURN = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 6), b = Math.min(N - 1, i + 6);
    if (a === i || b === i) continue;
    const d1 = Math.atan2(Y[i] - Y[a], X[i] - X[a]), d2 = Math.atan2(Y[b] - Y[i], X[b] - X[i]);
    let da = Math.abs(d2 - d1); if (da > Math.PI) da = 2 * Math.PI - da;
    TURN[i] = da;
  }
  // 时间分配：段时间窗内按 1 + K·turn 加权（平滑后），卡点和停笔把时间钉住
  const T = new Float64Array(N);
  segs.forEach((sg, si) => {
    const [i0, i1] = range[si]; const K = sg.slowK ?? 2.2;
    if (i1 < i0) return;
    const len = i1 - i0 + 1, w = new Float64Array(len);
    for (let i = i0 + 1; i <= i1; i++) w[i - i0] = (S[i] - S[i - 1]) * (1 + K * Math.min(TURN[i] * 3.2, 3));
    const ws = new Float64Array(len), R = 14;
    for (let j = 1; j < len; j++) {
      let a = 0, c = 0;
      for (let k = -R; k <= R; k++) { const q = j + k; if (q > 0 && q < len) { const g = 1 - Math.abs(k) / (R + 1); a += w[q] * g; c += g; } }
      ws[j] = a / c;
    }
    const cum = new Float64Array(len); for (let j = 1; j < len; j++) cum[j] = cum[j - 1] + ws[j];
    const L = S[i1] - S[i0] || 1;
    const fAt = (at: Pt, n = 1, r = 4): number | null => {
      let cnt = 0, inside = false;
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(X[i] - at[0], Y[i] - at[1]);
        if (d < r && !inside) {
          cnt++; inside = true;
          if (cnt === n) {
            let j = i, best = d;
            while (j + 1 <= i1 && Math.hypot(X[j + 1] - at[0], Y[j + 1] - at[1]) < best) { j++; best = Math.hypot(X[j] - at[0], Y[j] - at[1]); }
            return (S[j] - S[i0]) / L;
          }
        }
        if (d > r * 2) inside = false;
      }
      return null;
    };
    const ev: { f: number; t: number }[] = [];
    (sg.marks || []).forEach((m) => { const ff = m.at ? fAt(m.at, m.n, m.r) : m.f; if (ff != null) ev.push({ f: ff, t: m.t }); });
    (sg.holds || []).forEach((h) => { ev.push({ f: h.f, t: h.t }); ev.push({ f: h.f + 1e-6, t: h.t + h.dur }); });
    const keys = [{ f: 0, t: sg.t[0] }, ...ev.sort((a, b) => a.f - b.f), { f: 1, t: sg.t[1] }];
    const idxAtF = (f: number) => { const target = S[i0] + f * L; let lo = i0, hi = i1; while (lo < hi) { const md = (lo + hi) >> 1; if (S[md] < target) lo = md + 1; else hi = md; } return lo; };
    for (let k = 0; k < keys.length - 1; k++) {
      const a = keys[k], b = keys[k + 1];
      const ia = idxAtF(a.f), ib = idxAtF(b.f);
      const ca = cum[ia - i0], cb = cum[ib - i0];
      for (let i = ia; i <= ib; i++) T[i] = cb > ca ? lerp(a.t, b.t, (cum[i - i0] - ca) / (cb - ca)) : b.t;
      if (ib === ia) { T[ia] = a.t; if (ib + 1 <= i1) T[ib + 1] = Math.max(T[ib + 1], b.t); }
    }
  });
  for (let i = 1; i < N; i++) if (T[i] < T[i - 1]) T[i] = T[i - 1];
  const V = new Float64Array(N);
  for (let i = 1; i < N - 1; i++) { const dt = T[i + 1] - T[i - 1]; V[i] = dt > 1e-6 ? (S[i + 1] - S[i - 1]) / dt : 0; }
  if (N > 2) { V[0] = V[1]; V[N - 1] = V[N - 2]; }
  const P: OneLinePath = { X: Float64Array.from(X), Y: Float64Array.from(Y), S, T, V, TURN, SEG: Int32Array.from(SEG), N, range, segs };
  cache.set(segs, P);
  return P;
};

/** 时间 → 笔尖位置（点下标 + 小数） */
export const headAt = (P: OneLinePath, t: number) => {
  const { T, N } = P;
  if (t <= T[0]) return 0;
  if (t >= T[N - 1]) return N - 1;
  let lo = 0, hi = N - 1;
  while (lo < hi - 1) { const md = (lo + hi) >> 1; if (T[md] <= t) lo = md; else hi = md; }
  const dt = T[hi] - T[lo];
  return lo + (dt > 1e-9 ? (t - T[lo]) / dt : 1);
};
/** 笔尖下标 → 纸面坐标 */
export const posAt = (P: OneLinePath, h: number): Pt => {
  const i = Math.floor(h), f = h - i, j = Math.min(P.N - 1, i + 1);
  return [lerp(P.X[i], P.X[j], f), lerp(P.Y[i], P.Y[j], f)];
};
/** 某段在时间轴上的起止（秒） */
export const segTime = (P: OneLinePath, id: string): [number, number] => {
  const s = P.segs.find((x) => x.id === id);
  return s ? s.t : [0, 0];
};
