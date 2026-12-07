// 白板讲解组件库（Remotion 版）。用法见同目录 SKILL.md。
export * from "./theme";
export * from "./rand";
export * from "./stroke";
export * from "./text";
export * from "./timeline";
export * from "./camera";
export * from "./board";
export * from "./props";
export { WhiteBoard } from "./WhiteBoard";
export type { WhiteBoardProps } from "./WhiteBoard";
export * from "./Captions";
export * from "./transitions";

/** 整片转场时垫在最底下的纸色 / 底色（Root 用；转场露出的空隙不会是黑的） */
export const BACKDROP = "#fbfbf9";
