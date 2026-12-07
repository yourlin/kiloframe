// 水墨笔触引擎（Canvas2D）。一笔 = 中心线 + 压力轮廓 + 若干"笔毫"。
// 湿笔的墨体画进 wet 层（合成器里会晕开、积边），干笔的笔毫画进 dry 层（按墨量断开 → 飞白）。
// 坐标是画布像素（或调用者 setTransform 的世界坐标）。
import { clamp, lerp, mulberry, vnoise, Pt } from "./noise";

/** 墨分五色：焦浓重淡清（墨的不透明度） */
export const TONE = { jiao: 0.96, nong: 0.82, zhong: 0.6, dan: 0.34, qing: 0.16 } as const;
/** 朱砂（印章和唯一的小点缀） */
export const VERM: [number, number, number] = [176, 46, 34];

/** 一套墨层：wet 湿墨、dry 干墨、col 颜色层（朱砂） */
export type InkCtx = { wet: CanvasRenderingContext2D; dry: CanvasRenderingContext2D; col: CanvasRenderingContext2D };

function densify(P: Pt[], per = 8): Pt[] {
  if (P.length < 3) {
    const out: Pt[] = []; const a = P[0], b = P[P.length - 1];
    for (let i = 0; i <= per; i++) { const t = i / per; out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2] ?? 1, b[2] ?? 1, t)]); }
    return out;
  }
  const out: Pt[] = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]), lerp(p1[2] ?? 1, p2[2] ?? 1, t)]);
    }
  }
  const l = P[P.length - 1]; out.push([l[0], l[1], l[2] ?? 1]);
  return out;
}
function resample(D: Pt[], ds: number) {
  const acc = [0];
  for (let i = 1; i < D.length; i++) acc.push(acc[i - 1] + Math.hypot(D[i][0] - D[i - 1][0], D[i][1] - D[i - 1][1]));
  const L = acc[acc.length - 1] || 1e-6, n = Math.max(2, Math.min(600, Math.ceil(L / ds) + 1)), out: Pt[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = (L * i) / (n - 1);
    while (j < D.length - 2 && acc[j + 1] < s) j++;
    const u = clamp((s - acc[j]) / (acc[j + 1] - acc[j] || 1e-6));
    out.push([lerp(D[j][0], D[j + 1][0], u), lerp(D[j][1], D[j + 1][1], u), lerp(D[j][2], D[j + 1][2], u)]);
  }
  return { pts: out, len: L };
}

/** 压力轮廓：s 是笔程 0..1，返回相对宽度 */
export const PROF: Record<string, (s: number) => number> = {
  brush: (s) => Math.min(1, 0.45 + (s / 0.1) * 0.55) * Math.pow(1 - s * 0.9, 0.45), // 顿笔起、渐收
  even: (s) => Math.min(1, 0.55 + (s / 0.05) * 0.45) * Math.min(1, 0.5 + ((1 - s) / 0.06) * 0.5),
  tip: (s) => Math.pow(Math.sin(Math.PI * clamp(s * 0.96 + 0.02)), 0.6), // 两头尖
  lens: (s) => Math.pow(Math.sin(Math.PI * clamp(s)), 0.75),
  nail: (s) => Math.pow(1 - s, 0.7) * Math.min(1, 0.7 + s * 6), // 起笔重、出锋
  na: (s) => (0.25 + 0.75 * Math.pow(clamp(s / 0.82), 1.4)) * (s > 0.82 ? Math.pow(1 - (s - 0.82) / 0.18, 0.6) : 1), // 捺
  press: (s) => Math.min(1, 0.3 + (s / 0.15) * 0.7) * Math.min(1, ((1 - s) / 0.12) * 0.8 + 0.2),
  fan: (s) => (0.4 + 0.6 * Math.pow(s, 0.8)) * Math.min(1, ((1 - s) / 0.06) * 0.6 + 0.4) * Math.min(1, (s / 0.05) * 0.5 + 0.5),
  robe: (s) => (0.75 + 0.25 * s) * Math.min(1, (s / 0.05) * 0.5 + 0.5) * Math.min(1, ((1 - s) / 0.08) * 0.7 + 0.3),
  rise: (s) => Math.min(1, 0.12 + (s / 0.14) * 0.88) * Math.min(1, ((1 - s) / 0.08) * 0.7 + 0.3),
  cone: (s) => Math.pow(1 - s, 0.55) * Math.min(1, (s / 0.04) * 0.6 + 0.4),
  dot: (s) => Math.pow(Math.sin(Math.PI * clamp(s * 0.9 + 0.05)), 0.45),
};

