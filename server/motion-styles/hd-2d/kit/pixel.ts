// 像素画布：低分辨率逐像素绘制 → 最近邻贴图；色阶 + 4×4 Bayer 抖动；selout 描边；常用表面贴图。
import * as THREE from "three";
import { bayer, fbm, h2 } from "./math";

/** 场景贴图：每米像素数（所有表面统一） */
export const PPM = 24;
export type RGB = [number, number, number];
export type ColorIn = string | RGB;
export const hex = (c: string): RGB => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const mixc = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
const toRGB = (c: ColorIn): RGB => (typeof c === "string" ? hex(c) : c);

/** 像素画布：直接写 ImageData；done() 返回 canvas */
export class PX {
  w: number;
  h: number;
  c: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  d: ImageData;
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.c = document.createElement("canvas");
    this.c.width = w;
    this.c.height = h;
    this.g = this.c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    this.d = this.g.createImageData(w, h);
  }
  set(x: number, y: number, col: ColorIn, a = 255) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    const c = toRGB(col);
    this.d.data[i] = c[0];
    this.d.data[i + 1] = c[1];
    this.d.data[i + 2] = c[2];
    this.d.data[i + 3] = a;
  }
  get(x: number, y: number): [number, number, number, number] | null {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    const i = (y * this.w + x) * 4;
    const D = this.d.data;
    return D[i + 3] ? [D[i], D[i + 1], D[i + 2], D[i + 3]] : null;
  }
  rect(x: number, y: number, w: number, h: number, col: ColorIn) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, col);
  }
  /** 逐像素填色：f(x, y) → 颜色或 null（透明） */
  fill(f: (x: number, y: number) => ColorIn | null) {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const c = f(x, y);
        if (c) this.set(x, y, c);
      }
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, col: ColorIn | ((x: number, y: number, dx: number, dy: number) => ColorIn)) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y, typeof col === "function" ? col(x, y, dx, dy) : col);
      }
  }
  /** 扫描线填多边形 */
  poly(pts: [number, number][], col: ColorIn | ((x: number, y: number) => ColorIn)) {
    const ys = pts.map((p) => p[1]);
    const y0 = Math.floor(Math.min(...ys));
    const y1 = Math.ceil(Math.max(...ys));
    for (let y = y0; y <= y1; y++) {
      const xs: number[] = [];
      const yc = y + 0.5;
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this.set(x, y, typeof col === "function" ? col(x, y) : col);
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, col: ColorIn) {
    x0 |= 0;
    y0 |= 0;
    x1 |= 0;
    y1 |= 0;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (let guard = 0; guard < 4096; guard++) {
      this.set(x0, y0, col);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) {
        e += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        e += dx;
        y0 += sy;
      }
    }
  }
  /** selout 描边：和不透明像素相邻的透明像素 → 邻居颜色向墨色压暗（k 越小越暗） */
  outline(k = 0.32, tint: RGB = [22, 14, 30]) {
    const src = new Uint8ClampedArray(this.d.data);
    const W = this.w;
    const H = this.h;
    const add: [number, number, RGB][] = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (src[(y * W + x) * 4 + 3]) continue;
        let n: RGB | null = null;
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
          const i = (Y * W + X) * 4;
          if (src[i + 3] > 128) {
            n = [src[i], src[i + 1], src[i + 2]];
            break;
          }
        }
        if (n) add.push([x, y, mixc(tint, n, k)]);
      }
    for (const [x, y, c] of add) this.set(x, y, c);
  }
  done() {
    this.g.putImageData(this.d, 0, 0);
    return this.c;
  }
}

/** 画布 → 最近邻贴图（sRGB） */
export function texOf(canvas: HTMLCanvasElement, o: { repeat?: [number, number]; mip?: boolean; linear?: boolean } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = o.mip ? THREE.NearestMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = !!o.mip;
  t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (o.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(o.repeat[0], o.repeat[1]);
  }
  t.anisotropy = 4;
  return t;
}

