// 字符画：先在离屏"底片"上用普通 2D 画布画灰度（R = 磷光亮度，G = 第二色亮度，B = 标记，比如"暗面只用点号"），
// 再按格取平均、加局部对比、查密度表选字。底片和网格严格对齐（每格 sx × sy 个采样点）。
import { cellHash, Chan, Level, pick, Term, View } from "./term";

export type Cells = { A: Float32Array; E: Float32Array; N: Float32Array; cols: number; rows: number };

/** 灰度值 → 底片颜色。v = 磷光亮度，e = 第二色亮度，n = 标记（0/1） */
export const neg = (v: number, e = 0, n = 0) =>
  `rgb(${Math.round(Math.max(0, Math.min(1, v)) * 255)},${Math.round(Math.max(0, Math.min(1, e)) * 255)},${n ? 255 : 0})`;

export class Negative {
  readonly cols: number;
  readonly rows: number;
  readonly sx: number;
  readonly sy: number;
  readonly cw: number;
  readonly c: HTMLCanvasElement;
  /** 画笔：坐标是"网格像素"（格宽 cw、格高 2cw，左上角 = 网格原点），已经缩放到底片 */
  readonly g: CanvasRenderingContext2D;
  constructor(cols: number, rows: number, cw: number, sx = 3, sy = 6) {
    this.cols = cols;
    this.rows = rows;
    this.sx = sx;
    this.sy = sy;
    this.cw = cw;
    this.c = document.createElement("canvas");
    this.c.width = cols * sx;
    this.c.height = rows * sy;
    this.g = this.c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    this.clear();
  }
  clear() {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#000";
    g.fillRect(0, 0, this.c.width, this.c.height);
    g.setTransform(this.sx / this.cw, 0, 0, this.sy / (this.cw * 2), 0, 0);
  }
  /** 按格取平均。contrast > 0 时格子内部加局部对比 m + contrast·(m − 3×3 均值)，轮廓更清楚 */
  cells(contrast = 0): Cells {
    const { cols, rows, sx, sy } = this;
    const d = this.g.getImageData(0, 0, cols * sx, rows * sy).data;
    const aw = cols * sx;
    const A = new Float32Array(cols * rows);
    const E = new Float32Array(cols * rows);
    const N = new Float32Array(cols * rows);
    const n = sx * sy * 255;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        let r = 0;
        let gg = 0;
        let bb = 0;
        for (let v = 0; v < sy; v++) {
          let o = ((j * sy + v) * aw + i * sx) * 4;
          for (let u = 0; u < sx; u++, o += 4) {
            r += d[o];
            gg += d[o + 1];
            bb += d[o + 2];
          }
        }
        A[j * cols + i] = r / n;
        E[j * cols + i] = gg / n;
        N[j * cols + i] = bb / n;
      }
    if (contrast > 0) {
      const src = A.slice();
      for (let j = 1; j < rows - 1; j++)
        for (let i = 1; i < cols - 1; i++) {
          const k = j * cols + i;
          if (src[k] <= 0) continue;
          let m = 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) m += src[k + dj * cols + di];
          A[k] = Math.max(0, src[k] + contrast * (src[k] - m / 9));
        }
    }
    return { A, E, N, cols, rows };
  }
}

