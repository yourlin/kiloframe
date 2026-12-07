// 颜色到达场：页面上每一格"颜色哪一刻到"。淡彩按它洇开（前沿积色），人物按它从线稿变成彩色。
import { clamp, fbm } from "./core";

export type ArrivalSource = {
  /** 源点（页面像素） */
  x: number;
  y: number;
  /** 从第几秒开始洇开 */
  t: number;
  /** 洇开速度（像素/秒），650～1500 */
  v: number;
  /** 主要范围半径，超出后按 creep 慢慢渗 */
  R?: number;
  /** 纵向压扁（>1 横向更远，草地上常用 0.5～2） */
  sy?: number;
  /** 只在 mask 返回 true 的地方生效（天空 / 楼 / 草地分开） */
  mask?: (x: number, y: number) => boolean;
  /** 硬边：R 外完全不渗 */
  hard?: boolean;
  /** 边缘噪声倍数（默认 1） */
  noise?: number;
};
export type Arrival = {
  F: Float32Array;
  gw: number;
  gh: number;
  W: number;
  H: number;
  /** 这一点的颜色到达时刻（秒） */
  T: (x: number, y: number) => number;
  /** 动态物体在这一点的上色程度 0..1（到达后 0.45 秒内长满） */
  colorAt: (x: number, y: number, t: number) => number;
};
export type ArrivalOpts = { amp?: number; creep?: number; cell?: number; base?: number };

/** sources 为空时整页一开始就是彩色（base 默认 -10 秒）；base 设 999 表示"没有源的地方永远是线稿" */
export function arrivalField(W: number, H: number, sources: ArrivalSource[], o: ArrivalOpts = {}): Arrival {
  const cell = o.cell ?? 8, gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
  const F = new Float32Array(gw * gh).fill(o.base ?? (sources.length ? 999 : -10));
  const cw = W / gw, ch = H / gh;
  const N = new Float32Array(gw * gh), amp = o.amp ?? 170, creep = o.creep ?? 0.028;
  if (sources.length) {
    for (let j = 0; j < gh; j++)
      for (let i = 0; i < gw; i++) {
        const x = (i + 0.5) * cw, y = (j + 0.5) * ch;
        N[j * gw + i] = (fbm(x * 0.0024, y * 0.0024, 17, 4) - 0.5) * 2 * amp + (fbm(x * 0.011, y * 0.011, 23, 2) - 0.5) * amp * 0.35;
      }
  }
  for (const s of sources) {
    const R = s.R ?? 1e5, reach = R + (s.hard ? 0 : 900), sy = s.sy ?? 1;
    const i0 = Math.max(0, Math.floor((s.x - reach) / cw)), i1 = Math.min(gw - 1, Math.ceil((s.x + reach) / cw));
    const Ry = reach / sy, j0 = Math.max(0, Math.floor((s.y - Ry) / ch)), j1 = Math.min(gh - 1, Math.ceil((s.y + Ry) / ch));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * cw, y = (j + 0.5) * ch;
        if (s.mask && !s.mask(x, y)) continue;
        const k = j * gw + i, d = Math.max(0, Math.hypot(x - s.x, (y - s.y) * sy) + N[k] * (s.noise ?? 1));
        if (s.hard ? d > R : d > reach) continue;
        const t = s.t + Math.min(d, R) / s.v + Math.max(0, d - R) * creep;
        if (t < F[k]) F[k] = t;
      }
  }
  const T = (x: number, y: number) => F[clamp(Math.floor((y / H) * gh), 0, gh - 1) * gw + clamp(Math.floor((x / W) * gw), 0, gw - 1)];
  return { F, gw, gh, W, H, T, colorAt: (x, y, t) => clamp((t - T(x, y) - 0.05) / 0.45) };
}
