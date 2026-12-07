// 皮影戏组件库（Remotion 版）。用法见同目录 SKILL.md。
export * from './lib';
export * from './theme';
export * from './motion';
export {
  canvas, smooth, poly, piece, hideTexture, drawPiece, fill, cut, cutLine, ink, within,
  scales, cloud, beads, beadLine, plum, waves, meander, rivet, scalesOpen, lattice, coin, strata, flameTongue, cutTaper, SS,
} from './carve';
export type { G, PathFn, Piece } from './carve';
export * from './suns';
export * from './scenery';
export * from './stage';
export * from './backstage';
export * from './puppet';
export { ShadowScreen } from './Screen';
export type { ShadowScreenProps, ScreenCtx } from './Screen';
export { PlacardCaptions } from './Captions';
export type { PlacardCaptionsProps, CaptionLine } from './Captions';
export { PuppetShot } from './Shot';
