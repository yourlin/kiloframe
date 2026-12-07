// 等距信息图（Isometric Infographic）组件库 —— 入口。用法见同目录 SKILL.md。
export * from "./theme";
export * from "./motion";
export * from "./fonts";
export { IsoEngine, along, partial, normal } from "./engine";
export type { IsoCamera, V2, V3, LocalTransform } from "./engine";
export * from "./scene";
export * from "./stage";
export * from "./world";
export * from "./icons";
export * from "./overlay";
export * from "./captions";
export * from "./chapter";
export * from "./transitions";
export * from "./audio";

/** 整片转场时垫在最底下的纸色 / 底色（Root 用；转场露出的空隙不会是黑的） */
export const BACKDROP = "#F2E6D0";
