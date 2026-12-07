// 50s 扁平卡通 · 笔触引擎（Canvas 2D）。
// 画风的四条规则：
//   1. 色和线是两张"赛璐珞"：每块填色都比墨线错开几像素印上去，错位量每 2 帧（12 fps）重摇一次，画面像手工套印一样微微呼吸；
//   2. 平涂色块加一层干笔/印刷颗粒，形状内部不用渐变；
//   3. 细墨线有粗细起伏、故意断开，线从不完全闭合；
//   4. 背景是抽象色面、放射光芒和原子星，不画完整房间。
// 所有函数都在当前 ctx 变换下用设计坐标作画（ToonCanvas 把短边定为 1080）。

export type Pt = [number, number];
export type Ctx = CanvasRenderingContext2D;

export const PAL = {
  paper: "#F4EAD5", paperD: "#E6D8BC", paperDD: "#D4C29F",
  ink: "#2B2420", inkSoft: "#4A3F38",
  coral: "#E4613F", coralD: "#B8452B", coralL: "#F0917A",
  mustard: "#E8B43A", mustardD: "#C08A1E", mustardL: "#F3D37F",
  teal: "#3FA7A0", tealD: "#257A74", tealDD: "#1B5753", tealL: "#8ACFC6",
  blue: "#7F9CC0", blueD: "#5B789E", blueL: "#B5C8DE",
  pink: "#F0B4A8", pinkD: "#D98F82",
  avocado: "#A7AE5B", avocadoD: "#7E8538", avocadoL: "#CBD08E",
  plum: "#6E4A6B", brown: "#7B4B2E", brownL: "#A8704A", kraft: "#C9955D", kraftD: "#A2713F", kraftL: "#DDB47F",
  skin: "#F2C7A0", skinD: "#DDA37C", hair: "#3A2621", white: "#FBF6EA", chrome: "#C9CFCB", chromeD: "#8E9894",
} as const;

// ---------- 颜色 ----------
const hx = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** 两色按 k（0～1）混合 */
export const mix = (a: string, b: string, k: number) => {
  const A = hx(a), B = hx(b);
  return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, "0")).join("");
};
/** 提亮（墙面用 0.35～0.55） */
export const tint = (c: string, k: number) => mix(c, "#FFFFFF", k);
/** 压暗（地面用 0.16） */
export const shade = (c: string, k: number) => mix(c, PAL.ink, k);

// ---------- 确定性随机 ----------
export function rng(seed: number) {
  let s = seed | 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (x: number, y = 0, z = 0) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
export type Noise = ((x: number, y?: number) => number) & { fbm: (x: number, y: number, o?: number) => number };
export function noise(seed = 0): Noise {
  const g = (ix: number, iy: number) => hash(ix, iy, seed);
  const n = ((x: number, y = 0) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (g(ix, iy) * (1 - u) + g(ix + 1, iy) * u) * (1 - v) + (g(ix, iy + 1) * (1 - u) + g(ix + 1, iy + 1) * u) * v;
  }) as Noise;
  n.fbm = (x, y, o = 4) => {
    let a = 0, w = 0.5, f = 1, s = 0;
    for (let i = 0; i < o; i++) { a += w * n(x * f, y * f); s += w; w *= 0.5; f *= 2; }
    return a / s;
  };
  return n;
}

// ---------- 时间和缓动（秒为单位） ----------
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** t 在 a～b 之间的进度 0～1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const ss = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** easeOutCubic */
export const eo = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
/** easeInOutCubic */
export const eio = (t: number) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
/** 回弹（back-ease），s 越大过冲越强 */
export const back = (t: number, s = 1.7) => { t = clamp(t) - 1; return 1 + t * t * ((s + 1) * t + s); };
/** 弹出：t0 开始，d 秒（默认 0.28）内带强过冲放大到 1 */
export const pop = (t: number, t0: number, d = 0.28) => back(seg(t, t0, t0 + d), 1.9);
export const TAU = Math.PI * 2;
/** 有限动画：每张画面停两帧（12 fps） */
export const twos = (t: number, fps = 12) => Math.floor(t * fps + 1e-6) / fps;

