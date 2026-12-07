// 有限动画的时间工具：角色 12 fps（on twos）、表演 8 fps（on threes）；镜头、光、雨、光斑逐帧（不量化）。
/** 量化到 12 fps 的时间（秒）：角色、头发、围巾、手的动作用它 */
export const q12 = (t: number) => Math.floor(t * 12 + 1e-6) / 12;
/** 量化到 8 fps 的时间（秒）：眨眼、睁眼、口型、拧把手这类表演用它 */
export const q8 = (t: number) => Math.floor(t * 8 + 1e-6) / 8;
/** 12 fps 的张号（整数）：循环张（头发 4 张一循环 = f12(t) % 4）、雨（3 张循环）用它 */
export const f12 = (t: number) => Math.floor(t * 12 + 1e-6);
/** 8 fps 的张号 */
export const f8 = (t: number) => Math.floor(t * 8 + 1e-6);
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/** t 在 [a, b] 里的进度 0→1 */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** easeInOutCubic（下摇、推镜） */
export const ease = (u: number) => (u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
/** 小节网格：剪辑点落在小节线上。beatGrid(116) → { beat: 0.517, bar: 2.069, at(n小节, m拍) } */
export const beatGrid = (bpm: number, beatsPerBar = 4) => {
  const beat = 60 / bpm, bar = beat * beatsPerBar;
  return { beat, bar, at: (bars: number, beats = 0) => bars * bar + beats * beat };
};
/** 12 fps 的手持抖动（px）：骑行、颠簸。amp 是峰值 */
export const jitter12 = (t: number, amp = 5, seed = 0) => {
  const fr = f12(t) + seed * 31.7;
  const h = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  return (h(fr * 1.3) - .5) * amp + Math.sin(fr * 1.9) * amp * .5;
};
/** 冲击帧：在 at 秒起的 frames 帧（24 fps 计）里返回 true */
export const impactOn = (t: number, at: number, frames = 2) => t >= at && t < at + frames / 24;
/** CRT 开机：开头 dur 秒里 power 0→1（作为 post.power） */
export const powerOn = (t: number, dur = .6) => Math.min(1, Math.max(0, t / dur));
/** 磁带跟踪噪声：at 秒起 frames 帧（24 fps 计），强度 1 → .5（作为 post.track） */
export const tracking = (t: number, at: number, frames = 8) => (t >= at - 1 / 48 && t < at + frames / 24 ? 1 - .5 * ((t - at) * 24 / frames) : 0);
