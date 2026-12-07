// 自然：山（原创轮廓 + 雪指）、松（平顶针叶团）、岩、雨、雁、浪爪、热气、落叶、远树带、水纹
import React from "react";
import { PAL, lerp, mulberry, vnoise, rgba, q12 } from "./theme";
import { Pt, poly, carve, wob } from "./paths";
import { useUid } from "./Print";

// ———— 山 ————
/** 山的轮廓点：两坡不对称（左 s^1.55、右 s^1.8），顶上一个缺口。cx 中心，by 山脚 y，w 宽，h 高 */
export const mtnPts = (cx: number, by: number, w: number, h: number): Pt[] => {
  const p: Pt[] = [], L = 18;
  for (let i = 0; i <= L; i++) { const s = i / L; p.push([cx - w * 0.5 + w * 0.43 * s, by - h * Math.pow(s, 1.55) * 0.985]); }
  p.push([cx - w * 0.045, by - h], [cx - w * 0.012, by - h * 0.955], [cx + w * 0.02, by - h * 0.968], [cx + w * 0.06, by - h * 0.992]);
  for (let i = 1; i <= L; i++) { const s = 1 - i / L; p.push([cx + w * 0.5 - w * 0.44 * s, by - h * Math.pow(s, 1.8) * 0.99]); }
  return p;
};
const snowPts = (cx: number, by: number, w: number, h: number, frac: number, seed: number) => {
  const all = mtnPts(cx, by, w, h), yl = by - h * (1 - frac);
  const sl = Math.pow((by - yl) / (h * 0.985), 1 / 1.55), sr = Math.pow((by - yl) / (h * 0.99), 1 / 1.8);
  const xl = cx - w * 0.5 + w * 0.43 * sl, xr = cx + w * 0.5 - w * 0.44 * sr;
  const top: Pt[] = [[xl, yl] as Pt].concat(all.filter((q) => q[1] < yl - 1), [[xr, yl]]);
  const R = mulberry(seed), edge: Pt[] = [[xr, yl]], nf = 12, span = xr - xl;
  for (let f = nf - 1; f >= 0; f--) {
    const u = (f + 0.5 + (R() - 0.5) * 0.5) / nf, X = xl + span * u, mid = 1 - Math.pow(Math.abs(u - 0.5) * 2, 2.2);
    const r = R(), depth = h * (r < 0.3 ? 0.16 + R() * 0.08 : r < 0.7 ? 0.07 + R() * 0.05 : 0.03) * (0.35 + 0.65 * mid), fw = span * (0.012 + R() * 0.018);
    const lift = -h * (0.004 + R() * 0.02) * mid;
    edge.push([X + fw * 2.4, yl + lift * 0.5], [X + fw, yl + depth * 0.35], [X + fw * 0.15, yl + depth], [X - fw * 0.5, yl + depth * 0.4], [X - fw * 2.2, yl + lift]);
  }
  edge.push([xl, yl]);
  for (let i = 1; i < edge.length; i++) if (edge[i][0] > edge[i - 1][0] - 2) edge[i][0] = edge[i - 1][0] - 2;
  return { top, edge: edge.filter((q) => q[0] >= xl - 1) };
};
const snowEdge = (cx: number, by: number, w: number, h: number, frac: number, seed: number) => {
  const { top, edge: e } = snowPts(cx, by, w, h, frac, seed), out: Pt[] = [e[0]];
  for (let i = 1; i < e.length - 1; i++) {
    const a = i === 1 ? e[0] : [(e[i - 1][0] + e[i][0]) / 2, (e[i - 1][1] + e[i][1]) / 2], c = e[i], b = [(e[i][0] + e[i + 1][0]) / 2, (e[i][1] + e[i + 1][1]) / 2];
    for (let k = 1; k <= 5; k++) { const t = k / 5, m = 1 - t; out.push([m * m * a[0] + 2 * m * t * c[0] + t * t * b[0], m * m * a[1] + 2 * m * t * c[1] + t * t * b[1]]); }
  }
  out.push(e[e.length - 1]);
  return { top, edge: out };
};

