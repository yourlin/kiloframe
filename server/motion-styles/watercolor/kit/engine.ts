// 笔触引擎：随机数、缓动、噪声、关键帧轨道、颜色、笔触（变宽丝带 + 干笔飞白）、平涂、精灵缓存。
// 全部是纯函数；会消耗随机数的构建（mk、clump、各生成器）必须包在 withSeed 里（一般放在 useMemo 里只建一次）。

// ---------- 随机数 ----------
const mulberry = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
let RNG = mulberry(20260924);
/** 区间随机数（消耗当前种子的随机流） */
export const rnd = (a = 0, b = 1) => a + (b - a) * RNG();
export const pick = <T,>(a: readonly T[]): T => a[Math.floor(RNG() * a.length)];
/** 用固定种子运行 fn：建笔触、建植物都要包在里面，结果才与渲染顺序无关 */
export function withSeed<T>(seed: number, fn: () => T): T {
  const keep = RNG; RNG = mulberry(seed);
  try { return fn(); } finally { RNG = keep; }
}

// ---------- 数学和缓动 ----------
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** t 在 [a,b] 里的进度 0～1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** smoothstep */
export const ss = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** easeInOutCubic */
export const eio = (t: number) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
/** easeOutCubic */
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
/** easeIn（指数 2.2） */
export const ei = (t: number) => Math.pow(clamp(t), 2.2);
/** 淡入淡出包络：a 起 fi 秒淡入，b 前 fo 秒淡出 */
export const fade2 = (t: number, a: number, b: number, fi = 0.5, fo = 0.5) => ss(seg(t, a, a + fi)) * (1 - ss(seg(t, b - fo, b)));
export const hash = (n: number) => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
export const vnoise = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u); };
export const fbm = (x: number) => vnoise(x) * 0.55 + vnoise(x * 2.1 + 17) * 0.3 + vnoise(x * 4.3 + 41) * 0.15;
/** 完成后的轻摇（水平切变量）：树 0.006，草和蕨 0.01～0.03 */
export const sway = (t: number, amt: number, ph = 0) => amt * (Math.sin(t * 1.15 + ph) + 0.4 * Math.sin(t * 2.7 + ph * 2));

/** 单调三次关键帧轨道（Fritsch–Carlson）：[[秒, 值], …] → (t) => 值。相机路径用，不会过冲 */
export function monotone(keys: [number, number][]) {
  const n = keys.length, xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  const d: number[] = [], m = new Array<number>(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0] ?? 0; m[n - 1] = d[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return (t: number) => {
    if (n === 1 || t <= xs[0]) return ys[0];
    if (t >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (t > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], u = (t - xs[i]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * ys[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * ys[i + 1] + (u3 - u2) * h * m[i + 1];
  };
}

// ---------- 颜色 ----------
const _rgb: Record<string, [number, number, number]> = {};
export const hex2rgb = (h: string) => _rgb[h] || (_rgb[h] = [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
/** 两个 #rrggbb 按 t 混合 */
export const mixc = (a: string, b: string, t: number) => { const A = hex2rgb(a), B = hex2rgb(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * clamp(t)).toString(16).padStart(2, "0")).join(""); };
export const rgba = (h: string, a: number) => { const c = hex2rgb(h); return `rgba(${c[0]},${c[1]},${c[2]},${clamp(a).toFixed(3)})`; };
/** 色带取色：stops = [[值, 色], …]；bands>0 时量化成若干档（像颜料），0 为连续 */
export function rampColor(v: number, stops: [number, string][], bands = 0, log = true) {
  const f = (x: number) => (log ? Math.log(Math.max(1e-9, x)) : x);
  let k = clamp((f(v) - f(stops[0][0])) / (f(stops[stops.length - 1][0]) - f(stops[0][0])));
  if (bands > 0) k = Math.min(bands - 1, Math.floor(k * bands)) / Math.max(1, bands - 1);
  const x = f(stops[0][0]) + k * (f(stops[stops.length - 1][0]) - f(stops[0][0]));
  for (let i = 0; i < stops.length - 1; i++) {
    const a = f(stops[i][0]), b = f(stops[i + 1][0]);
    if (x <= b) return mixc(stops[i][1], stops[i + 1][1], (x - a) / (b - a));
  }
  return stops[stops.length - 1][1];
}

// ---------- 中心线 ----------
export type Pt = [number, number];
/** 两点间的二次曲线，bend 是控制点的侧向偏移（px） */
export function qcurve(x0: number, y0: number, x1: number, y1: number, bend = 0, n = 12): Pt[] {
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / L) * bend, cy = my + (dx / L) * bend, out: Pt[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1]); }
  return out;
}
/** 指定控制点的二次曲线 */
export function qctrl(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, n = 12): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1]); }
  return out;
}
/** 从 (x,y) 沿角度 a（弧度，0 向右，-π/2 向上）长 len 的一笔 */
export const polar = (x: number, y: number, a: number, len: number, bend = 0, n = 8) => qcurve(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, bend, n);

