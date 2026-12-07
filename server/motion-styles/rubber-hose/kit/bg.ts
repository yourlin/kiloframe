// 灰阶"水彩"布景：只画一次缓存成大图（1.25 倍分辨率，推镜也清楚），背景不 boil、线更细更灰、比角色低一档对比。
import { BG, LW } from "./theme";
import { mulberry } from "./lib";
import { Toon, Pt, arc, ell, rect, rr, spline } from "./toon";

/** 水彩平涂：底色 + 软斑（±5% 明暗）+ 边缘积色 + 细深灰线 */
export function wash(T: Toon, pts: Pt[], col: string, o: { seed?: number; edge?: number; line?: boolean; lw?: number; lineCol?: string } = {}) {
  const g = T.g, path = T.shape(pts, { fill: col, stroke: false, boil: 0 });
  const rnd = mulberry(o.seed ?? 7);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clip(path);
  const bb = pts.map((p) => T.tx(p[0], p[1])), xs = bb.map((p) => p[0]), ys = bb.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const u = T.u, n = Math.min(110, Math.max(8, ((x1 - x0) * (y1 - y0)) / (9000 * u * u) | 0));
  g.filter = `blur(${10 * u}px)`;
  for (let i = 0; i < n; i++) {
    const r = (20 + rnd() * 90) * u;
    g.fillStyle = rnd() > 0.5 ? `rgba(30,28,25,${0.03 + rnd() * 0.05})` : `rgba(255,253,245,${0.03 + rnd() * 0.05})`;
    g.beginPath(); g.ellipse(x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0), r, r * (0.5 + rnd() * 0.6), rnd() * 3, 0, 7); g.fill();
  }
  const edge = o.edge ?? 0.16;
  if (edge > 0) { g.filter = `blur(${7 * u}px)`; g.strokeStyle = `rgba(20,18,16,${edge})`; g.lineWidth = 26 * u; g.stroke(path); }
  g.filter = "none"; g.restore();
  if (o.line !== false) T.outline(path, o.lw ?? LW.bg, o.lineCol ?? "#2A2927");
  return path;
}

/** 在布景画布上直接用世界坐标画（条纹、格线这类不需要水彩的细节） */
export type Raw = (fn: (g: CanvasRenderingContext2D) => void) => void;

export type SetDef = {
  /** 世界坐标范围 */
  x0: number; y0: number; x1: number; y1: number;
  /** 缓存分辨率倍数（默认 1.25，推镜到 1.5 倍以上时用 1.5） */
  ps?: number;
  /** 纸纹种子 */
  seed?: number;
  paint: (T: Toon, raw: Raw) => void;
};
export type PaintedSet = { cv: HTMLCanvasElement; def: SetDef; scale: number };

function paperGrain(g: CanvasRenderingContext2D, w: number, h: number, seed: number, s: number) {
  const rnd = mulberry(seed);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const n = (w * h) / (900 * s * s);
  for (let i = 0; i < n; i++) { g.fillStyle = rnd() > 0.5 ? "rgba(20,18,15,.06)" : "rgba(255,255,250,.05)"; g.fillRect(rnd() * w, rnd() * h, (1 + rnd() * 2) * s, (1 + rnd() * 2) * s); }
}
/** 把一个布景画进离屏画布（u = 输出缩放）。由 RubberHoseShot 自动调用并缓存 */
export function paintSet(def: SetDef, u: number): PaintedSet {
  const s = (def.ps ?? 1.25) * u;
  const cv = document.createElement("canvas");
  cv.width = Math.round((def.x1 - def.x0) * s); cv.height = Math.round((def.y1 - def.y0) * s);
  const g = cv.getContext("2d") as CanvasRenderingContext2D;
  const T = new Toon(g, [s, 0, 0, s, -def.x0 * s, -def.y0 * s], s, 0, 0);
  const raw: Raw = (fn) => { g.save(); g.setTransform(s, 0, 0, s, -def.x0 * s, -def.y0 * s); fn(g); g.restore(); };
  def.paint(T, raw);
  paperGrain(g, cv.width, cv.height, (def.seed ?? 3) + 3, s);
  return { cv, def, scale: s };
}