// ---------- 套色错位（色版 vs 墨线版） ----------
/** 色版的基础错位（px，向右下）和抖动幅度；做清晰的示意图时把 on 设成 false */
export const REG = { dx: 6, dy: 4, jit: 1.6, on: true };
let CLOCK = 0;
/** 每帧作画前设一次（ToonCanvas 会自动设） */
export function setClock(t: number) { CLOCK = t; }
export function reg(seed = 0, k = 1): Pt {
  if (!REG.on) return [0, 0];
  const f = Math.floor(CLOCK * 12 + 1e-6);
  return [(REG.dx + (hash(f, seed, 1) - 0.5) * 2 * REG.jit) * k, (REG.dy + (hash(f, seed, 2) - 0.5) * 2 * REG.jit) * k];
}

// ---------- 几何 ----------
/** Catmull-Rom 样条，每段 n 个点 */
export function spline(pts: Pt[], closed = true, n = 8): Pt[] {
  const out: Pt[] = [], N = pts.length;
  const get = (i: number) => (closed ? pts[(i + N) % N] : pts[Math.max(0, Math.min(N - 1, i))]);
  const segs = closed ? N : N - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  if (!closed) out.push(pts[N - 1]);
  return out;
}
export const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 48, a0 = 0, a1 = TAU, rot = 0): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    out.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
  }
  return out;
};
export const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
export function rrect(x: number, y: number, w: number, h: number, r: number, n = 5): Pt[] {
  r = Math.min(r, w / 2, h / 2);
  const out: Pt[] = [];
  const c: [number, number, number][] = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]];
  for (const [cx, cy, a0] of c) for (let i = 0; i <= n; i++) { const a = a0 + ((Math.PI / 2) * i) / n; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}
export const move = (pts: Pt[], dx: number, dy: number): Pt[] => pts.map(([x, y]) => [x + dx, y + dy]);
/** 旋转 a、缩放 s 后平移到 (ox, oy) */
export const xform = (pts: Pt[], ox: number, oy: number, a = 0, s = 1, sy = s): Pt[] => {
  const c = Math.cos(a), si = Math.sin(a);
  return pts.map(([x, y]) => [ox + c * x * s - si * y * sy, oy + si * x * s + c * y * sy]);
};
export function path(ctx: Ctx, pts: Pt[], closed = true) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (closed) ctx.closePath();
}
export function bbox(pts: Pt[]): [number, number, number, number] {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (const [x, y] of pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return [a, b, c, d];
}
export function plen(pts: Pt[]) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}
/** 折线按长度的前 u（0～1）部分 */
export function subpath(pts: Pt[], u: number): Pt[] {
  if (u >= 1) return pts;
  if (u <= 0) return [pts[0]];
  const L = plen(pts) * u, out: Pt[] = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (acc + d >= L) { const k = (L - acc) / (d || 1); out.push([lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)]); break; }
    acc += d;
    out.push(pts[i]);
  }
  return out;
}
/** 折线上 u 处的点和切线方向 */
export function pointAt(pts: Pt[], u: number) {
  const s = subpath(pts, u);
  const a = s[s.length - 1], b = s[Math.max(0, s.length - 2)];
  return { x: a[0], y: a[1], a: Math.atan2(a[1] - b[1], a[0] - b[0]) };
}

