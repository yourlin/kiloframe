// 参考插画 → 调色刀笔触。
// 先用 Canvas2D 画一张干净、明暗规划好的平面插画（Ref.fill / line / text / tint），每个形状带属性
// （笔触方向、最大笔触、笔触类型、形状组）。paintRef() 由粗到细铺笔：先铺大块刀面，
// 只在画面和参考还差得多的地方（边缘、细节）补小笔。笔触不越过形状组，轮廓保持干脆。
import { Strokes, KNIFE, DAB, RGB, StrokeSpec } from "./engine";
import type { Pt } from "./math";

type Ctx = CanvasRenderingContext2D;
type Style = string | CanvasGradient | ((c: Ctx) => string | CanvasGradient);

let _rng = 1;
/** 带种子的随机数（mulberry32），seedRng 之后序列固定 */
export const rnd = () => {
  _rng |= 0;
  _rng = (_rng + 0x6d2b79f5) | 0;
  let t = Math.imul(_rng ^ (_rng >>> 15), 1 | _rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const seedRng = (s: number) => {
  _rng = s * 7919 + 13;
};

/** 形状属性 */
export interface ShapeProps {
  /** 笔触方向：角度（度）、'edge'（顺着明暗边）、{radial:[x,y],off}（放射）、{fn:(x,y)=>弧度} */
  dir?: number | "edge" | { radial: Pt; off?: number } | { fn: (x: number, y: number) => number };
  /** 这个形状允许的最大笔触半径（场景单位） */
  maxR?: number;
  /** 细节阈值倍数：大于 1 更平静（天空 2.4），小于 1 更细 */
  detail?: number;
  /** 同组的形状之间笔触可以互相越过（"丢边"），默认每个形状自成一组 */
  group?: string | number;
  type?: number;
  /** 颜料厚度 */
  hgt?: number;
  /** 明暗抖动（默认 0.06） */
  jit?: number;
  len?: number;
  wid?: number;
  /** 角度抖动（弧度，默认 0.45） */
  aj?: number;
  /** 没有明暗边时的方向（度） */
  fallback?: number;
  /** dir 给定时，明暗边强于此值就改顺着边 */
  follow?: number;
  bend?: number;
  alpha?: number;
  bleed?: boolean;
  /** 这个形状的重新铺色延迟（秒），或 (x,y)=>秒 */
  rev?: number | ((x: number, y: number) => number);
  rule?: CanvasFillRule;
  cap?: CanvasLineCap;
  align?: CanvasTextAlign;
}
type FullProps = ShapeProps & { dir: ShapeProps["dir"]; maxR: number; type: number; hgt: number; jit: number; len: number; wid: number };

export class Ref {
  w: number;
  h: number;
  scale: number;
  pw: number;
  ph: number;
  ctx: Ctx;
  idc: Ctx;
  props: (FullProps | null)[] = [null];
  /** w,h 场景单位；scale = 每单位多少参考像素（大画板用 0.4～0.5 省时间） */
  constructor(w: number, h: number, scale = 1) {
    this.w = w;
    this.h = h;
    this.scale = scale;
    this.pw = Math.ceil(w * scale);
    this.ph = Math.ceil(h * scale);
    const mk = () => {
      const c = document.createElement("canvas");
      c.width = this.pw;
      c.height = this.ph;
      const x = c.getContext("2d", { willReadFrequently: true }) as Ctx;
      x.setTransform(scale, 0, 0, scale, 0, 0);
      return x;
    };
    this.ctx = mk();
    this.idc = mk();
    this.idc.imageSmoothingEnabled = false;
  }
  private _id(props: ShapeProps) {
    this.props.push({ dir: "edge", maxR: 1e9, type: KNIFE, hgt: 1, jit: 0.06, len: 1, wid: 1, ...props } as FullProps);
    return this.props.length - 1;
  }
  private _idStyle(k: number) {
    return `rgb(${k & 255},${(k >> 8) & 255},${(k >> 16) & 255})`;
  }
  private _st(c: Ctx, s: Style) {
    return typeof s === "function" ? s(c) : s;
  }
  /** 填一个形状 */
  fill(path: (c: Ctx) => void, fill: Style, props: ShapeProps = {}) {
    const k = this._id(props);
    const c = this.ctx;
    const d = this.idc;
    c.beginPath();
    path(c);
    c.fillStyle = this._st(c, fill);
    c.fill(props.rule || "nonzero");
    d.beginPath();
    path(d);
    d.fillStyle = this._idStyle(k);
    d.fill(props.rule || "nonzero");
    return k;
  }
  /** 描一条线（拱边、杆、发丝） */
  line(path: (c: Ctx) => void, style: Style, width: number, props: ShapeProps = {}) {
    const k = this._id(props);
    const c = this.ctx;
    const d = this.idc;
    for (const x of [c, d]) {
      x.beginPath();
      path(x);
      x.lineWidth = width;
      x.lineCap = props.cap || "round";
      x.lineJoin = "round";
    }
    c.strokeStyle = this._st(c, style);
    c.stroke();
    d.strokeStyle = this._idStyle(k);
    d.stroke();
    return k;
  }
  /** 写字（大字才用：笔触铺不出小字） */
  text(str: string, x: number, y: number, font: string, fill: Style, props: ShapeProps = {}) {
    const k = this._id(props);
    const c = this.ctx;
    const d = this.idc;
    for (const q of [c, d]) {
      q.font = font;
      q.textAlign = props.align || "center";
      q.textBaseline = "alphabetic";
    }
    c.fillStyle = this._st(c, fill);
    c.fillText(str, x, y);
    d.fillStyle = this._idStyle(k);
    d.fillText(str, x, y);
    return k;
  }
  /** 只在已有形状里加颜色（光晕、纹理），不改形状组 */
  tint(path: (c: Ctx) => void, fill: Style, comp: GlobalCompositeOperation = "source-atop") {
    const c = this.ctx;
    c.save();
    c.globalCompositeOperation = comp;
    c.beginPath();
    path(c);
    c.fillStyle = this._st(c, fill);
    c.fill();
    c.restore();
  }
}

function integral(src: ArrayLike<number>, W: number, H: number, ch: number, stride = 4) {
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += src[(y * W + x) * stride + ch];
      I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row;
    }
  }
  return I;
}
const boxSum = (I: Float64Array, W: number, x0: number, y0: number, x1: number, y1: number) =>
  I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];