export type MountainProps = {
  cx: number; by: number; w: number; h: number;
  /** 山体平涂色；或 grad：[位置, 颜色][]（从山顶到山脚） */
  body?: string; grad?: [number, string][];
  /** 右坡阴面带的颜色 */
  shade?: string;
  /** 雪色（一般 PAL.white，纸色即白）；frac 雪线以上占山高的比例 */
  snow?: string; frac?: number; seed?: number;
  /** 雪上的淡红晕（晨昏） */
  glow?: string;
  /** 画墨线（放在墨线版里）；lineCol 远山用灰线 */
  lines?: boolean; lw?: number; lineCol?: string; snowLine?: string;
};
/** 山：色版里画 body/shade/snow/glow，墨线版里画 lines。雪线是沿沟壑垂下的长短不一的尖雪指 */
export const Mountain: React.FC<MountainProps> = (o) => {
  const { cx, by, w, h, frac = 0.32, seed = 3 } = o;
  const id = useUid();
  const pts = mtnPts(cx, by, w, h);
  const outline = poly(pts);
  const sn = snowEdge(cx, by, w, h, frac, seed);
  const snowD = poly(sn.top.concat(sn.edge));
  const lw = o.lw ?? 2.6;
  const shadePts: Pt[] = [[cx + w * 0.02, by - h * 0.97]];
  for (let i = 0; i <= 10; i++) { const s = i / 10; shadePts.push([cx + w * (0.02 + 0.16 * s) + Math.sin(s * 9) * w * 0.01, by - h * (0.97 - 0.97 * s)]); }
  shadePts.push([cx + w, by], [cx + w, by - h]);
  return (
    <g>
      <defs>
        <clipPath id={id + "c"}><path d={outline} /></clipPath>
        <clipPath id={id + "s"}><path d={snowD} /></clipPath>
        {o.grad ? <linearGradient id={id + "g"} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={by - h} y2={by}>{o.grad.map(([s, c], i) => <stop key={i} offset={s} stopColor={c} />)}</linearGradient> : null}
        {o.glow ? <linearGradient id={id + "w"} gradientUnits="userSpaceOnUse" x1={cx - w * 0.1} x2={cx + w * 0.25} y1={0} y2={0}><stop offset={0} stopColor={o.glow} stopOpacity={0} /><stop offset={1} stopColor={o.glow} stopOpacity={0.75} /></linearGradient> : null}
      </defs>
      {o.body || o.grad ? (
        <g clipPath={`url(#${id}c)`}>
          <rect x={cx - w} y={by - h - 10} width={w * 2} height={h + 20} fill={o.grad ? `url(#${id}g)` : o.body} />
          {o.shade ? <path d={poly(shadePts)} fill={o.shade} /> : null}
        </g>
      ) : null}
      {o.snow ? <path d={snowD} fill={o.snow} /> : null}
      {o.glow ? <g clipPath={`url(#${id}s)`}><rect x={cx - w} y={by - h - 10} width={w * 2} height={h} fill={`url(#${id}w)`} /></g> : null}
      {o.lines ? (
        <g fill={o.lineCol ?? PAL.sumi}>
          <path d={carve(wob(pts.slice(0, 20), lw * 0.5, 2), lw * 1.3, { taper: [0.35, 0.02], seed: 4 })} />
          <path d={carve(wob(pts.slice(19), lw * 0.5, 3), lw * 1.3, { taper: [0.02, 0.4], seed: 5 })} />
          {o.snowLine ? <path d={poly(sn.edge, false)} fill="none" stroke={o.snowLine} strokeWidth={lw * 0.6} strokeLinejoin="round" /> : null}
        </g>
      ) : null}
    </g>
  );
};

