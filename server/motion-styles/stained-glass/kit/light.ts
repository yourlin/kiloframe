// 阳光是时钟：清晨蓝白、正午近白最亮、午后金黄、黄昏深橙（提高强度而不是更红）、夜里弱蓝月光。
// 数字照旧版示范片的光照表。SUN.xxx 是 SceneState 里和光有关的一组字段，直接展开进状态：{ ...SUN.dawn, sunU: …, cam: … }
import { lerp, mixRGB, RGB } from './lib';

export type SunPreset = {
  sunCol: RGB; sunI: number; sx: number; sz: number;
  roseI: number; roseCol: RGB; amb: number; ambCol: RGB; skyI: number; skyCol: RGB;
  bandW?: number;
};
export const SUN: Record<'dawn' | 'noon' | 'afternoon' | 'dusk' | 'violet' | 'night', SunPreset> = {
  /** 清晨：蓝白、低、光斑长 */
  dawn: { sunCol: [.7, .83, 1.0], sunI: 2.2, sx: .42, sz: 1.5, roseI: .45, roseCol: [.7, .8, 1], amb: .13, ambCol: [.7, .76, .9], skyI: .12, skyCol: [.5, .6, .9] },
  /** 正午：近白、最亮、光斑短 */
  noon: { sunCol: [1, .97, .9], sunI: 2.7, sx: .06, sz: .62, roseI: 1.3, roseCol: [1, .95, .85], amb: .22, ambCol: [.9, .88, .82], skyI: .16, skyCol: [.6, .72, .95] },
  /** 午后：金黄，光斑越来越长 */
  afternoon: { sunCol: [1, .84, .6], sunI: 2.35, sx: -.36, sz: 1.3, roseI: .95, roseCol: [1, .82, .6], amb: .18, ambCol: [.9, .8, .7], skyI: .13, skyCol: [.55, .65, .9] },
  /** 黄昏：深橙 */
  dusk: { sunCol: [1, .6, .34], sunI: 2.6, sx: -.52, sz: 2.1, roseI: .65, roseCol: [1, .5, .3], amb: .14, ambCol: [.9, .62, .5], skyI: .12, skyCol: [.8, .45, .5] },
  /** 黄昏到夜之间的紫 */
  violet: { sunCol: [.62, .34, .55], sunI: 1.2, sx: -.3, sz: 1.6, roseI: .2, roseCol: [.7, .4, .6], amb: .12, ambCol: [.7, .6, .75], skyI: .08, skyCol: [.6, .45, .7] },
  /** 夜：弱蓝月光照透每一格（bandW 3200 = 整面窗） */
  night: { sunCol: [.55, .66, 1.0], sunI: .5, sx: 0, sz: 1.2, roseI: 0, roseCol: [.5, .6, 1], amb: .1, ambCol: [.5, .58, .8], skyI: .06, skyCol: [.4, .5, .9], bandW: 3200 },
};
/** 两个时刻之间过渡（u 0～1）：光色、强度、投影方向一起变 */
export function mixSun(a: SunPreset, b: SunPreset, u: number): SunPreset {
  return {
    sunCol: mixRGB(a.sunCol, b.sunCol, u), sunI: lerp(a.sunI, b.sunI, u), sx: lerp(a.sx, b.sx, u), sz: lerp(a.sz, b.sz, u),
    roseI: lerp(a.roseI, b.roseI, u), roseCol: mixRGB(a.roseCol, b.roseCol, u), amb: lerp(a.amb, b.amb, u), ambCol: mixRGB(a.ambCol, b.ambCol, u),
    skyI: lerp(a.skyI, b.skyI, u), skyCol: mixRGB(a.skyCol, b.skyCol, u), bandW: lerp(a.bandW ?? 310, b.bandW ?? 310, u),
  };
}
/** 云过太阳：强度乘上这个（±5% 的慢起伏） */
export const clouds = (t: number): number => 1 + .05 * Math.sin(t * 1.7) * Math.sin(t * .63);
/** 暗场：只有天光，没有阳光（玻璃发暗、乳白，图案依稀可见） */
export const DARK: SunPreset = { ...SUN.dawn, sunI: 0, roseI: 0, amb: .03, skyI: .02 };
