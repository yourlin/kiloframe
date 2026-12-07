// 木刻版画组件库 · 常用景物（从旧示范片的山谷里抽出来的通用道具）：山峰、房子、松树、天空、地面
// 都返回"建一次、每帧 draw(m, t)"的对象，坐标是版面坐标。reveal 给了就按时间刻出来，不给就是已经刻好。
import { clamp, mulberry, Pt, Poly } from "./lib";
import { drawStrokes, mkStroke, resample, Stroke } from "./knife";
import { Region, hatch, light, Reveal, Vec3 } from "./hatch";
import { shape, cutAlong, rect, Shape } from "./carve";

export type Drawable = { draw: (m: CanvasRenderingContext2D, t?: number) => void };

/** 一座山峰：受光的左坡宽刀斜排（顺坡向下），背光的右坡几乎不刻；白边隔开前后山 */
export function peak(px: number, py: number, hw: number, base: number, o: { lit?: number; dark?: number; sp?: number; seed?: number; reveal?: Reveal | null; kind?: "v" | "u" } = {}): Shape {
  const lit = o.lit ?? 0.95, dark = o.dark ?? 0.1, seed = o.seed ?? 1, r = mulberry(seed);
  const Lp: Pt[] = [[px, py]], Rp: Pt[] = [[px, py]];
  const nl = 6;
  for (let k = 1; k <= nl; k++) {
    const u = k / nl;
    Lp.push([px - hw * u + (r() - 0.5) * 26, py + (base - py) * Math.pow(u, 1.25) + (r() - 0.5) * 18]);
    Rp.push([px + hw * u * 1.1 + (r() - 0.5) * 26, py + (base - py) * Math.pow(u, 1.15) + (r() - 0.5) * 18]);
  }
  const poly: Poly = [...Lp.reverse(), ...Rp.slice(1), [px + hw * 1.1, base + 60], [px - hw, base + 60]];
  const spine = (y: number) => px + 30 * clamp((y - py) / (base - py)) ** 2 + 8 * Math.sin(y * 0.05);
  const tone = () => (x: number, y: number) => {
    const u = clamp((y - py) / (base - py)), sx = spine(y);
    if (x < sx) return clamp(lit - 0.6 * u * u + 0.12 * Math.sin(x * 0.04 - y * 0.06) * u);
    return clamp(dark + 0.6 * Math.max(0, Math.sin((x - sx) * 0.05 + y * 0.025) - 0.8) * (1 - u));
  };
  const dir = (x: number, y: number) => (x < spine(y) ? Math.PI - 0.7 + 0.15 * Math.sin(y * 0.01) : 0.62);
  return shape([poly], { tone, dir, sp: o.sp ?? 8, lo: 0.3, hi: 0.95, halo: 4, seed, seg: [24, 100], jit: 0.06, res: 3, reveal: o.reveal, kind: o.kind ?? "v" });
}

/** 天空：横向刀线，越近地平线越密越宽（地平线的亮）。y0..horizon */
export function sky(x0: number, x1: number, y0: number, horizon: number, o: { sp?: number; seed?: number; reveal?: Reveal | null; glow?: number } = {}): Drawable & { strokes: Stroke[] } {
  const reg = new Region([rect(x0, y0, x1 - x0, horizon - y0)], { res: 4 });
  const g = o.glow ?? 2.4;
  const strokes = hatch(reg, {
    reveal: o.reveal, dir: (x) => 0.012 * Math.sin(x * 0.002),
    tone: (x, y) => clamp(0.08 + 0.78 * Math.pow(clamp((y - y0) / (horizon - y0)), g)),
    sp: o.sp ?? 12, lo: 0.22, hi: 1, gamma: 1.2, seed: o.seed ?? 21, seg: [90, 340], gap: [4, 30], jit: 0.05, kind: "v",
  });
  return { strokes, draw: (m, t = 1e9) => drawStrokes(m, strokes, { t }) };
}

/** 白色地面（雪地、沙地、水面）：刻白，再留几道黑的起伏线 */
export function ground(x0: number, x1: number, top: number, bottom: number, o: { sp?: number; seed?: number; reveal?: Reveal | null } = {}): Shape {
  const P: Poly = [[x0, top], ...resample([[x0, top], [x1, top]], 40).map(([x, y]) => [x, y + Math.sin(x * 0.004) * 6] as Pt), [x1, top], [x1, bottom], [x0, bottom]];
  const H = bottom - top;
  return shape([P], {
    white: true, reveal: o.reveal, kind: "v",
    tone: () => (x, y) => { const d = (y - top) / H; return clamp(0.99 - 0.9 * clamp(d) ** 1.1 * (0.55 + 0.45 * Math.sin(x * 0.005 + y * 0.03 + Math.sin(x * 0.011) * 2)) - 0.3 * Math.exp(-((y - top - 14) ** 2) / 160)); },
    dir: (x, y) => 0.05 * Math.sin(x * 0.004 + y * 0.01), sp: o.sp ?? 12, lo: 0.38, hi: 1, gamma: 1.1, seed: o.seed ?? 8, seg: [30, 160], gap: [14, 70], res: 4,
  });
}

