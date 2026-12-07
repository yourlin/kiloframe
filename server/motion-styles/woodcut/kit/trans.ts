// 木刻版画组件库 · 纸张转场：一张有分量的纸从版面上揭起（圆柱卷曲的翻页）
import { clamp } from "./lib";

const PI = Math.PI;

/**
 * 画一张平铺的纸，右边的自由边已经揭到折线 xf，绕半径 r 的圆柱翻过来，翻过去的部分（背面朝上）落在折线左边。
 *  up   : 平放时朝上的那一面（W×H 画布）
 *  down : 背面（翻过竖轴后看到的样子，W×H 画布）
 *  offX : 横向镜头偏移；F：透视距离（px）——揭起的纸朝镜头变大
 */
export function curl(g: CanvasRenderingContext2D, up: HTMLCanvasElement, down: HTMLCanvasElement, xf: number, r: number, { offX = 0, F = 2400, step = 3, shadow = 0.38 } = {}): void {
  const W = up.width, H = up.height;
  r = Math.max(0.5, r);
  const cx = W / 2, cy = H / 2;
  const P = (z: number) => F / (F - z);
  const place = (d: number): [number, number] => (d < PI * r ? [xf + r * Math.sin(d / r), r * (1 - Math.cos(d / r))] : [xf - (d - PI * r), 2 * r]);
  const xa = clamp(xf, 0, W);
  if (xa > 0) g.drawImage(up, 0, 0, xa, H, offX, 0, xa, H);
  const xr = xf + r + offX;
  if (xf < W) {
    const gr = g.createLinearGradient(xr, 0, xr + 70 + r * 0.8, 0);
    gr.addColorStop(0, `rgba(0,0,0,${shadow})`); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(Math.max(xa + offX, xr - 4), 0, 90 + r, H);
  }
  type S = { x: number; X0: number; X1: number; z: number; dm: number };
  const rising: S[] = [], top: S[] = [], flipped: S[] = [];
  for (let x = Math.max(0, Math.floor(xf)); x < W; x += step) {
    const d0 = x - xf, d1 = d0 + step, dm = (d0 + d1) / 2;
    if (d1 <= 0) continue;
    const [X0, z0] = place(Math.max(0, d0)), [X1, z1] = place(d1);
    const s = { x, X0, X1, z: (z0 + z1) / 2, dm };
    if (dm < PI * r * 0.5) rising.push(s); else if (dm < PI * r) top.push(s); else flipped.push(s);
  }
  const drawStrip = (s: S, face: "up" | "down") => {
    const k = P(s.z), a = Math.min(s.X0, s.X1) + offX, b = Math.max(s.X0, s.X1) + offX;
    const x0 = cx + (a - cx) * k, x1 = cx + (b - cx) * k + 0.8, y0 = cy - cy * k, h = H * k;
    const src = face === "up" ? up : down, sx = face === "up" ? s.x : W - s.x - step;
    if (x1 - x0 < 0.2) return;
    g.drawImage(src, Math.max(0, sx), 0, step, H, x0, y0, x1 - x0, h);
    const th = s.dm < PI * r ? s.dm / r : PI;
    const lum = face === "up" ? Math.cos(th) : -Math.cos(th);
    const dark = clamp(0.75 * (1 - lum) ** 1.3 + (face === "up" ? 0.08 : 0), 0, 0.8);
    if (dark > 0.01) { g.fillStyle = `rgba(20,14,8,${dark})`; g.fillRect(x0, y0, x1 - x0, h); }
  };
  for (const s of rising) drawStrip(s, "up");
  if (flipped.length) {
    const l = flipped[flipped.length - 1], k = P(2 * r), xl = cx + (Math.min(l.X0, l.X1) + offX - cx) * k;
    const gr = g.createLinearGradient(xl, 0, xl - 50, 0);
    gr.addColorStop(0, "rgba(0,0,0,.28)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(xl - 50, 0, 50, H);
  }
  for (const s of flipped) drawStrip(s, "down");
  for (const s of top) drawStrip(s, "down");
  if (xf < W && r > 2) {
    const k = P(r), xe = cx + (xf + r + offX - cx) * k;
    g.fillStyle = "rgba(255,250,235,.35)"; g.fillRect(xe - 2.5, cy - cy * k, 2.5, H * k);
  }
}

/** 有分量的纸：先慢慢揭开（前 22% 只走 12%），中段大圈卷起，最后一甩。u 0..1 → {xf, r} */
export function peelState(u: number, W = 1920, rmax = 150): { xf: number; r: number } {
  u = clamp(u);
  const e = u < 0.22 ? 0.12 * (u / 0.22) ** 2 : 0.12 + 0.88 * (1 - Math.pow(1 - (u - 0.22) / 0.78, 2.2));
  const xf = W * (1 - e) - (u > 0.9 ? (u - 0.9) / 0.1 * 12 : 0) * (W / 1920);
  const r = 4 + rmax * Math.pow(Math.sin(PI * Math.min(1, u * 1.05)), 0.7);
  return { xf, r };
}
