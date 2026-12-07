// 时间工具：只有两种曲线——精确缓动 cubic-bezier(.6,0,.25,1)（落位）和线性（画线、播放线、例外）。
// 没有回弹、没有弹簧、没有过冲。所有时长都是音符时值，落位"提前一个音符起步、正好落在拍上"。
// 流畅底线：任何一次落位至少 MIN_MOVE（一个八分音符）。30 fps 下一个十六分音符只有 3.75 帧，
// 加上陡的缓动等于一帧跳到位，看起来是"蹦"不是"动"；拉到 7.5 帧以后每帧最多走 1/3 的路。节拍不变：只是起步更早。
import { useCurrentFrame, useVideoConfig } from "remotion";

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** [a, b] 上 0→1 的线性进度（夹紧） */
export const seg = (t: number, a: number, b: number) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));

export const cubicBezier = (x1: number, y1: number, x2: number, y2: number) => {
  const bx = (s: number) => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
  const by = (s: number) => 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let s = t;
    for (let i = 0; i < 30; i++) {
      const x = bx(s);
      if (Math.abs(x - t) < 1e-6) break;
      if (x < t) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return by(s);
  };
};
/** 全片唯一的缓动。比 (.7,0,.2,1) 稍缓一点：同样 0.25 秒，单帧位移从 42% 降到 36%，还是"精确落位"的性格 */
export const E = cubicBezier(0.6, 0, 0.25, 1);

/** 节拍（秒）：默认 120 BPM。BEAT 一拍、E8 八分音符、E16 十六分音符、BAR 一小节 */
export const tempo = (bpm = 120) => {
  const BEAT = 60 / bpm;
  return { BPM: bpm, BEAT, E8: BEAT / 2, E16: BEAT / 4, BAR: BEAT * 4 };
};
export const { BPM, BEAT, E8, E16, BAR } = tempo(120);
/** 最短动作时长（秒）= 一个八分音符：snap、steps、Rule 等都不会短于它（节拍照旧，提前起步） */
export const MIN_MOVE = 0.25;

/** 吸附：在 t1 落位，提前 d 秒起步（默认一个八分音符，最短 MIN_MOVE），精确缓动 */
export const snap = (t: number, t1: number, d: number = E8) => E(seg(t, t1 - Math.max(d, MIN_MOVE), t1));
/** 线性段 */
export const lin = (t: number, a: number, b: number) => seg(t, a, b);
/** 分级上升：[a, b] 内分 n 级台阶，"一格一格"。
 *  每级的缓动窗口比一级宽（至少 MIN_MOVE，且和相邻级重叠），所以升起是连续的、每过一级明显减速一次，
 *  但没有停住不动的死帧（旧版每级各自 0→1 再停住，30 fps 下一级不到 4 帧，看着一卡一卡） */
export const steps = (t: number, a: number, b: number, n = 4) => {
  if (b <= a) return t >= b ? 1 : 0;
  const span = (b - a) / n;
  const ov = (Math.max(span * 1.5, MIN_MOVE) - span) / 2; // 每级向两边各多出来的时间
  let v = 0;
  for (let i = 0; i < n; i++) v += E(seg(t, Math.max(a, a + i * span - ov), Math.min(b, a + (i + 1) * span + ov)));
  return clamp(v / n);
};

export type TrackKey<V> = [tArrive: number, value: V, dur?: number];
/** 多段吸附轨道：keys = [[到达时刻, 值, 时长?], …]；值可以是数或数组。每段在到达时刻落位 */
export function track(keys: TrackKey<number>[]): (t: number) => number;
export function track(keys: TrackKey<number[]>[]): (t: number) => number[];
export function track(keys: TrackKey<number | number[]>[]) {
  return (t: number) => {
    let v = keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [t1, v1, d = E8] = keys[i];
      if (t < t1 - d) break;
      const p = snap(t, t1, d);
      const from = v;
      v = Array.isArray(v1) ? v1.map((x, j) => lerp((from as number[])[j], x, p)) : lerp(from as number, v1, p);
      if (p < 1) break;
    }
    return v;
  };
}

/** 按离起因的距离排名：近的先动。返回每个元素的名次（0 起） */
export const rippleRank = (points: [number, number][], cause: [number, number]) => {
  const d = points.map((p, k) => [k, Math.hypot(p[0] - cause[0], p[1] - cause[1])] as const);
  const rank = new Array<number>(points.length);
  [...d].sort((a, b) => a[1] - b[1]).forEach(([k], r) => (rank[k] = r));
  return rank;
};
/** 重排的落位时刻：两个一组、每组一个十六分音符 */
export const rippleTime = (t0: number, rank: number, per = 2, step: number = E16) => t0 + Math.floor(rank / per) * step;

/** 当前镜头时间（秒） */
export const useT = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return f / fps;
};