// ---------- 笔触 ----------
/** 宽度轮廓：brush 粗起渐细（默认）· leaf 两头尖中间鼓 · even 平、短收尖 · tip 粗根细尖 · trunk 基部外扩、顶部收 62% */
export type Profile = "brush" | "leaf" | "even" | "tip" | "trunk";
type Bristle = { off: number; bw: number; a: number; end: number; dash: number[] };
export type Stroke = { pts: Pt[]; wid: number[]; nx: number[]; ny: number[]; col: string; a: number; rib: number; br: Bristle[] | null };
export type StrokeOpts = {
  prof?: Profile;
  /** 毛（干笔飞白的细轨）数，默认 w≥6 时 clamp(round(w/3.2),3,9)，否则 0 */
  nb?: number;
  /** 不透明度，默认 0.92 */
  a?: number;
  /** 身体不透明度系数：有毛时默认 0.62（身体是一层薄染），无毛 0.92 */
  rib?: number;
  /** 宽度噪声，默认 0.22 */
  rough?: number;
};
/** 建一笔：中心线 pts、基础宽度 w（px）、颜色 #rrggbb。消耗随机数 */
export function mk(pts: Pt[], w: number, col: string, o: StrokeOpts = {}): Stroke {
  const n = pts.length, wid: number[] = [], nx: number[] = [], ny: number[] = [];
  const seed = rnd(0, 1000), rough = o.rough ?? 0.22, prof = o.prof || "brush";
  for (let i = 0; i < n; i++) {
    const s = i / Math.max(1, n - 1);
    let f: number;
    if (prof === "leaf") f = Math.pow(Math.sin(Math.PI * (s * 0.94 + 0.03)), 0.7);
    else if (prof === "even") f = Math.min(1, s / 0.06 + 0.35) * Math.min(1, (1 - s) / 0.08 + 0.4);
    else if (prof === "tip") f = Math.pow(1 - s * 0.92, 0.85) * Math.min(1, s / 0.05 + 0.6);
    else if (prof === "trunk") f = (1 - s * 0.62) * (1 + Math.max(0, 0.06 - s) * 9);
    else f = Math.min(1, s / 0.1 + 0.3) * Math.pow(1 - s * 0.85, 0.6);
    wid.push(Math.max(0.5, w * f * (1 + rough * (vnoise(seed + i * 0.9) * 2 - 1))));
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    nx.push(-dy / L); ny.push(dx / L);
  }
  const nb = o.nb ?? (w >= 6 ? Math.min(9, Math.max(3, Math.round(w / 3.2))) : 0);
  let br: Bristle[] | null = null;
  if (nb > 0) {
    br = [];
    for (let j = 0; j < nb; j++) {
      const dash: number[] = [];
      for (let k = 0; k < 6; k++) dash.push(k % 2 ? rnd(1, w * 0.5 + 3) : rnd(18, 90));
      br.push({ off: rnd(-0.46, 0.46), bw: Math.max(0.7, (w / nb) * rnd(0.6, 1.3)), a: rnd(0.3, 0.85), end: rnd(0.72, 1), dash });
    }
  }
  return { pts, wid, nx, ny, col, a: o.a ?? 0.92, rib: o.rib ?? (nb ? 0.62 : 0.92), br };
}