export type Ramp = (v: number, x: number, y: number) => RGB;
/** 色阶：按亮度 v（0~1）在 3~6 个色里挑色，相邻两色之间用 Bayer 抖动；dz 抖动带宽（人物 .22，贴图 .45） */
export function ramp(cols: ColorIn[], dz = 0.45): Ramp {
  const C = cols.map(toRGB);
  return (v, x, y) => {
    const vv = Math.max(0, Math.min(0.9999, v)) * (C.length - 1);
    const i = Math.floor(vv);
    let f = vv - i;
    f = dz >= 1 ? f : Math.max(0, Math.min(1, (f - 0.5) / dz + 0.5));
    return C[Math.min(C.length - 1, i + (bayer(x, y) < f ? 1 : 0))];
  };
}

// —— 常用表面贴图（w, h 为像素；每米 PPM 像素） ——
export function woodPlanks(w: number, h: number, o: { pw?: number; len?: number; cols?: string[]; seed?: number; nails?: boolean } = {}) {
  const P = new PX(w, h);
  const pw = o.pw ?? 6;
  const len = o.len ?? 40;
  const R = ramp(o.cols ?? ["#2b1a14", "#4a2c1c", "#6b4127", "#8a5a35", "#a8764a"]);
  const s = o.seed ?? 1;
  P.fill((x, y) => {
    const row = Math.floor(y / pw);
    const yy = y % pw;
    const off = (h2(row, 0, s) * 40) | 0;
    const sg = Math.floor((x + off) / len);
    const xx = (x + off) % len;
    let v = 0.55 + (h2(row, sg, s) - 0.5) * 0.35 + (fbm(x * 0.5, row * 3 + yy * 0.15, s) - 0.5) * 0.35;
    if (yy === 0) v = 0.08;
    else if (yy === pw - 1) v -= 0.18;
    else if (yy === 1) v += 0.1;
    if (xx === 0) v = 0.12;
    if ((xx === 3 || xx === len - 4) && (yy === 2 || yy === pw - 3) && o.nails !== false) v = 0.95;
    return R(v, x, y);
  });
  return P.done();
}
/** 鹅卵石 / 石板（Worley 石缝） */
export function cobbles(w: number, h: number, o: { seed?: number; cell?: number; cols?: string[] } = {}) {
  const P = new PX(w, h);
  const s = o.seed ?? 3;
  const cell = o.cell ?? 7;
  const R = ramp(o.cols ?? ["#1d1c24", "#34323d", "#4c4955", "#67636c", "#858089"]);
  P.fill((x, y) => {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    let d1 = 1e9;
    let d2 = 1e9;
    let id = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const X = cx + i;
        const Y = cy + j;
        const px = (X + 0.15 + h2(X, Y, s) * 0.7) * cell;
        const py = (Y + 0.15 + h2(Y, X, s + 5) * 0.7) * cell;
        const d = Math.hypot(x - px, y - py);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          id = h2(X, Y, s + 9);
        } else if (d < d2) d2 = d;
      }
    const edge = d2 - d1;
    let v = 0.45 + id * 0.3 - (d1 / cell) * 0.25 + (fbm(x * 0.3, y * 0.3, s) - 0.5) * 0.2;
    if (edge < 1.2) v = 0.06;
    else if (edge < 2.2) v -= 0.15;
    return R(v, x, y);
  });
  return P.done();
}
/** 层状岩石 */
export function rock(w: number, h: number, o: { seed?: number; cols?: string[] } = {}) {
  const P = new PX(w, h);
  const s = o.seed ?? 5;
  const R = ramp(o.cols ?? ["#15141c", "#2a2832", "#403d47", "#5a5660", "#77727a", "#96918f"]);
  P.fill((x, y) => {
    const n = fbm(x * 0.06, y * 0.09, s, 5);
    const cr = Math.abs(fbm(x * 0.03 + 7, y * 0.05, s + 3, 3) - 0.5);
    let v = 0.25 + n * 0.75;
    if (cr < 0.025) v *= 0.3;
    const strata = Math.sin(y * 0.35 + fbm(x * 0.05, y * 0.02, s + 1) * 6);
    if (strata > 0.92) v -= 0.2;
    if (strata < -0.9) v += 0.08;
    return R(v, x, y);
  });
  return P.done();
}
export type Beam = { t: "h"; y: number } | { t: "v"; x: number } | { t: "d"; x: number; y: number; k: number; h: number };
/** 木筋灰泥墙 */
export function plaster(w: number, h: number, o: { seed?: number; wall?: string[]; beam?: string[]; beams?: Beam[] } = {}) {
  const P = new PX(w, h);
  const s = o.seed ?? 7;
  const W = ramp(o.wall ?? ["#6f6658", "#8d8373", "#a89c88", "#c2b59d"]);
  const T = ramp(o.beam ?? ["#1e1310", "#35211a", "#4d3223"]);
  const beams = o.beams ?? [];
  P.fill((x, y) => {
    for (const b of beams) {
      if (b.t === "h" && y >= b.y && y < b.y + 3) return T(y === b.y ? 0.9 : 0.4 + h2(x, y, s) * 0.3, x, y);
      if (b.t === "v" && x >= b.x && x < b.x + 3) return T(x === b.x ? 0.8 : 0.35 + h2(x, y, s) * 0.3, x, y);
      if (b.t === "d") {
        const d = Math.abs(x - b.x - (y - b.y) * b.k);
        if (d < 1.6 && y >= b.y && y < b.y + b.h) return T(0.5, x, y);
      }
    }
    let v = 0.5 + (fbm(x * 0.15, y * 0.15, s) - 0.5) * 0.6;
    if (h2(x, y, s) > 0.985) v -= 0.35;
    return W(v, x, y);
  });
  return P.done();
}
/** 瓦片屋顶（snow: 积雪） */
export function shingles(w: number, h: number, o: { seed?: number; cols?: string[]; rh?: number; cw?: number; snow?: boolean } = {}) {
  const P = new PX(w, h);
  const s = o.seed ?? 11;
  const R = ramp(o.cols ?? ["#1c1418", "#3b2226", "#5a2f2c", "#7a3f33", "#94553f"]);
  const rh = o.rh ?? 5;
  const cw = o.cw ?? 5;
  P.fill((x, y) => {
    const row = Math.floor(y / rh);
    const yy = y % rh;
    const xx = (x + (row % 2) * (cw >> 1)) % cw;
    const id = h2(Math.floor((x + (row % 2) * (cw >> 1)) / cw), row, s);
    let v = 0.35 + id * 0.35 + (yy / rh) * 0.3;
    if (yy === rh - 1) v = 0.1;
    if (xx === 0) v -= 0.25;
    if (o.snow) {
      const sn = fbm(x * 0.1, y * 0.2, s) + (yy < 2 ? 0.25 : 0);
      if (sn > 0.62) return hex(sn > 0.75 ? "#e6eef5" : "#b9c7d6");
    }
    return R(v, x, y);
  });
  return P.done();
}
/** 泥土 / 草地混合（mask(u, v) > .5 为草） */
export function ground(w: number, h: number, o: { seed?: number; grass?: string[]; dirt?: string[]; mask?: (u: number, v: number) => number } = {}) {
  const P = new PX(w, h);
  const s = o.seed ?? 13;
  const G = ramp(o.grass ?? ["#0f1a14", "#1a2b1c", "#27402a", "#3a5a36", "#557a46"]);
  const D = ramp(o.dirt ?? ["#1d1611", "#33271c", "#4d3b28", "#6a5236"]);
  const mask = o.mask ?? (() => 1);
  P.fill((x, y) => {
    const m = mask(x / w, y / h) + (fbm(x * 0.08, y * 0.08, s) - 0.5) * 0.8;
    const n = fbm(x * 0.25, y * 0.25, s + 2);
    if (m > 0.5) {
      let v = 0.3 + n * 0.6;
      if (h2(x, y, s) > 0.93) v += 0.25;
      return G(v, x, y);
    }
    let v = 0.3 + n * 0.5;
    if (h2(x, y, s + 1) > 0.96) v += 0.3;
    return D(v, x, y);
  });
  return P.done();
}

/** 柔和径向贴图（光晕、影子、光斑），按 key 缓存 */
const _radial: Record<string, THREE.CanvasTexture> = {};
export function radialTex(key = "soft", stops: [number, string][] = [[0, "rgba(255,255,255,1)"], [1, "rgba(255,255,255,0)"]]) {
  if (_radial[key]) return _radial[key];
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d") as CanvasRenderingContext2D;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [p, col] of stops) g.addColorStop(p, col);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _radial[key] = t;
  return t;
}
