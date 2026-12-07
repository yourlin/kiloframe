// 舞台上下文：IslandStage 每帧算好，画布里的道具组件用 useIsland() 取。
import { createContext, useContext } from "react";
import * as THREE from "three";
import type { IsoCam } from "./camera";
import type { SkyState } from "./sky";

export type IslandCtx = {
  /** 镜头内秒数 */
  t: number;
  cam: IsoCam;
  sky: SkyState;
  /** 夜值 0~1 */
  night: number;
  /** 海浪振幅（夜里 ×1.35） */
  amp: number;
  /** 一个像素是多少世界单位（发光精灵按像素定大小） */
  px: number;
  /** 从目标指向相机的单位向量 */
  back: THREE.Vector3;
  /** 夜里辉光增益（白天 1，夜里约 2.3） */
  glow: number;
};

export const IslandContext = createContext<IslandCtx | null>(null);
export const useIsland = (): IslandCtx => {
  const c = useContext(IslandContext);
  if (!c) throw new Error("useIsland() 只能在 <IslandStage> 里面用");
  return c;
};
