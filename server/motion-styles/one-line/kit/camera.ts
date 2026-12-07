// 镜头：构图关键帧（中心 / 缩放 / 转动 / 跟拍权重）和笔尖跟拍混合。
// 跟拍点 = 笔尖在 t−0.55 … t+0.4 秒的加权平均（先有延迟、再带一点预判）；软约束让笔尖留在画面中间。
import { lerp } from "./noise";
import { headAt, OneLinePath, posAt } from "./geom";
import { BASE, unitScale } from "./theme";

/** t 秒；x,y 构图中心（纸面单位）；z 缩放（1 = 整幅画入画）；r 转动（度）；f 跟拍权重（0 构图，1 锁笔尖） */
export type CamKey = { t: number; x: number; y: number; z: number; r?: number; f: number };
export type Cam = { cx: number; cy: number; k: number; r: number; z: number };

const sm = (t: number) => t * t * (3 - 2 * t);
export const keyAt = (keys: CamKey[], t: number) => {
  const first = keys[0], last = keys[keys.length - 1];
  if (t <= first.t) return { ...first, r: first.r ?? 0 };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t <= b.t) {
      const u = sm((t - a.t) / (b.t - a.t || 1));
      return { t, x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: Math.exp(lerp(Math.log(a.z), Math.log(b.z), u)), r: lerp(a.r ?? 0, b.r ?? 0, u), f: lerp(a.f, b.f, u) };
    }
  }
  return { ...last, r: last.r ?? 0 };
};

export const camAt = (P: OneLinePath, keys: CamKey[], t: number, W: number, H: number): Cam => {
  const K = keyAt(keys, t);
  let fx = 0, fy = 0, ws = 0;
  for (let j = -11; j <= 8; j++) {
    const w = Math.exp(-((j + 1.5) * (j + 1.5)) / 40);
    const p = posAt(P, headAt(P, t + j * 0.05)); fx += p[0] * w; fy += p[1] * w; ws += w;
  }
  fx /= ws; fy /= ws;
  let cx = lerp(K.x, fx, K.f), cy = lerp(K.y, fy, K.f);
  const k = BASE * unitScale(W, H) * K.z, r = (K.r * Math.PI) / 180;
  // 笔尖软约束：横屏 72%×66%，竖屏 64%×70%
  const pen = posAt(P, headAt(P, t));
  const c = Math.cos(-r), s = Math.sin(-r);
  const px = (pen[0] - cx) * k, py = (pen[1] - cy) * k;
  const sx = c * px - s * py, sy = s * px + c * py;
  const portrait = H > W;
  const mx = W * (portrait ? 0.32 : 0.36), my = H * (portrait ? 0.35 : 0.33);
  const soft = (v: number, mm: number) => { const a = Math.abs(v); return a <= mm ? 0 : Math.sign(v) * (a - mm); };
  const ex = soft(sx, mx), ey = soft(sy, my);
  if (ex || ey) {
    const ic = Math.cos(r), is = Math.sin(r);
    cx += (ic * ex - is * ey) / k; cy += (is * ex + ic * ey) / k;
  }
  return { cx, cy, k, r, z: K.z };
};

/** 固定镜头（不跟笔），调试或静态构图用 */
export const fixedCam = (x: number, y: number, z: number, W: number, H: number, r = 0): Cam => ({ cx: x, cy: y, k: BASE * unitScale(W, H) * z, r: (r * Math.PI) / 180, z });

/** 纸面 → 屏幕 */
export const worldToScreen = (cam: Cam, W: number, H: number) => {
  const c = Math.cos(-cam.r), s = Math.sin(-cam.r), k = cam.k;
  return (x: number, y: number): [number, number] => {
    const px = (x - cam.cx) * k, py = (y - cam.cy) * k;
    return [W / 2 + c * px - s * py, H / 2 + s * px + c * py];
  };
};
/** 同一变换写成 SVG matrix(a b c d e f)，可再乘一个纸面缩放 u（贴图用） */
export const camMatrix = (cam: Cam, W: number, H: number, u = 1) => {
  const c = Math.cos(-cam.r), s = Math.sin(-cam.r), k = cam.k;
  const e = W / 2 - k * (c * cam.cx - s * cam.cy), f = H / 2 - k * (s * cam.cx + c * cam.cy);
  return `matrix(${c * k * u} ${s * k * u} ${-s * k * u} ${c * k * u} ${e} ${f})`;
};
