// 丝印旅行海报 · 印刷道具：刮板、网版、湿墨反光、木工作台、定位胶带、纸影
import React, { useMemo } from "react";
import { PathB, Pt } from "./paths";
import { TABLE, hash, lerp, mix, mulberry } from "./theme";
import { useUid } from "./Ink";

const pathOf = (pts: Pt[], closed = true) => new PathB().poly(pts, closed).d;

export type Bead = { t0: number; t1: number; color: string };
export type SqueegeeProps = {
  /** 刀口两端（当前坐标系） */
  a: Pt; b: Pt;
  /** 前进方向的单位向量 */
  lead: Pt;
  /** 单色墨珠；分色刮用 beads */
  color?: string;
  /** 分色刮（split fountain）：沿刀口 0..1 分段的墨珠 */
  beads?: Bead[];
  /** 墨珠滚动相位（随位置变，常用 前沿位置/30） */
  roll?: number;
  /** 露出多少木柄 0..1（特写里斜刮时设 0，避免把画面劈开） */
  handle?: number;
  scale?: number; seed?: number; opacity?: number;
};
/** 刮板（俯视）：橡胶刀口 + 木柄 + 金属端盖，刀口前一条圆润的湿墨珠（亮半边、暗下沿、滚动高光、粘稠拉丝） */
export const Squeegee: React.FC<SqueegeeProps> = ({ a, b, lead, color = "#333", beads, roll = 0, handle = 1, scale: s = 1, seed: sd = 0, opacity = 1 }) => {
  const B = beads || [{ t0: 0, t1: 1, color }];
  const ux = b[0] - a[0], uy = b[1] - a[1], L = Math.hypot(ux, uy), tx = ux / L, ty = uy / L;
  const [nx, ny] = lead, hd = handle;
  const pt = (t: number, d: number): Pt => [a[0] + tx * L * t + nx * d * s, a[1] + ty * L * t + ny * d * s];
  const ext = 18 / L, back = -30 * hd;
  const W0 = 24;
  const wAt = (t: number) => W0 * (0.82 + 0.18 * Math.sin(t * 9 + sd) + 0.08 * Math.sin(t * 31 + sd * 2));
  const ang = (Math.atan2(ty, tx) * 180) / Math.PI;
  const els: React.ReactNode[] = [];
  // 投影
  els.push(<path key="sh" d={pathOf([pt(-ext, back - 4), pt(1 + ext, back - 4), pt(1 + ext, 6), pt(-ext, 6)])} fill="#000" opacity={0.2} transform={`translate(${-nx * 6 * s + 8 * s} ${-ny * 6 * s + 10 * s})`} />);
  B.forEach((bd, bi) => {
    const n = Math.max(12, Math.ceil(((bd.t1 - bd.t0) * L) / 6));
    const line = (k: number, off = 0) => { const r: Pt[] = []; for (let i = 0; i <= n; i++) { const t = lerp(bd.t0, bd.t1, i / n); r.push(pt(t, 3 + wAt(t) * k + off)); } return r; };
    const band = (k0: number, k1: number, o1 = 0) => pathOf(line(k0).concat(line(k1, o1).reverse()));
    const body = band(0, 1);
    els.push(<path key={`bs${bi}`} d={body} fill="#000" opacity={0.22} transform={`translate(${5 * s} ${7 * s})`} />);
    els.push(<path key={`b${bi}`} d={body} fill={bd.color} />);
    els.push(<path key={`bl${bi}`} d={band(0.12, 0.5)} fill={mix(bd.color, "#ffffff", 0.22)} />);
    els.push(<path key={`bd${bi}`} d={band(0.72, 1, -0.5)} fill={mix(bd.color, "#000000", 0.18)} />);
    els.push(<path key={`be${bi}`} d={pathOf(line(1, -1.4), false)} fill="none" stroke={mix(bd.color, "#000000", 0.28)} strokeWidth={3.2 * s} strokeLinecap="round" strokeLinejoin="round" />);
    els.push(<path key={`bh${bi}`} d={pathOf(line(0.32), false)} fill="none" stroke="rgba(255,255,255,.42)" strokeWidth={2.4 * s} strokeLinecap="round" />);
    const span = (bd.t1 - bd.t0) * L, gap = 46;
    for (let q = (((roll * 60) % gap) + gap) % gap, k = 0; q < span; q += gap, k++) {
      const t = bd.t0 + q / L, p = pt(t, 3 + wAt(t) * 0.3), r = (2.2 + 1.2 * hash(Math.floor(q / gap) + sd)) * s;
      els.push(<ellipse key={`g${bi}-${k}`} cx={p[0]} cy={p[1]} rx={r * 1.8} ry={r} fill="rgba(255,255,255,.75)" transform={`rotate(${ang} ${p[0]} ${p[1]})`} />);
    }
    const ns = Math.max(1, Math.round(span / 70));
    for (let k = 0; k < ns; k++) {
      const h = hash(k * 7.3 + sd), t = lerp(bd.t0, bd.t1, (k + 0.25 + 0.5 * h) / ns);
      const len = 5 + 7 * (0.5 + 0.5 * Math.sin(roll * 0.9 + k * 2.1 + sd)), w0 = 4.5, base = 3 + wAt(t) - 3;
      const q = (dt: number, d: number) => pt(t + (dt * s) / L, d);
      const P0 = q(-w0, base), P1 = q(w0, base), P2 = q(0.8, base + len), P3 = q(-0.8, base + len), C0 = q(-1.2, base + len * 0.45), C1 = q(1.2, base + len * 0.45), D = q(0, base + len + 1.4);
      els.push(<path key={`s${bi}-${k}`} d={new PathB().moveTo(...P0).quadTo(C0[0], C0[1], P3[0], P3[1]).lineTo(...P2).quadTo(C1[0], C1[1], P1[0], P1[1]).close().d} fill={bd.color} />);
      els.push(<circle key={`sd${bi}-${k}`} cx={D[0]} cy={D[1]} r={2.2 * s} fill={bd.color} />);
    }
  });
  // 橡胶刀口
  els.push(<path key="bl" d={pathOf([pt(-ext * 0.6, -2), pt(1 + ext * 0.6, -2), pt(1 + ext * 0.6, 4), pt(-ext * 0.6, 4)])} fill="#23201E" />);
  els.push(<path key="bl2" d={pathOf([pt(-ext * 0.6, 2.2), pt(1 + ext * 0.6, 2.2), pt(1 + ext * 0.6, 4), pt(-ext * 0.6, 4)])} fill="#57524C" />);
  if (hd > 0) {
    els.push(<path key="w" d={pathOf([pt(-ext, back), pt(1 + ext, back), pt(1 + ext, -2), pt(-ext, -2)])} fill="#C48A52" />);
    els.push(<path key="w2" d={pathOf([pt(-ext, back), pt(1 + ext, back), pt(1 + ext, back + 5 * hd), pt(-ext, back + 5 * hd)])} fill="#D9A56C" />);
    for (let k = 0; k < 5; k++) {
      const d = back + 6 + (k * (-back - 8)) / 5, ln: Pt[] = [];
      for (let i = 0; i <= 30; i++) { const t = -ext + ((1 + 2 * ext) * i) / 30; ln.push(pt(t, d + Math.sin(t * 9 + k * 2) * 1.2)); }
      els.push(<path key={`wg${k}`} d={pathOf(ln, false)} fill="none" stroke="rgba(90,50,20,.35)" strokeWidth={1.1 * s} />);
    }
    for (const [k, t] of [-ext, 1 + ext - 6 / L].entries()) els.push(<path key={`cap${k}`} d={pathOf([pt(t, back), pt(t + 6 / L, back), pt(t + 6 / L, -2), pt(t, -2)])} fill="#9A958B" />);
  }
  return <g opacity={opacity}>{els}</g>;
};

