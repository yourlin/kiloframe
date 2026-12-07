// 木刻版画组件库 · 区域 + 顺着形体走的排线（白线刻法）
// Region 是栅格化的形状（蒙版 + 到边缘的精确距离场）。由它得到：
//  - "鼓起"的法线（把形状当成一块软浮雕）→ 按光源方向算明暗
//  - 轮廓方向（排线绕着形体走，多雷式）
// hatch() 沿方向场等距追踪流线（Jobard–Lefer），再切成刀线：亮 = 宽白刀，暗 = 不下刀（实墨）。
import { clamp, mulberry, canvas, Poly } from "./lib";
import { mkStroke, Stroke, Kind } from "./knife";

// ---------- 精确欧氏距离变换（Felzenszwalb） ----------
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
function edt(grid: Float64Array, W: number, H: number) {
  const n = Math.max(W, H), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = grid[y * W + x]; edt1(f, H, d, v, z); for (let y = 0; y < H; y++) grid[y * W + x] = d[y]; }
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) f[x] = grid[y * W + x]; edt1(f, W, d, v, z); for (let x = 0; x < W; x++) grid[y * W + x] = d[x]; }
}

export function blur(A: Float32Array, W: number, H: number, r: number): Float32Array {
  if (r < 1) return A;
  const B = new Float32Array(W * H), C = new Float32Array(W * H), k = 2 * r + 1;
  for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x <= r; x++) s += A[y * W + clamp(x, 0, W - 1)]; for (let x = 0; x < W; x++) { B[y * W + x] = s / k; s += A[y * W + Math.min(W - 1, x + r + 1)] - A[y * W + Math.max(0, x - r)]; } }
  for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += B[clamp(y, 0, H - 1) * W + x]; for (let y = 0; y < H; y++) { C[y * W + x] = s / k; s += B[Math.min(H - 1, y + r + 1) * W + x] - B[Math.max(0, y - r) * W + x]; } }
  return C;
}

export type RegionLike = {
  bbox: [number, number, number, number];
  inside: (x: number, y: number) => boolean;
  dist: (x: number, y: number) => number;
};

/** 一块区域：polys（偶奇填充，可以有洞）或者一个往 q 上填路径的函数（比如 fillText 刻字） */
export class Region implements RegionLike {
  x0: number; y0: number; res: number; W: number; H: number;
  bbox: [number, number, number, number];
  m: Uint8Array; D: Float32Array;
  constructor(polys: Poly[] | ((q: CanvasRenderingContext2D) => void), { res = 2, pad = 6, bbox = null as null | [number, number, number, number] } = {}) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    if (bbox) [x0, y0, x1, y1] = bbox;
    else if (typeof polys !== "function") for (const P of polys) for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    x0 -= pad * res; y0 -= pad * res; x1 += pad * res; y1 += pad * res;
    const W = Math.max(2, Math.ceil((x1 - x0) / res)), H = Math.max(2, Math.ceil((y1 - y0) / res));
    this.x0 = x0; this.y0 = y0; this.res = res; this.W = W; this.H = H; this.bbox = [x0, y0, x1, y1];
    const [, q] = canvas(W, H);
    q.setTransform(1 / res, 0, 0, 1 / res, -x0 / res, -y0 / res);
    q.fillStyle = "#fff"; q.beginPath();
    if (typeof polys === "function") polys(q);
    else for (const P of polys) { q.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) q.lineTo(P[i][0], P[i][1]); q.closePath(); }
    q.fill("evenodd");
    const id = q.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) m[i] = id[i * 4 + 3] > 127 ? 1 : 0;
    this.m = m;
    const g = new Float64Array(W * H);
    for (let i = 0; i < W * H; i++) g[i] = m[i] ? 1e20 : 0;
    edt(g, W, H);
    const D = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) D[i] = Math.sqrt(g[i]) * res;
    this.D = blur(D, W, H, 2);
  }
  inside(x: number, y: number): boolean {
    const i = Math.floor((x - this.x0) / this.res), j = Math.floor((y - this.y0) / this.res);
    return i >= 0 && j >= 0 && i < this.W && j < this.H && this.m[j * this.W + i] === 1;
  }
  dist(x: number, y: number): number {
    let u = (x - this.x0) / this.res - 0.5, v = (y - this.y0) / this.res - 0.5;
    u = clamp(u, 0, this.W - 1.001); v = clamp(v, 0, this.H - 1.001);
    const i = Math.floor(u), j = Math.floor(v), f = u - i, e = v - j, W = this.W, D = this.D;
    return (D[j * W + i] * (1 - f) + D[j * W + i + 1] * f) * (1 - e) + (D[(j + 1) * W + i] * (1 - f) + D[(j + 1) * W + i + 1] * f) * e;
  }
  grad(x: number, y: number): [number, number, number] {
    const h = this.res * 1.5;
    const gx = this.dist(x + h, y) - this.dist(x - h, y), gy = this.dist(x, y + h) - this.dist(x, y - h), l = Math.hypot(gx, gy);
    return l < 1e-5 ? [0, 0, 0] : [gx / l, gy / l, l / (2 * h)];
  }
  /** "鼓起"的浮雕法线：高度 h(d) = R·sqrt(1-(1-d/R)^2) → 边缘圆、顶面平 */
  normal(x: number, y: number, R = 60): [number, number, number] {
    const d = this.dist(x, y), [gx, gy, gl] = this.grad(x, y);
    const u = clamp(d / R), s = Math.max(0.08, Math.sqrt(1 - (1 - u) * (1 - u))), dh = clamp((1 - u) / s, 0, 6) * clamp(gl);
    const nx = -gx * dh, ny = -gy * dh, nz = 1, l = Math.hypot(nx, ny, nz);
    return [nx / l, ny / l, nz / l];
  }
}

