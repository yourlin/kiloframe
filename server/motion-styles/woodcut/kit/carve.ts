// 木刻版画组件库 · 刻法：任意路径、形状刻成浮雕
// 在两张画布上工作：刻版蒙版 m（先填黑 = 未刻的木版；画白 = 刻掉）和可选的色版 c（alpha = 色版浓度），最后交给印刷（print.ts）。
import { clamp, mulberry, Pt, Poly } from "./lib";
import { mkStroke, resample, drawStrokes, Stroke, Kind, Tip } from "./knife";
import { Region, hatch, reliefTone, light, dirAngle, dirContour, Field, Reveal, Vec3 } from "./hatch";

/** 墨 #111111、纸 #EFE8D8、木版本色 #D8C29C（只在出现木版本身的镜头里）、示范色版"铜" #C8502A */
export const INK = "#111111", PAPER = "#EFE8D8", WOOD = "#D8C29C", COPPER = "#C8502A";
/** 色版参考：热 = 烧铜橙；水 / 夜 = 冷普鲁士蓝；伤口 / 印章 = 深牛血红 */
export const PLATES = { copper: "#C8502A", prussian: "#1F4E79", oxblood: "#7A1E1E" } as const;

export function pathOf(g: CanvasRenderingContext2D, P: Poly, close = true): void {
  g.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i < P.length; i++) g.lineTo(P[i][0], P[i][1]);
  if (close) g.closePath();
}
export function fillPoly(g: CanvasRenderingContext2D, polys: Poly[], col = "#000", rule: CanvasFillRule = "evenodd"): void {
  g.fillStyle = col; g.beginPath();
  for (const P of polys) pathOf(g, P);
  g.fill(rule);
}

/** 闭合多边形沿顶点法线外扩 d（自动判断绕向） */
export function offsetPoly(P: Poly, d: number): Poly {
  let A = 0;
  for (let i = 0; i < P.length; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length]; A += x0 * y1 - x1 * y0; }
  const sgn = A > 0 ? -1 : 1, n = P.length;
  return P.map((p, i) => {
    const a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    return [p[0] + ty * d * sgn, p[1] - tx * d * sgn] as Pt;
  });
}

export type CutOpts = {
  /** 刀宽（px，1080p），或 (沿路径进度 0..1, 点) => 宽 */
  w?: number | ((u: number, pt: Pt) => number);
  kind?: Kind; closed?: boolean; seg?: [number, number]; gap?: [number, number]; seed?: number; jw?: number; step?: number; chip?: number;
  /** 沿路径从头到尾刻出：t0..t1 秒，speed px/秒 */
  reveal?: { t0: number; t1: number; speed?: number } | null;
};
/** 把一条路径（开或闭）切成手刻的刀线：轮廓、线条、绳子、裂缝、路线 */
export function cutAlong(P: Pt[], o: CutOpts = {}): Stroke[] {
  const rnd = mulberry(o.seed ?? 3), pts = resample(o.closed ? [...P, P[0]] : P, o.step ?? 3);
  const segR = o.seg || [40, 140], gapR = o.gap || [1, 5], w = o.w ?? 3, jw = o.jw ?? 0.25;
  const out: Stroke[] = [];
  let cur: Pt[] = [], cw: number[] = [], acc = 0, target = segR[0] + rnd() * (segR[1] - segR[0]), skip = 0, startLen = 0;
  const L: number[] = [];
  let s = 0;
  for (let i = 0; i < pts.length; i++) { if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); L.push(s); }
  const TL = s || 1;
  const flush = () => {
    if (cur.length >= 2) {
      const st = mkStroke(cur, cw, { kind: o.kind || "v", seed: rnd() * 1000, chip: o.chip ?? 0.14 });
      if (o.reveal) { const r = o.reveal; st.t0 = r.t0 + (startLen / TL) * (r.t1 - r.t0); st.dur = Math.max(0.03, acc / (r.speed ?? 900)); }
      out.push(st);
    }
    cur = []; cw = []; acc = 0; target = segR[0] + rnd() * (segR[1] - segR[0]);
  };
  const wf = typeof w === "function" ? w : () => w;
  const wv = 1 + (rnd() - 0.5) * jw * 2;
  for (let i = 0; i < pts.length; i++) {
    const step = i ? L[i] - L[i - 1] : 0;
    if (skip > 0) { skip -= step; continue; }
    if (!cur.length) startLen = L[i];
    cur.push(pts[i]); cw.push(wf(L[i] / TL, pts[i]) * wv); acc += step;
    if (acc > target) { flush(); skip = gapR[0] + rnd() * (gapR[1] - gapR[0]); }
  }
  flush();
  return out;
}

