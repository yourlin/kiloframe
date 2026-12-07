// 16-bit 像素 RPG 组件库（Remotion 版）。用法见同目录 SKILL.md。
export * from "./px";
export * from "./font";
export * from "./light";
export * from "./sprites";
export * from "./portraits";
export * from "./props";
export * from "./ui";
export * from "./scenes";
export * from "./fx";
export { PixelStage, snap } from "./Stage";
export type { PixelFrame, Present, PixelStageProps } from "./Stage";
export * from "./transitions";

/** 整片转场时垫在最底下的纸色 / 底色（Root 用；转场露出的空隙不会是黑的） */
export const BACKDROP = "#000000";
