// 线框模型构建器：几何基本体 → {v, e, q}（顶点 / 边 / 四边面）。坐标米，y 向上。
// 用法：const M = new WireBuilder("名字"); M.part("battery", {anchor}); M.piece("battery-cover", {explode}); M.tube(...); … M.toJSON()
import type { WireModelJSON, WirePart, WirePiece, Vec3 } from "./holo";
import { TAU } from "./ease";

type V = number[];
const sub = (a: V, b: V) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V, b: V) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, s: number) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: V, b: V) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V) => mul(a, 1 / (len(a) || 1));
const lerp3 = (a: V, b: V, t: number) => add(a, mul(sub(b, a), t));
/** 方向 d 的正交基 [d, u, w] */
export function basis(d: V): [V, V, V] {
  d = norm(d);
  const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(d, ref)), w = cross(d, u);
  return [d, u, w];
}

type PieceOpts = { explode?: V; axis?: { c: V; d: V }; internal?: boolean; box?: boolean; hot?: boolean };
type BPiece = { id: string; v: V[]; e: number[][]; q: number[][]; o: PieceOpts };
type BPart = { id: string; anchor: V; center?: V; tagDir?: number; pieces: BPiece[] };

export class WireBuilder {
  name: string;
  parts: BPart[] = [];
  private P: BPart | null = null;
  private C: BPiece | null = null;
  constructor(name = "MODEL") { this.name = name; }
  /** 开始一个零件（一次标注锁定的对象） */
  part(id: string, o: { anchor?: V; center?: V; tagDir?: number } = {}) {
    this.P = { id, anchor: o.anchor || [0, 0, 0], center: o.center, tagDir: o.tagDir, pieces: [] };
    this.parts.push(this.P);
    return this;
  }
  /** 开始零件里的一个刚体（外壳、内件、转子……）；后面画的基本体都归它 */
  piece(id: string, o: PieceOpts = {}) {
    if (!this.P) this.part(id);
    this.C = { id, v: [], e: [], q: [], o };
    this.P!.pieces.push(this.C);
    return this;
  }
  vtx(p: V) { this.C!.v.push(p); return this.C!.v.length - 1; }
  edge(a: number, b: number) { this.C!.e.push([a, b]); }
  quad(a: number, b: number, c: number, d: number) { this.C!.q.push([a, b, c, d]); }
  line(a: V, b: V) { this.edge(this.vtx(a), this.vtx(b)); }
  /** 圆（或圆弧）：圆心 c、法线 n、半径 r、分段 seg */
  circle(c: V, n: V, r: number, seg: number, uw?: [V, V], a0 = 0, a1 = TAU, closed = true) {
    const [u, w] = uw || (basis(n).slice(1) as [V, V]);
    const ids: number[] = [];
    const cnt = closed ? seg : seg + 1;
    for (let i = 0; i < cnt; i++) { const a = a0 + ((a1 - a0) * i) / seg; ids.push(this.vtx(add(c, add(mul(u, Math.cos(a) * r), mul(w, Math.sin(a) * r))))); }
    for (let i = 0; i < ids.length - (closed ? 0 : 1); i++) this.edge(ids[i], ids[(i + 1) % ids.length]);
    return ids;
  }
  /** 环（width > 0 时是两道圈 + 连线 + 面） */
  ring(c: V, n: V, r: number, seg: number, width = 0) {
    if (!width) return this.circle(c, n, r, seg);
    const d = norm(n);
    const A = this.circle(add(c, mul(d, -width / 2)), n, r, seg), B = this.circle(add(c, mul(d, width / 2)), n, r, seg);
    for (let i = 0; i < seg; i++) { if (i % 4 === 0) this.edge(A[i], B[i]); this.quad(A[i], A[(i + 1) % seg], B[(i + 1) % seg], B[i]); }
    return [A, B];
  }
  /** 管子：截面环 + 纵线 + 面。arc = [起, 止]（圈数，可只做一部分，用来做能滑开的外壳）；zA 起点 z 偏移 */
  tube(a: V, b: V, r: number, o: { rings?: number; seg?: number; longs?: number; arc?: [number, number]; zA?: number } = {}) {
    const rings = o.rings || 6, seg = o.seg || 10, longs = o.longs || 4;
    if (o.zA) a = add(a, [0, 0, o.zA]);
    const [d, u, w] = basis(sub(b, a));
    const arc = o.arc || [0, 1], full = arc[1] - arc[0] >= 1 - 1e-6;
    const segN = full ? seg : Math.max(2, Math.round(seg * (arc[1] - arc[0])));
    const R: number[][] = [];
    for (let k = 0; k < rings; k++) R.push(this.circle(lerp3(a, b, k / (rings - 1)), d, r, segN, [u, w], arc[0] * TAU, arc[1] * TAU, full));
    const m = R[0].length;
    for (let k = 0; k < rings - 1; k++) for (let i = 0; i < m - (full ? 0 : 1); i++) this.quad(R[k][i], R[k][(i + 1) % m], R[k + 1][(i + 1) % m], R[k + 1][i]);
    const step = Math.max(1, Math.floor(m / longs));
    for (let i = 0; i < m; i += step) for (let k = 0; k < rings - 1; k++) this.edge(R[k][i], R[k + 1][i]);
    if (!full) for (const i of [0, m - 1]) for (let k = 0; k < rings - 1; k++) this.edge(R[k][i], R[k + 1][i]);
    return R;
  }
  /** 折线管（车把、油管、线缆） */
  polyTube(pts: V[], r: number, o: { ringsPer?: number; seg?: number; longs?: number } = {}) {
    for (let i = 0; i < pts.length - 1; i++) this.tube(pts[i], pts[i + 1], r, { rings: o.ringsPer || 3, seg: o.seg || 8, longs: o.longs || 3 });
  }
  /** 长方体：中心 c、尺寸 s */
  box(c: V, s: V) {
    const [hx, hy, hz] = s.map((x) => x / 2), ids: number[] = [];
    for (const z of [-hz, hz]) for (const y of [-hy, hy]) for (const x of [-hx, hx]) ids.push(this.vtx([c[0] + x, c[1] + y, c[2] + z]));
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (const [a, b] of E) this.edge(ids[a], ids[b]);
    const F = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];
    for (const f of F) this.quad(ids[f[0]], ids[f[1]], ids[f[2]], ids[f[3]]);
  }
  /** 圆盘：几道同心圈 + 面 */
  disc(c: V, n: V, r: number, o: { rings?: number[]; seg?: number } = {}) {
    const rs = o.rings || [r], seg = o.seg || 16, R = rs.map((x) => this.circle(c, n, x, seg));
    for (let k = 0; k < R.length - 1; k++) for (let i = 0; i < seg; i++) {
      this.quad(R[k][i], R[k][(i + 1) % seg], R[k + 1][(i + 1) % seg], R[k + 1][i]);
      if (i % 4 === 0) this.edge(R[k][i], R[k + 1][i]);
    }
  }
  /** 放样：一串截面（每个截面是 3D 点环，点数相同）连成壳体，适合机身、瓶身、座垫 */
  loft(sections: V[][], o: { ribEvery?: number } = {}) {
    const R = sections.map((sec) => {
      const ids = sec.map((p) => this.vtx(p));
      for (let i = 0; i < ids.length; i++) this.edge(ids[i], ids[(i + 1) % ids.length]);
      return ids;
    });
    const re = o.ribEvery || 3;
    for (let k = 0; k < R.length - 1; k++) {
      const m = R[k].length;
      for (let i = 0; i < m; i++) { this.quad(R[k][i], R[k][(i + 1) % m], R[k + 1][(i + 1) % m], R[k + 1][i]); if (i % re === 0) this.edge(R[k][i], R[k + 1][i]); }
    }
    return R;
  }
  /** 回转体：轮廓 [[半径, 高度], …] 绕 axis 方向（默认 y）转一圈。瓶子、杯子、镜头、灯泡 */
  lathe(c: V, profile: number[][], o: { axis?: V; seg?: number; ribEvery?: number } = {}) {
    const [d, u, w] = basis(o.axis || [0, 1, 0]), seg = o.seg || 24;
    const secs = profile.map(([r, h]) => {
      const out: V[] = [];
      for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU; out.push(add(add(c, mul(d, h)), add(mul(u, Math.cos(a) * r), mul(w, Math.sin(a) * r)))); }
      return out;
    });
    return this.loft(secs, { ribEvery: o.ribEvery || 4 });
  }
  /** 挡泥板一类的弧形条：圆心 c、半径 r、宽 w、角度 a0~a1（绕 z 轴） */
  fender(c: V, r: number, w: number, a0: number, a1: number) {
    const seg = 30, A: number[] = [], B: number[] = [], M: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg, x = c[0] + Math.cos(a) * r, y = c[1] + Math.sin(a) * r, rr = r + 0.012;
      A.push(this.vtx([x, y, -w / 2])); B.push(this.vtx([x, y, w / 2])); M.push(this.vtx([c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr, 0]));
    }
    for (let i = 0; i < seg; i++) {
      this.edge(A[i], A[i + 1]); this.edge(B[i], B[i + 1]); this.edge(M[i], M[i + 1]);
      this.quad(A[i], A[i + 1], M[i + 1], M[i]); this.quad(M[i], M[i + 1], B[i + 1], B[i]);
      if (i % 5 === 0) { this.edge(A[i], M[i]); this.edge(M[i], B[i]); }
    }
    this.edge(A[0], M[0]); this.edge(M[0], B[0]); this.edge(A[seg], M[seg]); this.edge(M[seg], B[seg]);
  }
  /** 车轮（轴沿 z）：胎三道环 + 横纹、轮圈、辐条、可选花鼓 */
  wheel(c: V, R: number, o: { spokes: number; spokeFrom: number; hub?: number }) {
    const n = [0, 0, 1], tw = 0.022, seg = 72;
    const T0 = this.circle([c[0], c[1], -tw], n, R - 0.02, seg), T1 = this.circle(c, n, R, seg), T2 = this.circle([c[0], c[1], tw], n, R - 0.02, seg);
    for (let i = 0; i < seg; i++) {
      this.quad(T0[i], T0[(i + 1) % seg], T1[(i + 1) % seg], T1[i]); this.quad(T1[i], T1[(i + 1) % seg], T2[(i + 1) % seg], T2[i]);
      if (i % 3 === 0) { this.edge(T0[i], T1[i]); this.edge(T1[i], T2[i]); }
    }
    const r1 = R - 0.045, r2 = R - 0.07;
    const A = this.circle([c[0], c[1], -0.012], n, r1, 60), B = this.circle([c[0], c[1], 0.012], n, r1, 60), C = this.circle(c, n, r2, 60);
    for (let i = 0; i < 60; i++) { this.quad(A[i], A[(i + 1) % 60], C[(i + 1) % 60], C[i]); this.quad(C[i], C[(i + 1) % 60], B[(i + 1) % 60], B[i]); }
    for (let i = 0; i < o.spokes; i++) {
      const s = i % 2 ? 1 : -1, a = (i / o.spokes) * TAU, a2 = a + (s > 0 ? 0.35 : -0.35);
      this.edge(this.vtx([c[0] + Math.cos(a) * o.spokeFrom, c[1] + Math.sin(a) * o.spokeFrom, 0.03 * s]), this.vtx([c[0] + Math.cos(a2) * r2, c[1] + Math.sin(a2) * r2, 0]));
    }
    if (o.hub) this.tube([c[0], c[1], -0.045], [c[0], c[1], 0.045], o.hub, { rings: 3, seg: 12, longs: 6 });
  }
  /** 两个皮带轮之间的两条切线 */
  beltLines(a: V, ra: number, b: V, rb: number) {
    for (const s of [1, -1]) this.edge(this.vtx([a[0], a[1] + ra * s, a[2]]), this.vtx([b[0], b[1] + rb * s, b[2]]));
  }
  /** 沿 a→b 排列的圆柱电芯（n 个 × rows 行） */
  cells(a: V, b: V, r: number, n: number, rows: number) {
    const [d, , w] = basis(sub(b, a)), L = len(sub(b, a)), cl = (L / n) * 0.86;
    for (let row = 0; row < rows; row++) for (let i = 0; i < n; i++) {
      const c = add(lerp3(a, b, (i + 0.5) / n), mul(w, (row - (rows - 1) / 2) * r * 0.95));
      this.tube(add(c, mul(d, -cl / 2)), add(c, mul(d, cl / 2)), r * 0.46, { rings: 2, seg: 10, longs: 3 });
    }
  }
  /** 沿 a→b 的电路板（t0~t1 段），上面一排芯片 */
  board(a: V, b: V, t0: number, t1: number) {
    const [d, u, w] = basis(sub(b, a));
    const p0 = lerp3(a, b, t0), p1 = lerp3(a, b, t1), wv = mul(w, 0.028), off = mul(u, 0.03);
    const P = [add(add(p0, off), wv), add(add(p1, off), wv), add(add(p1, off), mul(wv, -1)), add(add(p0, off), mul(wv, -1))].map((p) => this.vtx(p));
    for (let i = 0; i < 4; i++) this.edge(P[i], P[(i + 1) % 4]);
    this.quad(P[0], P[1], P[2], P[3]);
    for (let i = 1; i < 6; i++) {
      const q = lerp3(p0, p1, i / 6);
      const A = this.vtx(add(add(q, off), mul(wv, 0.6))), B = this.vtx(add(add(add(q, off), mul(d, 0.02)), mul(wv, 0.6)));
      const C = this.vtx(add(add(add(q, off), mul(d, 0.02)), mul(wv, 0.1))), D = this.vtx(add(add(q, off), mul(wv, 0.1)));
      this.edge(A, B); this.edge(B, C); this.edge(C, D); this.edge(D, A);
    }
  }
  /** 轮毂端盖（轴沿 z，s = ±1 朝向），直径约 0.19 */
  hubCap(c: V, s: number, r = 0.095) {
    const n = [0, 0, 1], k = r / 0.095;
    this.disc(c, n, r, { rings: [r, 0.08 * k, 0.04 * k, 0.015 * k], seg: 32 });
    const b = this.circle([c[0], c[1], c[2] + 0.012 * s * k], n, 0.092 * k, 32), a = this.circle(c, n, r, 32);
    for (let i = 0; i < 32; i++) { this.quad(a[i], a[(i + 1) % 32], b[(i + 1) % 32], b[i]); if (i % 4 === 0) this.edge(a[i], b[i]); }
    for (let i = 0; i < 6; i++) { const ang = (i / 6) * TAU; this.box([c[0] + Math.cos(ang) * 0.06 * k, c[1] + Math.sin(ang) * 0.06 * k, c[2] + 0.004 * s * k], [0.008 * k, 0.008 * k, 0.006 * k]); }
  }
  /** 磁环（转子）：内外两道环 + n 块磁钢 */
  magnetRing(c: V, ro: number, ri: number, w: number, n: number) {
    this.ring(c, [0, 0, 1], ro, 48, w); this.ring(c, [0, 0, 1], ri, 48, w);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, a2 = a + (TAU / n) * 0.7;
      const P = [[ri, a], [ro, a], [ro, a2], [ri, a2]].map(([r, t]) => this.vtx([c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r, c[2] + w / 2]));
      for (let k = 0; k < 4; k++) this.edge(P[k], P[(k + 1) % 4]);
      this.quad(P[0], P[1], P[2], P[3]);
    }
  }
  /** 定子：n 个齿 + 线圈绕组 + 轴 */
  stator(c: V, ro: number, ri: number, w: number, n: number) {
    this.ring(c, [0, 0, 1], ri, 36, w);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, h = (TAU / n) * 0.28;
      const P = [[ri, a - h * 0.6], [ro * 0.86, a - h * 0.6], [ro, a - h * 1.3], [ro, a + h * 1.3], [ro * 0.86, a + h * 0.6], [ri, a + h * 0.6]];
      for (const z of [-w / 2, w / 2]) {
        const ids = P.map(([r, t]) => this.vtx([c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r, c[2] + z]));
        for (let k = 0; k < ids.length - 1; k++) this.edge(ids[k], ids[k + 1]);
        if (z > 0) { this.quad(ids[0], ids[1], ids[4], ids[5]); this.quad(ids[1], ids[2], ids[3], ids[4]); }
      }
      const mid = (ri + ro * 0.86) / 2;
      this.circle([c[0] + Math.cos(a) * mid, c[1] + Math.sin(a) * mid, c[2]], [Math.cos(a), Math.sin(a), 0], 0.012, 8);
    }
    this.tube([c[0], c[1], -0.09], [c[0], c[1], 0.09], 0.008, { rings: 3, seg: 8, longs: 4 });
  }
  /** 刹车碟（轴沿 z）：两道圈 + 辐 + 两圈交错通风孔 */
  rotor(c: V, r: number) {
    const n = [0, 0, 1];
    this.disc(c, n, r, { rings: [r, r - 0.018], seg: 48 });
    this.circle(c, n, 0.028, 16);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      this.edge(this.vtx([c[0] + Math.cos(a) * 0.028, c[1] + Math.sin(a) * 0.028, c[2]]), this.vtx([c[0] + Math.cos(a + 0.5) * (r - 0.018), c[1] + Math.sin(a + 0.5) * (r - 0.018), c[2]]));
    }
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU + 0.1; this.circle([c[0] + Math.cos(a) * (r - 0.006), c[1] + Math.sin(a) * (r - 0.006), c[2]], n, 0.0034, 8); }
    for (let i = 0; i < 24; i++) { const a = ((i + 0.5) / 24) * TAU + 0.1; this.circle([c[0] + Math.cos(a) * (r - 0.0135), c[1] + Math.sin(a) * (r - 0.0135), c[2]], n, 0.003, 8); }
  }
  /** 扇环体：圆心 c、半径 r0~r1、角度 a0~a1、z0~z1（卡钳体、刹车片、弧形外壳） */
  arcBlock(c: V, r0: number, r1: number, a0: number, a1: number, z0: number, z1: number, seg = 10) {
    const L: number[][] = [];
    for (const z of [z0, z1]) for (const r of [r0, r1]) {
      const ids: number[] = [];
      for (let i = 0; i <= seg; i++) { const a = a0 + ((a1 - a0) * i) / seg; ids.push(this.vtx([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, z])); }
      for (let i = 0; i < seg; i++) this.edge(ids[i], ids[i + 1]);
      L.push(ids);
    }
    const [A, B, C, D] = L;
    for (const i of [0, seg]) { this.edge(A[i], B[i]); this.edge(C[i], D[i]); this.edge(A[i], C[i]); this.edge(B[i], D[i]); }
    for (let i = 0; i < seg; i++) { this.quad(A[i], A[i + 1], B[i + 1], B[i]); this.quad(C[i], C[i + 1], D[i + 1], D[i]); this.quad(B[i], B[i + 1], D[i + 1], D[i]); this.quad(A[i], A[i + 1], C[i + 1], C[i]); }
    for (let i = 2; i < seg; i += 3) this.edge(B[i], D[i]);
  }
  /** 油压卡钳的一半（s = ±1 在碟片哪一侧） */
  caliperHalf(c: V, rc: number, ac: number, zr: number, s: number) {
    this.arcBlock(c, rc - 0.024, rc + 0.02, ac - 0.42, ac + 0.42, zr + s * 0.007, zr + s * 0.03, 12);
    for (const da of [-0.19, 0.19]) this.circle([c[0] + Math.cos(ac + da) * rc, c[1] + Math.sin(ac + da) * rc, zr + s * 0.007], [0, 0, 1], 0.0125, 16);
    this.box([c[0] + Math.cos(ac) * (rc + 0.03), c[1] + Math.sin(ac) * (rc + 0.03), zr + s * 0.02], [0.02, 0.014, 0.016]);
  }
  /** 卡钳活塞（端面同心圆 + 短圆柱） */
  pistons(c: V, rc: number, ac: number, zr: number, s: number) {
    for (const da of [-0.19, 0.19]) {
      const x = c[0] + Math.cos(ac + da) * rc, y = c[1] + Math.sin(ac + da) * rc;
      this.tube([x, y, zr + s * 0.006], [x, y, zr + s * 0.02], 0.011, { rings: 3, seg: 16, longs: 6 });
      this.disc([x, y, zr + s * 0.006], [0, 0, 1], 0.011, { rings: [0.011, 0.007, 0.003], seg: 16 });
    }
  }
  /** 刹车片（背板 + 摩擦块，贴着碟片的弧） */
  pad(c: V, rc: number, ac: number, zr: number, s: number) {
    this.arcBlock(c, rc - 0.016, rc + 0.014, ac - 0.36, ac + 0.36, zr + s * 0.0035, zr + s * 0.0065, 10);
    this.arcBlock(c, rc - 0.013, rc + 0.011, ac - 0.32, ac + 0.32, zr + s * 0.0065, zr + s * 0.0085, 8);
  }
  /** 座垫（5 道截面环） */
  saddle(c: V) {
    const secs = [[-0.13, 0.075, 0.018], [-0.08, 0.08, 0.024], [-0.01, 0.06, 0.022], [0.06, 0.028, 0.016], [0.12, 0.018, 0.012]];
    const seg = 12;
    this.loft(secs.map(([x, hw, hh]) => {
      const out: V[] = [];
      for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU; out.push([c[0] + x, c[1] + Math.sin(a) * hh + hh * 0.3, c[2] + Math.cos(a) * hw]); }
      return out;
    }), { ribEvery: 3 });
  }
  /** 刹车把手 */
  lever(p: V) {
    this.box([p[0] + 0.01, p[1] + 0.005, p[2]], [0.035, 0.03, 0.03]);
    this.polyTube([[p[0] + 0.02, p[1], p[2]], [p[0] + 0.06, p[1] - 0.01, p[2] + 0.04], [p[0] + 0.07, p[1] - 0.015, p[2] + 0.12]], 0.005, { seg: 6, longs: 2, ringsPer: 2 });
  }
  /** 输出 JSON 模型（交给 prepModel / normalizeModel） */
  toJSON(): WireModelJSON {
    return {
      name: this.name,
      parts: this.parts.map((P): WirePart => ({
        id: P.id, anchor: P.anchor as Vec3, center: P.center as Vec3 | undefined, tagDir: P.tagDir,
        pieces: P.pieces.map((C): WirePiece => ({
          id: C.id, explode: C.o.explode || [0, 0, 0], axis: C.o.axis, internal: C.o.internal, hot: C.o.hot, box: C.o.box,
          v: C.v.flat(), e: C.e.flat(), q: C.q.flat(),
        })),
      })),
    };
  }
}