// ---------- 纹理（只生成一次，带种子） ----------
type Tex = { dk: OffscreenCanvas; lt: OffscreenCanvas; pf: OffscreenCanvas };
let TEX: Tex | null = null;
function mkc(S: number): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const c = new OffscreenCanvas(S, S);
  return [c, c.getContext("2d") as OffscreenCanvasRenderingContext2D];
}
export function textures(): Tex {
  if (TEX) return TEX;
  const R = rng(4848), N = noise(48), S = 512;
  // 干笔颗粒：近水平的短笔触（颜料被拖过赛璐珞）
  const [dk, g1] = mkc(S);
  for (let i = 0; i < 3600; i++) {
    const x = R() * S, y = R() * S, l = 2 + R() * 9, a = (R() - 0.5) * 0.35;
    g1.strokeStyle = `rgba(40,25,15,${0.05 + R() * 0.16})`;
    g1.lineWidth = 0.6 + R() * 1.6;
    g1.beginPath(); g1.moveTo(x, y); g1.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g1.stroke();
  }
  // 印刷漏白：薄墨处透出纸色
  const [lt, g2] = mkc(S);
  for (let i = 0; i < 2600; i++) {
    const x = R() * S, y = R() * S, r = 0.4 + R() * 1.3 * (N.fbm(x / 50, y / 50) + 0.2);
    g2.fillStyle = `rgba(255,250,236,${0.1 + R() * 0.32})`;
    g2.beginPath(); g2.ellipse(x, y, r * 1.6, r, 0.1, 0, TAU); g2.fill();
  }
  // 纸：柔和的斑驳加纤维
  const [pf, g3] = mkc(S);
  const img = g3.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = (N.fbm(x / 26, y / 26, 3) - 0.5) * 46 + (hash(x, y, 7) - 0.5) * 26, i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 128 + v;
    img.data[i + 3] = 255;
  }
  g3.putImageData(img, 0, 0);
  for (let i = 0; i < 220; i++) {
    const x = R() * S, y = R() * S, a = R() * TAU, l = 6 + R() * 16;
    g3.strokeStyle = R() < 0.5 ? "rgba(90,80,60,0.3)" : "rgba(255,255,245,0.4)";
    g3.lineWidth = 0.7;
    g3.beginPath(); g3.moveTo(x, y);
    g3.quadraticCurveTo(x + Math.cos(a + 0.4) * l * 0.5, y + Math.sin(a + 0.4) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g3.stroke();
  }
  TEX = { dk, lt, pf };
  return TEX;
}
const patCache = new WeakMap<Ctx, Partial<Record<keyof Tex, CanvasPattern>>>();
export function pat(ctx: Ctx, name: keyof Tex): CanvasPattern {
  let m = patCache.get(ctx);
  if (!m) { m = {}; patCache.set(ctx, m); }
  if (!m[name]) m[name] = ctx.createPattern(textures()[name], "repeat") as CanvasPattern;
  return m[name] as CanvasPattern;
}
/** 在形状内部加颗粒，k 0～1 */
export function grainIn(ctx: Ctx, pts: Pt[], k = 0.35) {
  if (k <= 0) return;
  const [x0, y0, x1, y1] = bbox(pts);
  ctx.save(); path(ctx, pts); ctx.clip();
  ctx.globalAlpha *= 0.6 * k; ctx.fillStyle = pat(ctx, "dk"); ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4);
  ctx.globalAlpha /= 0.6; ctx.globalAlpha *= 0.9; ctx.fillStyle = pat(ctx, "lt"); ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4);
  ctx.restore();
}

