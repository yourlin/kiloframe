// 纸片立体书组件库（Remotion 版）。用法见同目录 SKILL.md。
export * from './theme';
export * from './motion';
export * from './camera';
export * from './lights';
export { PAGES, paintPage, PW, PH, gx, gz, sy, grad, softClouds, birds, dots, pathStroke, stripes, pen } from './pages';
export { cv, paperFill, finishCut, crescent, blob, sh, smoothClosed, smoothOpen, rr, grain, INK } from './paper';
export * as ART from './art';
export { PopupStage, PopupShot, useStage } from './Stage';
export type { PopupStageProps, PostOpts } from './Stage';
export { PopupBook, SPREAD, pageTex } from './Book.tsx';
export type { PopupBookProps, Spread } from './Book.tsx';
export type { CoverOpts } from './book';
export * from './Pieces';
export * from './Actors.tsx';
export * from './Particles';
export * from './Hud';
