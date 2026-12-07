// 山水：远山（湿墨渐隐入雾）、中山（披麻皴 + 点苔）、崖石（勾皴染点）、松、芦苇、墨圈涟漪。
// 坐标都是画布像素；s 是缩放（1 = 1080p 设计尺寸）。
import { mk, draw, mass, blot, InkCtx } from "./brush";
import { Layers } from "./layers";
import { clamp, lerp, mulberry, vnoise, vn2, fbm1, fbm2, Pt } from "./noise";

/** 山脊函数：peaks = [[峰的 x, 峰高, 半宽]]，base 是山脚线 y；返回 x → 山脊 y */
export function ridgeFn(peaks: number[][], base: number, seed = 1, rough = 18) {
  return (x: number) => {
    let y = 0;
    for (const [px, h, w] of peaks) { const d = Math.abs(x - px) / w; y = Math.max(y, h * Math.exp(-Math.pow(d, 1.7)) * (1 - 0.12 * Math.exp(-d * d * 30))); }
    const n = (fbm1(x * 0.004 + seed) - 0.5) * rough + (vnoise(x * 0.018 + seed * 3) - 0.5) * rough * 0.45 + (vnoise(x * 0.07 + seed * 5) - 0.5) * rough * 0.12;
    return base - y * (1 + (vnoise(x * 0.01 + seed) - 0.5) * 0.25) - n;
  };
}
export type Ridge = (x: number) => number;

export type MountainOpts = {
  ridge: Ridge;
  /** 山体往下多深（px）就淡没 */ depth: number;
  /** 墨色：远山 .12–.16（清），中山 .4–.5（淡） */ tone: number;
  /** 山脊浓边强度 .55–.85 */ rim?: number;
  /** 浓边宽 px */ rimW?: number;
  /** 雾量 0..1：山脚被横向雾带切断 */ mist?: number;
  seed?: number;
  /** 横向透明度遮罩（山脉两端用它淡出，不要把山脊压低） */ xmask?: (x: number) => number;
  /** 只算这一段 x（省时间） */ x0?: number; x1?: number;
};
/** 山体（逐像素，慢：放在 cached() 里画）。画进 L 的湿层 */
export function mountain(L: Layers, o: MountainOpts) {
  const W = L.W, H = L.H, xa = Math.max(0, Math.floor(o.x0 ?? 0)), xb = Math.min(W, Math.ceil(o.x1 ?? W));
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d")!, img = c.createImageData(W, H), D = img.data;
  const sd = o.seed || 1, depth = o.depth, rimW = o.rimW || 16;
  for (let x = xa; x < xb; x++) {
    const r = o.ridge(x), y0 = Math.max(0, Math.floor(r));
    const colK = 0.8 + 0.4 * vn2(x * 0.012 + sd, 3.3);
    const xm = o.xmask ? o.xmask(x) : 1; if (xm <= 0) continue;
    for (let y = y0; y < Math.min(H, r + depth); y++) {
      const d = y - r; if (d < -1) continue;
      const cover = d < 0 ? 1 + d : 1;
      const f = Math.pow(1 - d / depth, 1.6);
      const tex = 0.7 + 0.6 * fbm2(x * 0.018 + sd, y * 0.03);
      const mist = o.mist ? clamp(1 - o.mist * Math.max(0, fbm2(x * 0.0025 + sd * 2, y * 0.012) - 0.38) * 3.2) : 1;
      const a = o.tone * (f * 0.6 * tex + Math.exp(-d / rimW) * (o.rim ?? 0.7) * colK) * mist * cover * xm;
      D[(y * W + x) * 4 + 3] = Math.min(255, a * 255);
    }
  }
  c.putImageData(img, 0, 0);
  L.ink.wet.save(); L.ink.wet.setTransform(1, 0, 0, 1, 0, 0); L.ink.wet.drawImage(cv, 0, 0); L.ink.wet.restore();
}

