// 时间工具：镜头内秒 ↔ 帧，一拍二，常用的进度函数。
import { clamp, eo, eio, ss } from "./noise";

/** a..b 秒之间的进度 0..1（夹住），可选缓动 */
export const prog = (t: number, a: number, b: number, ease: (x: number) => number = (x) => x) => ease(clamp((t - a) / (b - a)));
/** 一拍二：把秒数按 12 fps 取整（人物、角色动作用；镜头、晕开、涟漪不要用） */
export const onTwos = (t: number) => Math.floor(t * 12) / 12;
/** 墨晕半径：从 t0 起 dur 秒长到 rMax（easeOut，前快后慢，pow 1.2 让最后一段更舒缓） */
export const bloomR = (t: number, t0: number, dur: number, rMax: number) => (t < t0 ? 0 : rMax * Math.pow(eo(clamp((t - t0) / dur)), 1.2));
/** 手卷平移：t0..t1 秒从 x0 平移到 x1（easeInOutCubic）。右→左展卷时 x 从大到小 */
export const scrollPan = (t: number, t0: number, t1: number, x0: number, x1: number) => x0 + (x1 - x0) * eio(clamp((t - t0) / (t1 - t0)));
/** 决断前的静止推镜：hold 秒内缩放 1 → 1+push（默认 5%） */
export const holdPush = (t: number, t0: number, hold: number, push = 0.05) => 1 + push * ss(clamp((t - t0) / hold));