// ———— 松 ————
export type PineProps = {
  bx: number; by: number; sc: number;
  seed?: number; lean?: number; lw?: number;
  /** 只画色（放色版）或只画线（放墨线版）；两个都不给 = 都画 */
  fills?: boolean; lines?: boolean;
  needle?: string; bark?: string;
  /** 从第几节开始长枝 */
  minI?: number;
  /** 额外的针叶团 [dx,dy,r]（相对树根，乘 sc） */
  extra?: [number, number, number][];
};
/** 松：弯曲树干 + 平顶针叶团（上缘扇形针束，下缘平）。不要画成半圆伞 */
export const Pine: React.FC<PineProps> = (o) => {
  const { bx, by, sc } = o;
  const seed = o.seed ?? 7, lean = o.lean ?? -0.3, lw = o.lw ?? 2.4, fills = o.fills !== false, lines = o.lines !== false;
  const R = mulberry(seed);
  const trunk: Pt[] = [];
  for (let i = 0; i <= 7; i++) { const s = i / 7; trunk.push([bx + Math.sin(s * 3.1 + seed) * 26 * sc + lean * s * 170 * sc, by - s * 270 * sc]); }
  const th = (i: number) => (15 - i * 1.5) * sc;
  const tl = trunk.map(([a, b], i) => [a - th(i), b] as Pt), tr = trunk.map(([a, b], i) => [a + th(i), b] as Pt);
  const out: React.ReactNode[] = [];
  if (fills) out.push(<path key="tk" d={poly(tl.concat(tr.slice().reverse()))} fill={o.bark ?? PAL.woodD} />);
  const pads: [number, number, number][] = [];
  trunk.forEach(([a, b], i) => {
    if (i < (o.minI ?? 2)) return;
    const side = (i + seed) % 2 ? 1 : -1, len = (60 + R() * 70) * sc, ex = a + side * len, ey = b - (10 + R() * 25) * sc;
    if (fills) out.push(<path key={"bf" + i} d={`M${a} ${b}Q${a + side * len * 0.5} ${b + 8 * sc} ${ex} ${ey}`} fill="none" stroke={o.bark ?? PAL.woodD} strokeWidth={7 * sc} strokeLinecap="round" />);
    if (lines) out.push(<path key={"bl" + i} d={`M${a} ${b - 3 * sc}Q${a + side * len * 0.5} ${b + 5 * sc} ${ex} ${ey - 3 * sc}`} fill="none" stroke={PAL.sumi} strokeWidth={lw * 0.7} />);
    pads.push([ex, ey, (34 + R() * 18) * sc]);
  });
  pads.push([trunk[7][0], trunk[7][1] - 6 * sc, 48 * sc]);
  (o.extra ?? []).forEach((c) => pads.push([bx + c[0] * sc, by + c[1] * sc, c[2] * sc]));
  pads.sort((p, q) => p[1] - q[1]).forEach(([cx, cy, r], pi) => {
    const n = Math.max(3, Math.round(r / 16)), top: Pt[] = [], wdt = r * 1.35, ht = r * 0.42;
    for (let i = 0; i <= n; i++) { const u = i / n, X = cx - wdt + u * 2 * wdt; top.push([X, cy - ht * Math.pow(Math.sin(u * Math.PI), 0.7) * (0.8 + R() * 0.3)]); }
    const bot: Pt[] = [[cx + wdt, cy + ht * 0.12], [cx + wdt * 0.3, cy + ht * 0.22], [cx - wdt * 0.4, cy + ht * 0.18], [cx - wdt, cy + ht * 0.1]];
    if (fills) {
      let d = `M${top[0][0]} ${top[0][1]}`;
      for (let i = 1; i <= n; i++) { const p0 = top[i - 1], p1 = top[i]; d += `Q${(p0[0] + p1[0]) / 2} ${Math.min(p0[1], p1[1]) - r * 0.16} ${p1[0]} ${p1[1]}`; }
      d += bot.map((q) => `L${q[0]} ${q[1]}`).join("") + "Z";
      out.push(<path key={"pf" + pi} d={d} fill={o.needle ?? PAL.pine} />);
    }
    if (lines) {
      let d = "";
      for (let i = 1; i <= n; i++) {
        const p0 = top[i - 1], p1 = top[i], mx = (p0[0] + p1[0]) / 2, my = Math.min(p0[1], p1[1]) - r * 0.16, base = [mx, my + r * 0.34];
        for (let k = 0; k <= 8; k++) { const u = k / 8, ex = lerp(p0[0], p1[0], u), ey = lerp(p0[1], p1[1], u) - Math.sin(u * Math.PI) * r * 0.16; d += `M${base[0]} ${base[1]}L${lerp(base[0], ex, 0.92)} ${lerp(base[1], ey, 0.92)}`; }
      }
      out.push(<path key={"pn" + pi} d={d} fill="none" stroke={PAL.sumi} strokeWidth={lw * 0.5} strokeLinecap="round" />);
      out.push(<path key={"pb" + pi} d={poly(bot.slice().reverse(), false)} fill="none" stroke={PAL.sumi} strokeWidth={lw * 0.9} strokeLinecap="round" />);
    }
  });
  if (lines) {
    out.push(<path key="ctl" d={carve(tl, lw * 1.2, { taper: [0, 0.3], seed: 8 })} fill={PAL.sumi} />);
    out.push(<path key="ctr" d={carve(tr, lw * 1.2, { taper: [0, 0.3], seed: 9 })} fill={PAL.sumi} />);
    let d = "";
    for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) {
      const a = trunk[i], b = trunk[i + 1], u = (k + 0.5) / 3, px = lerp(a[0], b[0], u) + (R() - 0.5) * th(i), py = lerp(a[1], b[1], u), r = 4 * sc;
      d += `M${px + r * Math.cos(Math.PI * 0.1)} ${py + r * Math.sin(Math.PI * 0.1)}A${r} ${r} 0 0 1 ${px + r * Math.cos(Math.PI * 0.9)} ${py + r * Math.sin(Math.PI * 0.9)}`;
    }
    out.push(<path key="bark" d={d} fill="none" stroke={PAL.sumi} strokeWidth={lw * 0.45} />);
  }
  return <g>{out}</g>;
};