export type StrokeOpts = {
  /** 笔宽 px */ w?: number;
  /** 墨色（不透明度），用 TONE */ tone?: number;
  /** 干湿 0 湿实 … .3 有纹理 … .6+ 飞白 */ dry?: number;
  /** 墨体进湿层的比例 0..1（湿层会晕开） */ wet?: number;
  /** 压力轮廓名或函数 */ prof?: keyof typeof PROF | ((s: number) => number);
  /** 宽度噪声 */ rough?: number;
  /** 笔毫数（默认按笔宽 4–56） */ nb?: number;
  seed?: number;
  /** 重采样间距 */ ds?: number;
  per?: number;
  /** 沿笔方向墨量递减 */ fade?: number;
  /** 含墨笔：浓的一侧朝这个方向（自动定 side） */ darkDir?: [number, number];
  /** 含墨一侧的强度 0..1（带符号） */ side?: number;
  /** 笔毫画进湿层（含墨笔用） */ brWet?: boolean;
  /** 墨体倍数 */ body?: number;
  /** 笔毫倍数 */ bristle?: number;
  /** 颜色笔（如朱砂剑穗），画进 col 层 */ color?: [number, number, number] | null;
  /** 实笔（书法）：墨体全进干层 + 湿晕 */ solid?: boolean;
  /** 断墨的参考长度（一拍二的角色固定它，飞白不爬动） */ gapLen?: number | null;
  /** 笔宽的"沸腾"相位（0..4 循环） */ boil?: number;
};
export type Stroke = ReturnType<typeof mk>;

let SEED = 1;
export function reseed(s: number) { SEED = s | 0 || 1; }

/** 建一笔。pts: [[x,y,(笔压)]] */
export function mk(pts: Pt[], o: StrokeOpts = {}) {
  const w = o.w ?? 4, seed = o.seed ?? (SEED = (SEED * 16807) % 2147483647);
  const ds = o.ds ?? Math.max(0.25, w * 0.18);
  const { pts: P, len } = resample(densify(pts, o.per ?? 10), ds);
  const n = P.length, prof = typeof o.prof === "function" ? o.prof : PROF[o.prof || "brush"];
  const rough = o.rough ?? 0.12, wid: number[] = [], nx: number[] = [], ny: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1);
    wid.push(Math.max(w * 0.04, w * prof(s) * P[i][2] * (1 + rough * (vnoise(seed * 0.013 + (o.boil || 0) * 0.35 + (s * (o.gapLen ?? len)) / (w * 1.3 + 1)) * 2 - 1))));
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    nx.push(-dy / L); ny.push(dx / L);
  }
  const dry = o.dry ?? 0.25;
  let side = o.side || 0;
  if (o.darkDir) {
    let ax = 0, ay = 0; for (let i = 0; i < n; i++) { ax += nx[i]; ay += ny[i]; }
    side = Math.abs(o.side || 1) * Math.sign(ax * o.darkDir[0] + ay * o.darkDir[1] || 1);
  }
  const nb = o.nb ?? Math.round(clamp(w * 1.1, 4, 56));
  const R = mulberry(seed);
  const br: { off: number; bw: number; a: number; ph: number; load: number; gs: number; end: number }[] = [];
  for (let j = 0; j < nb; j++) {
    const off = (j + 0.5) / nb - 0.5 + ((R() - 0.5) * 0.6) / nb;
    const edge = Math.abs(off) * 2;
    br.push({ off, bw: (w / nb) * (1.0 + R() * 1.1), a: 0.55 + R() * 0.45, ph: R() * 1000, load: 1 - dry * (0.15 + 0.85 * edge) * (0.5 + R() * 0.7), gs: 0.5 + R() * 1.6, end: 1 - R() * dry * 0.35 });
  }
  return { P, n, len, wid, nx, ny, w, tone: o.tone ?? TONE.nong, dry, wet: o.wet ?? 0, br, seed, fade: o.fade ?? dry * 0.55, bodyK: o.body ?? 1, brK: o.bristle ?? 1, color: o.color || null, side, brWet: !!o.brWet, solid: !!o.solid, gapLen: o.gapLen ?? null };
}

