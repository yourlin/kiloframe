// 页面上下文：镜头（世界坐标）、抖动步数和幅度、滤镜 id。
import React, { createContext, useContext } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { DRAW_FPS } from "./theme";

export type Camera = {
  /** 镜头中心（世界坐标，页面像素） */
  x: number;
  y: number;
  /** 缩放：1 = 世界 1 单位 = 1080p 的 1 像素 */
  s: number;
};

export type PageCtx = {
  cam: Camera;
  /** 世界→屏幕倍数 = cam.s × 画面短边 / 1080 */
  S: number;
  /** 滤镜 id 后缀（同一画面里有两页时区分） */
  id: string;
};

export const PageContext = createContext<PageCtx>({ cam: { x: 960, y: 540, s: 1 }, S: 1, id: "p" });
export const usePage = () => useContext(PageContext);

/** 抖动倍数：Layer 和 BoilScale 设置，层层相乘 */
export const BoilContext = createContext<number>(1);

/** 12 fps 的抖动步数（每 2 帧@24fps 换一次） */
export const useBoilStep = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return Math.floor((frame / fps) * DRAW_FPS + 1e-6);
};

/** 当前这一笔的：步数、抖动幅度、世界→屏幕倍数、镜头缩放 */
export const useStroke = (boil = 1) => {
  const step = useBoilStep();
  const amp = useContext(BoilContext) * boil;
  const { cam } = usePage();
  // 笔触几何在"1080p 参考像素"里算（线宽、手抖都按 1080p 写），所以这里用镜头缩放，不乘画面倍数
  return { step, amp, S: cam.s, camS: cam.s };
};

/** 把抖动整体乘一个倍数（故事安静下来时 0.5） */
export const BoilScale: React.FC<{ amp: number; children: React.ReactNode }> = ({ amp, children }) => {
  const parent = useContext(BoilContext);
  return <BoilContext.Provider value={parent * amp}>{children}</BoilContext.Provider>;
};
