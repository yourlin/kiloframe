// 象形人骨架。单位：身高 = 1，原点 = 髋部，面向 +x，y 向下。
// 角度：rot 全身（正 = 向前翻 / 顺时针），torso 上身前倾，head 点头；
// 四肢以"垂直向下 = 0°，向前 = 90°，举过头 = 180°，向后 = 负"计；手臂在躯干坐标系里，腿在全身坐标系里；
// 前臂 aR2 / 小腿 lR2 写的是同一坐标系下的绝对角（不是相对上一节）。R = 近侧（亮），L = 远侧（暗）。
import { E, EaseName, lerp } from "./motion";

export type Pt = [number, number];
export type Pose = {
  x?: number; y?: number; rot?: number; torso?: number; head?: number;
  aL1?: number; aL2?: number; aR1?: number; aR2?: number;
  lL1?: number; lL2?: number; lR1?: number; lR2?: number;
};
export type Key = Pose & { b: number; e?: EaseName };
export type Joints = { p: Required<Pose>; hip: Pt; neck: Pt; sho: Pt; head: Pt; up: Pt; aL: [Pt, Pt, Pt]; aR: [Pt, Pt, Pt]; lL: [Pt, Pt, Pt]; lR: [Pt, Pt, Pt] };

export const LEN = { torso: 0.3, neck: 0.045, head: 0.082, ua: 0.16, fa: 0.15, th: 0.225, sh: 0.225 };
export const WID = { torso: 0.145, arm: 0.076, leg: 0.094 };
export const POSE_DEFAULT: Required<Pose> = { x: 0, y: 0, rot: 0, torso: 0, head: 0, aL1: -8, aL2: -4, aR1: 8, aR2: 12, lL1: -4, lL2: -4, lR1: 4, lR2: 4 };

const D2R = Math.PI / 180;
export const rot2 = (v: Pt, deg: number): Pt => {
  const a = deg * D2R, c = Math.cos(a), s = Math.sin(a);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
};
const dirDown = (deg: number, frame: number): Pt => rot2([Math.sin(deg * D2R), Math.cos(deg * D2R)], frame);
const add = (p: Pt, v: Pt, k: number): Pt => [p[0] + v[0] * k, p[1] + v[1] * k];

/** 姿势 → 关节坐标 */
export const joints = (pose: Pose): Joints => {
  const p = { ...POSE_DEFAULT, ...pose } as Required<Pose>;
  const hip: Pt = [p.x, p.y];
  const tf = p.rot + p.torso;
  const up = rot2([0, -1], tf);
  const neck = add(hip, up, LEN.torso);
  const sho = add(hip, up, LEN.torso - 0.025);
  const head = add(neck, rot2(up, p.head), LEN.neck + LEN.head);
  const arm = (a1: number, a2: number): [Pt, Pt, Pt] => {
    const e = add(sho, dirDown(a1, tf), LEN.ua);
    return [sho, e, add(e, dirDown(a2, tf), LEN.fa)];
  };
  const leg = (l1: number, l2: number): [Pt, Pt, Pt] => {
    const k = add(hip, dirDown(l1, p.rot), LEN.th);
    return [hip, k, add(k, dirDown(l2, p.rot), LEN.sh)];
  };
  return { p, hip, neck, sho, head, up, aL: arm(p.aL1, p.aL2), aR: arm(p.aR1, p.aR2), lL: leg(p.lL1, p.lL2), lR: leg(p.lR1, p.lR2) };
};

/** 两个姿势按角度线性插值 */
export const lerpPose = (a: Pose, b: Pose, t: number): Pose => {
  const o: Record<string, number> = {};
  const A = a as Record<string, number>, B = b as Record<string, number>, D = POSE_DEFAULT as Record<string, number>;
  for (const k of Object.keys(D)) o[k] = lerp(A[k] ?? D[k], B[k] ?? D[k], t);
  return o as Pose;
};

/** 关键帧姿势：keys = [{b: 拍, ...姿势, e: 缓动}]，u = 本卡开始后的拍数，loop = 循环长度（拍） */
export const keyPose = (keys: Key[], u: number, loop?: number): Pose => {
  if (loop) u = ((u % loop) + loop) % loop;
  if (u <= keys[0].b) return keys[0];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (u < b.b) return lerpPose(a, b, E[b.e ?? "io"]((u - a.b) / (b.b - a.b)));
  }
  const last = keys[keys.length - 1];
  // nosemgrep: unsafe-dynamic-method -- fixed easing table keyed by a typed EaseName
  if (loop) return lerpPose(last, keys[0], E[keys[0].e ?? "io"]((u - last.b) / (loop - last.b + keys[0].b)));
  return last;
};

/** 跑步循环：ph 相位（圈），k 力度 0..1 */
export const runCycle = (ph: number, k = 1, lean?: number): Pose => {
  const s = Math.sin(ph * Math.PI * 2), c = Math.cos(ph * Math.PI * 2);
  const sw = 55 * k, ln = lean ?? 12 * k;
  const legR = s * sw, legL = -s * sw;
  const knee = (l: number, cc: number) => l - (20 + 70 * k * Math.max(0, -cc) + 25 * k * (l < 0 ? 1 : 0.3));
  return {
    torso: ln, rot: 0, y: -Math.abs(c) * 0.03 * k,
    lR1: legR, lR2: knee(legR, c), lL1: legL, lL2: knee(legL, -c),
    aR1: -s * 60 * k, aR2: -s * 60 * k + 85, aL1: s * 60 * k, aL2: s * 60 * k + 85,
  };
};
/** 走路循环 */
export const walkCycle = (ph: number): Pose => {
  const s = Math.sin(ph * Math.PI * 2);
  return { torso: 4, y: -Math.abs(Math.cos(ph * Math.PI * 2)) * 0.012, lR1: s * 28, lR2: s * 28 - 6, lL1: -s * 28, lL2: -s * 28 - 6, aR1: -s * 32, aR2: -s * 32 + 70, aL1: s * 32, aL2: s * 32 + 70 };
};
/** 抛物线：从 a 到 b，弧高 h，t 0→1 */
export const arcPath = (a: Pt, b: Pt, h: number, t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - h * 4 * t * (1 - t)];
