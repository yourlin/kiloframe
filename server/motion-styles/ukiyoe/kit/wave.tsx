// 海与立起来的巨浪：远近层叠的涌浪；三阶蓝带浪身 + 成组白流线 + 浪沫带 + 两层分形浪爪 + 成簇飞沫
import React from "react";
import { PAL, clamp, lerp, seg, ss, mulberry, mix, rgba } from "./theme";
import { Pt, smooth, poly, dense, carve, offsetCurve } from "./paths";
import { useUid, PrintTexture } from "./Print";
import { clawPaths } from "./nature";

/** 远近排列的涌浪。hz 海平线 y，W 宽，tq 用 q8(t)；part 只画远排或近排（好把巨浪夹在中间） */
export const Sea: React.FC<{ hz: number; W: number; tq: number; rise?: number; part?: "all" | "far" | "near"; split?: number; xc?: number }> = ({ hz, W, tq, rise = 0, part = "all", split = 742, xc = 800 }) => {
  const id = useUid();
  const rows: React.ReactNode[] = [];
  for (let r = 0; r < 11; r++) {
    const u = r / 10, y = hz + 12 + 440 * Math.pow(u, 1.55), sc = 0.22 + u * 1.25, wl = 230 * sc, amp = 20 * sc;
    if (part === "far" && y >= split) continue;
    if (part === "near" && y < split) continue;
    const drift = (tq * 22 * sc + r * 71) % wl;
    const pts: Pt[] = [];
    for (let X = -wl * 2 + drift; X < W + 60 + wl; X += wl / 8) {
      const p = ((((X - drift) / wl) % 1) + 1) % 1;
      pts.push([X, y - amp * Math.pow(Math.abs(Math.sin(p * Math.PI)), 3.2) + rise * 30 * Math.exp(-Math.pow((X - xc) / 500, 2)) * u]);
    }
    const body = pts.concat([[W + 80, y + 180 * sc], [-300, y + 180 * sc]]);
    const top = mix(PAL.prusL, PAL.prus, u * 0.6);
    rows.push(
      <g key={r}>
        <linearGradient id={`${id}s${r}`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={y - amp} y2={y + 120 * sc}><stop offset={0} stopColor={top} /><stop offset={1} stopColor={PAL.prus} /></linearGradient>
        <path d={poly(body)} fill={`url(#${id}s${r})`} />
        {[1, 2].map((k) => <path key={k} d={smooth(pts.map(([a, b]) => [a + k * 9 * sc, b + k * 11 * sc] as Pt))} fill="none" stroke={rgba(PAL.sky, 0.55)} strokeWidth={1.2 + sc * 1.4} />)}
        <path d={smooth(pts)} fill="none" stroke={PAL.prusD} strokeWidth={1.4 + sc * 1.3} />
      </g>,
    );
  }
  return <g>{rows}</g>;
};

const BACK: Pt[] = [[-1.05, 0], [-0.66, 0.05], [-0.4, 0.18], [-0.21, 0.4], [-0.1, 0.64], [-0.02, 0.85], [0.1, 1.0]];
const LIP: Pt[] = [[0.26, 1.06], [0.41, 1.03], [0.53, 0.93], [0.6, 0.8]];
const CURL: Pt[] = [[0.565, 0.72], [0.48, 0.705], [0.415, 0.76]];
const FRONT: Pt[] = [[0.37, 0.7], [0.31, 0.55], [0.305, 0.38], [0.36, 0.2], [0.48, 0.07], [0.66, 0]];
const FRONT0: Pt[] = [[0.22, 0.88], [0.29, 0.62], [0.36, 0.38], [0.45, 0.19], [0.55, 0.07], [0.66, 0]];

/** 巨浪几何：rise 0～1 浪立起来，crash 0～1 浪头绕浪顶向前下方翻倒。xc 浪中心 x，base 浪脚 y，height 满高 */
export const waveGeo = (rise: number, crash = 0, xc = 860, base = 742, height = 820) => {
  const h = height * Math.pow(rise, 0.9), sx = height * (0.45 + 0.55 * rise), curl = ss(seg(rise, 0.38, 1));
  const P = ([u, v]: Pt): Pt => [xc + u * sx, base - v * h];
  const crest = BACK[BACK.length - 1];
  const rot = crash * 1.05, cr = Math.cos(rot), sr = Math.sin(rot), ext = 1 + crash * 0.45;
  const R = ([u, v]: Pt): Pt => { const du = (u - crest[0]) * curl * ext, dv = (v - crest[1]) * curl * ext; return [crest[0] + du * cr + dv * sr * 0.9, crest[1] - (du * sr - dv * cr) - crash * 0.12]; };
  const back = BACK.map(P), lip = LIP.map((q) => P(R(q))), cu = CURL.map((q) => P(R(q)));
  const front = FRONT.map((q, i) => { const a = FRONT0[i]; return P([lerp(a[0], q[0], curl), lerp(a[1], q[1], curl) - (i < 2 ? crash * 0.1 : 0)]); });
  return { h, sx, curl, back, lip, cu, front, top: back[back.length - 1], tip: lip[lip.length - 1], height };
};
/** 巨浪四拍的状态：起浪 rise → 高悬（亮相，爪子几乎定住）→ 倒下 fall → 泡沫。时间点自己给 */
export const waveState = (t: number, k: { rise: [number, number]; hang: [number, number]; fall: [number, number] }) => {
  const rise = ss(seg(t, k.rise[0], k.rise[1])), hang = seg(t, k.hang[0], k.hang[1]);
  const fall = Math.pow(seg(t, k.fall[0], k.fall[1]), 1.5), hold = t >= k.hang[0] && t < k.fall[0];
  return { rise, hang, fall, hold, open: 0.85 + 0.3 * ss(hang) };
};

export type WaveWallProps = {
  rise: number; crash?: number;
  /** 用 q12(t)：浪爪抖动按 12 格/秒 */
  t12: number;
  /** 高悬时 true：爪子抖动降到 0.25 */
  hold?: boolean; open?: number;
  xc?: number; base?: number; height?: number;
};
/** 立起来的浪墙：背坡三阶蓝带（浅蓝近浪顶 → 普鲁士蓝 → 深槽）、成组白流线、浪腹空腔、浪沫带、两层分形浪爪和成簇飞沫。放进 Sheet 的 breakout 就能冲出上边框 */
export const WaveWall: React.FC<WaveWallProps> = ({ rise, crash = 0, t12, hold = false, open = 1, xc = 860, base = 742, height = 820 }) => {
  const id = useUid();
  if (rise <= 0.001) return null;
  const G = waveGeo(rise, crash, xc, base, height), { h, curl, back, lip, cu, front } = G;
  const BL = "#6f95bb", BM = PAL.prus, BD = PAL.trough;
  const outline = back.concat(curl > 0.03 ? lip.concat(cu) : [], front);
  const ridge = dense(back.concat(curl > 0.03 ? lip.slice(0, 2) : []), 7), sc = (0.4 + 0.6 * rise) * (height / 820);
  const bands: [number, string][] = [[0, BL], [70, BL], [100, mix(BL, BM, 0.5)], [125, BM], [230, BM], [262, mix(BM, BD, 0.5)], [290, BD]];
  const body: React.ReactNode[] = [];
  for (let k = bands.length - 1; k >= 0; k--) {
    const [d, col] = bands[k], d2 = k ? bands[k - 1][0] : 0;
    body.push(<path key={"a" + k} d={smooth(offsetCurve(ridge, ((d + d2) / 2) * sc))} fill="none" stroke={col} strokeWidth={Math.max(8, (d - d2 + 14) * sc) * 2} strokeLinecap="round" strokeLinejoin="round" />);
  }
  for (let k = bands.length - 1; k >= 0; k--) { const [d, col] = bands[k]; body.push(<path key={"b" + k} d={smooth(offsetCurve(ridge, d * sc))} fill="none" stroke={col} strokeWidth={60 * sc} strokeLinecap="round" />); }
  body.push(<path key="c" d={smooth(ridge.concat(offsetCurve(ridge, 40 * sc).reverse()), true)} fill={BL} />);
  // 成组流线
  const R = mulberry(5), ridgeB = dense(back, 7);
  for (let gI = 0; gI < 5; gI++) {
    const bs = [34, 88, 150, 205, 300][gI] * sc;
    for (let j = 0; j < 3; j++) {
      const c = offsetCurve(gI >= 2 ? ridgeB : ridge, bs + j * 8 * sc), L = c.length;
      let i = Math.floor(R() * 6) + j * 2, d = "";
      while (i < L - 3) { const len = 16 + Math.floor(R() * 24); d += smooth(c.slice(i, Math.min(L, i + len))); i += len + 2 + Math.floor(R() * 4); }
      body.push(<path key={`f${gI}${j}`} d={d} fill="none" stroke={rgba(PAL.white, gI < 2 ? 0.9 : gI < 4 ? 0.7 : 0.45)} strokeWidth={(j === 1 ? 3 : 2) * (0.6 + 0.4 * sc)} />);
    }
  }
  if (curl > 0.05) {
    const cav = [G.top].concat(lip.slice(1), cu, front.slice(0, 3));
    body.push(<path key="cav" d={smooth(offsetCurve(cav, -6), true)} fill={rgba("#081a36", 0.7 * curl)} />);
    for (let k = 1; k < 4; k++) body.push(<path key={"cv" + k} d={smooth(offsetCurve(cu.concat(front.slice(0, 4)), -k * 20))} fill="none" stroke={rgba(BL, 0.5)} strokeWidth={2} />);
  }
  // 浪沫 + 浪爪
  const foam: React.ReactNode[] = [];
  if (curl > 0.03) {
    const crest = [back[4], back[5], back[6]].concat(lip, cu), cd = dense(crest, 7), N = cd.length;
    const wBand = (i: number) => (12 + 24 * Math.sin(clamp(i / (N - 1)) * Math.PI * 0.95) * curl) * (i < N * 0.15 ? i / (N * 0.15) : 1);
    const inner = cd.map((p, i) => { const q = cd[Math.min(N - 1, i + 1)], o = cd[Math.max(0, i - 1)]; const dx = q[0] - o[0], dy = q[1] - o[1], L = Math.hypot(dx, dy) || 1, w = wBand(i); return [p[0] - (dy / L) * w, p[1] + (dx / L) * w] as Pt; });
    const grow = ss(seg(rise, 0.45, 1)) * open * (1 + crash * 1.5), hs = h / 820, still = hold ? 0.25 : 1, roots: [number, number, number, number][] = [];
    const layer = (isBack: boolean, seedN: number) => {
      const Rl = mulberry(seedN), n = isBack ? 12 : 15;
      const st = isBack ? { fill: "#c9d9e4", ink: PAL.prusD, lw: 1.8 } : { fill: PAL.white, ink: PAL.prusD, lw: 2.2 };
      for (let i = 0; i < n; i++) {
        const s = (isBack ? 0.33 : 0.28) + ((i + (isBack ? 0.5 : 0)) / (n - 1)) * (isBack ? 0.62 : 0.7);
        if (s > 0.99) continue;
        const k = Math.round(s * (N - 1)), p = cd[k], q = cd[Math.min(N - 1, k + 1)], o = cd[Math.max(0, k - 1)];
        const outN = Math.atan2(q[1] - o[1], q[0] - o[0]) - Math.PI / 2;
        const jig = Math.sin(t12 * 6.5 + i * 1.7 + (isBack ? 2 : 0)) * 0.09 * still;
        const len = (isBack ? 100 : 82 + Rl() * 50) * grow * (0.5 + 0.6 * Math.sin(Math.min(1, s * 1.1) * Math.PI)) * hs;
        if (!isBack) roots.push([p[0], p[1], outN, (15 + len * 0.12) * (0.6 + 0.4 * hs)]);
        if (len > 8) {
          const parts = clawPaths(p[0] + (isBack ? -6 : 0), p[1] + (isBack ? -8 : 0), outN + (isBack ? 0.15 : 0.42) + jig, len, (isBack ? 18 : 15 + Rl() * 5) * (0.6 + 0.4 * hs), 1.1 + Rl() * 0.3, len > 45 ? 2 : 1, Rl);
          parts.forEach((pp, j) => foam.push(pp.depth < 0 ? <path key={`${seedN}-${i}-${j}`} d={pp.d} fill={st.fill} /> : <path key={`${seedN}-${i}-${j}`} d={pp.d} fill={st.fill} stroke={st.ink} strokeWidth={st.lw * (pp.depth > 0 ? 1 : 0.85)} strokeLinejoin="round" />));
        }
      }
    };
    layer(true, 71);
    foam.push(<path key="band" d={poly(cd.concat(inner.slice().reverse()))} fill={PAL.white} />);
    foam.push(<path key="bi" d={smooth(inner)} fill="none" stroke={PAL.prusD} strokeWidth={2.6} strokeLinejoin="round" />);
    foam.push(<path key="bo" d={smooth(cd)} fill="none" stroke={PAL.prusD} strokeWidth={3} />);
    layer(false, 77);
    const Rb = mulberry(123), blobs: [number, number, number][] = [];
    for (const [px, py, nn, r] of roots) for (let k = 0; k < 6; k++) { const a = nn + (Rb() - 0.5) * 2.6, d = r * (0.1 + Rb() * 0.6); blobs.push([px + Math.cos(a) * d, py + Math.sin(a) * d, r * (0.22 + Rb() * 0.4)]); }
    blobs.forEach(([bx, by, r], i) => foam.push(<circle key={"bs" + i} cx={bx} cy={by} r={r} fill="none" stroke={PAL.prusD} strokeWidth={4} />));
    blobs.forEach(([bx, by, r], i) => foam.push(<circle key={"bf" + i} cx={bx} cy={by} r={r} fill={PAL.white} />));
    const R2 = mulberry(90 + (Math.floor(t12 * 12) % 3)), nc = Math.round(7 * curl);
    for (let c = 0; c < nc; c++) {
      const k = Math.round((0.25 + (c / Math.max(1, nc - 1)) * 0.55) * (N - 1)), p = cd[k];
      const d = (90 + R2() * 110) * grow * hs, a = -Math.PI / 2 + (R2() - 0.15) * 1.3, cx = p[0] + Math.cos(a) * d, cy = p[1] + Math.sin(a) * d;
      const dots: [number, number, number][] = [[0, 0, 7 + R2() * 4]];
      for (let i = 0; i < 4; i++) dots.push([(R2() - 0.5) * 40, (R2() - 0.5) * 34, 3.5 + R2() * 2.5]);
      for (let i = 0; i < 8; i++) dots.push([(R2() - 0.5) * 70, (R2() - 0.5) * 60, 1.4 + R2() * 1.6]);
      dots.forEach(([dx, dy, r], i) => foam.push(<circle key={`sp${c}-${i}`} cx={cx + dx} cy={cy + dy} r={r * (0.6 + 0.4 * hs)} fill={PAL.white} stroke={PAL.prusD} strokeWidth={r > 3 ? 1.6 : 1} />));
    }
  }
  return (
    <g>
      <defs><clipPath id={id}><path d={smooth(outline, false) + "Z"} /></clipPath></defs>
      <g clipPath={`url(#${id})`}>
        <rect x={xc - 3 * height} y={base - h - 600} width={6 * height} height={h + 800} fill={BD} />
        {body}
        <PrintTexture grain={0.14} baren={0.2} />
      </g>
      <path d={carve(back, 4.2, { taper: [0.08, 0.02], seed: 2 })} fill={BD} />
      <path d={carve(front, 3.6, { taper: [0.02, 0.2], seed: 3 })} fill={BD} />
      {foam}
    </g>
  );
};
