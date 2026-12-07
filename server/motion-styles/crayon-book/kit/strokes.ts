// 蜡笔笔触几何（纯函数）：线 = 两端收细的带子 + 中芯 + 细纹；涂色 = 之字形来回排线、出界。
// 计算在"屏幕像素"里做（线宽、手抖、行距都按 1080p 屏幕像素），输出世界坐标的 SVG 路径。
// S = 世界→屏幕的倍数（镜头 s × 画面高/1080），step = 12 fps 抖动步数，amp = 抖动幅度。
import { clamp, hash, lerp, vnoise } from "./noise";
import type { Pt } from "./geom";

const n1 = (seed: number, x: number) => vnoise(x + seed * 17.31) * 2 - 1;
const f = (v: number) => (Math.round(v * 10) / 10).toString();

/** 屏幕线宽：随镜头轻微变化（s^0.45） */
export const screenW = (w: number, camS: number) => w * Math.pow(camS, 0.45);

const resample = (sp: Pt[], step: number, closed: boolean) => {
  const q = closed ? [...sp, sp[0]] : sp;
  const out: Pt[] = [[q[0][0], q[0][1]]];
  const L = [0];
  let acc = 0, total = 0;
  for (let i = 1; i < q.length; i++) {
    const [ax, ay] = q[i - 1], [bx, by] = q[i];
    const d = Math.hypot(bx - ax, by - ay);
    if (d < 1e-6) continue;
    let pos = step - acc;
    while (pos <= d) {
      const u = pos / d;
      out.push([ax + (bx - ax) * u, ay + (by - ay) * u]);
      total += step;
      L.push(total);
      pos += step;
    }
    acc = d - (pos - step);
  }
  const last = q[q.length - 1], lp = out[out.length - 1];
  const rem = Math.hypot(last[0] - lp[0], last[1] - lp[1]);
  if (rem > 0.3) { out.push([last[0], last[1]]); total += rem; L.push(total); }
  return { p: out, L, total };
};

export type LineOpts = {
  /** 屏幕线宽（1080p 像素），默认 6；角色 7、建筑 8、精细物件 4~5 */
  w?: number;
  /** 笔压 0..1，默认 0.8 */
  p?: number;
  seed?: number;
  /** 手抖倍数，默认 1（1.7 px 低频起伏） */
  wob?: number;
  /** 两端收细比例，默认 0.25（最多 28 px） */
  taper?: number;
  /** 画出进度 0..1 */
  draw?: number;
  /** 细纹条数，默认 2 */
  streak?: number;
  closed?: boolean;
};

export type LineGeom = { ribbon: string; core: string; streaks: string[]; streakW: number } | null;

