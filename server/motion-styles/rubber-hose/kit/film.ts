// 1930s 胶片后期：4:3 圆角片门、片门抖动、亮度闪烁、竖划痕、灰尘、偶尔一根毛发、暗角、片门内阴影、轻微模糊和对比度提升。
// 场景先画在离屏画布上，再每帧合成到主画布。瑕疵只用灰阶（没有色相）。
import { hash, vnoise, mulberry } from "./lib";

export type Gate = { x: number; y: number; w: number; h: number; r: number; u: number };
/** 片门：横屏 = 居中的 4:3（1920×1080 里是 1440×1080，左右黑柱）；竖屏 = 全宽 3:4（1080×1920 里是 1080×1440，上下黑边） */
export function gateOf(W: number, H: number): Gate {
  if (W >= H) { const w = Math.min(W, (H * 4) / 3); return { x: (W - w) / 2, y: 0, w, h: H, r: 28 * (H / 1080), u: Math.min(w, H) / 1080 }; }
  const h = Math.min(H, (W * 4) / 3);
  return { x: 0, y: (H - h) / 2, w: W, h, r: 28 * (W / 1080), u: Math.min(W, h) / 1080 };
}
/** 片门抖动（像素）：低频漂移 ±1.2 + 偶发 3–6 小跳 + 剪接跳 */
export function weave(t: number, seed: number, u: number, jump = 0): [number, number] {
  const f = Math.floor(t * 24 + 1e-6) + seed * 1000;
  const wx = (vnoise(t * 1.3 + seed * 7) - 0.5) * 2.4 + (hash(f * 7.1) > 0.985 ? (hash(f) - 0.5) * 5 : 0);
  const wy = (vnoise(t * 1.1 + 40 + seed * 7) - 0.5) * 2.6 + (hash(f * 3.3) > 0.985 ? (hash(f + 9) - 0.5) * 6 : 0) + jump;
  return [wx * u, wy * u];
}
/** 亮度闪烁量（−0.06..+0.06） */
export function flicker(t: number, seed = 0) {
  const f = Math.floor(t * 24 + 1e-6) + seed * 1000;
  return (hash(f * 1.618) - 0.5) * 0.08 + (vnoise(t * 3 + seed) - 0.5) * 0.04;
}

// 胶片颗粒：一块 256×256 的灰噪声小图（带种子，只生成一次），每帧换偏移平铺，用 overlay 叠上去
let grainTile: HTMLCanvasElement | null = null;
function grain(): HTMLCanvasElement {
  if (grainTile) return grainTile;
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const g = c.getContext("2d") as CanvasRenderingContext2D, img = g.createImageData(256, 256), rnd = mulberry(1930);
  for (let i = 0; i < 256 * 256; i++) { const v = 128 + (rnd() + rnd() + rnd() - 1.5) * 120; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0); grainTile = c; return c;
}