// ---------- 墨线：有压感起伏、会断开的墨带 ----------
export type InkOpts = {
  color?: string; closed?: boolean; wob?: number; seed?: number; breaks?: number; taper?: boolean; alpha?: number;
  /** 画出进度 0～1（描线出现） */ upto?: number;
};
export function ink(ctx: Ctx, pts: Pt[], w: number, o: InkOpts = {}) {
  const { color = PAL.ink, closed = false, wob = 0.4, seed = 1, breaks = 0, taper = true, alpha = 1, upto = 1 } = o;
  let P = closed ? [...pts, pts[0], pts[1] || pts[0]] : pts;
  if (upto < 1) P = subpath(P, upto);
  if (P.length < 2 || w <= 0) return;
  const L = [0];
  for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const total = L[L.length - 1];
  if (total <= 0.5) return;
  const step = Math.max(1.5, Math.min(w * 0.7, total / 600)), n = Math.max(2, Math.ceil(total / step));
  const S: [number, number, number][] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const d = (total * i) / n;
    while (j < L.length - 2 && L[j + 1] < d) j++;
    const u = (d - L[j]) / Math.max(1e-6, L[j + 1] - L[j]);
    S.push([P[j][0] + (P[j + 1][0] - P[j][0]) * u, P[j][1] + (P[j + 1][1] - P[j][1]) * u, d]);
  }
  const N = noise(seed * 13 + 5);
  const wid = (d: number) => {
    let k = 1 + wob * (N(d / (w * 16), 0.5) - 0.5) * 2;
    if (taper && !closed) { const e = Math.min(d, total - d) / (w * 4); k *= Math.min(1, 0.3 + e * 0.7); }
    return Math.max(0.08, k) * w * 0.5;
  };
  const runs: [number, number, number][][] = [];
  let cur: [number, number, number][] = [];
  for (let i = 0; i < S.length; i++) {
    const gap = breaks > 0 && N(S[i][2] / (w * 11), 7.3) < breaks * 0.5;
    if (gap) { if (cur.length > 1) runs.push(cur); cur = []; } else cur.push(S[i]);
  }
  if (cur.length > 1) runs.push(cur);
  ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = color;
  for (const run of runs) {
    const left: Pt[] = [], right: Pt[] = [];
    for (let i = 0; i < run.length; i++) {
      const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)];
      let nx = -(b[1] - a[1]), ny = b[0] - a[0];
      const l = Math.hypot(nx, ny) || 1;
      nx /= l; ny /= l;
      const r = wid(run[i][2]);
      left.push([run[i][0] + nx * r, run[i][1] + ny * r]);
      right.push([run[i][0] - nx * r, run[i][1] - ny * r]);
    }
    ctx.beginPath();
    left.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath(); ctx.fill();
    const r0 = wid(run[0][2]), r1 = wid(run[run.length - 1][2]);
    ctx.beginPath();
    ctx.arc(run[0][0], run[0][1], r0, 0, TAU);
    ctx.arc(run[run.length - 1][0], run[run.length - 1][1], r1, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// ---------- 核心：一个本画风的形状 ----------
export type ShadePlane = { pts: Pt[]; color: string; alpha?: number };
export type ShapeOpts = {
  /** 填色（null 只画线） */ fill?: string | null;
  /** 墨线宽 px（0 不画线） */ line?: number;
  lineColor?: string;
  /** 固定错位 [dx,dy]（默认用 REG 的抖动错位；[0,0] 关掉） */ off?: Pt;
  /** 抖动种子（默认 = seed） */ reg?: number;
  /** 错位倍数 */ regK?: number;
  /** 颗粒 0～1 */ grain?: number;
  /** 断线 0～1 */ breaks?: number;
  seed?: number; wob?: number; alpha?: number;
  /** 平涂暗面（裁在形状里，不用渐变） */ shade?: ShadePlane[] | null;
};
export function shape(ctx: Ctx, pts: Pt[], o: ShapeOpts = {}) {
  const { fill = null, line = 0, lineColor = PAL.ink, grain = 0.35, breaks = 0.18, seed = 1, wob = 0.4, regK = 1, alpha = 1 } = o;
  const off = o.off || reg(o.reg ?? seed, regK);
  ctx.save(); ctx.globalAlpha *= alpha;
  if (fill) {
    const P = move(pts, off[0], off[1]);
    ctx.save(); path(ctx, P); ctx.fillStyle = fill; ctx.fill();
    if (o.shade) {
      ctx.clip();
      for (const s of o.shade) {
        path(ctx, move(s.pts, off[0], off[1]));
        ctx.fillStyle = s.color; ctx.globalAlpha = alpha * (s.alpha ?? 1); ctx.fill(); ctx.globalAlpha = alpha;
      }
    }
    ctx.restore();
    grainIn(ctx, P, grain);
  }
  if (line > 0) ink(ctx, pts, line, { closed: true, color: lineColor, breaks, seed, wob });
  ctx.restore();
}
/** 没有墨线的色面（背景、地面、墙） */
export function plane(ctx: Ctx, pts: Pt[], fill: string, o: { grain?: number; off?: Pt; alpha?: number } = {}) {
  shape(ctx, pts, { fill, line: 0, grain: o.grain ?? 0.25, off: o.off || [0, 0], alpha: o.alpha ?? 1 });
}

// ---------- 世纪中期装饰 ----------
export function starPts(cx: number, cy: number, r: number, n = 8, inner = 0.42, rot = 0, sq = 1): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n - Math.PI / 2, rr = i % 2 ? r * inner : r;
    out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * sq]);
  }
  return out;
}
/** 星芒（8～18 角）：亮相背后、"干净了"的闪光、徽章外圈 */
export function star(ctx: Ctx, cx: number, cy: number, r: number, o: { n?: number; inner?: number; rot?: number; fill?: string; line?: number; seed?: number; grain?: number; off?: Pt; alpha?: number } = {}) {
  const { n = 8, inner = 0.42, rot = 0, fill = PAL.white, line = 0, seed = 7 } = o;
  shape(ctx, starPts(cx, cy, r, n, inner, rot), { fill, line, seed, grain: o.grain ?? 0.2, off: o.off, breaks: 0.3, alpha: o.alpha ?? 1 });
}
/** 四角原子星（细凹星） */
export function sparkle(ctx: Ctx, cx: number, cy: number, r: number, o: { rot?: number; fill?: string; alpha?: number } = {}) {
  const { rot = 0, fill = PAL.white, alpha = 1 } = o;
  if (r <= 0) return;
  const pts: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const a = rot + (i * Math.PI) / 2 - Math.PI / 2, b = a + Math.PI / 4;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    pts.push([cx + Math.cos(b) * r * 0.14, cy + Math.sin(b) * r * 0.14]);
  }
  ctx.save(); ctx.globalAlpha *= alpha; path(ctx, pts); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
}
/** 放射光芒：从中心交替的楔形（50 年代广告的"荣光"），n 一般 28～30 */
export function rays(ctx: Ctx, cx: number, cy: number, n: number, r: number, fill: string, o: { rot?: number; k?: number; alpha?: number; r0?: number } = {}) {
  const { rot = 0, k = 1, alpha = 1, r0 = 0 } = o;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = fill; ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a0 = rot + (i * TAU) / n, a1 = a0 + (TAU / n) * 0.5 * k;
    ctx.moveTo(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0);
    ctx.lineTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
    ctx.lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
    ctx.lineTo(cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0);
    ctx.closePath();
  }
  ctx.fill(); ctx.restore();
}
/** 原子：三条椭圆轨道加原子核（只有线） */
export function atom(ctx: Ctx, cx: number, cy: number, r: number, o: { color?: string; w?: number; rot?: number; nucleus?: string } = {}) {
  const { color = PAL.ink, w = 3, rot = 0, nucleus = PAL.coral } = o;
  for (let i = 0; i < 3; i++) ink(ctx, ellipse(cx, cy, r, r * 0.34, 40, 0, TAU, rot + (i * Math.PI) / 3), w, { closed: true, color, breaks: 0.25, seed: 30 + i });
  shape(ctx, ellipse(cx, cy, r * 0.16, r * 0.16, 16), { fill: nucleus, line: 0, grain: 0 });
}
/** 回旋镖、腰果形轮廓点（家具和背景纹样），s 是半宽 */
export const boomerang = (cx: number, cy: number, s: number, rot = 0) =>
  xform(spline([[-1, -0.25], [-0.2, -0.05], [0.15, -0.55], [0.95, -0.2], [0.35, 0.1], [0.1, 0.45], [-0.85, 0.35]], true, 10), cx, cy, rot, s);