export const lineGeom = (pts: Pt[], o: LineOpts, S: number, camS: number, step: number, ba: number): LineGeom => {
  const draw = o.draw ?? 1;
  if (draw <= 0 || pts.length < 2) return null;
  const w = screenW(o.w ?? 6, camS);
  const seed = o.seed ?? 1, wob = o.wob ?? 1;
  const sp = pts.map(([x, y]) => [x * S, y * S] as Pt);
  const R = resample(sp, 3, !!o.closed);
  const n = R.p.length;
  if (n < 2) return null;
  const lim = R.total * draw;
  const jx = (hash(seed * 3.1 + step * 7.7) - 0.5) * 1.6 * ba, jy = (hash(seed * 5.3 + step * 3.9) - 0.5) * 1.6 * ba;
  const P: [number, number, number, number][] = [];
  const Wd: number[] = [];
  const taper = o.taper ?? 0.25, tl = Math.min(R.total * taper, 28);
  for (let i = 0; i < n; i++) {
    const s = R.L[i];
    if (s > lim) break;
    const a = R.p[Math.max(0, i - 1)], b = R.p[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const tn = Math.hypot(tx, ty) || 1;
    tx /= tn; ty /= tn;
    const off = n1(seed, s / 85) * 1.7 * wob + n1(seed + step * 1.37 + 11, s / 38) * 0.9 * ba;
    P.push([R.p[i][0] - ty * off + jx, R.p[i][1] + tx * off + jy, -ty, tx]);
    const e0 = o.closed ? 1 : clamp(s / (tl + 1e-3)), e1 = o.closed ? 1 : clamp((Math.min(lim, R.total) - s) / (tl + 1e-3));
    Wd.push(w * (0.82 + 0.3 * n1(seed + 3, s / 55)) * (0.45 + 0.55 * Math.min(e0, e1)));
  }
  if (P.length < 2) return null;
  const ribbon = (k: number) => {
    let d = "";
    for (let i = 0; i < P.length; i++) {
      const q = P[i], h = Wd[i] * 0.5 * k;
      d += (i ? "L" : "M") + f((q[0] + q[2] * h) / S) + " " + f((q[1] + q[3] * h) / S);
    }
    for (let i = P.length - 1; i >= 0; i--) {
      const q = P[i], h = Wd[i] * 0.5 * k;
      d += "L" + f((q[0] - q[2] * h) / S) + " " + f((q[1] - q[3] * h) / S);
    }
    return d + "Z";
  };
  const streaks: string[] = [];
  const ns = o.streak ?? 2;
  for (let k = 0; k < ns; k++) {
    const side = (hash(seed + k * 9.1) - 0.5) * 0.9;
    let d = "";
    for (let i = 0; i < P.length; i++) {
      const q = P[i], dd = side * Wd[i];
      d += (i ? "L" : "M") + f((q[0] + q[2] * dd) / S) + " " + f((q[1] + q[3] * dd) / S);
    }
    streaks.push(d);
  }
  return { ribbon: ribbon(1), core: ribbon(0.5), streaks, streakW: Math.max(1, w * 0.22) / S };
};

export type FillOpts = {
  /** 笔压 0..1，默认 0.62；水彩要刷过的地方用 ≥ 0.8 */
  p?: number;
  /** 排线角度（弧度），默认 0.62 */
  ang?: number;
  /** 行距（屏幕像素），默认 10.5 */
  gap?: number;
  /** 笔粗（屏幕像素），默认 11 */
  w?: number;
  /** 出界（屏幕像素），默认 7 */
  over?: number;
  seed?: number;
  /** 涂色进度 0..1（一行行涂过去） */
  draw?: number;
  /** 第二遍交叉排线 */
  cross?: boolean;
  /** 交叉排线的笔压倍数，默认 0.7（大面积 0.4~0.5） */
  crossP?: number;
  /** 交叉排线相对角度，默认 1.25 */
  crossAng?: number;
};

/** 涂色几何：返回按笔压分档的路径（每档一条 path，粗笔 + 细芯） */
export type FillGeom = { buckets: { d: string; alpha: number }[]; w: number; core: number };

const BUCKETS = 4;

export const fillGeom = (poly: Pt[], o: FillOpts, S: number, camS: number, step: number, ba: number): FillGeom | null => {
  const draw = o.draw ?? 1;
  if (draw <= 0 || poly.length < 3) return null;
  const p = o.p ?? 0.62, seed = o.seed ?? 1;
  const ang = (o.ang ?? 0.62) + (hash(seed + step * 1.9) - 0.5) * 0.035 * ba;
  const gap = screenW(o.gap ?? 10.5, camS), w = screenW(o.w ?? 11, camS), over = screenW(o.over ?? 7, camS);
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const rp = poly.map(([x0, y0]) => { const x = x0 * S, y = y0 * S; return [x * ca + y * sa, -x * sa + y * ca] as Pt; });
  let y0 = Infinity, y1 = -Infinity;
  for (const q of rp) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  type Row = { y: number; spans: [number, number][]; r: number };
  const rows: Row[] = [];
  let y = y0 + gap * (0.35 + 0.3 * hash(seed + step * 0.7 * ba));
  let r = 0;
  while (y < y1 && rows.length < 2000) {
    const xs: number[] = [];
    for (let i = 0; i < rp.length; i++) {
      const a = rp[i], b = rp[(i + 1) % rp.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((a, b) => a - b);
    const spans: [number, number][] = [];
    for (let i = 0; i + 1 < xs.length; i += 2) spans.push([xs[i], xs[i + 1]]);
    rows.push({ y, spans, r });
    r++;
    y += gap * (0.8 + 0.4 * hash(seed * 1.3 + r * 3.7));
  }
  // 连成之字形：相邻行、区间重叠的连起来
  type Seg = [[number, number], number, number];
  const strokes: Seg[][] = [];
  let curS: Seg[] | null = null, prev: [number, number] | null = null;
  for (const row of rows) {
    if (row.spans.length !== 1) {
      curS = null; prev = null;
      for (const s of row.spans) strokes.push([[s, row.y, row.r]]);
      continue;
    }
    const s = row.spans[0];
    if (curS && prev && s[0] < prev[1] && s[1] > prev[0]) curS.push([s, row.y, row.r]);
    else { curS = [[s, row.y, row.r]]; strokes.push(curS); }
    prev = s;
  }
  const paths = strokes.map((Sg, si) => {
    const pts: Pt[] = [];
    Sg.forEach(([s, yy, rr], k) => {
      const oA = over * (hash(seed + rr * 5.1 + 0.3) * 1.1 - 0.15), oB = over * (hash(seed + rr * 2.3 + 0.7) * 1.1 - 0.15);
      const yj = (hash(seed + rr * 1.7 + step * 0.31 * ba) - 0.5) * gap * 0.35 * Math.max(ba, 0.3);
      const a: Pt = [s[0] - oA, yy + yj], b: Pt = [s[1] + oB, yy + yj + (hash(seed + rr) - 0.5) * gap * 0.6];
      if ((k + si) % 2 === 0) pts.push(a, b);
      else pts.push(b, a);
    });
    return pts.map(([x, yv]) => [(x * ca - yv * sa) / S, (x * sa + yv * ca) / S] as Pt);
  });
  let total = 0;
  const lens = paths.map((pp) => {
    let l = 0;
    for (let i = 1; i < pp.length; i++) l += Math.hypot(pp[i][0] - pp[i - 1][0], pp[i][1] - pp[i - 1][1]);
    total += l;
    return l;
  });
  let budget = total * draw;
  const bd: string[] = Array(BUCKETS).fill("");
  for (let k = 0; k < paths.length && budget > 0; k++) {
    const pp = paths[k];
    let left = budget;
    budget -= lens[k];
    for (let i = 1; i < pp.length && left > 0; i++) {
      const a = pp[i - 1];
      let b = pp[i];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d > left) { const u = left / d; b = [lerp(a[0], b[0], u), lerp(a[1], b[1], u)]; }
      left -= d;
      // 每一趟笔压不同（0.72~1.14×）：看得见一笔一笔的来回
      const bi = Math.min(BUCKETS - 1, Math.floor(hash(seed * 0.37 + k * 13.1 + i * 0.71) * BUCKETS));
      bd[bi] += "M" + f(a[0]) + " " + f(a[1]) + "L" + f(b[0]) + " " + f(b[1]);
    }
  }
  const buckets = bd.map((d, i) => ({ d, alpha: p * (0.72 + (0.42 * (i + 0.5)) / BUCKETS) })).filter((b) => b.d);
  return { buckets, w: w / S, core: (w * 0.42) / S };
};