/** 房子：墙（月光平排）、屋顶（刻白的雪顶）、窗（实黑或色版）、烟囱。返回 {draw, windows} */
export function house(x: number, base: number, w: number, h: number, roofH: number, o: { flip?: boolean; seed?: number; light?: Vec3; reveal?: Reveal | null } = {}) {
  const r = mulberry(o.seed ?? 5), flip = !!o.flip, L = o.light ?? light(-0.55, -0.6, 0.58);
  const wall: Poly = [[x, base], [x, base - h], [x + w, base - h], [x + w, base]];
  const ov = 14;
  const roof: Poly = [[x - ov, base - h + 4], [x + w * (flip ? 0.38 : 0.62), base - h - roofH], [x + w + ov, base - h + 4], [x + w + ov, base - h + 18], [x - ov, base - h + 18]];
  const wins: Poly[] = [];
  const nw = w > 110 ? 2 : 1;
  for (let i = 0; i < nw; i++) wins.push(rect(x + w * (nw === 1 ? 0.5 : 0.3 + 0.4 * i) - 11, base - h * 0.62, 22, 28));
  const rv = o.reveal;
  const sWall = shape([wall], { reveal: rv, light: L, R: 20, amb: 0, k: 0.9, sp: 7, lo: 0.55, hi: 1, dir: 0, halo: 4, seed: 40 + r() * 99, seg: [20, 70], res: 2 });
  const sRoof = shape([roof], { reveal: rv ? { ...rv, t0: rv.t0 + 0.1, t1: rv.t1 + 0.1 } : null, white: true, kind: rv ? "u" : "v", tone: () => (xx, yy) => clamp(0.96 - 0.6 * clamp((yy - (base - h - roofH)) / (roofH + 18)) ** 2 - (flip ? (xx < x + w * 0.38 ? 0 : 0.25) : (xx > x + w * 0.62 ? 0.25 : 0))), dir: flip ? -0.9 : 0.9, sp: 6, lo: 0.5, hi: 1, seed: 60 + r() * 99, seg: [14, 40], res: 2 });
  const eave = cutAlong([[roof[0][0], roof[0][1] + 12], [roof[2][0], roof[2][1] + 12]], { w: 5, kind: "k", seg: [200, 400], seed: 80 });
  return {
    windows: wins,
    draw(m: CanvasRenderingContext2D, t = 1e9) {
      sWall.draw(m, t);
      m.fillStyle = "#000"; m.beginPath(); for (const P of wins) { m.moveTo(P[0][0], P[0][1]); for (const q of P.slice(1)) m.lineTo(q[0], q[1]); m.closePath(); } m.fill();
      sRoof.draw(m, t);
      if (!rv || t > rv.t1) drawStrokes(m, eave);
    },
  };
}

/** 松树：六层枝，受光侧排线，每层上缘一道圆口刀的积雪（snowCaps=false 不要雪） */
export function pine(x: number, base: number, h: number, o: { seed?: number; reveal?: Reveal | null; snowCaps?: boolean } = {}): Drawable {
  const r = mulberry(o.seed ?? 1), tiers = 6, polys: Poly[] = [], caps: Stroke[] = [];
  for (let i = 0; i < tiers; i++) {
    const u = i / tiers, y0 = base - h * (u * 0.82), top = base - h * (u * 0.82 + 0.3), wd = h * 0.3 * (1 - u * 0.75);
    const P: Poly = [[x, top]];
    const nT = 7;
    for (let k = 0; k <= nT; k++) { const f = k / nT; P.push([x + wd * f + (k % 2 ? -4 : 3), top + (y0 - top) * (0.5 + 0.5 * f) + (k % 2 ? -10 : 5)]); }
    for (let k = nT; k >= 0; k--) { const f = k / nT; P.push([x - wd * f + (k % 2 ? 4 : -3), top + (y0 - top) * (0.5 + 0.5 * f) + (k % 2 ? -10 : 5)]); }
    polys.push(P);
    for (const sd of [-1, 1]) {
      const pts: Pt[] = [];
      for (let k = 0; k <= 8; k++) { const f = 0.08 + 0.84 * k / 8; pts.push([x + sd * wd * f, top + (y0 - top) * (0.5 + 0.5 * f) - 3 + (k % 2 ? -5 : 2)]); }
      const s = mkStroke(pts, pts.map((_, k) => (sd < 0 ? 11 : 6) * (1 - k / 10)), { kind: "u", seed: r() * 99 });
      if (o.reveal) { s.t0 = o.reveal.t1 - 0.1 + (caps.length % 12) * 0.04; s.dur = 0.12; }
      caps.push(s);
    }
  }
  const tree = shape([...polys, rect(x - 8, base - 24, 16, 44)], { reveal: o.reveal ? { ...o.reveal, key: (xx, yy) => clamp((base - yy) / h) } : null, tone: () => (xx, yy) => (xx < x ? 0.62 : 0.3) + 0.15 * Math.sin(yy * 0.09), dir: (xx) => (xx < x ? 2.55 : 0.6), sp: 8, lo: 0.38, hi: 1, halo: 5, seed: 200 + (o.seed ?? 1), seg: [10, 30], gap: [2, 6], res: 2 });
  return { draw: (m, t = 1e9) => { tree.draw(m, t); if (o.snowCaps !== false) drawStrokes(m, caps, { t }); } };
}