export type ScreenFrameProps = {
  box: [number, number, number, number];
  /** 抬起 0..1：以上沿为铰链纵向压缩，影子变大（约 0.4 s） */
  lift?: number;
  /** 铝框宽 */
  frame?: number;
  /** 网纱底色、网格线色、网格间距 */
  mesh?: string; meshLine?: string; meshStep?: number;
  /** 感光胶：不印的地方一层半透明蓝绿胶膜（evenodd 的 d） */
  emulsion?: string; emulsionAlpha?: number;
  tape?: string;
};
/** 网版（俯视）：铝框 + 网纱 + 感光胶 + 蓝色封边胶带。影子是一圈环形（不是整块矩形） */
export const ScreenFrame: React.FC<ScreenFrameProps> = ({ box, lift = 0, frame: fw = 34, mesh = "rgba(236,214,128,.20)", meshLine = "rgba(120,100,40,.07)", meshStep = 6, emulsion, emulsionAlpha = 0.16, tape = "#3C6E9E" }) => {
  const [x, y, w, h] = box, k = 1 - 0.55 * lift, sh = 26 * lift + 6;
  const pid = useUid("mesh"), cid = useUid("win");
  const ring = (x0: number, y0: number, w0: number, h0: number, f: number) => new PathB().rect(x0, y0, w0, h0).rect(x0 + f, y0 + f, w0 - f * 2, h0 - f * 2).d;
  return (
    <g transform={`translate(0 ${y}) scale(1 ${k}) translate(0 ${-y})`}>
      <defs>
        <pattern id={pid} patternUnits="userSpaceOnUse" width={meshStep} height={meshStep} x={x + fw} y={y + fw}>
          <path d={`M0 0V${meshStep}M0 0H${meshStep}`} stroke={meshLine} strokeWidth={0.35} fill="none" />
        </pattern>
        <clipPath id={cid}><rect x={x + fw} y={y + fw} width={w - fw * 2} height={h - fw * 2} /></clipPath>
      </defs>
      <path d={ring(x + sh * 0.6, y + sh, w, h, fw)} fillRule="evenodd" fill="#000" opacity={0.22 + 0.1 * lift} />
      {lift > 0 && <rect x={x + sh * 0.6 + fw} y={y + sh + fw} width={w - fw * 2} height={h - fw * 2} fill="#000" opacity={0.12 * lift} />}
      <g clipPath={`url(#${cid})`}>
        <rect x={x} y={y} width={w} height={h} fill={mesh} />
        <rect x={x} y={y} width={w} height={h} fill={`url(#${pid})`} />
        {emulsion && <path d={emulsion} fillRule="evenodd" fill="#2E6F78" opacity={emulsionAlpha} />}
      </g>
      <path d={ring(x, y, w, h, fw)} fillRule="evenodd" fill="#B7B2A6" />
      <path d={ring(x + fw - 6, y + fw - 6, w - fw * 2 + 12, h - fw * 2 + 12, 6)} fillRule="evenodd" fill="#8E897E" />
      <rect x={x} y={y} width={w} height={5} fill="#D6D1C4" />
      <g fill={tape}>
        <rect x={x + fw} y={y + fw} width={w - fw * 2} height={10} />
        <rect x={x + fw} y={y + h - fw - 10} width={w - fw * 2} height={10} />
        <rect x={x + fw} y={y + fw} width={10} height={h - fw * 2} />
        <rect x={x + w - fw - 10} y={y + fw} width={10} height={h - fw * 2} />
      </g>
    </g>
  );
};

