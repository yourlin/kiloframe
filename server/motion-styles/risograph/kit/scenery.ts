// 通用布景零件（旧版 scenes.js / scenes2.js 里不属于某个故事的部分）。坐标都是画版像素；
// 尺寸参数按 1080p 写，竖屏或别的分辨率时自己乘 u（画面短边 / 1080）。
import { g, W, rect, line, curve, poly, circle, blob, over, inkA, ring, Pt } from "./plate";
import type { Dens } from "./theme";
import { mulberry, hash } from "./ease";

/** 路灯：杆和灯头用 c（默认版1 实地 + 版3 30%），灯光是版2 70% 叠印圆（on = 0..1） */
export function lamp(x: number, yb: number, h: number, on = 1, c: Dens = [1, 0, 0.3], s = 1) {
  line([[x, yb], [x, yb - h]], 9 * s, c);
  curve([[x, yb - h], [x + 10 * s, yb - h - 26 * s], [x + 40 * s, yb - h - 30 * s]], 7 * s, c);
  poly([[x + 26 * s, yb - h - 30 * s], [x + 58 * s, yb - h - 30 * s], [x + 52 * s, yb - h - 12 * s], [x + 32 * s, yb - h - 12 * s]], c);
  if (on > 0) over(() => { g.beginPath(); g.arc(x + 42 * s, yb - h - 8 * s, 34 * s, 0, 7); g.fillStyle = inkA([0, 0.7 * on, 0]); g.fill(); });
}

/** 远处屋顶的方块天际线（视差：cx·par），一种浓度一次填完 */
export function skyline(horizon: number, cx: number, c: Dens, o: { step?: number; hmin?: number; hvar?: number; par?: number; seed?: number } = {}) {
  const st = o.step ?? 150, par = o.par ?? 0.35, hmin = o.hmin ?? 40, hv = o.hvar ?? 60, sd = o.seed ?? 0;
  g.beginPath();
  const n0 = Math.floor((cx * par) / st);
  for (let k = -2; k < W / st + 3; k++) {
    const X = k * st - ((cx * par) % st), hh = hmin + hash(k + n0 + sd) * hv;
    g.rect(X, horizon - hh, st + 2, hh + 20);
  }
  g.fillStyle = inkA(c); g.fill();
}

type Roof = { x: number; w: number; h: number; k: number; c: number };
const townCache: Record<number, Roof[]> = {};
function townRoofs(seed: number, hmin: number, hmax: number): Roof[] {
  const key = seed * 1000 + hmin * 7 + hmax;
  if (townCache[key]) return townCache[key];
  const R = mulberry(seed), out: Roof[] = [];
  let x = -300;
  while (x < 4200) { const w = 40 + R() * 80, h = hmin + R() * (hmax - hmin), k = R(); out.push({ x, w, h, k, c: R() }); x += w + (R() < 0.2 ? 10 + R() * 30 : -2); }
  return (townCache[key] = out);
}
/** 远岸小镇剪影的路径（坡顶、圆顶、尖塔、烟囱）。只建路径，自己 fill：可以先挖空填一次，再在太阳里 over() 叠印一次 */
export function townPath(horizon: number, cx = 0, o: { par?: number; seed?: number; hmin?: number; hmax?: number } = {}) {
  const par = o.par ?? 0.12;
  g.beginPath();
  for (const b of townRoofs(o.seed ?? 11, o.hmin ?? 18, o.hmax ?? 62)) {
    const X = b.x - cx * par, top = horizon - b.h;
    if (X > W + 200 || X + b.w < -200) continue;
    g.moveTo(X, horizon + 2); g.lineTo(X, top);
    if (b.k < 0.35) { g.lineTo(X + b.w / 2, top - b.w * 0.45); g.lineTo(X + b.w, top); }
    else if (b.k < 0.45) g.arc(X + b.w / 2, top, b.w / 2, Math.PI, 0);
    else if (b.k < 0.52) { g.lineTo(X + b.w * 0.42, top); g.lineTo(X + b.w * 0.5, top - 90); g.lineTo(X + b.w * 0.58, top); g.lineTo(X + b.w, top); }
    else g.lineTo(X + b.w, top);
    g.lineTo(X + b.w, horizon + 2); g.closePath();
    if (b.c < 0.5) g.rect(X + b.w * 0.2, top - (b.k < 0.35 ? b.w * 0.3 : 0) - 16, 9, 18);
  }
}