export const kidney = (cx: number, cy: number, s: number, rot = 0) =>
  xform(spline([[-1, -0.1], [-0.6, -0.55], [0.1, -0.45], [0.35, -0.15], [0.8, -0.45], [1.05, 0.05], [0.6, 0.5], [-0.4, 0.5]], true, 10), cx, cy, rot, s);
/** 粗虚线（箭头杆、引线、返回路线）；phase 让虚线流动 */
export function dashed(ctx: Ctx, pts: Pt[], w: number, dash: number, gap: number, phase = 0, color: string = PAL.ink, upto = 1) {
  const P = upto < 1 ? subpath(pts, upto) : pts, L = plen(P);
  if (L < 1) return;
  const period = dash + gap;
  let d = -(((phase % period) + period) % period);
  while (d < L) {
    const a = Math.max(0, d), b = Math.min(L, d + dash);
    if (b > a) {
      const s0 = subpath(P, a / L), s1 = subpath(P, b / L);
      ink(ctx, [s0[s0.length - 1], ...s1.slice(s0.length)], w, { color, taper: false, wob: 0.15, seed: Math.floor(d) });
    }
    d += period;
  }
}

// ---------- 说明书箭头 ----------
export type ArrowOpts = {
  /** 画出进度 0～1 */ u?: number;
  /** 弹跳相位 0～1（用拍子相位） */ bob?: number;
  /** 侧弯（长度的比例） */ bend?: number;
  w?: number; color?: string; fill?: string; head?: number; dashedShaft?: boolean; seed?: number;
};
/** 50 年代说明书箭头：弯曲的墨线杆自己画出来，实心粗箭头，跟拍子弹一下 */
export function arrow(ctx: Ctx, from: Pt, to: Pt, o: ArrowOpts = {}) {
  const { u = 1, bob = 0, bend = 0.25, w = 7, color = PAL.ink, fill = PAL.coral, head = 34, dashedShaft = false, seed = 11 } = o;
  const [x0, y0] = from, [x1, y1] = to, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L, mx = (x0 + x1) / 2 + nx * L * bend, my = (y0 + y1) / 2 + ny * L * bend;
  const pts: Pt[] = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; pts.push([a * x0 + b * mx + c * x1, a * y0 + b * my + c * y1]); }
  const k = 1 - Math.abs(Math.sin(bob * Math.PI)) * 0.18;
  const shaft = subpath(pts, u * k);
  const tip = shaft[shaft.length - 1], pre = subpath(pts, Math.max(0, u * k - 0.06)), p2 = pre[pre.length - 1];
  const ang = Math.atan2(tip[1] - p2[1], tip[0] - p2[0]);
  if (dashedShaft) dashed(ctx, subpath(shaft, 0.92), w, w * 2.4, w * 1.6, 0, color);
  else ink(ctx, subpath(shaft, 0.94), w, { color, seed, taper: true });
  if (u > 0.15) {
    const hs = head * ss(seg(u, 0.15, 0.5));
    const H = xform([[0, 0], [-hs * 1.1, -hs * 0.62], [-hs * 0.78, 0], [-hs * 1.1, hs * 0.62]], tip[0] + Math.cos(ang) * hs * 0.25, tip[1] + Math.sin(ang) * hs * 0.25, ang);
    shape(ctx, H, { fill, line: 3.5, seed: seed + 1, grain: 0.15, breaks: 0 });
  }
}

