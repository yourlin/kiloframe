// 时间和缓动工具。全部是纯函数：画面只由 frame 决定（t = frame / fps）。

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
/** t 在 [a, b] 里的进度 0..1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a || 1e-9));
/** smoothstep */
export const ss = (x: number) => { const u = clamp(x); return u * u * (3 - 2 * u); };
/** easeInOutCubic */
export const eio = (x: number) => { const u = clamp(x); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
/** easeOutCubic */
export const eo = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
/** easeInCubic */
export const ei = (x: number) => Math.pow(clamp(x), 3);

/** 确定性哈希 → 0..1 */
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** 一维平滑噪声 → 0..1 */
export const vnoise = (x: number) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(hash(i), hash(i + 1), u);
};
/** 带种子的随机数序列（mulberry32） */
export const mulberry = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * 节拍网格：数据的节奏就是影片的节奏。选一个最细的音符正好落在整帧上的速度
 * （30fps：90 BPM 的 1/16 = 5 帧；24fps：90 BPM 的 1/32 = 2 帧）。
 * beat(k) = 第 k 拍的秒数；加速时细分拍子，不改速度。
 */
export const beatGrid = (bpm: number) => {
  const B = 60 / bpm;
  return { B, T: (k: number) => k * B, K: (t: number) => t / B };
};

/**
 * 棘轮式改刻度：在 [t0, t1] 里分 steps 下台阶，每下用 stepDur 秒 easeOut 走完。返回 0..1。
 * 平静的改刻度不用它，直接 eio(seg(...))。
 */
export const ratchet = (t: number, t0: number, t1: number, steps = 4, stepDur = 0.06) => {
  let v = 0;
  for (let i = 0; i < steps; i++) v += eo((t - (t0 + (i * (t1 - t0)) / steps)) / stepDur) / steps;
  return v;
};

/** 关键帧插值：keys = [[t, v], ...]，段内 easeInOut */
export const keyed = (t: number, keys: [number, number][], ease: (x: number) => number = eio) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++)
    if (t <= keys[i + 1][0]) return lerp(keys[i][1], keys[i + 1][1], ease(seg(t, keys[i][0], keys[i + 1][0])));
  return keys[keys.length - 1][1];
};

/** 线性比例尺 */
export const linear = (d0: number, d1: number, r0: number, r1: number) => (v: number) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