/** 刺点（雪、火星、木屑）。pts = [[x,y,r?],…]；angle 是刺的方向 */
export function flecks(pts: [number, number, number?][], o: { r?: number; angle?: number; seed?: number } = {}): Stroke[] {
  const rnd = mulberry(o.seed ?? 11), r0 = o.r ?? 3, ang = o.angle ?? 1.2;
  return pts.map(([x, y, r = r0]) => {
    const a = ang + (rnd() - 0.5) * 0.9, L = r * (1.4 + rnd() * 0.9);
    const s = mkStroke([[x - Math.cos(a) * L * 0.5, y - Math.sin(a) * L * 0.5], [x, y], [x + Math.cos(a) * L * 0.5, y + Math.sin(a) * L * 0.5]], r * 1.25, { kind: "stab", seed: rnd() * 1000, chip: 0.2 });
    s.x = x; s.y = y; s.r = r;
    return s;
  });
}

export type RaysOpts = {
  n?: number; r0?: number; r1?: [number, number]; w?: number; jit?: number; seed?: number; a0?: number; a1?: number; kind?: Kind; bend?: number;
  reveal?: { t0: number; t1: number; jit?: number } | null;
};
/** 一束刻出来的放射光：从 (cx,cy) 往外的圆口刀，根粗梢细 */
export function rays(cx: number, cy: number, o: RaysOpts = {}): Stroke[] {
  const rnd = mulberry(o.seed ?? 5), n = o.n ?? 40, a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, out: Stroke[] = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (a1 - a0) * (i + 0.5 + (rnd() - 0.5) * (o.jit ?? 0.6)) / n;
    const r0 = (o.r0 ?? 40) * (0.8 + rnd() * 0.5), r1 = o.r1 ? o.r1[0] + rnd() * (o.r1[1] - o.r1[0]) : 600;
    const wv = (o.w ?? 14) * (0.6 + rnd() * 0.8), bend = (rnd() - 0.5) * (o.bend ?? 0.05);
    const pts: Pt[] = [];
    const N = Math.max(4, Math.ceil((r1 - r0) / 8));
    for (let k = 0; k <= N; k++) { const u = k / N, r = r0 + (r1 - r0) * u, aa = a + bend * u * u; pts.push([cx + Math.cos(aa) * r, cy + Math.sin(aa) * r]); }
    const ws = pts.map((_, k) => wv * (1 - 0.75 * (k / N)));
    const s = mkStroke(pts, ws, { kind: o.kind || "u", seed: rnd() * 1000, chip: 0.18 });
    if (o.reveal) { s.t0 = o.reveal.t0 + rnd() * (o.reveal.jit ?? 0.15) * (o.reveal.t1 - o.reveal.t0); s.dur = (o.reveal.t1 - o.reveal.t0) * (0.55 + rnd() * 0.45); }
    out.push(s);
  }
  return out;
}