/** 湿墨反光：刚刮过的墨面在刮板后面亮一截（宽 420 单位），随刮板走、在约 0.8 s 内变哑。amount 0..1 */
export const WetSheen: React.FC<{ box: [number, number, number, number]; front: number; dir?: "right" | "down"; amount: number }> = ({ box, front, dir = "right", amount }) => {
  const id = useUid("wet");
  if (amount <= 0) return null;
  const [x, y, w, h] = box, horiz = dir === "right";
  const len = 420;
  const r = horiz ? { x: Math.max(x, front - len), y, width: Math.max(0, Math.min(front, x + w) - Math.max(x, front - len)), height: h } : { x, y: Math.max(y, front - len), width: w, height: Math.max(0, Math.min(front, y + h) - Math.max(y, front - len)) };
  return (
    <g opacity={amount}>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={horiz ? front - len : 0} y1={horiz ? 0 : front - len} x2={horiz ? front : 0} y2={horiz ? 0 : front}>
          <stop offset="0" stopColor="rgb(255,250,235)" stopOpacity={0} />
          <stop offset="0.6" stopColor="rgb(255,250,235)" stopOpacity={0.08} />
          <stop offset="1" stopColor="rgb(255,250,235)" stopOpacity={0.34} />
        </linearGradient>
      </defs>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <rect {...r} fill={`url(#${id})`} />
    </g>
  );
};

