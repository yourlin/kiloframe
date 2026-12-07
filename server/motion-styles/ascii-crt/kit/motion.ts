// 时间工具：一切按秒 t（= frame / fps）算，全部确定性。数字照旧版：余辉 τ = .12 s，光标半周期 .3 s（闪烁周期 .5~.6 s）。
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/** t 在 [a, b] 里的进度 0~1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 字号推拉一律用对数插值：cw 从 a 到 b 的每一步看起来一样快 */
export const lerpLog = (a: number, b: number, t: number) => Math.exp(lerp(Math.log(a), Math.log(b), t));
export const EASE = {
  smooth: (t: number) => {
    t = clamp(t);
    return t * t * (3 - 2 * t);
  },
  /** 推拉镜头用（easeInOutCubic） */
  inOut: (t: number) => {
    t = clamp(t);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  },
  out: (t: number) => 1 - Math.pow(1 - clamp(t), 3),
};
/** 带种子的哈希 0~1 */
export const hsh = (a: number, b = 0) => {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** 磷光余辉：在 tOff 熄灭后按 τ 衰减 */
export const TAU = 0.12;
export const decay = (t: number, tOff: number, tau = TAU) => (t < tOff ? 1 : Math.exp(-(t - tOff) / tau));
/** 在 ons 列出的时刻亮 dur 秒（光标"眨"几下），熄灭时带余辉 */
export const flash = (t: number, ons: number[], dur = 0.3) => {
  let v = 0;
  for (const o of ons) if (t >= o) v = Math.max(v, t < o + dur ? 1 : decay(t, o + dur));
  return v;
};
/** 常亮闪烁的光标：period 秒一周期，前一半亮，后一半带余辉灭（默认 .5 s） */
export const blink = (t: number, t0 = 0, period = 0.5) => {
  if (t < t0) return 0;
  const r = (t - t0) % period;
  return r < period / 2 ? 1 : decay(r, period / 2);
};

/** 匀速打字：从 t0 起每 dt 秒一个字，返回已经打出的字数（0~n） */
export const typedN = (t: number, t0: number, dt: number, n: number) =>
  t < t0 ? 0 : Math.min(n, Math.floor((t - t0) / dt) + 1);
/** 打字速度（秒/字）：机器输出 .012，命令 .038，片名、重要的一句 .12~.15 */
export const TYPE = { boot: 0.012, command: 0.038, title: 0.15, line: 0.12 } as const;
/**
 * 人手打字：给出每个字出现的时刻（不均匀：词间停顿、偶尔连击、句号前犹豫）。
 * 返回长度 = str.length 的时刻表；用 timesTyped(t, times) 得字数。
 */
export const humanTimes = (str: string, t0: number, base = 0.13, seed = 1): number[] => {
  const out: number[] = [];
  let t = t0;
  for (let k = 0; k < str.length; k++) {
    out.push(t);
    const c = str[k];
    const r = hsh(k + seed * 31, seed);
    let d = base * (0.55 + r * 0.9);
    if (c === " ") d += base * (0.6 + hsh(k, seed + 7) * 1.4);
    if (r > 0.82) d *= 0.35;
    if (str[k + 1] === "." || str[k + 1] === "?") d += base * 2.2;
    t += d;
  }
  return out;
};
export const timesTyped = (t: number, times: number[]) => times.filter((x) => t >= x).length;

/** 跳数计数器：从 a 跑到 b，先快后慢（指数 2.2），整数跳 */
export const roller = (t: number, t0: number, t1: number, a: number, b: number, pow = 2.2) =>
  Math.floor(lerp(a, b, 1 - Math.pow(1 - seg(t, t0, t1), pow)) + 1e-6);
/** 文本进度条：[#####.....] */
export const bar = (p: number, n = 20, on = "#", offc = ".") => {
  const k = Math.floor(clamp(p) * n);
  return "[" + on.repeat(k) + offc.repeat(n - k) + "]";
};