export type ShapeOpts = {
  /** 光源（light(x,y,z)），默认左上 light(.55,-.65,.55) */
  light?: Vec3; R?: number; amb?: number; k?: number; rim?: number;
  /** 排线间距（px） */
  sp?: number; wmax?: number; lo?: number; hi?: number; gamma?: number;
  /** 'contour'（绕轮廓，默认）、角度（弧度）或方向场 */
  dir?: "contour" | number | Field; a0?: number; depth?: number;
  /** 白边（刻刀晕圈）宽度 px；0 = 不要 */
  halo?: number; haloOff?: number; haloSeg?: [number, number];
  inset?: number; kind?: Kind; seg?: [number, number]; gap?: [number, number]; seed?: number; jit?: number; chip?: number; res?: number;
  /** 白色形体：先填白，再用黑刀刻出暗部（皮肤、雪地、天空） */
  white?: boolean;
  /** 自定义明暗：reg → (x,y) => 0..1 */
  tone?: (reg: Region) => Field;
  /** 刻出：t0..t1 秒，key(x,y)→0..1 决定先后，speed px/秒 */
  reveal?: Reveal | null;
  /** false = 不先填黑剪影（不遮挡后面的东西） */
  fill?: boolean;
};
export type Shape = {
  reg: Region; strokes: Stroke[]; halo: Stroke[]; polys: Poly[]; tone: Field;
  /** 在时间 t（秒）画到蒙版 g 上 */
  draw: (g: CanvasRenderingContext2D, t?: number, opts?: { fill?: boolean; tips?: Tip[] }) => void;
};
/** 刻出来的形体：黑剪影 + 一圈白边 + 按光源顺形体走的排线。建一次（useMemo），每帧 draw */
export function shape(polys: Poly[], o: ShapeOpts = {}): Shape {
  const reg = new Region(polys, { res: o.res ?? 2 });
  const L = o.light || light(0.55, -0.65, 0.55);
  const tone = o.tone ? o.tone(reg) : reliefTone(reg, L, { R: o.R ?? 50, amb: o.amb ?? 0.05, k: o.k ?? 1.05, rim: o.rim ?? 0 });
  let dir: Field;
  if (o.dir === undefined || o.dir === "contour") dir = dirContour(reg, o.a0 ?? 0, o.depth ?? 36);
  else if (typeof o.dir === "number") dir = dirAngle(o.dir);
  else dir = o.dir;
  const ins = o.inset ?? 0;
  const regIn = ins ? { bbox: reg.bbox, inside: (x: number, y: number) => reg.inside(x, y) && reg.dist(x, y) > ins, dist: (x: number, y: number) => reg.dist(x, y) } : reg;
  const white = !!o.white, htone: Field = white ? (x, y) => 1 - tone(x, y) : tone;
  const strokes = hatch(regIn, { dir, tone: htone, sp: o.sp ?? 8, wmax: o.wmax, lo: o.lo ?? 0.3, hi: o.hi ?? 0.95, gamma: o.gamma ?? 1, kind: o.kind || "v", seg: o.seg, gap: o.gap, seed: o.seed ?? 1, reveal: o.reveal, jit: o.jit ?? 0.12, chip: o.chip });
  const halo = o.halo
    ? polys.flatMap((P, i) => cutAlong(offsetPoly(P, o.halo! * 0.5 + (o.haloOff ?? 0)), {
      closed: true, w: o.halo, kind: "v", seg: o.haloSeg || [60, 200], gap: [0, 2], seed: (o.seed ?? 1) + i * 7,
      reveal: o.reveal ? { t0: o.reveal.t0, t1: o.reveal.t0 + (o.reveal.t1 - o.reveal.t0) * 0.5, speed: 1400 } : null,
    }))
    : [];
  // 白色形体要"刻出来"时，不能一上来就整块填白：先用宽圆口刀一道道铲白（clear），黑色的细节线留在铲出的白里
  const sp = o.sp ?? 8;
  const clear = white && o.reveal
    ? hatch(regIn, { dir, tone: () => 1, sp, wmax: sp * 0.9, lo: 0, hi: 1, kind: "u", seg: o.seg ?? [sp * 6, sp * 20], gap: [1, sp * 0.3], seed: (o.seed ?? 1) + 50, reveal: o.reveal, jit: o.jit ?? 0.12 })
    : null;
  return {
    reg, strokes, halo, polys, tone,
    draw(g, t = 1e9, opts = {}) {
      if (halo.length) drawStrokes(g, halo, { t, color: "#fff" });
      if (clear) {
        if (o.fill !== false && opts.fill !== false) fillPoly(g, polys, "#000");
        drawStrokes(g, clear, { t, color: "#fff", tips: opts.tips ?? null });
      } else if (o.fill !== false && opts.fill !== false) fillPoly(g, polys, white ? "#fff" : "#000");
      drawStrokes(g, strokes, { t, color: white ? "#000" : "#fff", tips: clear ? null : opts.tips ?? null });
    },
  };
}

