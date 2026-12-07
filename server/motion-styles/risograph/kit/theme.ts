// 油墨、纸色和印刷参数（旧版 riso.js / DEMO.md 的原数字）。
// 颜色在画版上一律写成"三版浓度" [版1, 版2, 版3]，0 = 不上墨，1 = 实地。
export type RGB = [number, number, number];
export type Dens = number[];

/** 常用专色（仅作颜色参考，不出现任何品牌标识） */
export const INK = {
  blue: [0, 120, 191] as RGB,          // #0078BF
  yellow: [255, 232, 0] as RGB,        // #FFE800
  pink: [255, 72, 176] as RGB,         // #FF48B0 荧光粉
  teal: [0, 131, 138] as RGB,          // #00838A
  orange: [255, 116, 119] as RGB,      // #FF7477 荧光橙
  federal: [61, 85, 136] as RGB,       // #3D5588
  red: [255, 102, 94] as RGB,          // #FF665E
  sunflower: [255, 181, 17] as RGB,    // #FFB511
};

/** 推荐的三组油墨（版1 必须能单独撑起剪影） */
export const INK_SETS: Record<string, [RGB, RGB, RGB]> = {
  /** 蓝 + 黄 + 荧光粉：示范片用的一组。蓝+黄=绿，蓝+粉=紫，黄+粉=橙红，三版=近黑 */
  classic: [INK.blue, INK.yellow, INK.pink],
  /** 青 + 荧光橙（两版；第三版留空） */
  tealOrange: [INK.teal, INK.orange, [255, 255, 255]],
  /** 联邦蓝 + 红 + 向日葵黄 */
  federal: [INK.federal, INK.red, INK.sunflower],
};

/** 暖白纸（示范片 #F6F1E6；说明书允许 #F4EEE2 一带，绝不用纯白） */
export const PAPER: RGB = [246, 241, 230];

/** 印刷默认值 */
export const PRINT = {
  /** 网点周期：1080p 下 7 px（按画面短边 /1080 缩放） */
  period: 7,
  /** 网角：版1 15°、版2 0°、版3 75°（弧度） */
  angles: [0.2618, 0, 1.309] as [number, number, number],
  /** 每版微旋转（rad） */
  rot: [0, 0.0005, -0.0004] as [number, number, number],
  /** 墨粒强度（示范片 0.55） */
  grain: 0.55,
  /** 墨粒沸腾比例：每印一张约 35% 重掷 */
  boil: 0.35,
  /** 每个镜头的基础套色错位（px，1080p） */
  baseOffset: [[0, 0], [3, -2], [-3, 2.5]] as [number, number][],
  /** 天空阶梯网点 */
  skySteps: [0.2, 0.38, 0.62, 1],
  /** 角色纸白挖空描边 4–5 px */
  halo: 5,
};