/** 画一笔。p = 画到哪（0..1，书写进度）；am = 整体透明度 */
export function draw(L: InkCtx, s: Stroke, p = 1, am = 1) {
  if (p <= 0 || am <= 0) return;
  p = clamp(p);
  const { P, n, wid, nx, ny } = s, m = (n - 1) * p, k = Math.floor(m), f = m - k;
  const cnt = f > 0.001 && k < n - 1 ? k + 2 : k + 1;
  const X = (i: number) => (i <= k ? P[i][0] : lerp(P[k][0], P[k + 1][0], f)), Y = (i: number) => (i <= k ? P[i][1] : lerp(P[k][1], P[k + 1][1], f));
  const CC = s.color ? s.color.join(",") : "0,0,0";
  const WW = (i: number) => wid[Math.min(i, n - 1)] * (p < 1 && i >= cnt - 2 ? 0.75 : 1);
  const bodyA = s.tone * Math.pow(1 - s.dry, 1.6) * s.bodyK * am;
  if (bodyA > 0.004) {
    const path = new Path2D();
    for (let i = 0; i < cnt; i++) { const j = Math.min(i, n - 1), hw = WW(i) / 2; const x = X(i) + nx[j] * hw, y = Y(i) + ny[j] * hw; if (i) path.lineTo(x, y); else path.moveTo(x, y); }
    for (let i = cnt - 1; i >= 0; i--) { const j = Math.min(i, n - 1), hw = WW(i) / 2; path.lineTo(X(i) - nx[j] * hw, Y(i) - ny[j] * hw); }
    path.closePath();
    const g = (c: CanvasRenderingContext2D, a: number) => {
      if (a <= 0.003) return;
      const gr = c.createLinearGradient(P[0][0], P[0][1], P[n - 1][0], P[n - 1][1]);
      gr.addColorStop(0, `rgba(${CC},${clamp(a)})`); gr.addColorStop(1, `rgba(${CC},${clamp(a * (1 - s.fade))})`);
      c.fillStyle = gr; c.fill(path);
    };
    if (s.color) { if (L.col) g(L.col, bodyA); }
    else if (s.solid) { if (L.dry) g(L.dry, bodyA * 0.92); if (L.wet && s.wet > 0) g(L.wet, bodyA * s.wet); }
    else {
      if (s.wet > 0 && L.wet) g(L.wet, bodyA * s.wet);
      if (s.wet < 1 && L.dry) g(L.dry, bodyA * (1 - s.wet) * 0.8);
    }
  }
  const c = s.color ? L.col : s.brWet ? L.wet : L.dry; if (!c || s.brK <= 0) return;
  const brA = s.tone * am * s.brK * (s.brWet ? 1 : s.wet > 0.6 ? 0.12 : 1);
  c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = `rgb(${CC})`;
  const dsl = (s.gapLen ?? s.len) / (n - 1);
  for (const b of s.br) {
    const e = Math.min(m, (n - 1) * b.end), kk = Math.floor(e); if (kk < 1) continue;
    const lat = s.side ? lerp(1 - Math.abs(s.side), 1, clamp(b.off * Math.sign(s.side) * 1.6 + 0.5)) : 1;
    c.globalAlpha = clamp(brA * b.a * lat);
    c.lineWidth = b.bw;
    c.beginPath(); let on = false;
    const gsc = Math.max(6, s.w * 1.4) * b.gs;
    for (let i = 0; i <= kk; i++) {
      const u = i / (n - 1), sl = i * dsl;
      const ink = b.load - s.dry * (0.08 + 1.15 * Math.pow(u, 1.25));
      const v = ink + (vnoise(b.ph + sl / gsc) - 0.5) * 0.9 * s.dry + (vnoise(b.ph * 1.7 + sl / (gsc * 0.18)) - 0.5) * 0.25 * s.dry;
      if (v > 0.42 * s.dry + 0.02) {
        const hw = wid[i] * (b.off + (vnoise(b.ph * 3 + sl / (gsc * 2)) - 0.5) * 0.07), x = P[i][0] + nx[i] * hw, y = P[i][1] + ny[i] * hw;
        if (on) c.lineTo(x, y); else c.moveTo(x, y); on = true;
      } else on = false;
    }
    c.stroke();
  }
  c.globalAlpha = 1;
}

