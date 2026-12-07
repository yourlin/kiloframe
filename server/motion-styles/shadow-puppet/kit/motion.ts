// 动作和灯：手持微颤、惯性摆、按上 / 揭下、点灯过冲、熄灯、镜头矩阵。数字照旧版引擎。
import { clamp, lerp, seg, eo, ei, back, vnoise, Mat } from './lib';

/** 一盏灯：[x, y, 强度 I, 热点 core]（幕布坐标） */
export type Lamp = [number, number, number, number?];
/** 镜头：[cx, cy, zoom]，看向幕布坐标 (cx, cy)，zoom 1 = 布正好铺满画面 */
export type Cam3 = [number, number, number];

/** 油灯闪烁：±6% 的 7 Hz 值噪声 + 3% 的 23 Hz 正弦，k = 第几盏（各自独立） */
export const flicker = (t: number, k = 0) => 1 + 0.06 * (vnoise(t * 7 + k * 13) - 0.5) * 2 + 0.03 * Math.sin(t * 23 + k);

/** 点灯：tOn 之前 0；dur 秒内升到 1 并过冲到约 1 + over（第一盏开场灯 dur .45 / over .35，后面接连亮起的 dur .3 / over .5） */
export const lampFlare = (t: number, tOn: number, dur = 0.3, over = 0.5) => {
  if (t < tOn) return 0;
  const u = (t - tOn) / dur;
  return u < 1 ? lerp(0.1, 1, eo(u)) + over * Math.sin(u * Math.PI) : 1;
};
/** 划火柴：tMatch～tOn 之间的一点微光（乘在 lampFlare 之前用） */
export const matchGlow = (t: number, tMatch: number, tOn: number) => (t >= tMatch && t < tOn ? 0.05 * (1 + Math.sin(t * 60)) * seg(t, tMatch, tMatch + 0.08) : 0);
/** 熄灯倍率：tOff 之前 1；0.35 秒内快速闪几下灭到 0 */
export const lampSnuff = (t: number, tOff: number, dur = 0.35) => {
  if (t < tOff) return 1;
  const u = (t - tOff) / dur;
  return u < 1 ? (1 - u) * (0.7 + 0.3 * Math.sin(u * 40)) : 0;
};
/** 曝光：1.75 / √(亮灯总强度)，十盏灯约是一盏灯的 3 倍亮，发白但不全白 */
export const exposureFor = (lamps: Lamp[], expo1 = 1.75) => expo1 / Math.sqrt(Math.max(1, lamps.reduce((a, l) => a + Math.max(0, l[2]), 0)));

export type Lift = { scale: number; blur: number; alpha: number; dy: number };
/** 按上幕布：从 2.6 倍大、模糊 34 像素，在 dur（默认 .55 秒，easeOutCubic）内贴上变清楚。blur 乘镜头缩放再用 */
export const pressOn = (t: number, t0: number, dur = 0.55): Lift => {
  const sw = eo(seg(t, t0, t0 + dur)), lift = 1 - sw;
  return { scale: 1 + lift * 1.6, blur: lift * 34, alpha: t < t0 ? 0 : 0.35 + 0.65 * sw, dy: 0 };
};
/** 揭下离幕：dur（默认 .9 秒）内放大到 1.9 倍、模糊 +30 像素、上移 40、淡出（easeIn） */
export const liftOff = (t: number, t0: number, dur = 0.9): Lift => {
  const v = seg(t, t0, t0 + dur);
  return { scale: 1 + v * 0.9, blur: v * 30, alpha: 1 - ei(v), dy: -v * 40 };
};
/** 合并按上和揭下 */
export const onCloth = (t: number, tIn: number, tOut = Infinity, inDur = 0.55, outDur = 0.9): Lift => {
  const a = pressOn(t, tIn, inDur), b = isFinite(tOut) ? liftOff(t, tOut, outDur) : { scale: 1, blur: 0, alpha: 1, dy: 0 };
  return { scale: a.scale * b.scale, blur: a.blur + b.blur, alpha: a.alpha * b.alpha, dy: b.dy };
};

