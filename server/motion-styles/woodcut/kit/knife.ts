// 木刻版画组件库 · 刀线
// 一道刀线 = 一次下刀：中线、每点宽度、刀型，可选一个"刻出时间"（刀尖从第一个点走到最后一个点）。
// 全部画在「刻版蒙版」上：白 = 木头被刻掉（印出来是纸色），黑 = 留着的木头（吃墨）。color:'#000' 是把木头"补回来"（退墨）。
import { clamp, hash, Pt } from "./lib";

/** 刀型：k 刻刀（轮廓、白边 1.2–2px）、v 三角刀（排线、毛发 2–8px）、u 圆口刀（光芒、天空、粗刻 10–22px）、stab 刺点（雪、火星、木屑） */
export type Kind = "v" | "u" | "k" | "stab";
export type Stroke = {
  p: Float32Array; w: Float32Array; kind: Kind; seed: number;
  /** 开始刻的时间（秒）；-1e9 = 一开始就刻好 */
  t0: number;
  /** 刻完这一刀用的时间（秒） */
  dur: number;
  /** 刀口崩边的强度 */
  chip: number;
  x?: number; y?: number; r?: number;
};
export type StrokeOpts = { kind?: Kind; seed?: number; t0?: number; dur?: number; chip?: number };

const vn = (x: number, s: number) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  const a = hash(i * 1.37 + s * 17.1), b = hash((i + 1) * 1.37 + s * 17.1);
  return a + (b - a) * u;
};

export function mkStroke(pts: Pt[] | number[], w: number | number[], o: StrokeOpts = {}): Stroke {
  const p = pts.length && Array.isArray(pts[0]) ? Float32Array.from((pts as Pt[]).flat()) : Float32Array.from(pts as number[]);
  const n = p.length / 2;
  const ws = typeof w === "number" ? new Float32Array(n).fill(w) : Float32Array.from(w);
  return { p, w: ws, kind: o.kind || "v", seed: o.seed ?? 1, t0: o.t0 ?? -1e9, dur: o.dur ?? 0.2, chip: o.chip ?? 0.16 };
}

/** 折线重采样，每段不超过 step */
export function resample(pts: Pt[], step = 3): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], d = Math.hypot(bx - ax, by - ay), k = Math.max(1, Math.ceil(d / step));
    for (let j = 1; j <= k; j++) out.push([ax + (bx - ax) * j / k, ay + (by - ay) * j / k]);
  }
  return out;
}

/** Catmull-Rom 样条穿过控制点 → 密折线 */
export function spline(cp: Pt[], step = 3, closed = false): Pt[] {
  const P = closed ? [cp[cp.length - 1], ...cp, cp[0], cp[1]] : [cp[0], ...cp, cp[cp.length - 1]];
  const out: Pt[] = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), k = Math.max(2, Math.ceil(d / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  out.push(closed ? P[P.length - 2] : cp[cp.length - 1]);
  return out;
}

// 刀型沿刀线的宽度系数。s = 离起点的距离，L = 总长，w = 当地宽度
function prof(kind: Kind, s: number, L: number, w: number): number {
  if (kind === "u") {
    const a = clamp(s / (0.55 * w + 0.5)), b = clamp((L - s) / (0.7 * w + 0.5));
    return Math.sqrt(1 - (1 - a) * (1 - a)) * Math.sqrt(1 - (1 - b) * (1 - b));
  }
  if (kind === "k") return clamp(s / (1.5 * w + 1)) ** 0.5 * clamp((L - s) / (3 * w + 2)) ** 0.6;
  if (kind === "stab") { const u = clamp(s / Math.max(L, 0.01)); return Math.sin(Math.PI * Math.min(1, u * 1.35)) ** 0.6 * (1 - 0.35 * u); }
  // 三角刀：入刀较钝，出刀拉尖
  const a = clamp(s / (0.9 * w + 1)), b = clamp((L - s) / (2.6 * w + 2));
  return (0.35 + 0.65 * a * (2 - a)) * Math.pow(b, 0.75);
}

/** 把刀线 s 刻到进度 pr（0..1）的外形加进 g 的当前路径，返回已刻长度 */
export function strokePath(g: CanvasRenderingContext2D, s: Stroke, pr = 1): number {
  const p = s.p, n = p.length / 2;
  if (n < 2 || pr <= 0) return 0;
  const C = new Float32Array(n);
  let L = 0;
  for (let i = 1; i < n; i++) { L += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]); C[i] = L; }
  if (L < 0.5) return 0;
  const Lv = L * clamp(pr), live = pr < 1, tipL = 6;
  const Lp: number[] = [], Rp: number[] = [];
  const ch = s.chip, sd = s.seed;
  for (let i = 0; i < n; i++) {
    let si = C[i], x = p[2 * i], y = p[2 * i + 1];
    if (si > Lv) {
      const f = (Lv - C[i - 1]) / Math.max(1e-6, si - C[i - 1]);
      x = p[2 * i - 2] + (x - p[2 * i - 2]) * f; y = p[2 * i - 1] + (y - p[2 * i - 1]) * f; si = Lv;
    }
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
    let tx = p[2 * i1] - p[2 * i0], ty = p[2 * i1 + 1] - p[2 * i0 + 1];
    const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const wi = s.w[i] ?? s.w[0];
    let hw = 0.5 * wi * prof(s.kind, si, live ? Math.max(Lv, Math.min(L, Lv + tipL)) : L, wi);
    if (live) hw *= Math.pow(clamp((Lv - si) / tipL + 0.15), 0.5);
    const el = 1 + ch * (vn(si * 0.21, sd) - 0.5) * 2 + ch * 0.8 * (vn(si * 0.9, sd + 3) - 0.5);
    const er = 1 + ch * (vn(si * 0.21, sd + 7) - 0.5) * 2 + ch * 0.8 * (vn(si * 0.9, sd + 11) - 0.5);
    Lp.push(x - ty * hw * el, y + tx * hw * el); Rp.push(x + ty * hw * er, y - tx * hw * er);
    if (si >= Lv) break;
  }
  const m = Lp.length / 2;
  if (m < 2) return 0;
  g.moveTo(Lp[0], Lp[1]);
  for (let i = 1; i < m; i++) g.lineTo(Lp[2 * i], Lp[2 * i + 1]);
  for (let i = m - 1; i >= 0; i--) g.lineTo(Rp[2 * i], Rp[2 * i + 1]);
  g.closePath();
  return Lv;
}

