// 木刻版画组件库 · 近景浮雕（手、工具、器物）：用胶囊、团块、木板、褶皱搭一张高度场，打光成灰度图，再交给 woodcutFilter
// 手画的近景道具容易像手套和面团，用高度场 + 滤镜，刀线会顺着等亮线走，像版画刻工。
import { clamp, mulberry, canvas, Pt, Poly } from "./lib";
import { Region, Vec3 } from "./hatch";
import { pathOf } from "./carve";

export type SculptMat = { amb?: number; k?: number; alb?: number; spec?: number; shin?: number };

export class Sculpt {
  w: number; h: number; H: Float32Array; id: Int16Array;
  constructor(w: number, h: number) { this.w = Math.round(w); this.h = Math.round(h); this.H = new Float32Array(this.w * this.h).fill(-1); this.id = new Int16Array(this.w * this.h).fill(-1); }
  /** 锥形胶囊 a→b，半径 ra→rb；zs 高度比例，z0 底高，smooth 融合半径 */
  capsule(a: Pt, b: Pt, ra: number, rb: number, { zs = 1, z0 = 0, mat = 0, smooth = 6 } = {}): this {
    const [ax, ay] = a, [bx, by] = b, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    const x0 = Math.max(0, Math.floor(Math.min(ax - ra, bx - rb))), x1 = Math.min(this.w - 1, Math.ceil(Math.max(ax + ra, bx + rb)));
    const y0 = Math.max(0, Math.floor(Math.min(ay - ra, by - rb))), y1 = Math.min(this.h - 1, Math.ceil(Math.max(ay + ra, by + rb)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = clamp(((x - ax) * dx + (y - ay) * dy) / L2), px = ax + dx * u - x, py = ay + dy * u - y, d = Math.hypot(px, py), r = ra + (rb - ra) * u;
      if (d >= r) continue;
      this.put(x, y, z0 + Math.sqrt(r * r - d * d) * zs, mat, smooth);
    }
    return this;
  }
  /** 椭圆团块 */
  blob(cx: number, cy: number, rx: number, ry: number, rot = 0, { zs = 1, z0 = 0, mat = 0, smooth = 8 } = {}): this {
    const c = Math.cos(rot), s = Math.sin(rot), R = Math.max(rx, ry);
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(this.h - 1, Math.ceil(cy + R)); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(this.w - 1, Math.ceil(cx + R)); x++) {
      const u = ((x - cx) * c + (y - cy) * s) / rx, v = (-(x - cx) * s + (y - cy) * c) / ry, q = u * u + v * v;
      if (q >= 1) continue;
      this.put(x, y, z0 + Math.sqrt(1 - q) * Math.min(rx, ry) * zs, mat, smooth);
    }
    return this;
  }
  /** 木板：多边形，边缘倒角宽 bev，顶面平在高度 z */
  plank(P: Poly, z: number, bev = 10, mat = 2): this {
    const [, q] = canvas(this.w, this.h);
    q.fillStyle = "#fff"; q.beginPath(); pathOf(q, P); q.fill();
    const reg = new Region([P], { res: 1 });
    const a = q.getImageData(0, 0, this.w, this.h).data;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (a[(y * this.w + x) * 4 + 3] < 128) continue;
      this.put(x, y, z * Math.min(1, Math.sqrt(clamp(reg.dist(x, y) / bev))), mat, 0, true);
    }
    return this;
  }
  put(x: number, y: number, z: number, mat: number, smooth: number, hard = false): void {
    const i = y * this.w + x, o = this.H[i];
    if (o < 0 || hard) { if (hard && o > z) return; this.H[i] = z; this.id[i] = mat; return; }
    if (smooth > 0) {
      const k = smooth, h = clamp(0.5 + 0.5 * (z - o) / k), v = o * (1 - h) + z * h + k * h * (1 - h);
      if (v > o) { this.H[i] = v; if (z > o) this.id[i] = mat; }
    } else if (z > o) { this.H[i] = z; this.id[i] = mat; }
  }
  /** 关节处的褶皱（垂直于 dir 的几道凹纹） */
  creases(cx: number, cy: number, dir: number, rad: number, n = 4, depth = 1.6, gap = 4.5): this {
    const c = Math.cos(dir), s = Math.sin(dir);
    for (let y = Math.max(0, Math.floor(cy - rad)); y < Math.min(this.h, cy + rad); y++) for (let x = Math.max(0, Math.floor(cx - rad)); x < Math.min(this.w, cx + rad); x++) {
      const i = y * this.w + x;
      if (this.H[i] < 0) continue;
      const along = (x - cx) * c + (y - cy) * s, across = -(x - cx) * s + (y - cy) * c, f = clamp(1 - Math.hypot(along * 1.4, across) / rad);
      if (Math.abs(along) > n * gap * 0.5) continue;
      this.H[i] -= depth * f * Math.max(0, Math.cos(along / gap * Math.PI * 2)) ** 3 * (1 + 0.4 * Math.sin(across * 0.3));
    }
    return this;
  }
  noise(amp: number, seed = 1): this { const r = mulberry(seed); for (let i = 0; i < this.H.length; i++) if (this.H[i] >= 0) this.H[i] += (r() - 0.5) * amp; return this; }
  /** 打光 → 灰度画布（alpha = 在形体内）。mats 按材质号给参数 */
  shade(L: Vec3, { amb = 0.08, spec = 0.25, mats = {} as Record<number, SculptMat> } = {}): HTMLCanvasElement {
    const { w, h, H } = this, [cv, q] = canvas(w, h), img = q.createImageData(w, h), d = img.data;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (H[i] < 0) continue;
      const hx = (Math.max(0, H[i + 1]) - Math.max(0, H[i - 1])) * 0.5, hy = (Math.max(0, H[i + w]) - Math.max(0, H[i - w])) * 0.5;
      const l = Math.hypot(hx, hy, 1), nx = -hx / l, ny = -hy / l, nz = 1 / l;
      const m = mats[this.id[i]] || {}, dif = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      const hv = [L[0], L[1], L[2] + 1], hl = Math.hypot(hv[0], hv[1], hv[2]);
      const sp = Math.pow(Math.max(0, (nx * hv[0] + ny * hv[1] + nz * hv[2]) / hl), m.shin ?? 18) * (m.spec ?? spec);
      const v = clamp((m.amb ?? amb) + (m.k ?? 1) * dif * (m.alb ?? 1) + sp);
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v * 255; d[i * 4 + 3] = 255;
    }
    q.putImageData(img, 0, 0);
    return cv;
  }
}
