// 示范道具：旧示范片"东窗"四扇窗的内容（骑士出征 → 正午赶路 → 午后缠斗 → 黄昏的余烬）。
// 只用来看「一扇窗一场戏、人物按 8 fps 阶梯动、光离开就定格」怎么写；做片时的窗内容按题材自己设计。
import { COL, smooth, circle } from '../../../kit/stained-glass';
import { roundel, sunDisc, hills, tree, castle, miniDragonSun, dove, crag, river, LancetState } from '../../../kit/stained-glass';
import { clamp, lerp, seg, sp } from '../../../kit/stained-glass';
import { POSE, lerpPose, drawKnight } from './knight';
import { DPOSE, lerpD, drawDragon } from './dragon';

const D = Math.PI / 180;
type Fig = { pose: any; x: number; y: number; s: number; flip?: boolean; o?: any };
const place = (P: any, base: DOMMatrix, cx: number, f: Fig, draw: (P: any, m: DOMMatrix, p: any, o: any) => any) => {
  const m = base.translate(cx + f.x, f.y + (f.pose.rootDy || 0) * f.s).scale(f.flip ? -f.s : f.s, f.s);
  return draw(P, m, f.pose, f.o || {});
};
export const figures = (k?: Fig, d?: Fig) => (P: any, base: DOMMatrix, cx: number) => {
  if (d) place(P, base, cx, d, drawDragon);
  if (k) place(P, base, cx, k, drawKnight);
};

/** 第一扇：城垛上的骑士，圆章里是"吞太阳的龙"。tLeft = 光离开的秒（之后定格） */
export function paneI(t: number, raiseAt = 1e9, headAt = -1, tLeft = 1e9): LancetState {
  const lt = Math.min(t, tLeft);
  let p = { ...POSE.stand, neck: lerp(14 * D, 0, sp(lt, headAt, headAt + .25)), face: 'resolute' };
  p = lerpPose(p, POSE.raise, sp(lt, raiseAt - .5, raiseAt));
  return {
    bg: (P, cx) => { roundel(P, cx, -150, 78, COL.sky, 3000); miniDragonSun(P, cx, -150, 3100); castle(P, cx, 3200); },
    figures: figures({ pose: p, x: -20, y: 288, s: 1 }),
  };
}
/** 第二扇：正午赶路，每 0.375 秒一步（阶梯），背景的山和树往后挪；dove 是鸽子飞过的 [起, 止] 秒 */
export function paneII(t: number, walkFrom: number, walkTo: number, dove0?: [number, number]): LancetState {
  const lt = clamp(t, walkFrom - .3, walkTo), k = Math.floor((lt - walkFrom) / .375 + 1e-6);
  const cyc = [POSE.walkA, lerpPose(POSE.walkA, POSE.walkB, .5), POSE.walkB, lerpPose(POSE.walkB, POSE.walkA, .5)];
  const p = { ...cyc[((k % 4) + 4) % 4] };
  const bob = (k & 1) ? -4 : 0;
  const sc = Math.max(0, k) * .22;
  const dv = dove0 ? seg(t, dove0[0], dove0[1]) : -1;
  const flap = Math.floor(t * 6) & 1;
  return {
    bg: (P, cx) => {
      roundel(P, cx, -150, 78, COL.sky, 3300); sunDisc(P, cx, -150, 30, COL.gold2, 3400, 12);
      hills(P, cx, 500, [{ y: -40, a: 16, ph: sc * .9, c: COL.olive }, { y: 20, a: 12, ph: 2 + sc * 1.3, c: COL.green }], 3500);
      for (let q = 0; q < 4; q++) { const x = cx - 150 + ((q * 110 - sc * 55) % 440 + 440) % 440 - 40; tree(P, x, 488 + (q % 2) * 10, .9 + (q % 2) * .15, 3520 + q * 3); }
      river(P, cx);
      if (dv > 0 && dv < 1) dove(P, cx + lerp(-190, 190, dv), -10, flap, 3560);
    },
    figures: figures({ pose: p, x: -6, y: 318 + bob, s: 1 }),
  };
}
/** 第三扇：午后，龙在崖上立起，骑士持盾；beats = 三次交锋的秒 */
export function paneIII(t: number, beats: number[] = []): LancetState {
  let k = { ...POSE.guard }, d = JSON.parse(JSON.stringify(DPOSE.rear));
  const beat = (a: number) => sp(t, a, a + .25) * (1 - sp(t, a + .5, a + .75));
  if (beats[0] != null) d = lerpD(d, { ...d, neck: [22, 30, 34, 38], head: 30, jaw: 34, rootA: -70 }, beat(beats[0]));
  if (beats[1] != null) k = lerpPose(k, { ...POSE.blow, face: 'fierce' }, beat(beats[1]));
  if (beats[2] != null) d = lerpD(d, { ...d, wing: { ...d.wing, humA: -150, foreA: 90 }, rootA: -90 }, beat(beats[2]));
  return {
    bg: (P, cx) => { roundel(P, cx, -150, 78, COL.sky, 3600); sunDisc(P, cx + 30, -128, 26, COL.gold, 3700, 12); hills(P, cx, 540, [{ y: 0, a: 10, ph: 1, c: COL.olive }, { y: 40, a: 8, ph: 3, c: COL.brown }], 3800); crag(P, cx); },
    figures: figures({ pose: k, x: -80, y: 424, s: .76 }, { pose: d, x: 70, y: 214, s: .78, flip: true }),
  };
}
/** 第四扇：黄昏，龙盘着，翅膀护住胸口 */
export function paneIV(): LancetState {
  return {
    bg: (P, cx) => {
      roundel(P, cx, -150, 78, COL.purple, 3900); sunDisc(P, cx + 10, -120, 30, COL.red2, 4000, 12);
      P.save(); P.g.clip(circle(cx, -150, 78));
      P.piece(smooth([[cx - 80, -60, 1], [cx - 80, -130], [cx - 30, -114], [cx + 20, -132], [cx + 80, -118], [cx + 80, -60, 1]]), COL.green2, { id: 4050, lead: 5, matW: 8 });
      P.restore();
      hills(P, cx, 540, [{ y: 0, a: 10, ph: 2, c: COL.green2 }, { y: 40, a: 8, ph: 4, c: COL.brown }], 4100);
    },
    figures: figures({ pose: { ...POSE.guard, face: 'fierce' }, x: -94, y: 429, s: .64 }, { pose: JSON.parse(JSON.stringify(DPOSE.coil)), x: 22, y: 480, s: .68, flip: true, o: { ember: { r: 27, lit: 0 } } }),
  };
}