// —— 布景积木（世界坐标）——
/** 条纹墙纸 + 小菱形花（中灰退后） */
export function wallpaper(T: Toon, raw: Raw, x: number, y: number, w: number, h: number, o: { col?: string; seed?: number; stripes?: boolean; diamonds?: boolean } = {}) {
  wash(T, rect(x, y, w, h), o.col ?? BG.wall, { line: false, seed: o.seed ?? 1, edge: 0 });
  raw((g) => {
    if (o.stripes !== false) for (let sx = x; sx < x + w; sx += 64) { g.fillStyle = "rgba(255,253,245,.07)"; g.fillRect(sx, y, 22, h); }
    if (o.diamonds !== false) for (let sx = x + 32; sx < x + w; sx += 128) for (let sy = y + 36; sy < y + h; sy += 96) { g.fillStyle = "rgba(30,28,24,.2)"; g.beginPath(); g.moveTo(sx, sy - 8); g.lineTo(sx + 6, sy); g.lineTo(sx, sy + 8); g.lineTo(sx - 6, sy); g.fill(); }
  });
}
/** 方格瓷砖（52 一格） */
export function tiles(T: Toon, raw: Raw, x: number, y: number, w: number, h: number, o: { col?: string; size?: number; seed?: number } = {}) {
  const sz = o.size ?? 52;
  wash(T, rect(x, y, w, h), o.col ?? BG.tile, { line: false, seed: o.seed ?? 2, edge: 0.08 });
  raw((g) => {
    g.strokeStyle = "rgba(40,38,34,.4)"; g.lineWidth = 2;
    for (let sy = y; sy < y + h; sy += sz) { g.beginPath(); g.moveTo(x, sy); g.lineTo(x + w, sy); g.stroke(); }
    for (let sx = x; sx < x + w; sx += sz) { g.beginPath(); g.moveTo(sx, y); g.lineTo(sx, y + h); g.stroke(); }
  });
}
/** 台面：浅色顶面 + 深色前沿；y = 台面线（角色站在 y 上） */
export function counter(T: Toon, x: number, y: number, w: number, seed = 11) {
  wash(T, rect(x, y - 16, w, 34), BG.counter, { seed, edge: 0.05 });
  wash(T, rect(x, y + 16, w, 30), BG.edge, { seed: seed + 1 });
}
/** 一排镶板柜门（每 300 一扇，带圆把手） */
export function cabinets(T: Toon, x: number, y: number, w: number, h: number, seed = 13) {
  wash(T, rect(x, y, w, h), BG.cabinet, { seed, line: false });
  for (let sx = x + 40; sx + 270 <= x + w + 10; sx += 300) {
    const ph = Math.min(360, h - 50);
    wash(T, rr(sx, y + 24, 270, ph, 10), BG.panel, { seed: sx, edge: 0.14 });
    wash(T, rr(sx + 22, y + 46, 226, ph - 44, 8), BG.panelIn, { seed: sx + 1, edge: 0.1 });
    wash(T, ell(sx + ((sx / 300) % 2 > 1 ? 36 : 234), y + 84, 11, 11, 20), BG.bgLine, { seed: sx + 2, edge: 0 });
  }
}
/** 黑白棋盘格地板（透视压扁，vx = 灭点 x） */
export function checkerFloor(T: Toon, raw: Raw, x: number, y: number, w: number, vx: number, seed = 16) {
  wash(T, rect(x, y, w, 290), BG.floor, { seed, line: false, edge: 0 });
  raw((g) => {
    const rows: [number, number][] = [[y, 40], [y + 40, 56], [y + 96, 76], [y + 172, 104]];
    rows.forEach(([ry, h], r) => {
      const tw = 90 + r * 18;
      for (let i = -2; i * tw < x + w + 200; i++) if ((i + r) % 2 === 0) {
        g.fillStyle = BG.checker; const sx = x + i * tw - r * 40;
        g.beginPath(); g.moveTo(sx, ry); g.lineTo(sx + tw * 0.92, ry); g.lineTo(sx + tw * 0.92 + ((sx + tw * 0.92 - vx) * h) / 900, ry + h); g.lineTo(sx + ((sx - vx) * h) / 900, ry + h); g.fill();
      }
    });
  });
}
/** 搁板 + 一排罐子 */
export function shelf(T: Toon, x: number, y: number, w = 420, seed = 5) {
  wash(T, rect(x, y, w, 22), BG.trim, { seed });
  const jars: [number, number, number][] = [[40, 90, 70], [140, 120, 80], [250, 76, 64], [340, 104, 60]];
  for (const [dx, h, wd] of jars) {
    if (dx + wd > w) continue;
    wash(T, rr(x + dx, y - h, wd, h, 14), dx === 140 ? "#8E8B83" : "#B3B0A8", { seed: dx + seed, edge: 0.1 });
    wash(T, rr(x + dx - 4, y - h - 14, wd + 8, 18, 6), BG.trim, { seed: dx * 3 + seed, edge: 0.1 });
  }
}
/** 墙上的画框（里面一个剪影） */
export function picture(T: Toon, x: number, y: number, w = 170, h = 210, seed = 24) {
  wash(T, rr(x, y, w, h, 8), BG.frame, { seed }); wash(T, rr(x + 20, y + 20, w - 40, h - 40, 4), "#A9A69E", { seed: seed + 1, edge: 0.1 });
  const cx = x + w / 2, cy = y + h * 0.62;
  wash(T, spline([[cx - 30, cy + 30], [cx - 35, cy - 10], [cx, cy - 32], [cx + 35, cy - 10], [cx + 31, cy + 30]], true, 5), "#6E6B64", { seed: seed + 2, edge: 0 });
}
/** 吊灯（灯罩底边在 y） */
export function lamp(T: Toon, raw: Raw, x: number, ceilY: number, y: number, seed = 23) {
  raw((g) => { g.strokeStyle = BG.bgLine; g.lineWidth = 3; g.beginPath(); g.moveTo(x, ceilY); g.lineTo(x, y - 60); g.stroke(); });
  wash(T, arc(x, y, 70, 60, Math.PI, Math.PI * 2, 18), BG.frame, { seed });
}
/** 天花板线脚 */
export function ceiling(T: Toon, x: number, y: number, w: number) {
  wash(T, rect(x, y - 80, w, 80), BG.shadow, { seed: 21, edge: 0 });
  wash(T, rect(x, y, w, 16), "#5A5853", { seed: 22 });
}
/** 剧场台口：深色大幕两侧挂、顶上帷幔、木地板（"天才表演"、发布会式的开场） */
export function proscenium(T: Toon, raw: Raw, x: number, y: number, w: number, h: number, floorY: number, seed = 41) {
  wash(T, rect(x, y, w, h), BG.wall, { line: false, seed, edge: 0.2 });
  wash(T, rect(x, floorY, w, h - (floorY - y)), "#7A776F", { seed: seed + 1, edge: 0.06 });
  raw((g) => { g.strokeStyle = "rgba(30,28,24,.35)"; g.lineWidth = 2; for (let yy = floorY + 30; yy < y + h; yy += 44 + (yy - floorY) * 0.25) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke(); } });
  wash(T, rect(x, floorY - 8, w, 18), BG.trim, { seed: seed + 2 });
  for (const s of [0, 1]) {
    const cx = s ? x + w : x, d = s ? -1 : 1, pts: Pt[] = [];
    pts.push([cx, y]); for (let i = 0; i <= 8; i++) pts.push([cx + d * (w * 0.16 + Math.sin(i * 1.7) * 14 - i * 6), y + (i / 8) * (floorY - y)]); pts.push([cx, floorY]);
    wash(T, pts, BG.cabinet, { seed: seed + 5 + s, edge: 0.25 });
    raw((g) => { g.strokeStyle = "rgba(20,18,16,.35)"; g.lineWidth = 3; for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(cx + d * k * w * 0.035, y); g.lineTo(cx + d * k * w * 0.03, floorY); g.stroke(); } });
  }
  const top: Pt[] = [[x, y]]; for (let i = 0; i <= 12; i++) top.push([x + (i / 12) * w, y + 110 + (i % 2 ? 0 : 34)]); top.push([x + w, y]);
  wash(T, top, BG.trim, { seed: seed + 9, edge: 0.2 });
}

/** 示范布景：厨房（宽 2800；台面线 706，地板 1220）。换题材时照它用积木拼新的布景 */
export const KITCHEN = { counterY: 706, floorY: 1220 };
export const kitchenSet: SetDef = {
  x0: 0, y0: -420, x1: 2800, y1: 1500, seed: 3,
  paint: (T, raw) => {
    const W = 2800, CY = KITCHEN.counterY, FY = KITCHEN.floorY;
    ceiling(T, -10, -352, W + 20);
    wallpaper(T, raw, -10, -336, W + 20, 840);
    lamp(T, raw, 1400, -336, -150);
    picture(T, 1640, 40);
    tiles(T, raw, -10, 500, W + 20, 206);
    wash(T, rect(-10, 492, W + 20, 14), BG.trim, { lw: 3, seed: 4 });
    shelf(T, 1020, 286, 420, 1020); shelf(T, 2240, 286, 420, 2240);
    counter(T, -10, CY, W + 20);
    cabinets(T, -10, CY + 46, W + 20, FY - CY - 46);
    wash(T, rect(-10, FY - 34, W + 20, 34), "#2E2D2A", { seed: 15 });
    checkerFloor(T, raw, -10, FY, W + 20, 1400);
  },
};