// ---------- 明暗 ----------
export type Vec3 = [number, number, number];
export type Field = (x: number, y: number) => number;
/** 光源方向（会归一化）。z 小 = 掠射光，平面保持黑 */
export const light = (lx: number, ly: number, lz: number): Vec3 => { const l = Math.hypot(lx, ly, lz); return [lx / l, ly / l, lz / l]; };
/** 区域鼓起浮雕上的朗伯明暗 */
export function reliefTone(reg: Region, L: Vec3, { R = 60, amb = 0.1, k = 1, rim = 0 } = {}): Field {
  return (x, y) => { const n = reg.normal(x, y, R); const d = n[0] * L[0] + n[1] * L[1] + n[2] * L[2]; return clamp(amb + k * Math.max(0, d) + rim * (1 - n[2])); };
}

// ---------- 方向场（返回弧度） ----------
export const dirAngle = (a: number): Field => () => a;
/** 从一点放射（光、火、倾倒） */
export const dirRadial = (cx: number, cy: number): Field => (x, y) => Math.atan2(y - cy, x - cx);
/** 绕一点成环（圆形物体），sy 压扁 */
export const dirRing = (cx: number, cy: number, sy = 1): Field => (x, y) => Math.atan2((y - cy) / sy, x - cx) + Math.PI / 2;
/** 平行于区域轮廓；深入内部后过渡到角度 a0 */
export const dirContour = (reg: Region, a0 = 0, depth = 40): Field => (x, y) => {
  const [gx, gy, gl] = reg.grad(x, y), w = clamp(1 - reg.dist(x, y) / depth) * clamp(gl * 3);
  const cx = -gy, cy = gx, ax = Math.cos(a0), ay = Math.sin(a0);
  const sgn = cx * ax + cy * ay < 0 ? -1 : 1;
  return Math.atan2(w * cy * sgn + (1 - w) * ay, w * cx * sgn + (1 - w) * ax);
};