/** 一棵开花的树：版3 实地树冠 + 版1 35% 斑块 + 纸白小花；sc = 比例，seed 决定形状 */
export function blossom(x: number, yb: number, sc: number, seed: number, crown: Dens = [0, 0.08, 1], trunk: Dens = [1, 0, 0.35]) {
  const R = mulberry(seed);
  line([[x, yb], [x - 6 * sc, yb - 150 * sc]], 18 * sc, trunk);
  line([[x - 4 * sc, yb - 120 * sc], [x + 40 * sc, yb - 190 * sc]], 10 * sc, trunk);
  line([[x - 6 * sc, yb - 140 * sc], [x - 50 * sc, yb - 200 * sc]], 10 * sc, trunk);
  const pts: Pt[] = [];
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, r = (120 + R() * 40) * sc; pts.push([x + Math.cos(a) * r * 1.15, yb - 250 * sc + Math.sin(a) * r * 0.8]); }
  blob(pts, crown);
  for (let k = 0; k < 7; k++) { const a = R() * 6.28, r = R() * 90 * sc; circle(x + Math.cos(a) * r, yb - 250 * sc + Math.sin(a) * r * 0.7, (22 + R() * 20) * sc, [0.35, 0, 1]); }
  for (let k = 0; k < 9; k++) { const a = R() * 6.28, r = R() * 110 * sc; circle(x + Math.cos(a) * r, yb - 260 * sc + Math.sin(a) * r * 0.7, (8 + R() * 8) * sc, [0, 0, 0.35]); }
}

/** 飘落的花瓣 / 纸屑（叠印）：n 片，t 秒，cx 横移 */
export function petals(t: number, o: { n?: number; cx?: number; c?: Dens; seed?: number; y0?: number; h?: number } = {}) {
  const R = mulberry(o.seed ?? 9), c = o.c || [0, 0, 0.9], h = o.h ?? 900, y0 = o.y0 ?? 80, cx = o.cx ?? 0;
  over(() => {
    for (let i = 0; i < (o.n ?? 60); i++) {
      const x0 = R() * (W + 480), sp = 30 + R() * 50, ph = R() * 10;
      const X = (((x0 - cx * 0.8 - t * sp + Math.sin(t * 1.3 + ph) * 30) % (W + 480)) + W + 480) % (W + 480) - 240;
      const Y = ((R() * h + t * (40 + R() * 40)) % h) + y0;
      g.save(); g.translate(X, Y); g.rotate(t * 2 + ph); g.beginPath(); g.ellipse(0, 0, 7, 4, 0, 0, 7); g.fillStyle = inkA(c); g.fill(); g.restore();
    }
  });
}

/** 套准十字（片尾卡、海报四角） */
export function crosshair(x: number, y: number, s = 1, c: Dens = [1, 0, 0]) {
  line([[x - 22 * s, y], [x + 22 * s, y]], 3 * s, c); line([[x, y - 22 * s], [x, y + 22 * s]], 3 * s, c); ring(x, y, 10 * s, 3 * s, c);
}

/** 一张纸：纸白 + 细边 + 内容（fn 在 ww×hh 的世界坐标里画，按纸的大小缩进去）。拉远揭示"原来是一张印品"、纸堆用 */
export function paperSheet(x: number, y: number, w: number, h: number, rot: number, fn?: () => void, ww = W, hh = W * 9 / 16, edge: Dens = [0.3, 0.1, 0.1]) {
  g.save(); g.translate(x, y); g.rotate(rot);
  rect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, edge);
  rect(-w / 2, -h / 2, w, h, [0, 0, 0]);
  if (fn) {
    const m = w * 0.035, k = (w - 2 * m) / ww;
    g.save(); g.beginPath(); g.rect(-w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m); g.clip();
    g.translate(-w / 2 + m, -h / 2 + m); g.scale(k, (h - 2 * m) / hh);
    fn();
    g.restore();
  }
  g.restore();
}

/** 粗网点"放大"：画一片可见的大圆点（推进到网点里、"人群原来是点"）。period / 半径都是 px */
export function dotField(x0: number, y0: number, w: number, h: number, period: number, cov: (x: number, y: number) => number, c: Dens, angle = 0.2618) {
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  const ca = Math.cos(angle), sa = Math.sin(angle), R = Math.hypot(w, h);
  const cx = x0 + w / 2, cy = y0 + h / 2;
  g.beginPath();
  for (let i = -R / period; i < R / period; i++) for (let j = -R / period; j < R / period; j++) {
    const px = cx + (i * ca - j * sa) * period, py = cy + (i * sa + j * ca) * period;
    if (px < x0 - period || px > x0 + w + period || py < y0 - period || py > y0 + h + period) continue;
    const k = Math.max(0, Math.min(1, cov(px, py)));
    if (k <= 0.01) continue;
    const r = Math.sqrt(k) * period * 0.62;
    g.moveTo(px + r, py); g.arc(px, py, r, 0, 7);
  }
  g.fillStyle = inkA(c); g.fill();
  g.restore();
}

