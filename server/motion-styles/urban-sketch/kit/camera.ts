// 2D 镜头：在一张大页面上推、拉、横移、升降、甩、冲击抖动。设计好的运动用三次缓动，跟拍用临界阻尼弹簧（手持的滞后感）。
import type { Cam } from "./compositor";
import { Pt, clamp, eio, lerp } from "./core";
import { Page } from "./page";


/** 屏幕单位：竖屏横屏都按短边 1080 算 */
export const unitOf = (width: number, height: number) => Math.min(width, height) / 1080;

/** 关键帧镜头：keys = [[秒, Cam], …]，两帧之间用 ease（默认 easeInOutCubic） */
export function camPath(keys: [number, Cam][], ease: (u: number) => number = eio) {
  return (t: number): Cam => {
    if (t <= keys[0][0]) return { rot: 0, ...keys[0][1] };
    for (let i = 0; i < keys.length - 1; i++) {
      const [t0, a] = keys[i], [t1, b] = keys[i + 1];
      if (t <= t1) {
        const u = ease((t - t0) / (t1 - t0 || 1));
        return { cx: lerp(a.cx, b.cx, u), cy: lerp(a.cy, b.cy, u), z: lerp(a.z, b.z, u), rot: lerp(a.rot ?? 0, b.rot ?? 0, u) };
      }
    }
    return { rot: 0, ...keys[keys.length - 1][1] };
  };
}
/** 跟拍：临界阻尼弹簧追一个目标（目标前移 lead 秒），stiffness 28 = 从容跟随，70 = 紧跟（坠落、冲刺） */
export function springFollow(target: (t: number) => Pt, t0: number, t1: number, o: { stiffness?: number; lead?: number; offset?: Pt } = {}) {
  const k = o.stiffness ?? 28, d = 2 * Math.sqrt(k), dt = 1 / 240, lead = o.lead ?? 0.15, off = o.offset ?? [0, 0];
  const goal = (t: number): Pt => {
    const c = target(t), c2 = target(t + lead);
    return [c[0] + (c2[0] - c[0]) * 0.9 + off[0], c[1] + (c2[1] - c[1]) * 0.6 + off[1]];
  };
  const out: Pt[] = [];
  let p = goal(t0);
  const v = [0, 0];
  for (let t = t0; t <= t1 + 0.1; t += dt) {
    const g = goal(t);
    for (let j = 0; j < 2; j++) {
      const a = k * (g[j] - p[j]) - d * v[j];
      v[j] += a * dt;
      p = j === 0 ? [p[0] + v[0] * dt, p[1]] : [p[0], p[1] + v[1] * dt];
    }
    out.push(p);
  }
  return (t: number): Pt => out[clamp(Math.round((t - t0) * 240), 0, out.length - 1)];
}
/** 冲击抖动：t0 起 dur 秒（默认 0.35），幅度 amp 像素线性衰减 */
export function shake(cam: Cam, t: number, t0: number, dur = 0.35, amp = 5): Cam {
  if (t < t0 || t > t0 + dur) return cam;
  const k = (1 - (t - t0) / dur) * amp;
  return { ...cam, cx: cam.cx + Math.sin(t * 91) * k, cy: cam.cy + Math.cos(t * 77) * k };
}
/** 甩镜头的轻微滚转：在 [t0,t1] 里 ±amp 弧度摆动后回正 */
export function whipRoll(t: number, t0: number, t1: number, amp = 0.025) {
  if (t < t0 || t > t1) return 0;
  const u = (t - t0) / (t1 - t0);
  return amp * Math.sin((t - t0) * 2.2) * (1 - clamp((u - 0.75) / 0.25));
}
/** 把页面上的一个框装进画面（四周留 pad 比例），横屏竖屏都对 */
export function fitCam(box: { x: number; y: number; w: number; h: number }, width: number, height: number, pad = 0.06): Cam {
  const u = unitOf(width, height), z = Math.min((width * (1 - 2 * pad)) / box.w, (height * (1 - 2 * pad)) / box.h) / u;
  return { cx: box.x + box.w / 2, cy: box.y + box.h / 2, z, rot: 0 };
}
/** 拉远到整页（页边碎掉的边缘也在画面里） */
export const wholePage = (page: Page, width: number, height: number, pad = 0) => fitCam({ x: 0, y: 0, w: page.W, h: page.H }, width, height, pad);
/** 人物和道具的"沸腾"：每 1/12 秒换一次种子。静态页面不沸腾 */
export const boilOf = (t: number) => Math.floor(t * 12);