/** 画一笔到它长度的 p（0～1，移动的笔尖）；col 覆盖颜色，am 乘不透明度 */
export function drawS(c: CanvasRenderingContext2D, s: Stroke, p = 1, col: string | null = null, am = 1) {
  if (p <= 0) return;
  const P = s.pts, n = P.length, m = (n - 1) * clamp(p), k = Math.floor(m), f = m - k, cc = col || s.col;
  const cnt = f > 0.001 && k < n - 1 ? k + 2 : k + 1;
  const X = (i: number) => (i <= k ? P[i][0] : lerp(P[k][0], P[k + 1][0], f));
  const Y = (i: number) => (i <= k ? P[i][1] : lerp(P[k][1], P[k + 1][1], f));
  c.beginPath();
  for (let i = 0; i < cnt; i++) {
    const j = Math.min(i, n - 1), hw = (s.wid[j] / 2) * (p < 1 && i === cnt - 1 ? 0.5 : 1);
    const x = X(i) + s.nx[j] * hw, y = Y(i) + s.ny[j] * hw;
    if (i) c.lineTo(x, y); else c.moveTo(x, y);
  }
  for (let i = cnt - 1; i >= 0; i--) {
    const j = Math.min(i, n - 1), hw = (s.wid[j] / 2) * (p < 1 && i === cnt - 1 ? 0.5 : 1);
    c.lineTo(X(i) - s.nx[j] * hw, Y(i) - s.ny[j] * hw);
  }
  c.closePath(); c.fillStyle = rgba(cc, s.a * s.rib * am); c.fill();
  if (s.br) {
    c.lineCap = "round"; c.lineJoin = "round";
    for (const b of s.br) {
      const e = Math.min(m, (n - 1) * b.end), kk = Math.floor(e);
      if (kk < 1) continue;
      c.beginPath();
      for (let i = 0; i <= kk; i++) {
        const hw = s.wid[i] * b.off, x = P[i][0] + s.nx[i] * hw, y = P[i][1] + s.ny[i] * hw;
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.setLineDash(b.dash); c.lineWidth = b.bw; c.strokeStyle = rgba(cc, s.a * b.a * am); c.stroke();
    }
    c.setLineDash([]);
  }
}

/** 一组笔触按顺序画出来：p∈[0,1]，每笔占 clamp(4/N,.12,.5) 的进度，所以先出结构（树干）后出细节（叶） */
export function drawList(c: CanvasRenderingContext2D, L: Stroke[], p = 1, col: string | null = null, am = 1) {
  const N = L.length;
  if (!N || p <= 0) return;
  if (p >= 1) { for (const s of L) drawS(c, s, 1, col, am); return; }
  const dur = Math.min(0.5, Math.max(0.12, 4 / N));
  for (let j = 0; j < N; j++) { const t0 = (j / N) * (1 - dur); drawS(c, L[j], (p - t0) / dur, col, am); }
}

export function bbox(L: Stroke[], pad = 6): [number, number, number, number] {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const s of L) for (let i = 0; i < s.pts.length; i++) {
    const [x, y] = s.pts[i], w = s.wid[i];
    x0 = Math.min(x0, x - w); y0 = Math.min(y0, y - w); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + w);
  }
  return [Math.floor(x0 - pad), Math.floor(y0 - pad), Math.ceil(x1 + pad), Math.ceil(y1 + pad)];
}
export type Sprite = { cv: HTMLCanvasElement; x0: number; y0: number; x1: number; y1: number };
/** 新建离屏画布（只在浏览器里调用，一般在 useMemo 里） */
export const offscreen = (w: number, h: number) => { const cv = document.createElement("canvas"); cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.max(1, Math.ceil(h)); return cv; };
/** 把画完的一组笔触缓存成精灵：在局部坐标的 (x0,y0) 处按 (x1-x0)×(y1-y0) 贴。col 给定时整组换成一种颜色（烧焦的剪影）；res 是缓存分辨率倍数（传 u） */
export function sprite(L: Stroke[], col: string | null = null, res = 1): Sprite {
  const [x0, y0, x1, y1] = bbox(L), cv = offscreen((x1 - x0) * res, (y1 - y0) * res);
  const c = cv.getContext("2d")!;
  c.scale(res, res); c.translate(-x0, -y0);
  for (const s of L) drawS(c, s, 1, col);
  return { cv, x0, y0, x1, y1 };
}
/** 画精灵；p<1 时逐笔画（正在画入），p≥1 时直接贴缓存 */
export function drawPainted(c: CanvasRenderingContext2D, L: Stroke[], spr: Sprite | null, p: number, am = 1) {
  if (p <= 0) return;
  if (p >= 1 && spr) { const ga = c.globalAlpha; c.globalAlpha = ga * am; c.drawImage(spr.cv, spr.x0, spr.y0, spr.x1 - spr.x0, spr.y1 - spr.y0); c.globalAlpha = ga; }
  else drawList(c, L, p, null, am);
}