// ———— 岩 ————
/** 岩：块面 + 皴线。fill 色版里画，lines 墨线版里画 */
export const Rock: React.FC<{ pts: Pt[]; fill?: string; face?: string; facets?: Pt[][]; lines?: boolean; lw?: number; seed?: number }> = ({ pts, fill, face, facets = [], lines, lw = 2.6, seed = 1 }) => {
  const id = useUid();
  return (
    <g>
      <defs><clipPath id={id}><path d={poly(pts)} /></clipPath></defs>
      {fill ? <path d={poly(pts)} fill={fill} /> : null}
      {face ? <g clipPath={`url(#${id})`}>{facets.map((f, i) => <path key={i} d={poly(f)} fill={face} />)}</g> : null}
      {lines ? (
        <g fill={PAL.sumi}>
          <path d={carve(wob(pts, 2, seed), lw * 1.2, { closed: true, jit: 0.35, seed })} />
          {facets.map((f, i) => <path key={i} d={carve(f.slice(0, 3), lw * 0.8, { taper: [0.2, 0.6], seed: i + 3 })} />)}
        </g>
      ) : null}
    </g>
  );
};

// ———— 雨 ————
export type RainSet = [angle: number, count: number, width: number, color: string, alpha: number];
/** 雨：两组角度略不同的细直线，每秒 12 格换位。t 秒，rect [x0,y0,x1,y1] */
export const Rain: React.FC<{ t: number; rect: [number, number, number, number]; sets?: RainSet[] }> = ({ t, rect, sets }) => {
  const k = Math.floor(q12(t) * 12), R = mulberry(1000 + k), [x0, y0, x1, y1] = rect;
  const S: RainSet[] = sets ?? [[-1.34, 260, 2.1, PAL.sumi, 0.55], [-1.22, 140, 1.4, PAL.greyD, 0.45]];
  return (
    <g>
      {S.map(([ang, n, lw, col, a], si) => {
        const dx = Math.cos(ang), dy = Math.sin(ang);
        let d = "";
        for (let i = 0; i < n; i++) { const L = 70 + R() * 190, px = x0 + R() * (x1 - x0 + 200), py = y0 + R() * (y1 - y0 + L); d += `M${px.toFixed(1)} ${py.toFixed(1)}L${(px - dx * L).toFixed(1)} ${(py - dy * L).toFixed(1)}`; }
        return <path key={si} d={d} stroke={rgba(col, a)} strokeWidth={lw} fill="none" />;
      })}
    </g>
  );
};

