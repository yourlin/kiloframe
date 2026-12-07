// 赛璐璐层：赛璐璐（人物、载具、道具）都画在这里
import { canvas, W, H } from './cel';

/** 赛璐璐层：fn 在离屏画布上画赛璐璐，贴到画面层；同时在发光层上印出黑色剪影（赛璐璐挡住背后的霓虹光）。o.alpha 整层透明度，o.occlude=false 不挡光，o.occCol/occA 剪影颜色和强度 */
let LC: HTMLCanvasElement, LG: CanvasRenderingContext2D, MC: HTMLCanvasElement, MG: CanvasRenderingContext2D;
export function celLayer(S: { g: CanvasRenderingContext2D; e: CanvasRenderingContext2D }, fn: (c: CanvasRenderingContext2D) => void, o: { alpha?: number; occlude?: boolean; occCol?: string; occA?: number } = {}) {
  if (!LC || LC.width !== W || LC.height !== H) { [LC, LG] = canvas(W, H); [MC, MG] = canvas(W, H); }
  LG.setTransform(1, 0, 0, 1, 0, 0); LG.clearRect(0, 0, W, H); LG.globalAlpha = 1; LG.filter = 'none';
  fn(LG);
  S.g.save(); if (o.alpha != null) S.g.globalAlpha = o.alpha; S.g.drawImage(LC, 0, 0); S.g.restore();
  if (o.occlude !== false) {
    MG.setTransform(1, 0, 0, 1, 0, 0); MG.globalCompositeOperation = 'source-over'; MG.clearRect(0, 0, W, H); MG.drawImage(LC, 0, 0);
    MG.globalCompositeOperation = 'source-in'; MG.fillStyle = o.occCol || '#000'; MG.fillRect(0, 0, W, H); MG.globalCompositeOperation = 'source-over';
    S.e.save(); S.e.globalAlpha = o.occA ?? 1; S.e.drawImage(MC, 0, 0); S.e.restore();
  }
  return LC;
}

