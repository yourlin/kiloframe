// 时间工具：所有动画都是 t（秒）的纯函数，t = frame / fps。
// 定格节奏：角色和积木按 12fps 步进（stepT），相机、对焦、火焰、飞行物用原始 t 平滑移动。
import { random } from "remotion";

export const ANIM_FPS = 12;
/** 定格步进：把 t 量化到 12fps（拍两格） */
export const stepT = (t: number, fps = ANIM_FPS) => Math.floor(t * fps + 1e-6) / fps;

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** t 在 [t0, t1] 里的进度 0~1 */
export const seg = (t: number, t0: number, t1: number) => clamp((t - t0) / Math.max(1e-6, t1 - t0));
export const eio = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2); // easeInOutQuad
export const eo = (u: number) => 1 - (1 - u) * (1 - u); // easeOutQuad
export const ss = (u: number) => u * u * (3 - 2 * u); // smoothstep
/** 0~1 的确定性哈希（每帧抖动用） */
export const hash = (n: number) => random(`brick-${n}`);
/** 带种子的伪随机序列（摆零件、散落位置） */
export const seeded = (seed: number) => {
  let s = Math.floor(seed * 9301 + 49297) % 233280 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

export type Vec3 = [number, number, number];
const v3lerp = (a: Vec3, b: Vec3, u: number): Vec3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];

/** 弧线：a → b，中间抬高 lift */
export const arc = (a: Vec3, b: Vec3, u: number, lift: number): Vec3 => {
  const p = v3lerp(a, b, u);
  p[1] += Math.sin(Math.PI * u) * lift;
  return p;
};

export const SNAP = { overshoot: 0.35, settle: 0.17, fly: 0.5, lift: 3.5 };

export type FlyIn = {
  /** 从哪里飞来（世界坐标） */
  from: Vec3;
  /** 卡到哪里 */
  to: Vec3;
  /** 落定（咔哒）的时刻，秒 */
  land: number;
  /** 飞行时长，默认 0.5 秒 */
  fly?: number;
  /** 弧高，默认 3.5 格 */
  lift?: number;
  /** 飞行中绕 y 转几圈，默认 1 */
  spin?: number;
  /** 起飞前停在 from 还是隐藏，默认 hide */
  before?: "hide" | "hold";
};

/**
 * 一块积木沿弧线飞来、咔哒卡位：落定时从上方 0.35 格过冲回到 0（约 0.17 秒）。
 * t 传定格时间（stepT）。返回 { visible, pos, rotY, rotX, landed }
 */
export function flyIn(t: number, f: FlyIn) {
  const fly = f.fly ?? SNAP.fly;
  const t0 = f.land - fly;
  if (t < t0) return { visible: f.before === "hold", pos: f.from, rotY: 0, rotX: 0, landed: false };
  if (t < f.land) {
    const u = (t - t0) / fly;
    const to: Vec3 = [f.to[0], f.to[1] + SNAP.overshoot, f.to[2]];
    return {
      visible: true,
      pos: arc(f.from, to, u, f.lift ?? SNAP.lift),
      rotY: u * Math.PI * 2 * (f.spin ?? 1),
      rotX: Math.sin(u * 5) * 0.3 * (1 - u),
      landed: false,
    };
  }
  const u = seg(t, f.land, f.land + SNAP.settle);
  const dy = (1 - u) * SNAP.overshoot * (u < 0.5 ? 1 : 0.3);
  return { visible: true, pos: [f.to[0], f.to[1] + dy, f.to[2]] as Vec3, rotY: 0, rotX: 0, landed: true };
}

/** 冲击手持抖动：t0 起 0.2 秒进、持续 dur 秒后收；每个 24fps 帧换一次抖动。返回加到相机位置上的偏移 */
export function shake(t: number, t0: number, dur = 2, amp = 0.9): Vec3 {
  const k = seg(t, t0, t0 + 0.2) * (1 - seg(t, t0 + 0.4, t0 + dur));
  const fr = Math.floor(t * 24);
  return [(hash(fr) - 0.5) * amp * k, (hash(fr + 99) - 0.5) * amp * k, 0];
}

/** 走路的步伐相位：从 A 走到 B（t0~t1），步长 stride 格 */
export function walk(t: number, t0: number, t1: number, A: Vec3, B: Vec3, stride = 2.6) {
  const u = seg(t, t0, t1);
  const p = v3lerp(A, B, u);
  const d = Math.hypot(B[0] - A[0], B[2] - A[2]) * u;
  return { pos: p, moving: t > t0 && t < t1, phi: (d / stride) * Math.PI * 2 };
}