// ———— 雁 ————
/** 一只雁（小 V 形剪影），flap -0.4～1 */
export const Goose: React.FC<{ x: number; y: number; s?: number; flap?: number }> = ({ x: px, y: py, s = 1.25, flap = 0 }) => {
  const f = flap * 5 * s;
  const d = `M${px - 9 * s} ${py - 2 * s - f}Q${px - 3 * s} ${py - s} ${px} ${py + 1.2 * s}Q${px + 3 * s} ${py - s} ${px + 9 * s} ${py - 2 * s - f}Q${px + 3 * s} ${py + 0.6 * s} ${px} ${py + 2.6 * s}Q${px - 3 * s} ${py + 0.6 * s} ${px - 9 * s} ${py - 2 * s - f}Z`;
  return <path d={d} fill={PAL.sumi} />;
};
/** 雁阵：V 字排开，tq 用 q8(t)，u 0～1 为飞行进度（从 from 飞到 to） */
export const Geese: React.FC<{ tq: number; u: number; from: Pt; to: Pt; n?: number; s?: number }> = ({ tq, u, from, to, n = 7, s = 1.25 }) => {
  const mid = (n - 1) / 2;
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const off = Math.abs(i - mid);
        return <Goose key={i} x={lerp(from[0], to[0], u) + off * 34 + i * 2} y={lerp(from[1], to[1], u) + off * 18 + Math.sin(u * 6 + i) * 3} s={s} flap={Math.sin(tq * 9 + i) > 0 ? 1 : -0.4} />;
      })}
    </g>
  );
};

