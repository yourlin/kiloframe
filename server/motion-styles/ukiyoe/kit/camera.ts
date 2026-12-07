// 镜头：手卷上的纸张位置、相机关键帧
import { Cam } from "./Print";
import { eio, lerp, seg } from "./theme";

/** 手卷上两张纸之间的裱纸间隙（设计单位） */
export const SHEET_GAP = 260;
/** 第 i 张纸的左上角 x：第 0 张在最右，往后的纸依次排在左边（手卷从右往左展开） */
export const sheetX = (i: number, W: number) => -i * (W + SHEET_GAP);
/** 正对第 i 张纸、刚好铺满屏幕的相机 */
export const sheetCam = (i: number, W: number, H: number, z = 1): Cam => ({ cx: sheetX(i, W) + W / 2, cy: H / 2, z, rot: 0 });

export type CamKey = [number, Cam];
/** 相机关键帧插值（t 秒），段间用 easeInOutQuad；缩放按对数插值 */
export const camTrack = (t: number, keys: CamKey[], ease: (u: number) => number = eio): Cam => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, a] = keys[i], [t1, b] = keys[i + 1];
    if (t < t1) {
      const u = ease(seg(t, t0, t1));
      return { cx: lerp(a.cx, b.cx, u), cy: lerp(a.cy, b.cy, u), z: Math.exp(lerp(Math.log(a.z), Math.log(b.z), u)), rot: lerp(a.rot, b.rot, u) };
    }
  }
  return keys[keys.length - 1][1];
};
/** 手卷平移：t0～t1 秒内从第 from 张滑到第 to 张（推荐 0.6～1.0 秒，越短越急） */
export const handscroll = (t: number, from: number, to: number, t0: number, t1: number, W: number, H: number): Cam =>
  camTrack(t, [[t0, sheetCam(from, W, H)], [t1, sheetCam(to, W, H)]]);
/** 向框景极慢推近：1.00 → 1.065，同时把中心挪向 (fx,fy) 方向一点 */
export const slowPush = (t: number, t0: number, t1: number, base: Cam, dx = -50, dy = -22, zEnd = 1.065): Cam => {
  const u = seg(t, t0, t1), s = u * u * (3 - 2 * u);
  return { cx: base.cx + dx * s, cy: base.cy + dy * s, z: lerp(base.z, base.z * zEnd, s), rot: base.rot };
};
