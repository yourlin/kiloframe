// 动画工具：全部是时间 t（秒）的纯函数，画面只由 useCurrentFrame() 决定，可以任意跳帧。
// 缓动沿用原引擎：eio（镜头环绕、开盖、浮起）、eo（零件减速飘开）、ei（合拢猛吸回）、ss（淡入淡出）。
import { useCurrentFrame, useVideoConfig } from "remotion";
import { BEAT_GRID } from "./theme";

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** t 在 [a, b] 上的线性进度，夹紧到 0～1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / Math.max(1e-6, b - a));
/** 三次缓入缓出 */
export const eio = (x: number) => (x = clamp(x), x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
/** 三次缓出 */
export const eo = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
/** 三次缓入 */
export const ei = (x: number) => Math.pow(clamp(x), 3);
/** 平滑阶跃 */
export const ss = (x: number) => (x = clamp(x), x * x * (3 - 2 * x));
/** 确定性哈希 0～1（微抖动、零件偏角用） */
export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** 区间 [a, b] 内的进度，区间外返回 null（光扫只在进行中存在） */
export const during = (t: number, a: number, b: number) => (t > a && t < b ? (t - a) / (b - a) : null);

/** 第 n 拍、第 n 小节的秒数（120 BPM） */
export const beat = (n: number) => n * BEAT_GRID.beat;
export const bar = (n: number) => n * BEAT_GRID.bar;

/** 鼓点：光脉冲、地面声波环跟着它走 */
export type Kick = { t: number; big?: boolean };
/** 切分鼓点：每小节在 [0, .75, 1, 1.5] 小节偏移上各一下（原示范片 808 的型），从 start 秒起 bars 个小节 */
export const syncopatedKicks = (start: number, bars: number, pattern: number[] = [0, 0.75, 1, 1.5]): Kick[] => {
  const out: Kick[] = [];
  for (let b = 0; b < bars; b++) for (const o of pattern) out.push({ t: start + b * BEAT_GRID.bar + o, big: b === 0 && o === 0 });
  return out;
};

/**
 * 爆炸视图的进度 e（0 合拢 ～ 1 全开）：长缓出飘开 → 悬停微漂 +3% → 极短缓入合拢（落在拍点 snap 上）。
 * 原示范片：3 s 飘开、0.75 s 悬停、0.25 s 合拢。
 */
export const explodeCurve = (t: number, o: { start: number; open?: number; hold?: number; snap: number; drift?: number }) => {
  const open = o.open ?? 3;
  const close = 0.25;
  const holdEnd = o.snap - close;
  const drift = o.drift ?? 0.03;
  if (t < o.start + open) return eo(seg(t, o.start, o.start + open));
  if (t < holdEnd) return 1 + drift * seg(t, o.start + open, holdEnd);
  if (t < o.snap) return (1 + drift) * (1 - ei(seg(t, holdEnd, o.snap)));
  return 0;
};

/** 合拢那一下的两帧微震（相机位置偏移，单位 mm）：snap 之后按 80 ms 衰减 */
export const snapShake = (t: number, snap: number, fps: number, amp = 2.2): [number, number] => {
  if (t < snap) return [0, 0];
  const k = Math.exp(-(t - snap) / 0.08);
  const fr = Math.floor(t * fps);
  return [(hash(fr) - 0.5) * amp * k, (hash(fr + 9) - 0.5) * amp * k];
};

/** 镜头内时间：T.t 秒、T.f 帧、T.dur 镜头总秒数、T.fps */
export const useShotTime = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  return { f, fps, t: f / fps, dur: durationInFrames / fps };
};
export type ShotTime = ReturnType<typeof useShotTime>;

/**
 * 取景距离（mm）：让高 size mm 的主体占画面高度 fill（默认 0.45）。
 * 例：直径 20 的透镜舱正面英雄 fitDistance(20, 0.45) ≈ 79；微距用 fill 0.9～1.3（主体出画）。
 */
export const fitDistance = (size: number, fill = 0.45, fov = 28) => size / fill / (2 * Math.tan(((fov / 2) * Math.PI) / 180));