export type CunOpts = { x0: number; x1: number; ridge: Ridge; tone: number; cun?: number; moss?: number; seed?: number; cunLen?: number; cunW?: number; cunDepth?: number; mossR?: number; s?: number };
/** 披麻皴 + 苔点（画在近、中山之上；远山不加） */
export function cun(L: InkCtx, o: CunOpts) {
  const R = mulberry(o.seed || 1), s = o.s ?? 1;
  const nC = Math.round(((o.x1 - o.x0) / (100 * s)) * (o.cun ?? 1.2));
  for (let i = 0; i < nC; i++) {
    const x = lerp(o.x0 + 20 * s, o.x1 - 20 * s, R()), y = o.ridge(x) + 4 * s + R() * 30 * s * (o.cunDepth || 1);
    const sl = (o.ridge(x + 8) - o.ridge(x - 8)) / 16;
    const len = (25 + R() * 60) * s * (o.cunLen || 1), dx = clamp(sl * len * 0.8, -len * 0.7, len * 0.7);
    const pts = [[x, y], [x + dx * 0.45 + (R() - 0.5) * 6 * s, y + len * 0.5], [x + dx * 0.8, y + len]];
    draw(L, mk(pts, { w: (7 + R() * 9) * s * (o.cunW || 1), tone: o.tone * (1.3 + R() * 0.8), darkDir: [-1, 0], side: 0.7, brWet: true, body: 0.25, dry: 0.6 + R() * 0.2, wet: 0.8, prof: "tip", seed: (o.seed || 1) * 1000 + i }), 1, 0.75);
  }
  const nM = Math.round(((o.x1 - o.x0) / (100 * s)) * (o.moss ?? 1.5));
  for (let i = 0; i < nM; i++) {
    const x = lerp(o.x0 + 10 * s, o.x1 - 10 * s, R()), y = o.ridge(x) + R() * 8 * s;
    for (let k = 0; k < 3; k++) blot(L.wet, x + (R() - 0.5) * 14 * s, y + R() * 5 * s, (1.2 + R() * 2.2) * s * (o.mossR || 1), clamp(o.tone * 3), R() * 3, 0.6 + R() * 0.3, (o.seed || 1) + i * 3 + k);
  }
}

/** 崖石：勾（断续焦墨轮廓）+ 皴（短斧劈）+ 染（阴面淡墨，往下消失）+ 点（苔）。(x,y) 是崖顶左端，flip=-1 崖面朝左 */
export function cliff(L: InkCtx, x: number, y: number, s: number, seed = 3, flip = 1) {
  const R = mulberry(seed);
  const T = (p: Pt): Pt => [x + p[0] * s * flip, y + p[1] * s, p[2] ?? 1];
  const top = [[-40, 3], [0, -1], [45, 1], [90, -2], [128, 1], [152, 4]];
  const face = [[152, 4], [172, 22], [167, 62], [188, 98], [183, 142], [204, 192], [214, 262]];
  const facets = [[[112, 4], [132, 42], [127, 92], [148, 150], [152, 240]], [[62, 3], [80, 52], [74, 120], [94, 210]], [[18, 2], [30, 60], [26, 150]]];
  mass(L.wet, [...top, ...face.slice(1), [70, 262], [10, 150], [-25, 40]].map(T), 0.2, 2 * s, seed, [0, y, 0, y + 250 * s, 1.2, 0.05]);
  [face, ...facets].forEach((f, i) => draw(L, mk(f.map((p) => [p[0] - 12, p[1] + 4]).map(T), { w: (i === 0 ? 34 : 22) * s, tone: i === 0 ? 0.55 : 0.35, darkDir: [flip, 0], side: 0.85, brWet: true, body: 0.3, dry: 0.55, wet: 0.9, prof: "rise", seed: seed * 5 + i }), 1, 0.9));
  const outline = (pts: number[][], w: number, sd: number) => { for (let i = 0; i < pts.length - 1; i += 2) draw(L, mk(pts.slice(i, i + 3).map((p, j) => { const q = T(p); return [q[0], q[1], j === 1 ? 1.2 : 0.7]; }), { w: w * s, tone: 0.92, dry: 0.5, wet: 0.25, prof: "brush", seed: sd + i })); };
  outline(top, 4.2, seed * 13); outline(face, 4.6, seed * 17);
  facets.forEach((f, i) => draw(L, mk(f.slice(0, 3 + (i === 0 ? 1 : 0)).map(T), { w: (3 - i * 0.6) * s, tone: 0.85, dry: 0.6, wet: 0.2, prof: "tip", seed: seed * 23 + i })));
  for (const f of [face, ...facets]) {
    for (let i = 0; i < 6; i++) {
      const u = R() * 0.75, k = Math.floor(u * (f.length - 1)), fr = u * (f.length - 1) - k;
      const px = lerp(f[k][0], f[k + 1][0], fr) - 4 - R() * 10, py = lerp(f[k][1], f[k + 1][1], fr) + 4;
      const len = 16 + R() * 22;
      draw(L, mk([[px, py], [px - len * 0.35, py + len * 0.5], [px - len * 0.5, py + len]].map(T), { w: (7 + R() * 7) * s, tone: 0.75, dry: 0.6, wet: 0.4, prof: "nail", seed: seed * 50 + i + f.length * 7 }), 1, clamp(1.3 - py / 200));
    }
  }
  for (let c = 0; c < 5; c++) {
    const cx = R() * 150;
    for (let i = 0; i < 4; i++) { const p = T([cx + (R() - 0.5) * 16, -1 + R() * 4]); blot(L.wet, p[0], p[1], (1.2 + R() * 2) * s, 0.85, R() * 3, 0.6, c * 10 + i + seed); }
  }
  for (let i = 0; i < 6; i++) { const px = 10 + R() * 140; const p0 = T([px, 0]); draw(L, mk([p0, [p0[0] + (R() - 0.5) * 10 * s, p0[1] - (8 + R() * 12) * s]], { w: 1.5 * s, tone: 0.8, dry: 0.5, prof: "tip", seed: seed * 300 + i })); }
}

