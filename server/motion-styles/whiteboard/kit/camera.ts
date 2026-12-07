// 白板上的 2D 镜头：位置、缩放（按对数插值，推拉像真的移动机位）、一点点滚转。
import { lerp } from "./rand";
import { Pt } from "./stroke";

/** 缓动：io 默认（五次平滑）、i 渐入、o 渐出、l 匀速、s 平滑、h 停住到下一键再切（甩镜） */
export type CamEase = "io" | "i" | "o" | "l" | "s" | "h";
/** [秒, x, y, 缩放, 滚转弧度?, 到达这一键用的缓动?] */
export type CamKey = [number, number, number, number, number?, CamEase?];
export type CamState = { x: number; y: number; z: number; r: number };

const EASES: Record<CamEase, (u: number) => number> = {
  io: (u) => u * u * u * (u * (u * 6 - 15) + 10),
  i: (u) => u * u * u,
  o: (u) => 1 - (1 - u) ** 3,
  l: (u) => u,
  s: (u) => u * u * (3 - 2 * u),
  h: () => 0,
};

export class Camera {
  k: { t: number; x: number; y: number; z: number; r: number; e: CamEase }[];
  constructor(keys: CamKey[]) {
    this.k = keys.map((k) => ({ t: k[0], x: k[1], y: k[2], z: k[3], r: k[4] ?? 0, e: k[5] ?? "io" }));
  }
  at(t: number): CamState {
    const K = this.k;
    if (t <= K[0].t) return K[0];
    if (t >= K[K.length - 1].t) return K[K.length - 1];
    let i = 0;
    while (t > K[i + 1].t) i++;
    const a = K[i], b = K[i + 1];
    const u = (t - a.t) / (b.t - a.t);
    // nosemgrep: unsafe-dynamic-method -- fixed easing table keyed by a typed CamEase
    const e = EASES[b.e](u);
    const z = Math.exp(lerp(Math.log(a.z), Math.log(b.z), e));
    // 位置按 1/z 加权：推拉时画面中点稳定，像推轨
    const wgt = Math.abs(b.z - a.z) > 1e-4 ? (1 / a.z - 1 / z) / (1 / a.z - 1 / b.z) : e;
    return { x: lerp(a.x, b.x, wgt), y: lerp(a.y, b.y, wgt), z, r: lerp(a.r, b.r, e) };
  }
}

/** 屏幕换算：W×H 画面，世界 1 单位 = min(W,H)/1080 × z 像素 */
export const viewScale = (W: number, H: number) => Math.min(W, H) / 1080;

export function toScreen(c: CamState, x: number, y: number, W: number, H: number): Pt {
  const k = c.z * viewScale(W, H);
  const dx = (x - c.x) * k, dy = (y - c.y) * k, cs = Math.cos(c.r), sn = Math.sin(c.r);
  return [W / 2 + dx * cs - dy * sn, H / 2 + dx * sn + dy * cs];
}
/** 屏幕坐标（以 1920×1080 为基准的停靠点）→ 世界坐标 */
export function toWorld(c: CamState, sx: number, sy: number, W: number, H: number): Pt {
  const v = viewScale(W, H);
  // 停靠点按 1080p 写：换算到当前画面（右下角外的点仍在右下角外）
  const px = (sx / 1920) * W, py = (sy / 1080) * H;
  const k = c.z * v;
  const dx = (px - W / 2) / k, dy = (py - H / 2) / k, cs = Math.cos(-c.r), sn = Math.sin(-c.r);
  return [c.x + dx * cs - dy * sn, c.y + dx * sn + dy * cs];
}
/** SVG transform：把世界坐标放进屏幕 */
export function camTransform(c: CamState, W: number, H: number) {
  const k = c.z * viewScale(W, H);
  return `translate(${W / 2} ${H / 2}) rotate(${(c.r * 180) / Math.PI}) scale(${k}) translate(${-c.x} ${-c.y})`;
}