// ———— 浪爪 ————
export type ClawStyle = { fill: string; ink: string; lw: number };
/** 分形浪爪：大爪在中段分出 2～3 个小爪，小爪再分叉，爪尖向内勾。depth 0～2 */
export const clawPaths = (bx: number, by: number, ang: number, len: number, wid: number, curl: number, depth: number, R: () => number, out: { d: string; depth: number }[] = []) => {
  const n = 12, split = depth > 0 ? 0.55 + R() * 0.15 : 1, sp: Pt[] = [[bx, by]];
  let px = bx, py = by;
  const cv = depth === 2 ? curl * 0.3 : depth === 1 ? curl * 0.75 : curl * 1.25;
  const angAt = (s: number) => ang + cv * Math.pow(s, 2.2) * 3.2;
  for (let i = 1; i <= n; i++) { const s = (i / n) * split, a = angAt(s); px += (Math.cos(a) * len * split) / n; py += (Math.sin(a) * len * split) / n; sp.push([px, py]); }
  const Lp: Pt[] = [], Rp: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * split, q = sp[i], q2 = sp[Math.min(n, i + 1)], q1 = sp[Math.max(0, i - 1)];
    let dx = q2[0] - q1[0], dy = q2[1] - q1[1];
    const dd = Math.hypot(dx, dy) || 1; dx /= dd; dy /= dd;
    const w = wid * 0.5 * (depth === 2 ? (s < 0.16 ? 0.4 + (s / 0.16) * 0.6 : 1 - (s - 0.16) * 0.6) : depth > 0 ? 1 - s * 0.55 : s < 0.2 ? 0.8 + s : Math.pow((1 - s) / 0.8, 0.9));
    Lp.push([q[0] - dy * w, q[1] + dx * w]); Rp.push([q[0] + dy * w, q[1] - dx * w]);
  }
  out.push({ d: poly(Lp.concat(Rp.reverse())), depth });
  if (depth > 0) {
    const kids = depth === 2 ? 3 : 2 + (R() < 0.5 ? 1 : 0), aS = angAt(split);
    for (let k = 0; k < kids; k++) {
      const off = (k - (kids - 1) / 2) * 0.5 + 0.2 + (R() - 0.5) * 0.15;
      clawPaths(px, py, aS + off, len * (0.62 + R() * 0.14), wid * 0.66, curl * (1.1 + R() * 0.3), depth - 1, R, out);
    }
    const r = wid * 0.5 * 0.48;
    out.push({ d: `M${px - r} ${py}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, depth: -1 });
  }
  return out;
};
/** 一只浪爪（白填 + 普鲁士蓝描边） */
export const Claw: React.FC<{ x: number; y: number; ang: number; len: number; wid: number; curl?: number; depth?: number; seed?: number; style?: Partial<ClawStyle> }> = ({ x, y, ang, len, wid, curl = 1.1, depth = 2, seed = 1, style }) => {
  const st: ClawStyle = { fill: PAL.white, ink: PAL.prusD, lw: 2.2, ...style };
  const parts = clawPaths(x, y, ang, len, wid, curl, depth, mulberry(seed));
  return (
    <g>
      {parts.map((p, i) => p.depth < 0
        ? <path key={i} d={p.d} fill={st.fill} />
        : <path key={i} d={p.d} fill={st.fill} stroke={st.ink} strokeWidth={st.lw * (p.depth > 0 ? 1 : 0.85)} strokeLinejoin="round" />)}
    </g>
  );
};

// ———— 小动作 ————
/** 热气：几缕白色卷曲上升（tq 用 q8(t)） */
export const Steam: React.FC<{ x: number; y: number; tq: number; n?: number; sc?: number }> = ({ x: bx, y: by, tq, n = 3, sc = 1 }) => (
  <g strokeLinecap="round" fill="none">
    {Array.from({ length: n }, (_, i) => {
      const ph = (tq * 0.45 + i / n) % 1, y0 = by - ph * 150 * sc, a = Math.sin(ph * Math.PI) * 0.8;
      return <path key={i} d={`M${bx + Math.sin(ph * 6 + i) * 8 * sc} ${y0}C${bx + 22 * sc} ${y0 - 25 * sc} ${bx - 22 * sc} ${y0 - 45 * sc} ${bx + Math.sin(ph * 5 + i * 2) * 14 * sc} ${y0 - 70 * sc}`} stroke={rgba(PAL.white, a)} strokeWidth={(9 - ph * 5) * sc} />;
    })}
  </g>
);
/** 一片五裂的红叶 */
export const Leaf: React.FC<{ x: number; y: number; r: number; a?: number; color?: string }> = ({ x, y, r, a = 0, color = PAL.beni }) => {
  const pts: Pt[] = [];
  for (let i = 0; i < 5; i++) {
    const t0 = -Math.PI / 2 + (i - 2) * 0.62;
    pts.push([Math.cos(t0) * r, Math.sin(t0) * r]);
    if (i < 4) pts.push([Math.cos(t0 + 0.31) * r * 0.45, Math.sin(t0 + 0.31) * r * 0.45]);
  }
  pts.push([0, r * 0.15]);
  return (
    <g transform={`translate(${x} ${y}) rotate(${(a * 180) / Math.PI})`}>
      <path d={poly(pts)} fill={color} stroke={PAL.sumi} strokeWidth={1.3} />
      <path d={`M0 ${r * 0.15}L0 ${r * 0.6}`} stroke={PAL.sumi} strokeWidth={1.3} />
    </g>
  );
};
/** 太阳：红色圆 + 墨线（色和线分版画：part="fill" 放红版，part="line" 放墨线版） */
export const Sun: React.FC<{ x: number; y: number; r: number; part?: "fill" | "line" | "both" }> = ({ x, y, r, part = "both" }) => (
  <g>
    {part !== "line" ? <circle cx={x} cy={y} r={r} fill={PAL.beni} /> : null}
    {part !== "fill" ? <circle cx={x} cy={y} r={r} fill="none" stroke={PAL.sumi} strokeWidth={1.6} /> : null}
  </g>
);
/** 远树带：地平线上一条起伏的剪影 */
export const TreeLine: React.FC<{ x0: number; x1: number; y: number; amp?: number; color?: string; seed?: number; depth?: number }> = ({ x0, x1, y, amp = 12, color = PAL.greenD, seed = 0, depth = 16 }) => {
  const p: Pt[] = [[x0, y + depth]];
  for (let X = x0; X <= x1; X += 14) p.push([X, y - 3 - Math.abs(Math.sin(X * 0.05 + seed)) * amp * 0.6 - vnoise(X * 0.015 + seed) * amp]);
  p.push([x1, y + depth]);
  return <path d={poly(p)} fill={color} />;
};
/** 水纹：成排的短波浪线，按 8 格/秒漂移 */
export const Ripples: React.FC<{ y0: number; rows?: number; W: number; tq: number; color?: string; lw?: number }> = ({ y0, rows = 26, W, tq, color = rgba(PAL.prusL, 0.8), lw = 2.2 }) => {
  let d = "";
  for (let i = 0; i < rows; i++) {
    const y = y0 + i * 15 + i * i * 0.45, sc = 0.5 + i * 0.06, ph = tq * 40 * sc + i * 97;
    for (let X = -60 + (((ph % 180) + 180) % 180); X < W + 100; X += 180 * sc)
      d += `M${X.toFixed(1)} ${y.toFixed(1)}q${30 * sc} ${-6 * sc} ${60 * sc} 0q${30 * sc} ${5 * sc} ${55 * sc} 0`;
  }
  return <path d={d} stroke={color} strokeWidth={lw} fill="none" strokeLinecap="round" />;
};