export interface PaintOpts {
  /** 由粗到细的笔触半径（参考像素），默认 [36,18,9,4.5,2.5] */
  R?: number[];
  /** 误差阈值（每通道 0～255 的平均），越小越细，默认 16 */
  T?: number;
  seed?: number;
  out?: Strokes;
  /** 每笔重新铺色的延迟（秒） */
  rev?: (x: number, y: number) => number;
  /** 每笔铺上的延迟（秒），level 是粗细层级 0,1,2… */
  app?: (x: number, y: number, level: number) => number;
}

/** 参考插画 → 由粗到细的刀笔触（不越过形状组） */
export function paintRef(ref: Ref, o: PaintOpts = {}): Strokes {
  const R0 = o.R || [36, 18, 9, 4.5, 2.5];
  const T = o.T ?? 16;
  const out = o.out || new Strokes(20000);
  const W = ref.pw;
  const H = ref.ph;
  const sc = ref.scale;
  seedRng(o.seed ?? 1);
  const idd = ref.idc.getImageData(0, 0, W, H).data;
  const ids = new Int32Array(W * H);
  const np = ref.props.length;
  for (let i = 0; i < W * H; i++) {
    const k = idd[i * 4] | (idd[i * 4 + 1] << 8) | (idd[i * 4 + 2] << 16);
    ids[i] = idd[i * 4 + 3] > 200 && k < np ? k : -1;
  }
  for (let pass = 0; pass < 2; pass++)
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (ids[i] >= 0) continue;
        if (x > 0 && ids[i - 1] >= 0) ids[i] = ids[i - 1];
        else if (y > 0 && ids[i - W] >= 0) ids[i] = ids[i - W];
        else if (x < W - 1 && ids[i + 1] >= 0) ids[i] = ids[i + 1];
        else if (y < H - 1 && ids[i + W] >= 0) ids[i] = ids[i + W];
      }
  for (let i = 0; i < W * H; i++) if (ids[i] < 0 || idd[i * 4 + 3] < 100) ids[i] = 0;
  const grp = ref.props.map((p, k) => (p ? (p.group ?? k) : 0));
  const G = (x: number, y: number) => {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return -1;
    return grp[ids[y * W + x]];
  };
  const refd = ref.ctx.getImageData(0, 0, W, H).data;
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) lum[i] = refd[i * 4] * 0.3 + refd[i * 4 + 1] * 0.59 + refd[i * 4 + 2] * 0.11;
  const Il = integral(lum, W, H, 0, 1);
  const mean = (I: Float64Array, x: number, y: number, r: number) => {
    const x0 = Math.max(0, Math.floor(x - r));
    const y0 = Math.max(0, Math.floor(y - r));
    const x1 = Math.min(W, Math.ceil(x + r + 1));
    const y1 = Math.min(H, Math.ceil(y + r + 1));
    return boxSum(I, W, x0, y0, x1, y1) / Math.max(1, (x1 - x0) * (y1 - y0));
  };
  const gmean = (x: number, y: number, r: number, g: string | number): number[] => {
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let n = 0;
    const st = Math.max(1, r / 3);
    for (let yy = -r; yy <= r; yy += st)
      for (let xx = -r; xx <= r; xx += st) {
        const px = (x + xx) | 0;
        const py = (y + yy) | 0;
        if (G(px, py) !== g) continue;
        const i = (py * W + px) * 4;
        s0 += refd[i];
        s1 += refd[i + 1];
        s2 += refd[i + 2];
        n++;
      }
    if (!n) {
      const i = ((y | 0) * W + (x | 0)) * 4;
      return [refd[i], refd[i + 1], refd[i + 2]];
    }
    return [s0 / n, s1 / n, s2 / n];
  };
  const pc = document.createElement("canvas");
  pc.width = W;
  pc.height = H;
  const px = pc.getContext("2d", { willReadFrequently: true }) as Ctx;
  let level = 0;
  for (const R of R0) {
    const cur = px.getImageData(0, 0, W, H).data;
    const step = Math.max(1, R * 0.8);
    const list: [number, number, number][] = [];
    for (let gy = 0; gy < H; gy += step)
      for (let gx = 0; gx < W; gx += step) {
        let err = 0;
        let n = 0;
        let best = -1;
        let bx = 0;
        let by = 0;
        const x0 = gx | 0;
        const y0 = gy | 0;
        const x1 = Math.min(W, (gx + step) | 0);
        const y1 = Math.min(H, (gy + step) | 0);
        const sub = Math.max(1, (step / 5) | 0);
        for (let y = y0; y < y1; y += sub)
          for (let x = x0; x < x1; x += sub) {
            const i = y * W + x;
            if (!ids[i]) continue;
            const j = i * 4;
            let e: number;
            if (cur[j + 3] < 128) e = 255;
            else e = (Math.abs(cur[j] - refd[j]) + Math.abs(cur[j + 1] - refd[j + 1]) + Math.abs(cur[j + 2] - refd[j + 2])) / 3;
            err += e;
            n++;
            if (e > best) {
              best = e;
              bx = x;
              by = y;
            }
          }
        if (!n) continue;
        err /= n;
        const k = ids[(by | 0) * W + (bx | 0)];
        const p = ref.props[k];
        if (!p) continue;
        if (R > p.maxR * sc + 0.01 && R !== R0[R0.length - 1]) continue;
        const thr = T * (p.detail ?? 1);
        if (err < thr && level > 0) continue;
        if (level === 0 && n < 3) continue;
        let cx = level === 0 ? gx + step * (0.3 + rnd() * 0.4) : bx * 0.7 + (gx + step / 2) * 0.3;
        let cy = level === 0 ? gy + step * (0.3 + rnd() * 0.4) : by * 0.7 + (gy + step / 2) * 0.3;
        if (G(cx, cy) !== grp[k]) {
          cx = bx;
          cy = by;
        }
        list.push([cx, cy, k]);
      }
    for (let i = list.length - 1; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      [list[i], list[j]] = [list[j], list[i]];
    }
    for (const [cx, cy, k] of list) {
      const p = ref.props[k] as FullProps;
      const g = grp[k];
      const r = Math.min(R, p.maxR * sc) * (level === 0 ? 0.75 + rnd() * 0.7 : 0.8 + rnd() * 0.45);
      let ang: number;
      const d = p.dir;
      const edgeAng = () => {
        const s = Math.max(1.5, r * 0.8);
        const gx = mean(Il, cx + s, cy, s) - mean(Il, cx - s, cy, s);
        const gy = mean(Il, cx, cy + s, s) - mean(Il, cx, cy - s, s);
        return { a: Math.atan2(gy, gx) + Math.PI / 2, m: Math.hypot(gx, gy) };
      };
      let base: number | null = null;
      if (typeof d === "number") base = (d * Math.PI) / 180;
      else if (d && typeof d === "object" && "radial" in d) base = Math.atan2(cy / sc - d.radial[1], cx / sc - d.radial[0]) + ((d.off || 0) * Math.PI) / 180;
      else if (d && typeof d === "object" && "fn" in d) base = d.fn(cx / sc, cy / sc);
      if (base === null) {
        const e = edgeAng();
        ang = e.m > 2 ? e.a : ((p.fallback ?? 0) * Math.PI) / 180 + (rnd() - 0.5) * 1.2;
      } else {
        ang = base;
        if (p.follow) {
          const e = edgeAng();
          if (e.m > p.follow) ang = e.a;
        }
      }
      ang += (rnd() - 0.5) * (p.aj ?? 0.45);
      const type = p.type;
      let len = r * (type === DAB ? 1.3 : 1.7 + rnd() * 1.4) * p.len;
      let wid = r * (type === DAB ? 1.1 : 0.95 + rnd() * 0.5) * p.wid;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const inside = (L: number, Wd: number) => {
        for (const [a, b] of [[0.5, 0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, -0.5], [0, 0.5], [0, -0.5], [0.5, 0], [-0.5, 0], [0.25, 0.5], [-0.25, -0.5], [0.25, -0.5], [-0.25, 0.5]]) {
          const x = cx + ca * a * L * 0.92 - sa * b * Wd * 0.9;
          const y = cy + sa * a * L * 0.92 + ca * b * Wd * 0.9;
          const gg = G(x, y);
          if (gg !== g && !(p.bleed && gg === -1)) return false;
        }
        return true;
      };
      let ok = inside(len, wid);
      let tries = 0;
      while (!ok && tries < 6) {
        if (len > wid * 1.2) len *= 0.72;
        else wid *= 0.78;
        tries++;
        ok = inside(len, wid);
      }
      if (!ok && r > R0[R0.length - 1] * 1.01) continue;
      if (!ok) {
        len = Math.max(len, 2);
        wid = Math.max(wid, 1.6);
      }
      const cr = Math.max(1, Math.min(len, wid) * 0.35);
      const m1 = gmean(cx, cy, cr, g);
      const ex = cx + ca * len * 0.45;
      const ey = cy + sa * len * 0.45;
      const m2 = G(ex, ey) === g ? gmean(ex, ey, cr, g) : m1;
      const j = 1 + (rnd() - 0.5) * p.jit * 2;
      const hj = [(rnd() - 0.5) * 0.025, (rnd() - 0.5) * 0.025, (rnd() - 0.5) * 0.025];
      const c1 = m1.map((v, i) => Math.min(1, Math.max(0, (v / 255) * j + hj[i]))) as RGB;
      const c2 = m2.map((v, i) => Math.min(1, Math.max(0, (v / 255) * (j + (rnd() - 0.5) * p.jit) + hj[i]))) as RGB;
      px.save();
      px.translate(cx, cy);
      px.rotate(ang);
      px.fillStyle = `rgb(${c1[0] * 255},${c1[1] * 255},${c1[2] * 255})`;
      if (type === DAB) {
        px.beginPath();
        px.ellipse(0, 0, len / 2, wid / 2, 0, 0, 6.3);
        px.fill();
      } else px.fillRect(-len / 2, -wid / 2, len * 0.95, wid * 0.92);
      px.restore();
      const ux = cx / sc;
      const uy = cy / sc;
      out.push({
        x: ux,
        y: uy,
        ang,
        len: len / sc,
        wid: wid / sc,
        c: c1,
        c2,
        seed: rnd() * 1000,
        type,
        hgt: p.hgt * (0.8 + rnd() * 0.4) * (1 - level * 0.06),
        rev: typeof p.rev === "function" ? p.rev(ux, uy) : (p.rev ?? (o.rev ? o.rev(ux, uy) : 0)),
        app: o.app ? o.app(ux, uy, level) : 0,
        skew: p.type === KNIFE ? (rnd() - 0.5) * 1.1 : 0,
        bend: p.bend ? (rnd() - 0.5) * p.bend : 0,
        alpha: p.alpha ?? 1,
      });
    }
    level++;
  }
  return out;
}

/** 沿折线手放一串笔（轮廓、发丝、伞骨、飘带）；o 里是每笔共用的参数，step 是每笔间距 */
export function strokePath(out: Strokes, pts: Pt[], o: Omit<StrokeSpec, "x" | "y" | "len"> & { step?: number; over?: number }) {
  const step = o.step || 14;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const L = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(L / step));
    for (let k = 0; k < n; k++) {
      const a = k / n;
      const b = (k + 1) / n;
      const xa = x0 + (x1 - x0) * a;
      const ya = y0 + (y1 - y0) * a;
      const xb = x0 + (x1 - x0) * b;
      const yb = y0 + (y1 - y0) * b;
      out.push({ ...o, x: (xa + xb) / 2, y: (ya + yb) / 2, ang: Math.atan2(yb - ya, xb - xa), len: Math.hypot(xb - xa, yb - ya) * (o.over ?? 1.35), wid: o.wid, seed: o.seed ?? rnd() * 1000 });
    }
  }
  return out;
}
