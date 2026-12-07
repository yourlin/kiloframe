// 镜头工具：镜头内时间、常用机位。相机是 [x, y, 缩放]（世界单位；缩放按 1080 短边）。
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { WindowLayout, BOT } from './window';

/** 镜头内时间：t 秒、f 帧、dur 镜头总秒数 */
export const useGlassTime = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  return { f, t: f / fps, fps, dur: durationInFrames / fps };
};
/** 全景：整面窗、玫瑰窗和刻字腰线都在画面里（观众一眼看懂"光到哪、哪格活"） */
export const wideCam = (W: WindowLayout): [number, number, number] => [0, 175, Math.min(0.9, 0.5 * 900 / W.arch.half)];
/** 低机位近景：一扇窗占画面高 85% 左右，人物大 */
export const closeCam = (W: WindowLayout, i: number, zoom = 1.32): [number, number, number] => [W.LX[i], 236, zoom];
/** 中景：一扇窗的人物部分 */
export const mediumCam = (W: WindowLayout, i: number, zoom = 1.3): [number, number, number] => [W.LX[i], 200, zoom];
/** 石腰线刻字的推近：标题、片尾字卡 */
export const inscriptionCam = (zoom = 1.0): [number, number, number] => [0, BOT + 0, zoom];
/** 刻字所在的 y（SceneState.sweep 第 4 项用它） */
export const INSCRIPTION_Y = BOT + 166;