// ---------- 流线排线 ----------
export type Reveal = { t0: number; t1: number; key?: Field; speed?: number; jit?: number; keepDir?: boolean };
export type HatchOpts = {
  dir?: Field; tone?: Field; sp?: number; wmax?: number; wmin?: number; lo?: number; hi?: number; gamma?: number; step?: number;
  seg?: [number, number]; gap?: [number, number]; kind?: Kind; minLen?: number; maxLen?: number; dtest?: number; seed?: number;
  reveal?: Reveal | null; jit?: number; chip?: number; seedAt?: [number, number][];
};

/** 区域里的流线排线 → 刀线。线宽随 tone：tone<lo 不下刀，tone≥hi 刀宽 wmax */
export function hatch(reg: RegionLike, o: HatchOpts = {}): Stroke[] {
  const sp = o.sp ?? 9, h = o.step ?? Math.max(1.5, sp * 0.28), dtest = sp * (o.dtest ?? 0.6);
  const dir = o.dir || dirAngle(0), tone = o.tone || (() => 0.5);
  const wmax = o.wmax ?? sp * 0.95, lo = o.lo ?? 0.18, hi = o.hi ?? 0.95, gam = o.gamma ?? 1, wmin = o.wmin ?? Math.max(0.8, sp * 0.08);
  const rnd = mulberry(o.seed ?? 7), minLen = o.minLen ?? sp * 1.2, maxLen = o.maxLen ?? 4000;
  const segR = o.seg || [sp * 4, sp * 16], gapR = o.gap || [1.5, sp * 0.5];
  const [bx0, by0, bx1, by1] = reg.bbox, cs = dtest, GW = Math.ceil((bx1 - bx0) / cs) + 1, GH = Math.ceil((by1 - by0) / cs) + 1;
  const grid: (number[] | undefined)[] = new Array(GW * GH);
  const lines: [number, number][][] = [];
  const near = (x: number, y: number, dd: number, id: number) => {
    const gi = Math.floor((x - bx0) / cs), gj = Math.floor((y - by0) / cs), r = Math.ceil(dd / cs), d2 = dd * dd;
    for (let j = gj - r; j <= gj + r; j++) {
      if (j < 0 || j >= GH) continue;
      for (let i = gi - r; i <= gi + r; i++) {
        if (i < 0 || i >= GW) continue;
        const c = grid[j * GW + i];
        if (!c) continue;
        for (let k = 0; k < c.length; k += 3) { if (c[k + 2] === id) continue; const dx = c[k] - x, dy = c[k + 1] - y; if (dx * dx + dy * dy < d2) return true; }
      }
    }
    return false;
  };
  const addPt = (x: number, y: number, id: number) => {
    const gi = Math.floor((x - bx0) / cs), gj = Math.floor((y - by0) / cs);
    if (gi < 0 || gj < 0 || gi >= GW || gj >= GH) return;
    const k = gj * GW + gi;
    (grid[k] || (grid[k] = [])).push(x, y, id);
  };
  const jit = o.jit ?? 0;
  const dirAt = (x: number, y: number) => dir(x, y) + (jit ? jit * (Math.sin(x * 0.031 + y * 0.017) + Math.sin(x * 0.013 - y * 0.027)) * 0.5 : 0);
  const trace = (sx: number, sy: number, id: number): [number, number][] => {
    const half = (sgn: number) => {
      const out: [number, number][] = [];
      let x = sx, y = sy;
      const a = dirAt(x, y);
      let px = Math.cos(a) * sgn, py = Math.sin(a) * sgn, len = 0;
      for (let it = 0; it < 20000; it++) {
        const a1 = dirAt(x, y);
        let vx = Math.cos(a1), vy = Math.sin(a1);
        if (vx * px + vy * py < 0) { vx = -vx; vy = -vy; }
        const mx = x + vx * h * 0.5, my = y + vy * h * 0.5, a2 = dirAt(mx, my);
        let wx = Math.cos(a2), wy = Math.sin(a2);
        if (wx * vx + wy * vy < 0) { wx = -wx; wy = -wy; }
        const nx = x + wx * h, ny = y + wy * h;
        if (!reg.inside(nx, ny) || near(nx, ny, dtest, id)) break;
        if (len > 30 && Math.hypot(nx - sx, ny - sy) < h * 1.5) break;
        x = nx; y = ny; px = wx; py = wy; len += h; out.push([x, y]);
        if (len > maxLen * 0.5) break;
      }
      return out;
    };
    const f = half(1), b = half(-1);
    return [...b.reverse(), [sx, sy], ...f];
  };
  const queue: [number, number][] = [];
  const tryLine = (sx: number, sy: number) => {
    if (!reg.inside(sx, sy) || near(sx, sy, sp * 0.92, -1)) return;
    const id = lines.length, L = trace(sx, sy, id);
    if (L.length * h < minLen) return;
    lines.push(L);
    for (const [x, y] of L) addPt(x, y, id);
    for (let k = 0; k < L.length; k += 3) {
      const i0 = Math.max(0, k - 1), i1 = Math.min(L.length - 1, k + 1);
      let tx = L[i1][0] - L[i0][0], ty = L[i1][1] - L[i0][1];
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      queue.push([L[k][0] - ty * sp, L[k][1] + tx * sp], [L[k][0] + ty * sp, L[k][1] - tx * sp]);
    }
  };
  const seeds: [number, number][] = [];
  for (let y = by0 + sp * 0.5; y < by1; y += sp * 2.2) for (let x = bx0 + sp * 0.5; x < bx1; x += sp * 2.2) seeds.push([x + (rnd() - 0.5) * sp, y + (rnd() - 0.5) * sp]);
  for (let i = seeds.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [seeds[i], seeds[j]] = [seeds[j], seeds[i]]; }
  if (o.seedAt) seeds.unshift(...o.seedAt);
  let qi = 0;
  for (const s of seeds) { tryLine(s[0], s[1]); while (qi < queue.length) { const q = queue[qi++]; tryLine(q[0], q[1]); } }

  // 流线 → 刀线：宽度来自 tone，切成一刀一刀
  const out: Stroke[] = [], rv = o.reveal, kind = o.kind || "v";
  for (const L of lines) {
    let cur: [number, number][] = [], cw: number[] = [], acc = 0, target = segR[0] + rnd() * (segR[1] - segR[0]), skip = 0;
    const flush = () => {
      if (cur.length >= 3) {
        const s = mkStroke(cur, cw, { kind, seed: rnd() * 1000, chip: o.chip ?? 0.16 });
        if (rv) {
          const key = rv.key || (() => 0.5);
          const a = cur[0], b = cur[cur.length - 1], ka = key(a[0], a[1]), kb = key(b[0], b[1]);
          if (kb < ka && !rv.keepDir) { s.p = Float32Array.from(cur.slice().reverse().flat()); s.w = Float32Array.from(cw.slice().reverse()); }
          const k0 = Math.min(ka, kb);
          s.t0 = rv.t0 + clamp(k0 + (rnd() - 0.5) * (rv.jit ?? 0.08)) * (rv.t1 - rv.t0);
          s.dur = Math.max(0.04, acc / (rv.speed ?? 900));
        }
        out.push(s);
      }
      cur = []; cw = []; acc = 0; target = segR[0] + rnd() * (segR[1] - segR[0]);
    };
    for (let i = 0; i < L.length; i++) {
      const [x, y] = L[i];
      if (skip > 0) { skip -= h; continue; }
      const t = tone(x, y), u = clamp((t - lo) / (hi - lo)), w = wmax * Math.pow(u, gam);
      if (w < wmin) { flush(); continue; }
      cur.push([x, y]); cw.push(w);
      if (cur.length > 1) acc += h;
      if (acc > target) { flush(); skip = gapR[0] + rnd() * (gapR[1] - gapR[0]); }
    }
    flush();
  }
  return out;
}

/** 区域里的平行直线（天空、木板的快速写法），宽度随 tone */
export function lines(reg: RegionLike, o: HatchOpts & { angle?: number } = {}): Stroke[] { return hatch(reg, { ...o, dir: dirAngle(o.angle ?? 0) }); }
