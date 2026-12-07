// 墨线：笔压（快细慢粗）+ 细噪声 + 段间笔性平滑过渡 + 颤抖/飞白/歪扭 + 一段强调色 + 停笔泪滴墨点。
// prepare 预计算每个点的样式（画上纸就不再变）；inkGeometry 每帧把 [0, head] 变成屏幕上的填充多边形。
import { clamp, lerp, vnoise } from "./noise";
import { ACCENT, INK, PAPER, RGB, VOICES, Voice } from "./theme";
import type { OneLinePath } from "./geom";

export type InkPath = OneLinePath & {
  DX: Float64Array; DY: Float64Array; WID: Float64Array; COL: RGB[]; DRY: Float64Array;
  blots: { k: number; t0: number; dur: number; r: number }[];
};

const cache = new WeakMap<OneLinePath, Map<string, InkPath>>();

/** accent：强调色（默认红 #B3332B） */
export const prepareInk = (P: OneLinePath, accent: RGB = ACCENT.red): InkPath => {
  const key = accent.join(",");
  let m = cache.get(P);
  if (!m) { m = new Map(); cache.set(P, m); }
  const hit = m.get(key);
  if (hit) return hit;
  const { N, S, SEG, segs, range } = P;
  const vo = (i: number): Voice => {
    const v = segs[SEG[i]].voice ?? "adult";
    return typeof v === "string" ? VOICES[v] : v;
  };
  const W0 = new Float64Array(N), A0 = new Float64Array(N);
  for (let i = 0; i < N; i++) { const v = vo(i); W0[i] = v.w; A0[i] = v.a; }
  // 笔性在段边界处平滑过渡（±60 单位）
  const smooth = (arr: Float64Array, R: number) => {
    const out = new Float64Array(N); let acc = 0, lo = 0, hi = -1;
    for (let i = 0; i < N; i++) {
      while (hi < N - 1 && S[hi + 1] <= S[i] + R) acc += arr[++hi];
      while (S[lo] < S[i] - R) acc -= arr[lo++];
      out[i] = acc / (hi - lo + 1);
    }
    return out;
  };
  const W = smooth(W0, 60), A = smooth(A0, 60);
  const RED = new Float64Array(N), TR = new Float64Array(N), DRY = new Float64Array(N), WOB = new Float64Array(N);
  segs.forEach((sg, si) => {
    const [a, b] = range[si]; if (b < a) return;
    const sA = S[a], L = S[b] - sA || 1;
    if (sg.accent) {
      const s0 = sA + (sg.accent.f ?? 0) * L;
      for (let i = a; i <= b; i++) RED[i] = clamp((S[i] - (s0 - 12)) / 34);
      const nx = range[si + 1];
      if (nx && nx[1] >= nx[0]) for (let i = nx[0]; i <= nx[1]; i++) RED[i] = 1 - clamp((S[i] - S[nx[0]] + 6) / 30);
    }
    const v = typeof sg.voice === "string" ? VOICES[sg.voice] : sg.voice ?? VOICES.adult;
    const tv = (v as Voice).tremble ?? 0, dv = (v as Voice).dry ?? 0, wv = (v as Voice).wobble ?? 0;
    for (let i = a; i <= b; i++) {
      const u = (S[i] - sA) / L;
      // 老年：颤抖和飞白渐渐加重，最后几笔又收清楚
      if (tv) TR[i] = tv * clamp((S[i] - sA) / 90) * (0.75 + 0.6 * u) * (1 - 0.5 * clamp((u - 0.8) / 0.15));
      if (dv) DRY[i] = dv * (0.12 + 0.4 * u) * (1 - 0.75 * clamp((u - 0.8) / 0.12));
      if (wv) WOB[i] = wv * clamp((S[i] - sA) / 40);
    }
  });
  // 位移：颤抖（高频，垂直于路径）+ 孩子的低频歪扭
  const DX = Float64Array.from(P.X), DY = Float64Array.from(P.Y);
  for (let i = 1; i < N - 1; i++) {
    if (!TR[i] && !WOB[i]) continue;
    const dx = P.X[i + 1] - P.X[i - 1], dy = P.Y[i + 1] - P.Y[i - 1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const s = S[i];
    const tr = TR[i] * 1.05 * ((vnoise(s / 5.5) - 0.5) * 1.6 + (vnoise(s / 2.3 + 40) - 0.5) * 0.7);
    const wb = WOB[i] * 3.2 * ((vnoise(s / 26 + 90) - 0.5) * 2 + (vnoise(s / 9 + 13) - 0.5) * 0.8);
    DX[i] += nx * (tr + wb); DY[i] += ny * (tr + wb);
  }
  // 线宽 = 笔性基宽 × 笔压 (0.66 + 0.8·e^(−v/300)) × (1 ± 8% 噪声)
  const WID = new Float64Array(N);
  for (let i = 0; i < N; i++) WID[i] = W[i] * (0.66 + 0.8 * Math.exp(-P.V[i] / 300)) * (1 + 0.16 * (vnoise(S[i] / 3.1 + 7) - 0.5));
  const COL: RGB[] = new Array(N);
  for (let i = 0; i < N; i++) {
    const base = [0, 1, 2].map((c) => lerp(INK[c], accent[c], RED[i]));
    COL[i] = [0, 1, 2].map((c) => lerp(PAPER[c], base[c], A[i])) as RGB;
  }
  const blots: InkPath["blots"] = [];
  segs.forEach((sg, si) => (sg.holds || []).forEach((h) => {
    if (h.blot === false) return;
    const [a, b] = range[si]; const target = S[a] + h.f * (S[b] - S[a]); let k = a; while (k < b && S[k] < target) k++;
    blots.push({ k, t0: h.t, dur: h.dur, r: 9.5 });
  }));
  const out: InkPath = { ...P, DX, DY, WID, COL, DRY, blots };
  m.set(key, out);
  return out;
};

export type Mapper = (x: number, y: number) => [number, number];
export type InkShape = { d: string; fill: string };
export type InkGeometry = {
  halo: InkShape[]; core: InkShape[]; strands: InkShape[]; pools: InkShape[];
  tip: [number, number]; dir: [number, number];
};
const rgbs = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const f1 = (v: number) => v.toFixed(1);

/**
 * 把 [0, head] 的线变成屏幕上的填充多边形。M = 纸面 → 屏幕，k = 每单位像素，
 * minK = 线宽用的最小缩放（像素/单位，拉远时线不再变细）。
 */
export const inkGeometry = (P: InkPath, head: number, M: Mapper, k: number, W: number, H: number, minK: number): InkGeometry => {
  const n = Math.min(P.N - 1, Math.floor(head));
  const empty: InkGeometry = { halo: [], core: [], strands: [], pools: [], tip: M(P.DX[0], P.DY[0]), dir: [0.56, 0.83] };
  if (n < 1) return empty;
  const X = P.DX, Y = P.DY, WID = P.WID, COL = P.COL, DRY = P.DRY;
  const f = head - n;
  const kw = Math.max(k, minK);
  const sx = new Float32Array(n + 2), sy = new Float32Array(n + 2);
  for (let i = 0; i <= n; i++) { const p = M(X[i], Y[i]); sx[i] = p[0]; sy[i] = p[1]; }
  let m = n;
  if (f > 0 && n + 1 < P.N) { const p = M(lerp(X[n], X[n + 1], f), lerp(Y[n], Y[n + 1], f)); sx[n + 1] = p[0]; sy[n + 1] = p[1]; m = n + 1; }
  const idx = (i: number) => Math.min(i, n);
  const nx = new Float32Array(m + 1), ny = new Float32Array(m + 1);
  for (let i = 0; i <= m; i++) {
    const a = Math.max(0, i - 1), b = Math.min(m, i + 1);
    const dx = sx[b] - sx[a], dy = sy[b] - sy[a], l = Math.hypot(dx, dy) || 1;
    nx[i] = -dy / l; ny[i] = dx / l;
  }
  const mg = 60, vis = new Uint8Array(m + 1);
  for (let i = 0; i <= m; i++) vis[i] = sx[i] > -mg && sx[i] < W + mg && sy[i] > -mg && sy[i] < H + mg ? 1 : 0;
  // 笔尖处线宽略收（笔刚到）
  const wAt = (i: number, scale: number) => {
    let w = WID[idx(i)] * kw * scale;
    const back = (m - i) * 0.6; if (back < 3) w *= 0.75 + (0.25 * back) / 3;
    return Math.max(w, 0.6);
  };
  type Run = { a: number; b: number };
  const runs = (strand: number | null): Run[] => {
    const out: Run[] = []; let cur: (Run & { key: number }) | null = null;
    for (let i = 0; i <= m; i++) {
      const ii = idx(i);
      let on = !!(vis[i] || (i > 0 && vis[i - 1]) || (i < m && vis[i + 1]));
      if (on && DRY[ii] > 0 && strand == null) {
        const g = vnoise(P.S[ii] / 23 + 3.7) * 0.7 + vnoise(P.S[ii] / 7 + 9) * 0.3;
        if (g < DRY[ii] * 0.36) on = false; // 飞白断墨
      }
      if (on && strand != null) {
        if (DRY[ii] <= 0) on = false;
        else if (vnoise(P.S[ii] / (9 + strand * 3) + strand * 17.3) < 0.2 + DRY[ii] * 0.35) on = false;
      }
      const ck = COL[ii]; const key = ((ck[0] / 6) | 0) * 10000 + ((ck[1] / 6) | 0) * 100 + ((ck[2] / 6) | 0);
      if (!on) { if (cur) { out.push(cur); cur = null; } continue; }
      if (!cur) cur = { a: i, b: i, key };
      else if (key !== cur.key) { cur.b = i; out.push(cur); cur = { a: i, b: i, key }; }
      else cur.b = i;
    }
    if (cur) out.push(cur);
    return out;
  };
  const shape = (r: Run, scale: number, offset: number): InkShape | null => {
    if (r.b <= r.a) return null;
    let d = "";
    for (let i = r.a; i <= r.b; i++) { const w = wAt(i, scale) / 2, o = offset ? offset * wAt(i, 1) : 0; d += (i === r.a ? "M" : "L") + f1(sx[i] + nx[i] * (w + o)) + "," + f1(sy[i] + ny[i] * (w + o)); }
    for (let i = r.b; i >= r.a; i--) { const w = wAt(i, scale) / 2, o = offset ? offset * wAt(i, 1) : 0; d += "L" + f1(sx[i] - nx[i] * (w - o)) + "," + f1(sy[i] - ny[i] * (w - o)); }
    d += "Z";
    // 圆头
    for (const i of [r.a, r.b]) {
      const w = wAt(i, scale) / 2, o = offset ? offset * wAt(i, 1) : 0, cx = sx[i] + nx[i] * o, cy = sy[i] + ny[i] * o;
      d += `M${f1(cx - w)},${f1(cy)}a${f1(w)},${f1(w)} 0 1,0 ${f1(2 * w)},0a${f1(w)},${f1(w)} 0 1,0 ${f1(-2 * w)},0`;
    }
    return { d, fill: rgbs(COL[idx(r.a)]) };
  };
  const R0 = runs(null);
  const halo: InkShape[] = [], core: InkShape[] = [], strands: InkShape[] = [], pools: InkShape[] = [];
  for (const r of R0) {
    const h = shape(r, 1.0 + 1.6 / Math.max(1, WID[idx(r.a)]), 0); if (h) halo.push(h);
    const c = shape(r, 1.0, 0); if (c) core.push(c);
  }
  // 飞白：三根细笔毫穿过断墨处
  [-0.32, 0.05, 0.36].forEach((off, s) => {
    for (const r of runs(s)) { const sh = shape(r, 0.28, off); if (sh) strands.push(sh); }
  });
  // 慢处积墨：速度 < 45 单位/秒的点加圆墨点（同色的合成一个 path）
  const byCol = new Map<string, string>();
  for (let i = 0; i <= n; i += 2) {
    if (!vis[i]) continue; const v = P.V[i]; if (v > 45) continue;
    const w = WID[i] * kw * (0.62 + 0.3 * (1 - v / 45)), c = rgbs(COL[i]);
    byCol.set(c, (byCol.get(c) ?? "") + `M${f1(sx[i] - w)},${f1(sy[i])}a${f1(w)},${f1(w)} 0 1,0 ${f1(2 * w)},0a${f1(w)},${f1(w)} 0 1,0 ${f1(-2 * w)},0`);
  }
  byCol.forEach((d, fill) => pools.push({ d, fill }));
  const b6 = Math.max(0, m - 6);
  return { halo, core, strands, pools, tip: [sx[m], sy[m]], dir: [sx[m] - sx[b6], sy[m] - sy[b6]] };
};

/** 停笔墨点：泪滴形，尖贴着停笔点，圆肚越洇越往下坠。返回屏幕上的 path 和中心、半径 */
export const blotShapes = (P: InkPath, t: number, M: Mapper, k: number) =>
  P.blots.filter((b) => t >= b.t0).map((b) => {
    const u = clamp((t - b.t0) / b.dur), g = 1 - Math.pow(1 - u, 2.2);
    const R = (P.WID[b.k] * 0.7 + b.r * g) * k, c0 = M(P.DX[b.k], P.DY[b.k]);
    const drop = g * 0.9;
    const c: [number, number] = [c0[0], c0[1] + R * (0.25 + drop)];
    let d = ""; const n = 90;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2; let x = Math.cos(a), y = Math.sin(a);
      const up = Math.pow(Math.max(0, -y), 1.6) * drop; // 上半部拉成尖
      x *= 1 - 0.72 * up; y *= 1 + 0.95 * up;
      const rr = R * (0.9 + 0.16 * vnoise(i * 0.37 + 5) + 0.08 * vnoise(i * 1.3 + 20) * g);
      d += (i ? "L" : "M") + f1(c[0] + x * rr) + "," + f1(c[1] + y * rr);
    }
    return { d: d + "Z", cx: c[0], cy: c[1], R };
  });