/** 刀线在时间 t（秒）的进度：刀走得先慢后快一点 */
export const progOf = (s: Stroke, t: number): number => { const u = clamp((t - s.t0) / s.dur); return u < 1 ? u * (0.55 + 0.45 * u) : 1; };

export type Tip = { x: number; y: number; a: number; w: number; kind: Kind };

/** 在时间 t 把一批刀线画到蒙版上（一次填充）。tips 传数组时收集正在走的刀尖（画木屑用） */
export function drawStrokes(g: CanvasRenderingContext2D, list: Stroke[], { t = 1e9, color = "#fff", tips = null as Tip[] | null } = {}): void {
  g.fillStyle = color; g.beginPath();
  for (const s of list) {
    const pr = progOf(s, t);
    if (pr <= 0) continue;
    const Lv = strokePath(g, s, pr);
    if (tips && pr < 1 && Lv > 0) tips.push(tipOf(s, Lv));
  }
  g.fill("nonzero");
}

function tipOf(s: Stroke, Lv: number): Tip {
  const p = s.p, n = p.length / 2;
  let L = 0;
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
    if (L + d >= Lv) {
      const f = (Lv - L) / (d || 1);
      return { x: p[2 * i - 2] + (p[2 * i] - p[2 * i - 2]) * f, y: p[2 * i - 1] + (p[2 * i + 1] - p[2 * i - 1]) * f, a: Math.atan2(p[2 * i + 1] - p[2 * i - 1], p[2 * i] - p[2 * i - 2]), w: s.w[i] ?? s.w[0], kind: s.kind };
    }
    L += d;
  }
  return { x: p[2 * n - 2], y: p[2 * n - 1], a: 0, w: s.w[0], kind: s.kind };
}

/** 刀尖翻起的一片木屑（只在木版模式里画） */
export function chip(g: CanvasRenderingContext2D, tip: { x: number; y: number; a: number; w: number }, k = 1, col = "#fff"): void {
  const { x, y, a, w } = tip, r = Math.max(2.5, w * 0.9) * k;
  g.save(); g.translate(x, y); g.rotate(a);
  g.fillStyle = col; g.beginPath();
  g.moveTo(0, -r * 0.5); g.bezierCurveTo(r * 1.6, -r * 1.2, r * 2.2, r * 0.2, r * 1.2, r * 0.9);
  g.bezierCurveTo(r * 1.5, r * 0.1, r * 1.1, -r * 0.5, 0, r * 0.3); g.closePath(); g.fill();
  g.restore();
}

/** 用 2D 仿射 [a,b,c,d,e,f] 变换一批刀线（宽度按 sqrt|det| 缩放） */
export function xform(list: Stroke[], m: number[]): Stroke[] {
  const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  return list.map((s) => {
    const p = new Float32Array(s.p.length);
    for (let i = 0; i < p.length; i += 2) { const x = s.p[i], y = s.p[i + 1]; p[i] = m[0] * x + m[2] * y + m[4]; p[i + 1] = m[1] * x + m[3] * y + m[5]; }
    return { ...s, p, w: s.w.map((v) => v * k) };
  });
}

/** 把一批刀线的刻出时间整体重排：t0 起、按 key(x,y)→0..1 的先后，在 [t0,t1] 里刻完 */
export function retime(list: Stroke[], t0: number, t1: number, key: (x: number, y: number) => number, dur = 0.12): Stroke[] {
  return list.map((s) => ({ ...s, t0: t0 + clamp(key(s.p[0], s.p[1])) * (t1 - t0 - dur), dur }));
}