type Box = [number, number, number, number];
/** 旧木工作台：平涂木板（170 单位宽）+ 板缝 + 木纹 + 木节 + 干墨渍 + 撕下的旧胶带。avoid 里的区域（纸放的地方）不落墨渍；inks 是墨渍可用的颜色 */
export const PrintTable: React.FC<{ area?: Box; avoid?: Box[]; inks?: string[]; seed?: number }> = ({ area = [-2200, -1400, 4400, 4000], avoid = [], inks = ["#E4683F", "#1C2A33", "#F2C14A", "#4C8753", "#7C3E5F"], seed = 21 }) => {
  const els = useMemo(() => {
    const r = mulberry(seed), [x0, y0, W, H] = area, x1 = x0 + W, y1 = y0 + H, ph = 170, out: React.ReactNode[] = [];
    out.push(<rect key="base" x={x0} y={y0} width={W} height={H} fill={TABLE.base} />);
    for (let y = y0, k = 0; y < y1; y += ph, k++) {
      const grain = new PathB(), knots = new PathB();
      for (let g = 0; g < 7; g++) {
        const gy = y + 14 + g * 22 + r() * 8, amp = 3 + r() * 5, f = 0.002 + r() * 0.003, p0 = r() * 6;
        grain.moveTo(x0, gy); for (let x = x0; x <= x1; x += 40) grain.lineTo(x, gy + amp * Math.sin(x * f + p0) + 2 * Math.sin(x * f * 3.7));
      }
      for (let q = 0; q < 3; q++) knots.ellipse(x0 + r() * W, y + 30 + r() * (ph - 60), 22 + r() * 18, 7 + r() * 5);
      out.push(<rect key={`p${k}`} x={x0} y={y} width={W} height={ph} fill={TABLE.tones[k % TABLE.tones.length]} />);
      out.push(<rect key={`g${k}`} x={x0} y={y} width={W} height={5} fill="rgba(35,22,12,.55)" />);
      out.push(<rect key={`h${k}`} x={x0} y={y + 5} width={W} height={3} fill="rgba(255,230,190,.07)" />);
      out.push(<path key={`gr${k}`} d={grain.d} fill="none" stroke="rgba(40,24,12,.22)" strokeWidth={2} />);
      out.push(<path key={`kn${k}`} d={knots.d} fill="rgba(40,24,12,.25)" />);
    }
    const hit = (x: number, y: number) => avoid.some(([ax, ay, aw, ah]) => x > ax - 60 && x < ax + aw + 60 && y > ay - 60 && y < ay + ah + 60);
    const spot = () => { let x = 0, y = 0, n = 0; do { x = x0 + 300 + r() * (W - 600); y = y0 + 200 + r() * (H - 400); n++; } while (hit(x, y) && n < 30); return [x, y]; };
    for (let i = 0; i < 12; i++) {
      const [x, y] = spot(), col = inks[(r() * inks.length) | 0], R = 50 + r() * 70, m = 11, pts: Pt[] = [];
      for (let j = 0; j < m; j++) { const a = (j / m) * 6.283, rr = R * (0.65 + 0.5 * r()) * (j % 3 === 0 ? 1.3 : 1); pts.push([x + Math.cos(a) * rr * 1.25, y + Math.sin(a) * rr * 0.8]); }
      const p = new PathB();
      pts.forEach((q, j) => { const nq = pts[(j + 1) % m]; if (!j) p.moveTo((q[0] + nq[0]) / 2, (q[1] + nq[1]) / 2); else p.quadTo(q[0], q[1], (q[0] + nq[0]) / 2, (q[1] + nq[1]) / 2); });
      p.quadTo(pts[0][0], pts[0][1], (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2).close();
      if (r() < 0.45) p.ellipse(x + R * 1.6, y + (r() - 0.5) * R, 4 + r() * 6, 4 + r() * 6);
      if (r() < 0.35) p.rect(x - R * 2.4, y - 5, R * 1.8, 10 + r() * 6);
      out.push(<path key={`st${i}`} d={p.d} fill={mix(col, TABLE.base, 0.45)} opacity={0.7} />);
      out.push(<path key={`sl${i}`} d={p.d} fill="rgba(255,255,255,.25)" opacity={0.35} transform="translate(-2 -2)" />);
    }
    for (let i = 0; i < 9; i++) {
      const [x, y] = spot(), w = 60 + r() * 120, h = 22 + r() * 8, a = (r() - 0.5) * 0.6, torn = r() < 0.6, dirty = r() < 0.5;
      const p = new PathB().moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2);
      if (torn) for (let k = 0; k <= 5; k++) p.lineTo(w / 2 + (k % 2 ? -6 : 3), -h / 2 + (h * k) / 5); else p.lineTo(w / 2, h / 2);
      p.lineTo(-w / 2, h / 2).close();
      out.push(
        <g key={`t${i}`} transform={`translate(${x} ${y}) rotate(${(a * 180) / Math.PI})`}>
          <path d={p.d} fill={dirty ? "rgba(205,184,140,.75)" : "rgba(222,204,160,.8)"} />
          {dirty && <rect x={-w / 2 + 6} y={-3} width={w * 0.5} height={5} fill="rgba(60,40,25,.25)" />}
        </g>,
      );
    }
    return out;
  }, [area.join(","), avoid.map((b) => b.join(",")).join(";"), inks.join(","), seed]);
  return <g>{els}</g>;
};

/** 定位胶带：纸四角外的 L 形米黄胶带 */
export const RegTape: React.FC<{ x: number; y: number; w: number; h: number }> = ({ x, y, w, h }) => {
  const L = 60, th = 16, rs: React.ReactNode[] = [];
  ([[x, y, -1, -1], [x + w, y, 1, -1], [x, y + h, -1, 1], [x + w, y + h, 1, 1]] as const).forEach(([px, py, sx, sy], i) => {
    rs.push(<rect key={`a${i}`} x={Math.min(px, px + sx * L)} y={py + (sy < 0 ? -th : 0) - sy * 2} width={L} height={th} />);
    rs.push(<rect key={`b${i}`} x={px + (sx < 0 ? -th : 0) - sx * 2} y={Math.min(py, py + sy * L)} width={th} height={L} />);
  });
  return <g fill="#D9C38A">{rs}</g>;
};
/** 纸张落在台面/墙上的影子（右下错开 8,12） */
export const SheetShadow: React.FC<{ x: number; y: number; w: number; h: number; a?: number; color?: string }> = ({ x, y, w, h, a = 0.3, color = "#000" }) => (
  <rect x={x + 8} y={y + 12} width={w} height={h} fill={color} opacity={a} />
);