/** 刻字：一行字刻成白色排线（木版上）或实心白字（印出后）。返回 Shape 式的对象 */
export function carvedText(text: string, x: number, y: number, size: number, o: { font?: string; weight?: number; align?: CanvasTextAlign; sp?: number; angle?: number; seed?: number; reveal?: Reveal | null } = {}) {
  const font = `${o.weight ?? 900} ${size}px ${o.font ?? '"Noto Sans CJK SC"'}`;
  const paint = (q: CanvasRenderingContext2D) => { q.font = font; q.textAlign = o.align ?? "center"; q.textBaseline = "middle"; q.fillText(text, x, y); };
  const wEst = size * Math.max(1, text.length) * 1.1;
  const x0 = (o.align === "left" ? x : o.align === "right" ? x - wEst : x - wEst / 2) - size;
  const reg = new Region(paint, { res: 1, bbox: [x0, y - size, x0 + wEst + 2 * size, y + size] });
  const sp = o.sp ?? Math.max(2.4, size / 30);
  const strokes = hatch(reg, { dir: dirAngle(o.angle ?? Math.PI / 2 - 0.25), tone: () => 1, sp, wmax: sp * 1.6, seed: o.seed ?? 3, seg: [10, 40], gap: [0, 1], reveal: o.reveal ?? null });
  return {
    reg, strokes,
    /** 木版上：刻刀一道道刻出字（随时间 t） */
    drawCut(g: CanvasRenderingContext2D, t = 1e9) { drawStrokes(g, strokes, { t }); },
    /** 印出后：实心白字（刻干净了） */
    drawSolid(g: CanvasRenderingContext2D, color = "#fff") { g.save(); g.fillStyle = color; paint(g); g.restore(); },
  };
}

/** 色版：在色版画布 c 上画多边形（或路径函数），浓度 a。只在刻白的地方印得出来 */
export function plate(c: CanvasRenderingContext2D, polys: Poly[] | ((c: CanvasRenderingContext2D) => void), a = 1): void {
  if (a <= 0) return;
  c.fillStyle = `rgba(0,0,0,${clamp(a)})`; c.beginPath();
  if (typeof polys === "function") polys(c); else for (const P of polys) pathOf(c, P);
  c.fill("evenodd");
}

export function ellipse(cx: number, cy: number, rx: number, ry: number, n = 64, a0 = 0): Poly {
  const out: Poly = [];
  for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  return out;
}
export function rect(x: number, y: number, w: number, h: number): Poly { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; }

/** 声音 / 消息的扩散：刻出的同心半环一圈圈往外走（时间 t 秒，从 0 开始） */
export function rings(cx: number, cy: number, t: number, { n = 4, speed = 420, gap = 0.45, w = 5, max = 2400, flat = 0.55 } = {}): Stroke[] {
  const st: Stroke[] = [];
  for (let i = 0; i < n; i++) {
    const tt = t - i * gap;
    if (tt <= 0) continue;
    const r = tt * speed;
    if (r > max) continue;
    const a = clamp(1 - r / max), pts: Pt[] = [];
    for (let k = 0; k <= 80; k++) { const th = Math.PI + k / 80 * Math.PI; pts.push([cx + Math.cos(th) * r, cy + Math.sin(th) * r * flat]); }
    st.push(...cutAlong(pts, { w: w * (0.4 + 0.6 * a), kind: "v", seg: [60, 180], gap: [6, 30], seed: i * 7 + 1 }));
  }
  return st;
}

/** 飘雪：world 里固定的种子，按 12 fps 跳格往下落（像一张张重印）。返回刺点坐标，交给 flecks() */
export function snowField(n: number, w: number, h: number, seed = 71) {
  const rs = mulberry(seed), flakes: { x: number; y: number; z: number; ph: number }[] = [];
  for (let i = 0; i < n; i++) flakes.push({ x: rs() * (w + 400) - 200, y: rs() * (h + 400) - 200, z: rs() < 0.6 ? 0 : rs() < 0.7 ? 1 : 2, ph: rs() * 6.28 });
  return (t: number, { freeze = 1e9, wind = 1, fall = 1 } = {}): [number, number, number][] => {
    const q = Math.floor(Math.min(t, freeze) * 12) / 12;
    return flakes.map((f) => {
      const sp = [26, 44, 70][f.z] * fall, dx = [10, 18, 30][f.z] * wind;
      let y = f.y + q * sp, x = f.x + q * dx + Math.sin(q * 1.3 + f.ph) * 6;
      y = ((y + 200) % (h + 400) + (h + 400)) % (h + 400) - 200;
      x = ((x + 200) % (w + 400) + (w + 400)) % (w + 400) - 200;
      return [x, y, [2.4, 3.6, 5.2][f.z]] as [number, number, number];
    });
  };
}
