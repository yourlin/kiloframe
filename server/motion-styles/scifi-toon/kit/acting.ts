// acting.ts — 表演和走位：默认姿态（呼吸、点头）、按台词时间开合的嘴、眨眼、走路、抛物线飞行、落地挤压、被门吸入/吐出
// 约定：角色的姿态、嘴、眨眼、走路按 12fps 步进（传 q(t)）；镜头、传送门、飞行道具、转场每帧平滑（传 t）。
import { clamp, lerp, seg, ss, eo, ei, back, hash, q } from "./lib";
import type { GeniusPose, SidekickPose } from "./chars";

/** 一句台词的时间（秒，相对镜头开头）；who 是说话人 */
export type Line = { from: number; to: number; who?: string; text?: string };

/**
 * 嘴的开合：说话人在 lines 里有台词的时段，按 12fps 一拍换一个口型（o 张合、w 宽窄），其余时间闭嘴。
 * 没有音频包络，口型由带种子的伪随机给出；尖叫时把 o 乘 1.3～1.9。
 */
export function talk(t: number, lines: Line[], who?: string, seed = 1) {
  const tq = q(t);
  for (const L of lines) {
    if (who && L.who && L.who !== who) continue;
    if (tq >= L.from && tq < L.to) {
      const k = Math.floor((tq - L.from) * 12);
      const r = hash(k * 1.31 + seed * 7.7 + L.from * 3.1);
      const o = k % 5 === 4 ? .08 : .2 + .8 * r;
      const b = hash(k * 2.17 + seed * 3.3);
      return { o, w: .8 + .45 * b - .2 * o, talking: true };
    }
  }
  return { o: 0, w: 1, talking: false };
}
/** t 落在 list 里某个时刻之后 d 秒内 → 闭眼 */
export const blinkAt = (t: number, list: number[], d = .12) => list.some((b) => t >= b && t < b + d);
/** 自发眨眼：约每 2 秒一次、随机跳过，12fps 两拍 */
export const idleBlink = (t: number, seed = 0) => { const k = Math.floor(t * 12); const on = hash(Math.floor(k / 26) * 7.1 + seed) > .4; return on && (k % 26 === 0 || k % 26 === 1); };

/** 传送门弹开：轻微过冲（~12%），0.32 秒；x = 打开后经过的秒数 */
export const popOpen = (x: number) => x <= 0 ? 0 : back(clamp(x / .32), 1.7);
/** 关门：0.3 秒 easeIn 缩回；x = 开始关之后的秒数 */
export const popClose = (x: number) => 1 - ei(seg(x, 0, .3));

/** 走路位移：t0→t1 从 a 到 b（smoothstep） */
export const walk = (t: number, t0: number, t1: number, a: number, b: number) => lerp(a, b, ss(seg(t, t0, t1)));
/** 走路时两只脚的偏移（12fps 步进的 tq）：返回 [legL, legR] */
export const legsWalk = (tq: number, on: boolean, amp = 22): number[][] => on
  ? [[Math.sin(tq * 12) * amp, -Math.max(0, Math.cos(tq * 12)) * 14], [-Math.sin(tq * 12) * amp, -Math.max(0, -Math.cos(tq * 12)) * 14]]
  : [[0, 0], [0, 0]];
/** 落地挤压：tl 落地时刻，衰减余弦，幅度 22%，0.5 秒内回到 1 → 用作 sq */
export const landSq = (t: number, tl: number) => { const u = t - tl; if (u < 0 || u > .5) return 1; return 1 - .22 * Math.exp(-u * 9) * Math.cos(u * 30); };
/** 从 a 抛物线飞到 b，最高点比连线高 h */
export const arcPos = (t: number, t0: number, t1: number, a: number[], b: number[], h: number) => { const u = clamp((t - t0) / (t1 - t0)); return [lerp(a[0], b[0], u), lerp(a[1], b[1], u) - Math.sin(u * Math.PI) * h]; };

type Pose = GeniusPose | SidekickPose;
/** 被传送门吸进去：t0→t1 往门中心 (px, py) 飞、缩小 95%、纵向拉长 60%、前倾 */
export function sucked<P extends Pose>(P: P, t: number, t0: number, t1: number, px: number, py: number): P {
  const u = ei(seg(t, t0, t1)); if (u <= 0) return P;
  return { ...P, x: lerp(P.x, px, u), y: lerp(P.y, py + 200, u), s: (P.s ?? 1) * (1 - u * .95), sq: 1 + u * .6, lean: (P.lean || 0) + u * .4 };
}
/**
 * 从传送门吐出来：t0 出门，tl 落在 P 的位置；飞行中纵向拉长、举手、从 40% 大小长到 100%，落地后 landSq 挤压。
 * t0 之前返回 null（还没出来，不要画）。
 */
export function spit<P extends Pose>(P: P, t: number, t0: number, tl: number, from: number[], h = 160): P | null {
  if (t < t0) return null;
  if (t < tl) {
    const [x, y] = arcPos(t, t0, tl, from, [P.x, P.y], h); const u = seg(t, t0, tl);
    return { ...P, x, y, sq: 1.25 - u * .25, lean: (P.lean || 0) + (1 - u) * .5 * (P.face || 1), s: (P.s ?? 1) * lerp(.4, 1, eo(u * 2)), armR: { h: [60, -150], bend: 30 }, armL: { h: [-60, -150], bend: -30 } };
  }
  return { ...P, sq: landSq(t, tl) };
}

/** 厌世天才的默认姿态：半垂眼皮 0.47、嘴角下撇、呼吸 ±0.8%、说话时随口型点头。lines 给台词时间（who 不填就都算他的） */
export function geniusPose(t: number, o: Partial<GeniusPose> = {}, lines: Line[] = [], who?: string): GeniusPose {
  const m = talk(t, lines, who, 1), tq = q(t);
  return {
    x: 1180, y: 900, s: 1, face: -1, lid: .47, look: [0, 0],
    armR: { h: [22, 168], bend: 18 }, armL: { h: [-22, 168], bend: -18 },
    mouth: { o: m.o, w: m.w, sm: -.35 }, sq: 1 + .008 * Math.sin(tq * 2.3),
    headTilt: .12 + (m.talking ? (m.o - .3) * .07 : 0), ...o,
  };
}
/** 紧张搭档的默认姿态：紧张度 0.4（抖）、眉毛上挑、自发眨眼、呼吸 ±1.2% */
export function sidekickPose(t: number, o: Partial<SidekickPose> = {}, lines: Line[] = [], who?: string): SidekickPose {
  const m = talk(t, lines, who, 2), tq = q(t);
  return {
    x: 760, y: 900, s: 1, face: 1, t, nerv: .4, look: [.5, -.2], blink: idleBlink(t),
    mouth: { o: m.o * 1.15, w: m.w, sm: -.5 }, armR: { h: [-44, 76], bend: 20 }, armL: { h: [44, 76], bend: -20 },
    sq: 1 + .012 * Math.sin(tq * 3.1), headTilt: m.talking ? (m.o - .3) * .1 : Math.sin(tq * 1.7) * .03, ...o,
  };
}
/** 单词惊吓的镜头抖动：t0 起 dur 秒，幅度 amp 线性衰减到 0（传给 cam 的 shake） */
export const shakeAt = (t: number, t0: number, amp = 14, dur = .45) => t < t0 || t > t0 + dur ? 0 : amp * (1 - seg(t, t0, t0 + dur));
