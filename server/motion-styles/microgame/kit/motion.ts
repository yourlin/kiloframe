// 时间工具：画面只由 useCurrentFrame() 决定。t = frame / fps（秒）。
import { useCurrentFrame, useVideoConfig } from "remotion";

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** t 在 [a, b] 里的进度 0..1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** 缓出（三次方） */
export const eo = (u: number) => 1 - Math.pow(1 - clamp(u), 3);
/** 缓入（三次方） */
export const ei = (u: number) => Math.pow(clamp(u), 3);
/** 缓入缓出 */
export const eio = (u: number) => { const x = clamp(u); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
/** 回弹出场（k = 过冲力度，旧版片尾卡用 2.2） */
export const back = (u: number, k = 1.70158) => { const x = clamp(u) - 1; return 1 + (k + 1) * x * x * x + k * x * x; };
/** 带种子的伪随机（mulberry32）：r() 每次返回 0..1 */
export const mulberry = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const TAU = Math.PI * 2;

/** 抽帧：角色按 fps 档位走（8 = 一拍两张的早期，12 = 加速后，24 = 高潮）。镜头运动、转场、火花不要抽帧 */
export const stepped = (t: number, fps: number) => Math.floor(t * fps + 1e-6) / fps;

/** 速度阶梯：每个 BPM 档对应的关卡长度（拍）、舞台停留（拍）、口令停留（秒）、角色帧率、推进/缩回电视的时长 */
export const LADDER = {
  r1: { bpm: 120, gameBeats: 8, stageBeats: 4, hold: 0.75, charFps: 8, tvIn: 0.25, tvOut: 0.33 },
  r2: { bpm: 140, gameBeats: 6, stageBeats: 2, hold: 0.64, charFps: 12, tvIn: 0.2, tvOut: 0.25 },
  boss: { bpm: 160, gameBeats: 32, stageBeats: 4, hold: 0.75, charFps: 24, tvIn: 0.2, tvOut: 0.25 },
} as const;

/** 节拍：第 k 拍的时间（秒） */
export const beatAt = (bpm: number, k: number, t0 = 0) => t0 + (k * 60) / bpm;
/** 当前在第几拍（小数） */
export const beatOf = (bpm: number, t: number, t0 = 0) => ((t - t0) * bpm) / 60;

/** 镜头内时间：f 帧、t 秒、s(秒)→帧、W/H 设计画布尺寸由 useDesign 给 */
export const useT = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  return { f, fps, t: f / fps, dur: durationInFrames / fps, s: (sec: number) => Math.round(sec * fps) };
};
