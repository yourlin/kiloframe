// 时间、缓动、相机路径、确定性随机数、噪声。全部是纯函数：只由传入的 t（秒）决定。
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/** t 在 [a, b] 里的进度 0~1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** smoothstep */
export const ss = (x: number) => {
  const v = clamp(x);
  return v * v * (3 - 2 * v);
};
export const eio = (x: number) => {
  const v = clamp(x);
  return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
};
export const eo = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 单调三次插值（Fritsch–Carlson）：keys = [[t, v], …]，不过冲 */
export function monotone(keys: [number, number][]) {
  const n = keys.length;
  const xs = keys.map((k) => k[0]);
  const ys = keys.map((k) => k[1]);
  if (n === 1) return () => ys[0];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      m[i] = k * a * d[i];
      m[i + 1] = k * b * d[i];
    }
  }
  return (t: number) => {
    if (t <= xs[0]) return ys[0];
    if (t >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && t > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const u = (t - xs[i]) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    return (
      (2 * u3 - 3 * u2 + 1) * ys[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * ys[i + 1] + (u3 - u2) * h * m[i + 1]
    );
  };
}
export type Vec3 = [number, number, number];
/** 相机路径：keys = [[t, [x, y, z]], …]（2~7 个关键点），每个分量单调三次插值，不过冲 */
export function track(keys: [number, Vec3][]) {
  const f = [0, 1, 2].map((c) => monotone(keys.map((k) => [k[0], k[1][c]] as [number, number])));
  return (t: number): Vec3 => [f[0](t), f[1](t), f[2](t)];
}

/** 火苗闪烁倍数 ≈ 1 ± 0.2（三个正弦叠加） */
export const flick = (t: number, s = 0) =>
  1 + 0.09 * Math.sin(t * 13.1 + s) + 0.06 * Math.sin(t * 23.7 + s * 2.1) + 0.05 * Math.sin(t * 7.3 + s * 3.3);

/** 闪电曲线：每个 [时刻, 强度]：0.15 s 主闪 → 暗 → 0.06 s 再闪 → 指数衰减。返回 0~1 */
export function flashCurve(t: number, strikes: [number, number][]) {
  let f = 0;
  for (const [e, k] of strikes) {
    const d = t - e;
    if (d < 0 || d > 1.2) continue;
    f = Math.max(
      f,
      k * (d < 0.15 ? 0.92 + 0.08 * Math.sin(d * 140) : d < 0.24 ? 0.08 : d < 0.3 ? 0.42 : 0.42 * Math.exp(-(d - 0.3) * 9)),
    );
  }
  return f;
}
/** 点燃的曝光爆闪：t0 之后按 0.22 s 时间常数衰减 */
export const burst = (t: number, t0: number, tau = 0.22) => (t >= t0 ? Math.exp(-(t - t0) / tau) : 0);
/** 灯熄灭：在 [a, b] 里闪两下后熄灭（返回亮度 0~1） */
/** 灯熄灭：闪两下后熄灭（原版 0.85 s）。各级亮度之间用约 2 帧（u 的 8%）线性过渡——旧版是一帧硬切，灯、光带、海面反光整片一起跳，看着卡 */
const FAIL_STEPS: [number, number][] = [[0, 0.3], [0.25, 1], [0.4, 0.15], [0.62, 0.7], [0.72, 0.05]];
export function failCurve(t: number, a: number, b: number) {
  if (t < a) return 1;
  if (t >= b) return 0;
  const u = (t - a) / (b - a);
  const R = 0.08; // 过渡宽度（u）
  let v = 1; // 从亮着（1）进入第一级也走过渡，t < a 时连续
  for (let i = 0; i < FAIL_STEPS.length; i++) {
    const [u0, lv] = FAIL_STEPS[i];
    v = lerp(v, lv, clamp((u - Math.max(0, u0 - R / 2)) / R));
  }
  return v * (1 - u * 0.6);
}
/** 一盏接一盏亮：第 i 盏在 t0 + i·gap 开始，用 dur 秒亮起（默认 0.7 s 间隔、0.5 s 亮起） */
export const stagger = (t: number, i: number, t0: number, gap = 0.7, dur = 0.5) => ss(seg(t, t0 + i * gap, t0 + i * gap + dur));
/** 步进帧：每秒 fps 帧地在 names 里循环（人物走路、待机） */
export const stepFrame = <T,>(t: number, names: T[], fps: number) => names[Math.floor(t * fps) % names.length];

// —— 确定性随机数和噪声 ——
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x: number, y: number) => (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
export function h2(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vn2(x: number, y: number, s = 0) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi, s);
  const b = h2(xi + 1, yi, s);
  const c = h2(xi, yi + 1, s);
  const d = h2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x: number, y: number, s = 0, o = 4) => {
  let a = 0;
  let f = 1;
  let w = 0.5;
  let t = 0;
  for (let i = 0; i < o; i++) {
    a += vn2(x * f, y * f, s + i * 17) * w;
    t += w;
    f *= 2;
    w *= 0.5;
  }
  return a / t;
};
/** 带种子的随机数发生器（建场景时摆道具用；不要在 update 里调用，会随帧数漂移） */
export function mulberry(seed: number) {
  let sd = seed | 0;
  return function () {
    sd = (sd + 0x6d2b79f5) | 0;
    let t = Math.imul(sd ^ (sd >>> 15), 1 | sd);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 竖屏视野：横屏 fov（竖直角，度）原样返回；竖屏时加大竖直视野，让水平方向保留横屏的 keep（默认 62%）宽度 */
export function fitFov(fov: number, aspect: number, keep = 0.62) {
  if (aspect >= 1) return fov;
  const r = Math.PI / 180;
  const hL = 2 * Math.atan(Math.tan((fov * r) / 2) * (16 / 9));
  const hP = hL * keep;
  return Math.min(80, (2 * Math.atan(Math.tan(hP / 2) / aspect)) / r);
}