/** 松：弯曲的老干 + 枝 + 扇形松针簇（全画最浓处）。(x,y) 树根，t 秒、wind 0..1 让松针随风摆 */
export function pine(L: InkCtx, x: number, y: number, s: number, seed = 5, t = 0, wind = 0, flip = 1) {
  const R = mulberry(seed);
  const trunk = [[0, 0], [-6, -40], [4, -90], [-10, -140], [10, -185], [40, -215], [80, -226]];
  const T = (p: Pt): Pt => [x + p[0] * s * flip, y + p[1] * s];
  draw(L, mk(trunk.map(T), { w: 14 * s, tone: 0.75, darkDir: [flip, 0], side: 0.8, brWet: true, body: 0.3, dry: 0.6, wet: 0.8, prof: "press", seed: seed * 11 }));
  for (let i = 0; i < 9; i++) { const u = 0.1 + R() * 0.8, k = Math.floor(u * (trunk.length - 1)), f = u * (trunk.length - 1) - k; const p = [lerp(trunk[k][0], trunk[k + 1][0], f), lerp(trunk[k][1], trunk[k + 1][1], f)]; draw(L, mk([T([p[0] - 5, p[1]]), T([p[0] + 3, p[1] + 3])], { w: 2.2 * s, tone: 0.85, dry: 0.5, prof: "lens", seed: seed * 90 + i })); }
  const branches = [[[4, -90], [-40, -110], [-80, -112]], [[-10, -140], [-50, -160], [-70, -175]], [[10, -185], [50, -190], [90, -186]], [[40, -215], [70, -240], [110, -245]], [[80, -226], [120, -220], [150, -228]]];
  branches.forEach((b, i) => draw(L, mk(b.map(T), { w: 5 * s, tone: 0.8, dry: 0.55, wet: 0.3, prof: "tip", seed: seed * 20 + i })));
  const clusters = [[-80, -114, 1], [-70, -178, 0.9], [-35, -165, 0.8], [90, -190, 1], [55, -196, 0.8], [110, -248, 1.1], [150, -232, 0.9], [75, -244, 0.8], [120, -222, 0.7], [-45, -112, 0.7]];
  clusters.forEach(([cx, cy, k], i) => {
    const sw = Math.sin(t * 1.3 + i) * wind * 2;
    for (let layer = 0; layer < 2; layer++) {
      const n = 11, spread = 1.35, rr = (layer ? 22 : 28) * k;
      for (let j = 0; j < n; j++) {
        const a = -Math.PI / 2 + (j / (n - 1) - 0.5) * spread * 2 + (layer ? 0.12 : 0);
        const c0 = T([cx + sw, cy + (layer ? 4 : 0)]);
        const c1 = [c0[0] + Math.cos(a) * rr * s, c0[1] + Math.sin(a) * rr * s * 0.55 + rr * s * 0.18];
        draw(L, mk([c0, c1], { w: 2.1 * s, tone: layer ? 0.9 : 0.7, dry: 0.35, wet: 0.35, prof: "tip", seed: seed * 1000 + i * 40 + layer * 20 + j }));
      }
      const c0 = T([cx + sw, cy + 6]);
      blot(L.wet, c0[0], c0[1], 16 * k * s, 0.18, 0, 0.35, i);
    }
  });
}