export type CellGlyph = { ch: string; a: number; chan: Chan };
export type CellOpts = {
  /** 低于它的格子留空（默认 .05）：留白让字符画看得清 */
  threshold?: number;
  /** 伽马（默认 1.05；整面都是字时调到 1.25） */
  gamma?: number;
  dither?: number;
  /** B 标记的格子（暗面）只放稀疏的点号，亮度 .32（默认开） */
  dotShadow?: boolean;
};
/** 一个格子显示什么；null = 空 */
export const cellGlyph = (c: Cells, i: number, j: number, ramp: Level[], o: CellOpts = {}): CellGlyph | null => {
  if (i < 0 || j < 0 || i >= c.cols || j >= c.rows) return null;
  const k = j * c.cols + i;
  const A = c.A[k];
  const E = c.E[k];
  const N = c.N[k];
  const m = Math.max(A, E);
  if ((o.dotShadow ?? true) && N > 0.5 && m < 0.12)
    return cellHash(i * 0.913, j * 0.477) < 0.5 ? { ch: ".", a: 0.32, chan: E > 0 ? 1 : 0 } : null;
  if (m < (o.threshold ?? 0.05)) return null;
  const lv = pick(ramp, Math.pow(Math.min(1, m * 1.08), o.gamma ?? 1.05), i, j, o.dither ?? 0.7);
  if (lv.ch === " ") return null;
  return { ch: lv.ch, a: lv.a, chan: E > A ? 1 : 0 };
};
/** 把整张字符画贴到网格上（只画在画面里的格子）。filter 可以只画一部分（比如按时间从下往上铺） */
export const drawCells = (
  term: Term,
  c: Cells,
  view: View,
  ramp: Level[],
  amp = 1,
  o: CellOpts & { filter?: (i: number, j: number) => boolean } = {},
) => {
  const { ox, oy, cw } = view;
  const i0 = Math.max(0, Math.floor(-ox / cw));
  const i1 = Math.min(c.cols, Math.ceil((term.W - ox) / cw));
  const j0 = Math.max(0, Math.floor(-oy / (cw * 2)));
  const j1 = Math.min(c.rows, Math.ceil((term.H - oy) / (cw * 2)));
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) {
      if (o.filter && !o.filter(i, j)) continue;
      const q = cellGlyph(c, i, j, ramp, o);
      if (q) term.glyph(q.ch, ox + i * cw, oy + j * cw * 2, cw, q.a * amp, q.chan);
    }
};

const CACHE = new Map<string, Cells>();
/** 静止的字符画只算一次：key 相同就复用（参数变了就换 key） */
export const memoCells = (key: string, make: () => Cells): Cells => {
  const hit = CACHE.get(key);
  if (hit) return hit;
  if (CACHE.size > 60) CACHE.clear();
  const c = make();
  CACHE.set(key, c);
  return c;
};

/** 球体明暗（朗伯）：nx, ny 是球面上的归一化坐标（-1~1），返回亮度 0~1；背光面返回 -1（交给暗面点号） */
export const sphereShade = (nx: number, ny: number, light: [number, number, number] = [-0.66, -0.26, 0.7]) => {
  const r2 = nx * nx + ny * ny;
  if (r2 > 1) return 0;
  const nz = Math.sqrt(1 - r2);
  const ln = Math.hypot(...light);
  const d = (nx * light[0] + ny * light[1] + nz * light[2]) / ln;
  return d > 0.02 ? Math.pow(d, 0.8) : -1;
};

/**
 * 不用画布、直接按函数算一张字符画：fn(x, y) 给出网格像素坐标 (x, y) 处的 [磷光亮度, 第二色亮度, 标记]，
 * 每格取 n×n 个点平均。适合球体、地平线、函数图这类能写成公式的画面。
 */
export const cellsFromFn = (cols: number, rows: number, cw: number, fn: (x: number, y: number) => [number, number, number], n = 2): Cells => {
  const A = new Float32Array(cols * rows);
  const E = new Float32Array(cols * rows);
  const N = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      let a = 0;
      let e = 0;
      let m = 0;
      for (let v = 0; v < n; v++)
        for (let u = 0; u < n; u++) {
          const r = fn((i + (u + 0.5) / n) * cw, (j + (v + 0.5) / n) * cw * 2);
          a += r[0];
          e += r[1];
          m += r[2];
        }
      const k = j * cols + i;
      A[k] = a / (n * n);
      E[k] = e / (n * n);
      N[k] = m / (n * n);
    }
  return { A, E, N, cols, rows };
};