export type FilmOpts = {
  /** 片门抖动、划痕、灰尘的种子（每镜不同） */
  seed?: number;
  /** 这一帧额外的竖直跳动（像素，剪接处 3） */
  jump?: number;
  /** 只要片门和暗角、不要瑕疵 */
  clean?: boolean;
  /** 损伤强度倍数（0..1.5），默认 1 */
  damage?: number;
  /** 暗角四角最暗处的不透明度，默认 0.62 */
  vignette?: number;
  /** 颗粒强度（overlay 不透明度，默认 0.22；旧版在 ffmpeg 里加的 grain 3） */
  grain?: number;
  /** 对比度提升，默认 1.14 */
  contrast?: number;
};
/** 合成：黑底 → 片门裁剪 → 抖动 + 模糊 + 对比 → 闪烁 → 划痕 → 灰尘 → 毛发 → 暗角 → 片门内阴影 */
export function filmPost(g: CanvasRenderingContext2D, scene: HTMLCanvasElement, t: number, W: number, H: number, o: FilmOpts = {}) {
  const G = gateOf(W, H), u = G.u, seed = o.seed ?? 0, dmg = o.damage ?? 1;
  const f = Math.floor(t * 24 + 1e-6) + seed * 1000;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  const [wx, wy] = weave(t, seed, u, (o.jump ?? 0) * u);
  const { x, y, w, h, r } = G;
  g.save();
  g.beginPath(); g.roundRect(x + 0.5, y - 4 * u, w - 1, h + 8 * u, r); g.clip();
  g.filter = `blur(${0.55 * u}px) contrast(${o.contrast ?? 1.14})`;
  g.drawImage(scene, wx, wy);
  g.filter = "none";
  if (!o.clean && dmg > 0) {
    const fl = flicker(t, seed) * dmg;
    g.fillStyle = fl > 0 ? `rgba(255,252,240,${fl})` : `rgba(0,0,0,${-fl})`; g.fillRect(x, y, w, h);
    // 竖划痕：0–3 条，每 ~0.43 秒换一组，组内缓慢漂移
    const sg = Math.floor(t * 2.3) + seed * 100;
    for (let i = 0; i < 3; i++) {
      if (hash(sg * 13.7 + i * 3.1) < 0.45) continue;
      const sx = x + hash(sg * 5.3 + i) * w + Math.sin(t * 7 + i) * 6 * u, lightS = hash(sg + i * 9) > 0.4;
      g.strokeStyle = lightS ? `rgba(245,242,230,${0.5 * dmg})` : `rgba(10,10,8,${0.45 * dmg})`; g.lineWidth = (0.8 + hash(sg * 2 + i) * 1.4) * u;
      const y0 = y + hash(sg * 3 + i) * h * 0.5;
      g.beginPath(); g.moveTo(sx, y0); g.lineTo(sx + (hash(f + i) - 0.5) * 3 * u, y0 + h * (0.4 + hash(sg + i * 5) * 0.6)); g.stroke();
    }
    // 灰尘：每帧 3–8 个，深色多、浅色少
    const nd = Math.round((3 + Math.floor(hash(f * 2.7) * 6)) * dmg);
    for (let i = 0; i < nd; i++) {
      const dx = x + hash(f * 11.1 + i * 1.7) * w, dy = y + hash(f * 17.3 + i * 2.9) * h, rr = (0.8 + hash(f + i * 4.4) * 2.8) * u, dark = hash(f * 1.3 + i) > 0.35;
      g.fillStyle = dark ? "rgba(12,11,10,.75)" : "rgba(250,248,240,.7)";
      g.beginPath(); g.ellipse(dx, dy, rr * (1 + hash(i + f) * 1.5), rr, hash(i * 3 + f) * 3, 0, 7); g.fill();
    }
    // 偶尔一根毛发（约 18% 的 0.67 秒时段）
    const s0 = Math.floor(t * 1.5) + seed * 50;
    if (hash(s0 * 9.9) > 0.82) {
      const hx = x + hash(s0 * 2.2) * w, hy = y + hash(s0 * 4.4) * h;
      g.strokeStyle = "rgba(15,14,12,.6)"; g.lineWidth = 1.3 * u; g.beginPath(); g.moveTo(hx, hy);
      for (let i = 1; i <= 8; i++) g.lineTo(hx + (i * 7 + Math.sin(i * 1.3 + s0) * 8) * u, hy + (Math.sin(i * 0.9 + s0 * 2) * 10 + i * 3) * u);
      g.stroke();
    }
  }
  const ga = (o.grain ?? 0.22) * (o.clean ? 0 : 1);
  if (ga > 0) {
    const tile = grain(), gs = 1.4 * u, pat = g.createPattern(tile, "repeat");
    if (pat) {
      g.save(); g.globalCompositeOperation = "overlay"; g.globalAlpha = ga;
      g.translate(x - hash(f * 0.37) * 256 * gs, y - hash(f * 0.71) * 256 * gs); g.scale(gs, gs);
      g.fillStyle = pat; g.fillRect(0, 0, w / gs + 512, h / gs + 512); g.restore();
    }
  }
  // 暗角：中心 0 → 70% 处 18% → 四角 62% 黑
  const cx = x + w / 2, cy = y + h / 2, R = Math.hypot(w, h) / 2;
  const vg = g.createRadialGradient(cx, cy, R * 0.42, cx, cy, R);
  const va = o.vignette ?? 0.62;
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(0.7, `rgba(0,0,0,${va * 0.29})`); vg.addColorStop(1, `rgba(0,0,0,${va})`);
  g.fillStyle = vg; g.fillRect(x, y, w, h);
  // 片门边缘软化（内阴影）
  g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 14 * u; g.filter = `blur(${6 * u}px)`;
  g.beginPath(); g.roundRect(x, y - 4 * u, w, h + 8 * u, r); g.stroke(); g.filter = "none";
  g.restore();
}