// ---------- 字 ----------
const CJK = '"Noto Sans CJK SC", "Liberation Sans", sans-serif';
/**
 * 字体角色（只用系统的 Noto Sans CJK SC）：
 * - script：手写式点题字（旧版是 50 年代花体），用 Black + 斜切 + 微转，见 scriptText
 * - slab：标题、段标题（旧版是粗衬线），Bold 700
 * - num：徽章和步骤圆里的数字，Black 900
 * - sans：正文、细节、标签、字幕（旧版是几何无衬线），Medium 500 / Bold 700
 */
export const FONT = {
  family: CJK,
  slab: (px: number) => `700 ${Math.round(px)}px ${CJK}`,
  num: (px: number) => `900 ${Math.round(px)}px ${CJK}`,
  script: (px: number) => `900 ${Math.round(px)}px ${CJK}`,
  sans: (px: number, weight = 500) => `${weight} ${Math.round(px)}px ${CJK}`,
} as const;

const setTrack = (ctx: Ctx, track: number) => {
  (ctx as unknown as { letterSpacing: string }).letterSpacing = `${track}px`;
};
export type TextOpts = {
  font?: string; fill?: string;
  /** 错版的色版颜色（印在墨版下面、错开几像素） */ plate?: string | null;
  off?: Pt; align?: CanvasTextAlign; base?: CanvasTextBaseline; track?: number; alpha?: number; seed?: number; rot?: number;
  /** 超宽时横向压缩到 maxW */ maxW?: number;
  /** 斜切（scriptText 用） */ skew?: number;
};
/** 双版字：色版错位印在墨版下面 */
export function text(ctx: Ctx, str: string, x: number, y: number, o: TextOpts = {}) {
  const { font = FONT.sans(64), fill = PAL.ink, plate = null, align = "left", base = "alphabetic", track = 0, alpha = 1, seed = 3, rot = 0, maxW = 0, skew = 0 } = o;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.font = font; ctx.textAlign = align; ctx.textBaseline = base;
  if (track) setTrack(ctx, track);
  ctx.translate(x, y); ctx.rotate(rot);
  if (skew) ctx.transform(1, 0, skew, 1, 0, 0);
  if (maxW) { const w = ctx.measureText(str).width; if (w > maxW) ctx.scale(maxW / w, 1); }
  if (plate) { const [ox, oy] = o.off || reg(seed, 0.8); ctx.fillStyle = plate; ctx.fillText(str, ox, oy); }
  ctx.fillStyle = fill; ctx.fillText(str, 0, 0);
  ctx.restore();
}
/** 点题字（旧版的花体 kicker）：Black、向右斜切 0.2、逆时针微转 0.06，色版错开 7px；u 0～1 从左往右写出 */
export function scriptText(ctx: Ctx, str: string, x: number, y: number, px: number, o: TextOpts & { u?: number } = {}) {
  const u = o.u ?? 1;
  if (u <= 0) return;
  const w = measure(ctx, str, FONT.script(px));
  ctx.save();
  if (u < 1) { ctx.beginPath(); const x0 = o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x; ctx.rect(x0 - px, -1e4, px + w * eo(u) + px * 0.2, 2e4); ctx.clip(); }
  text(ctx, str, x, y, { font: FONT.script(px), plate: PAL.white, off: [7, 7], rot: -0.06, skew: -0.2, ...o });
  ctx.restore();
}
export function measure(ctx: Ctx, str: string, font: string, track = 0) {
  ctx.save(); ctx.font = font; if (track) setTrack(ctx, track);
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w;
}
/** 中文按字、英文按词断行；超过 maxLines 时先缩字号（到 minPx）。fam 里用 {px} 占位，比如 FONT.sans 的结果换成 "500 {px}px …" */
export function fit(ctx: Ctx, str: string, fam: (px: number) => string, px: number, maxW: number, maxLines = 2, minPx = px * 0.6) {
  const tokens = String(str).match(/[A-Za-z0-9.,:%°\-+/'’]+\s*|\s+|./gu) || [];
  for (let p = px; p >= minPx; p -= 2) {
    const font = fam(p), lines: string[] = [];
    let cur = "";
    for (const tk of tokens) {
      const t = cur + tk;
      if (measure(ctx, t.trimEnd(), font) <= maxW || !cur.trim()) cur = t;
      else { lines.push(cur.trimEnd()); cur = tk.trimStart(); }
    }
    if (cur.trim()) lines.push(cur.trimEnd());
    if (lines.length <= maxLines && lines.every((l) => measure(ctx, l, font) <= maxW)) return { font, px: p, lines };
  }
  return { font: fam(minPx), px: minPx, lines: [String(str)] };
}

// ---------- 收尾：纸纹 + 暖色暗角 ----------
/** 全画面最后一层：overlay 纸纹（0.26）+ multiply 暖棕暗角（0.14）。ToonCanvas 默认自动加 */
export function paperFinish(ctx: Ctx, W: number, H: number, k = 1) {
  ctx.save();
  ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = 0.26 * k; ctx.fillStyle = pat(ctx, "pf"); ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "multiply"; ctx.globalAlpha = 0.14 * k;
  const g = ctx.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.45, W / 2, H * 0.5, Math.max(W, H) * 0.58);
  g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(110,80,50,1)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
