// 木刻版画组件库 · 图像 → 木刻滤镜（也用于近景浮雕 Sculpt 的灰度图）
// 亮度决定每道白刀的宽度（亮 = 宽），结构张量决定刀的走向（顺着等亮线，绕着形体走，像刻工顺着脸颊）。
// 返回目标坐标里的刀线，每道带刻出时间，可以"现场刻出"。
import { clamp, canvas } from "./lib";
import { Region, RegionLike, hatch, blur, Field } from "./hatch";
import { Stroke, Kind } from "./knife";

const blur2 = (A: Float32Array, W: number, H: number, r: number) => blur(blur(A, W, H, r), W, H, r);

export type FilterOpts = {
  /** 目标矩形 [x,y,w,h]（铺满，cover） */
  rect?: [number, number, number, number];
  /** 每个分析格多少 px */
  res?: number; sp?: number; wmax?: number; lo?: number; hi?: number; lineGamma?: number;
  /** 色阶：黑场、白场、伽马 */
  black?: number; white?: number; gamma?: number;
  /** 没有结构的地方用的刀向（弧度） */
  a0?: number; tensor?: number; coh?: number; smooth?: number; pre?: number;
  seg?: [number, number]; gap?: [number, number]; kind?: Kind; seed?: number; step?: number; dtest?: number; jit?: number;
  shift?: [number, number]; region?: RegionLike;
  /** 刻出顺序：light 亮处先刻（由粗到细）、radial 从一点往外、down 从上往下，或自定义 (x,y)→0..1 */
  reveal?: { t0?: number; t1?: number; mode?: "light" | "radial" | "down" | Field; cx?: number; cy?: number; speed?: number; jit?: number };
};

/** src：图片、画布（比如 Sculpt.shade() 的结果）。约 1900 刀 / 1080p 一帧。建一次（useMemo） */
export function woodcutFilter(src: CanvasImageSource & { width: number; height: number }, o: FilterOpts = {}): { strokes: Stroke[]; tone: Field; dir: Field; W: number; H: number } {
  const [rx, ry, rw, rh] = o.rect || [0, 0, 1920, 1080], res = o.res ?? 3;
  const W = Math.max(8, Math.round(rw / res)), H = Math.max(8, Math.round(rh / res));
  const [, q] = canvas(W, H);
  const sw = src.width, sh = src.height;
  const k = Math.max(W / sw, H / sh), dw = sw * k, dh = sh * k;
  q.drawImage(src, (W - dw) / 2 + (o.shift?.[0] ?? 0) / res, (H - dh) / 2 + (o.shift?.[1] ?? 0) / res, dw, dh);
  const id = q.getImageData(0, 0, W, H).data, Lr = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) Lr[i] = (0.2126 * id[4 * i] + 0.7152 * id[4 * i + 1] + 0.0722 * id[4 * i + 2]) / 255 * (id[4 * i + 3] / 255);
  const L = blur2(Lr, W, H, o.pre ?? 1);
  const bk = o.black ?? 0.08, wt = o.white ?? 0.85, gm = o.gamma ?? 1;
  const T = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) T[i] = Math.pow(clamp((L[i] - bk) / (wt - bk)), gm);
  const Jxx = new Float32Array(W * H), Jxy = new Float32Array(W * H), Jyy = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, a = L[i - W - 1], b = L[i - W], c = L[i - W + 1], d = L[i - 1], f = L[i + 1], g = L[i + W - 1], h = L[i + W], j = L[i + W + 1];
    const gx = (c + 2 * f + j) - (a + 2 * d + g), gy = (g + 2 * h + j) - (a + 2 * b + c);
    Jxx[i] = gx * gx; Jxy[i] = gx * gy; Jyy[i] = gy * gy;
  }
  const tr = o.tensor ?? 4, bxx = blur2(Jxx, W, H, tr), bxy = blur2(Jxy, W, H, tr), byy = blur2(Jyy, W, H, tr);
  const a0 = o.a0 ?? 0.45, C2 = new Float32Array(W * H), S2 = new Float32Array(W * H), cohK = o.coh ?? 1;
  let mx = 1e-9;
  for (let i = 0; i < W * H; i++) mx = Math.max(mx, bxx[i] + byy[i]);
  // 盒式模糊在平坦处会留下极小的负数 → 开方前先夹紧
  for (let i = 0; i < W * H; i++) {
    const a = Math.max(0, bxx[i]), b = bxy[i], c = Math.max(0, byy[i]), tr2 = a + c, det = Math.sqrt((a - c) * (a - c) + 4 * b * b);
    const coh = tr2 > 1e-9 ? Math.min(1, det / tr2) : 0, str = clamp(Math.sqrt(tr2 / mx) * 6);
    const th = 0.5 * Math.atan2(2 * b, a - c) + Math.PI / 2;
    const w = clamp(coh * str * cohK);
    C2[i] = w * Math.cos(2 * th) + (1 - w) * Math.cos(2 * a0); S2[i] = w * Math.sin(2 * th) + (1 - w) * Math.sin(2 * a0);
  }
  const sm = o.smooth ?? 2, C2b = blur2(C2, W, H, sm), S2b = blur2(S2, W, H, sm);
  const samp = (A: Float32Array, x: number, y: number) => {
    let u = (x - rx) / res - 0.5, v = (y - ry) / res - 0.5;
    u = clamp(u, 0, W - 1.001); v = clamp(v, 0, H - 1.001);
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    return (A[j * W + i] * (1 - fu) + A[j * W + i + 1] * fu) * (1 - fv) + (A[(j + 1) * W + i] * (1 - fu) + A[(j + 1) * W + i + 1] * fu) * fv;
  };
  const tone: Field = (x, y) => samp(T, x, y);
  const dir: Field = (x, y) => 0.5 * Math.atan2(samp(S2b, x, y), samp(C2b, x, y));
  const reg = o.region || new Region([[[rx, ry], [rx + rw, ry], [rx + rw, ry + rh], [rx, ry + rh]]], { res: 4, pad: 1 });
  let reveal = null;
  if (o.reveal) {
    const r = o.reveal, mode = r.mode || "light";
    const key: Field = typeof mode === "function" ? mode
      : mode === "radial" ? (x, y) => clamp(Math.hypot(x - (r.cx ?? rx + rw / 2), y - (r.cy ?? ry + rh / 2)) / (Math.hypot(rw, rh) * 0.55))
        : mode === "down" ? (x, y) => clamp((y - ry) / rh)
          : (x, y) => clamp(1 - tone(x, y)) * 0.85 + 0.15 * clamp((y - ry) / rh);
    reveal = { t0: r.t0 ?? 0, t1: r.t1 ?? 1, key, speed: r.speed ?? 1200, jit: r.jit ?? 0.06 };
  }
  const sp = o.sp ?? 6;
  const strokes = hatch(reg, { dir, tone, sp, wmax: o.wmax ?? sp * 1.02, lo: o.lo ?? 0.12, hi: o.hi ?? 1, gamma: o.lineGamma ?? 0.9, seg: o.seg || [sp * 5, sp * 22], gap: o.gap || [1, sp * 0.6], kind: o.kind || "v", seed: o.seed ?? 3, reveal, step: o.step, dtest: o.dtest ?? 0.62, jit: o.jit ?? 0 });
  return { strokes, tone, dir, W, H };
}
