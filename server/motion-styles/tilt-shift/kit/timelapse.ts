// 延时摄影的时钟：镜头内时间 t（秒）→ 城市时钟（06:00 起的秒数）。倍率随时间变化 = 速度变化。
// 延时的"卡顿感"：快进时整个世界按低频步进（≥×6 用 8 Hz，×2～×6 用 12 Hz，×2 以下平滑），镜头每帧平滑。
import { clamp, ss } from "./lib";

export type RateFn = (t: number) => number;

export type TimeLapse = {
  /** 这个镜头内 t 秒时的倍率 */
  rate: RateFn;
  /** 步进后的时间（给世界用；相机用原始 t） */
  stepT: (t: number) => number;
  /** t 秒时的城市时钟（06:00 起的秒数）；传 stepT(t) 得到卡顿的时钟 */
  clockAt: (t: number) => number;
};

/** 常量倍率 */
export const constRate = (r: number): RateFn => () => r;

/** 速度落差：t0 之前 from，t0→t1 smoothstep 过渡到 to（×40 → ×1 的"掉到真实时间"就用它） */
export const rampRate = (from: number, to: number, t0: number, t1: number): RateFn => (t) =>
  t <= t0 ? from : t >= t1 ? to : from + (to - from) * ss((t - t0) / (t1 - t0));

/** 多段倍率：[[t, rate], …] 之间 smoothstep 过渡 */
export const keyRate = (keys: [number, number][]): RateFn => (t) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, ra] = keys[i], [b, rb] = keys[i + 1];
    if (t <= b) return ra + (rb - ra) * ss((t - a) / (b - a));
  }
  return keys[keys.length - 1][1];
};

/** 步进频率：≥×6 → 8 Hz；×2～×6 → 12 Hz；×2 以下 0（不步进） */
export const stepHz = (r: number) => (r >= 6 ? 8 : r >= 2 ? 12 : 0);

/**
 * 建一个镜头的延时时钟。dur 是镜头时长（秒），clock0 是镜头起点的城市时钟（06:00 起的秒数，比如 07:12 = 72*60）。
 * 1 ms 步长预积分，确定性。
 */
export function makeTimeLapse(opts: { dur: number; clock0: number; rate: RateFn }): TimeLapse {
  const { dur, clock0, rate } = opts;
  const n = Math.ceil(dur * 1000) + 2;
  const tab = new Float64Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    tab[i] = acc;
    const t = i / 1000;
    acc += (rate(t) + rate(t + 0.001)) / 2 / 1000;
  }
  const clockAt = (t: number) => {
    const f = clamp(t * 1000, 0, n - 1), i = Math.floor(f), u = f - i;
    const a = tab[i], b = tab[Math.min(i + 1, n - 1)];
    return clock0 + a + (b - a) * u;
  };
  const stepT = (t: number) => {
    const hz = stepHz(rate(t));
    return hz ? Math.floor(t * hz + 1e-6) / hz : t;
  };
  return { rate, stepT, clockAt };
}

/** 城市时钟 → ["07:12", "30"]（时:分，秒） */
export const fmtClock = (c: number): [string, string] => {
  const s = Math.floor(c) + 6 * 3600, h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60, x = s % 60;
  return [String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0"), String(x).padStart(2, "0")];
};

/** "HH:MM" → 06:00 起的秒数 */
export const clockOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h - 6) * 3600 + m * 60;
};