/** 芦苇：细长弯茎 + 几片叶 + 穗（只放前景，常从画面底边伸进来）。h 高度 px，bend -1..1 */
export function reed(L: InkCtx, x: number, y: number, h: number, s: number, seed = 9, bend = 0, tone = 0.8) {
  const R = mulberry(seed);
  const top = [x + bend * h * 0.35, y - h];
  draw(L, mk([[x, y], [x + bend * h * 0.1, y - h * 0.5], top], { w: 2.4 * s, tone, dry: 0.35, wet: 0.3, prof: "tip", seed: seed * 3 }));
  for (let i = 0; i < 3; i++) {
    const u = 0.25 + i * 0.2 + R() * 0.08, px = x + bend * h * 0.1 * u * 2, py = y - h * u;
    const dir = R() < 0.5 ? -1 : 1, L2 = h * (0.3 + R() * 0.25);
    draw(L, mk([[px, py], [px + dir * L2 * 0.45, py - L2 * 0.35], [px + dir * L2 * 0.9 + bend * 10, py - L2 * 0.1]], { w: 5 * s, tone: tone * 0.9, dry: 0.4, wet: 0.4, prof: "lens", seed: seed * 10 + i }));
  }
  draw(L, mk([top, [top[0] + bend * 14 * s + 6 * s, top[1] - 4 * s], [top[0] + bend * 26 * s + 14 * s, top[1] + 8 * s]], { w: 6 * s, tone: tone * 0.7, dry: 0.7, wet: 0.3, prof: "lens", seed: seed * 17 }));
}

/** 墨圈涟漪：透视椭圆，一笔画成，缺一小口（1.86π）。r 半径 px，sq 扁度，a 透明度 */
export function ripple(L: InkCtx, x: number, y: number, r: number, a: number, seed = 1, sq = 0.2, w = 3) {
  if (a <= 0.01 || r < 1) return;
  const n = 28, ph = (seed * 1.7) % 6.28, pts: Pt[] = [];
  for (let i = 0; i <= n; i++) { const t = ph + (i / n) * Math.PI * 1.86; pts.push([x + Math.cos(t) * r, y + Math.sin(t) * r * sq]); }
  draw(L, mk(pts, { w, tone: 0.75, dry: 0.55, wet: 0.45, prof: "brush", seed: seed * 7 }), 1, a);
}
/** 一次落脚/落墨后 age 秒的涟漪：r ∝ age^0.6，约 2.4 秒淡出 */
export function rippleAt(L: InkCtx, x: number, y: number, age: number, s = 1, seed = 1, maxR = 70) {
  if (age < 0 || age > 2.4) return;
  ripple(L, x, y, maxR * s * Math.pow(age / 2.4, 0.6) + 4 * s, (1 - age / 2.4) * 0.9, seed, 0.2, 3 * s);
}

/** 水面上的几道干笔水痕（水就是留白，只用极淡的干笔提示） */
export function waterStreaks(L: InkCtx, x0: number, x1: number, y: number, n: number, s = 1, seed = 31, drift = 0) {
  const R = mulberry(seed);
  for (let i = 0; i < n; i++) {
    const cx = lerp(x0, x1, R()) + drift * (0.5 + R()), cy = y + (R() - 0.3) * 60 * s, len = (60 + R() * 140) * s;
    draw(L, mk([[cx, cy], [cx + len * 0.5, cy + (R() - 0.5) * 3 * s], [cx + len, cy]], { w: (2 + R() * 2) * s, tone: 0.34, dry: 0.75, prof: "tip", seed: seed * 50 + i }), 1, 0.7);
  }
}