export type ClumpOpts = { sx?: number; sy?: number; dir?: number; spread?: number; l0?: number; l1?: number; w0?: number; w1?: number; a0?: number; a1?: number };
/** 叶团：在椭圆里撒 n 片点叶（leaf 轮廓）推进 S */
export function clump(S: Stroke[], cx: number, cy: number, r: number, n: number, cols: readonly string[], o: ClumpOpts = {}) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, Math.PI * 2), rr = r * Math.sqrt(rnd());
    const x = cx + Math.cos(a) * rr * (o.sx ?? 1.25), y = cy + Math.sin(a) * rr * (o.sy ?? 0.8);
    const d = o.dir !== undefined ? o.dir + rnd(-(o.spread ?? 0.6), o.spread ?? 0.6) : rnd(0, Math.PI * 2);
    const len = rnd(o.l0 ?? 10, o.l1 ?? 22), w = rnd(o.w0 ?? 6, o.w1 ?? 12);
    S.push(mk(qcurve(x, y, x + Math.cos(d) * len, y + Math.sin(d) * len, rnd(-3, 3), 5), w, pick(cols), { prof: "leaf", nb: w > 9 ? 3 : 0, a: rnd(o.a0 ?? 0.72, o.a1 ?? 0.95), rough: 0.3 }));
  }
}
/** 沿一笔一侧的深色边笔（树干明暗边）：这是画风里唯一的"线"。side = 1 / -1 */
export function edgeOf(s: Stroke, side: number, w: number, col: string, a = 0.85) {
  const pts = s.pts.map((p, i): Pt => [p[0] + s.nx[i] * s.wid[i] * 0.47 * side, p[1] + s.ny[i] * s.wid[i] * 0.47 * side]);
  return mk(pts, w, col, { prof: "even", nb: 0, a, rough: 0.35 });
}

// ---------- 平涂 ----------
/** 平涂：同一多边形画 passes 遍（默认 3），每隔 3 个顶点纵向抖动 ±jit，每遍不透明度 a/passes×1.6 → 边缘积色。消耗随机数 */
export function washPoly(c: CanvasRenderingContext2D, pts: Pt[], fill: string | CanvasGradient, a: number, passes = 3, jit = 5) {
  const ga = c.globalAlpha;
  for (let p = 0; p < passes; p++) {
    c.beginPath();
    pts.forEach(([x, y], i) => { const yy = y + (i % 3 === 0 ? rnd(-jit, jit) : 0); if (i) c.lineTo(x, yy); else c.moveTo(x, yy); });
    c.closePath(); c.globalAlpha = ga * (a / passes) * 1.6; c.fillStyle = fill; c.fill();
  }
  c.globalAlpha = ga;
}
/** 纸色雾带：y0～y1 之间中间最浓 */
export function mistBand(c: CanvasRenderingContext2D, W: number, y0: number, y1: number, a: number, col: string) {
  if (a <= 0) return;
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.5, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
  c.fillStyle = g; c.fillRect(0, y0, W, y1 - y0);
}
/** 沿闭合或开放折线画一串笔（海岸线、轮廓）：每 segLen px 一笔，p 控制画到哪里。消耗随机数，建好后复用 */
export function strokeAlong(ring: Pt[], w: number, col: string, o: StrokeOpts & { segLen?: number } = {}): Stroke[] {
  const out: Stroke[] = [], segLen = o.segLen ?? 160;
  let cur: Pt[] = [ring[0]], len = 0;
  for (let i = 1; i < ring.length; i++) {
    len += Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]);
    cur.push(ring[i]);
    if (len >= segLen || i === ring.length - 1) {
      if (cur.length >= 2) out.push(mk(cur, w, col, { prof: "even", nb: 3, a: 0.88, rough: 0.3, ...o }));
      cur = [ring[i]]; len = 0;
    }
  }
  return out;
}