/** 按书写顺序画一组笔，p ∈ [0,1]，按笔长分配时间，相邻笔 overlap 重叠 */
export function drawSeq(L: InkCtx, S: Stroke[], p = 1, am = 1, overlap = 0.15) {
  const N = S.length; if (!N) return;
  if (p >= 1) { for (const s of S) draw(L, s, 1, am); return; }
  const tot = S.reduce((a, s) => a + s.len + 20, 0); let acc = 0;
  for (const s of S) {
    const t0 = acc / tot, t1 = (acc + s.len + 20) / tot; acc += s.len + 20;
    draw(L, s, (p - t0) / ((t1 - t0) * (1 + overlap)), am);
  }
}

/** 墨点（点苔、溅墨、水沫）：一个小的不规则椭圆团 */
export function blot(c: CanvasRenderingContext2D, x: number, y: number, r: number, a: number, rot = 0, sq = 1, seed = 0) {
  if (a <= 0.003 || r <= 0.05) return;
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(1, sq);
  c.globalAlpha = clamp(a); c.fillStyle = "#000";
  c.beginPath();
  const N = 18, ph = seed * 7.13 + x * 0.01;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2, rr = r * (0.78 + 0.44 * vnoise(ph + i * 0.9) + 0.12 * Math.sin(t * 3 + ph));
    if (i) c.lineTo(Math.cos(t) * rr, Math.sin(t) * rr); else c.moveTo(Math.cos(t) * rr, Math.sin(t) * rr);
  }
  c.fill();
  c.restore(); c.globalAlpha = 1;
}

/** 墨块：抖动边缘的多边形湿墨（远山、袍的底色、浪身）。g = [x0,y0,x1,y1,a0,a1] 线性渐变 */
export function mass(c: CanvasRenderingContext2D, poly: Pt[], a: number, jit = 0, seed = 0, g: number[] | null = null) {
  if (a <= 0.003) return;
  const pts: Pt[] = [];
  const N = poly.length;
  for (let i = 0; i < N; i++) {
    const p = poly[i], q = poly[(i + 1) % N], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const k = jit ? Math.max(1, Math.min(24, Math.round(L / Math.max(2, jit * 2.5)))) : 1;
    const nx = -(q[1] - p[1]) / (L || 1), ny = (q[0] - p[0]) / (L || 1);
    for (let j = 0; j < k; j++) {
      const u = j / k, d = jit ? (vnoise(seed * 3.1 + i * 5.3 + u * k * 0.8) - 0.5) * jit * 2 : 0;
      pts.push([lerp(p[0], q[0], u) + nx * d, lerp(p[1], q[1], u) + ny * d]);
    }
  }
  c.globalAlpha = 1;
  if (g) { const gr = c.createLinearGradient(g[0], g[1], g[2], g[3]); gr.addColorStop(0, `rgba(0,0,0,${clamp(a * g[4])})`); gr.addColorStop(1, `rgba(0,0,0,${clamp(a * g[5])})`); c.fillStyle = gr; }
  else c.fillStyle = `rgba(0,0,0,${clamp(a)})`;
  c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.fill();
}

/** 二次贝塞尔点列（带笔压 p0→p1） */
export function qpts(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, n = 8, p0 = 1, p1 = 1): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1, lerp(p0, p1, t)]); }
  return out;
}