/** 手持微颤：约 3 像素 / 0.018 弧度的低频抖动；tens 张力倍数（紧张时 1.8）；seed 区分不同偶人 */
export const tremor = (t: number, tens = 1, seed = 0) => ({
  dx: (vnoise(t * 2.1 + seed * 31) - 0.5) * 3 * tens,
  dy: (vnoise(t * 2.7 + 9 + seed * 31) - 0.5) * 2.4 * tens,
  rot: (vnoise(t * 1.7 + 4 + seed * 31) - 0.5) * 0.018 * tens,
});

/**
 * 惯性摆（预模拟，确定性）：drive(t) 给出偶人这一刻的头部世界角 a 和身体横坐标 x（没上场返回 null）。
 * 以 120 Hz 从 0 模拟到 dur 秒，返回 t => [翎子摆角, 腿摆角]。在组件里用 useMemo 包一次。
 * 翎子：刚度 60、阻尼 5，受头部角加速度和身体横向加速度驱动；腿：刚度 30、阻尼 3.5。
 */
export function makeSwing(drive: (t: number) => { a: number; x: number } | null, dur: number) {
  const dt = 1 / 120, n = Math.ceil(dur / dt) + 2, fa = new Float32Array(n), lg = new Float32Array(n);
  let phi = 0, om = 0, psi = 0, ps = 0, pa: number | null = null, pv = 0, px: number | null = null, vx = 0;
  for (let i = 0; i < n; i++) {
    const p = drive(i * dt);
    if (!p) { pa = null; px = null; continue; }
    const av = pa == null ? 0 : (p.a - pa) / dt, aa = (av - pv) / dt, v = px == null ? 0 : (p.x - px) / dt, ax = (v - vx) / dt;
    pa = p.a; pv = av; px = p.x; vx = v;
    om += (-60 * phi - 5 * om - 0.9 * clamp(aa, -400, 400) - 0.0025 * clamp(ax, -4000, 4000)) * dt; phi += om * dt;
    ps += (-30 * psi - 3.5 * ps - 0.0016 * clamp(ax, -4000, 4000)) * dt; psi += ps * dt;
    fa[i] = clamp(phi, -0.8, 0.8); lg[i] = clamp(psi, -0.5, 0.5);
  }
  return (t: number): [number, number] => { const i = clamp(Math.round(t * 120), 0, n - 1); return [fa[i], lg[i]]; };
}
/** 翎子每节的动态偏转（给 ArcherPose.feat）：f = makeSwing 的翎子摆角 */
export const plumeBend = (f: number) => [
  Array.from({ length: 10 }, (_, i) => f * 0.09 * (1 + i * 0.15)),
  Array.from({ length: 10 }, (_, i) => f * 0.1 * (1 + i * 0.12)),
];

/** 换片：火、水这类皮件按 12 fps 一张，返回当前是第几张 */
export const step12 = (t: number) => Math.floor(t * 12);
/** 锣点急推的进度：t0 起 frames 帧（默认 5 帧 @24fps ≈ 0.21 秒）内 0→1，带过冲 */
export const crashZoom = (t: number, t0: number, frames = 5, fps = 24) => back(seg(t, t0, t0 + frames / fps), 1.2);

/** 1 个幕布单位等于多少像素：k = min(宽, 高) / 1080 */
export const unitK = (W: number, H: number) => Math.min(W, H) / 1080;
/** 默认的布：横屏 0,0,1920,1080；竖屏 0,0,1080,1920（幕布坐标） */
export const clothRect = (W: number, H: number) => { const k = unitK(W, H); return [0, 0, W / k, H / k]; };
/** 镜头矩阵（幕布坐标 → 像素）；mir = -1 从幕后看（左右镜像） */
export const camMatrix = (cam: Cam3, W: number, H: number, mir = 1): Mat => {
  const z = cam[2] * unitK(W, H);
  return [z * mir, 0, 0, z, W / 2 - cam[0] * z * mir, H / 2 - cam[1] * z];
};
/** 推近时把镜头限制在布里面（不露黑边）；zoom < 1 时不限制（能看到戏台框） */
export const clampCam = (cam: Cam3, W: number, H: number, rect = clothRect(W, H)): Cam3 => {
  if (cam[2] < 1) return cam;
  const k = unitK(W, H), hw = W / (2 * k * cam[2]), hh = H / (2 * k * cam[2]);
  return [clamp(cam[0], rect[0] + hw, rect[2] - hw), clamp(cam[1], rect[1] + hh, rect[3] - hh), cam[2]];
};
