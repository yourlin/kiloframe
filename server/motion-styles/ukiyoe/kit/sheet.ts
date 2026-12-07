// 设计坐标：短边 = 1080。横屏 1920×1080，竖屏 1080×1920
import { useVideoConfig } from "remotion";

export type Frame = { x0: number; y0: number; x1: number; y1: number };
export type SheetGeom = { W: number; H: number; FR: Frame; unit: number; portrait: boolean };

/** 当前视频的设计尺寸和画框（墨线粗框的位置）。unit = 1 设计单位对应的像素 */
export const useSheet = (): SheetGeom => {
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height) / 1080;
  const W = width / unit, H = height / unit;
  return { W, H, unit, portrait: H > W, FR: { x0: 44, y0: 38, x1: W - 44, y1: H - 38 } };
};
