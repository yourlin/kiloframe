// 基础工具：带种子的随机数、噪声、区间映射、关键帧轨道。全部确定性（只依赖输入）。

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 把 t 从 [a, b] 映射到 0～1（夹紧） */
export const seg = (t: number, a: number, b: number) => (b === a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
/** smoothstep 缓动（easeInOut） */
export const ss = (x: number) => x * x * (3 - 2 * x);
/** 包络：a 之前 0，a 起 fadeIn 秒升到 1，b 起 fadeOut 秒降到 0 */
export const env = (t: number, a: number, b: number, fadeIn: number, fadeOut: number) =>
  Math.min(seg(t, a, a + fadeIn), 1 - seg(t, b, b + fadeOut));

/** mulberry32：带种子的伪随机数生成器，返回 0～1 */
export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 数字哈希 → 0～1 */
export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** 一维值噪声 0～1（平滑） */
export const vnoise = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash(i), hash(i + 1), u);
};

export type Key<V> = [number, V];

/** 单调三次插值（不过冲）的数值轨道：keys = [[秒, 值], …] */
export function monotone(keys: Key<number>[]): (t: number) => number {
  const n = keys.length;
  const xs = keys.map((k) => k[0]);
  const ys = keys.map((k) => k[1]);
  if (n === 1) return () => ys[0];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]));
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

/** 二维位置轨道（每个分量单调三次插值）：keys = [[秒, [x, z]], …] */
export function track2(keys: Key<[number, number]>[]): (t: number) => [number, number] {
  const fx = monotone(keys.map(([t, v]) => [t, v[0]] as Key<number>));
  const fz = monotone(keys.map(([t, v]) => [t, v[1]] as Key<number>));
  return (t) => [fx(t), fz(t)];
}
