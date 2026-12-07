// 积木玩具：配色、尺寸单位、字体、后期默认值。
// 单位：1 = 一个凸点间距（8mm）；砖高 1.2，板高 0.4；1 米 = 125 单位。

export const BRICK = 1.2;
export const PLATE = 0.4;
export const STUD_R = 0.24;
export const STUD_H = 0.18;
export const BEVEL = 0.06;
/** 1 米 = 125 单位（真实道具按真实尺寸摆） */
export const METER = 125;

/** 积木调色板：每个物体一个主色 + 最多一两个点缀色；角色和主角物件用最饱和的 */
export const COL = {
  red: "#c91a09",
  blue: "#0055bf",
  yellow: "#f2cd37",
  green: "#237841",
  white: "#f4f4f1",
  black: "#1b2a34",
  orange: "#fe8a18",
  lgray: "#a0a5a9",
  dgray: "#6c6e68",
  tan: "#e4cd9e",
  azure: "#36aebf",
  lime: "#bbe90b",
} as const;
export type BrickColor = keyof typeof COL | (string & {});
export const colorOf = (c: BrickColor): string => (c in COL ? COL[c as keyof typeof COL] : c);

/** 半透明件：只给特效（火、光、水、玻璃） */
export const TRANS = {
  orange: "#ff7a1a",
  yellow: "#ffd23a",
  clear: "#e8f4ff",
  blue: "#5aa8ff",
} as const;

/** 火焰四档颜色（从根部到尖） */
export const FLAME = ["#ff6a00", "#ff9d00", "#ffd000", "#fff2b0"] as const;

/** 真实世界：自然、低饱和 */
export const REAL = {
  walnut: "#6b4a33",
  ceramic: "#efece4",
  paper: "#efe6d2",
  cloth: ["#7b2d26", "#274b6d", "#3d5c3a", "#c9a45c"],
  baseplate: "#4f9e3a",
} as const;

/** 灯光（玩具摄影布光） */
export const LIGHT = {
  key: { color: "#fff4e8", intensity: 3.0, dir: [-60, 110, 50] as [number, number, number] },
  fill: { color: "#cfe0ff", intensity: 0.45, dir: [60, 40, -50] as [number, number, number] },
  softKey: { color: "#fff6ee", intensity: 4, w: 70, h: 45 },
  softRim: { color: "#e4eeff", intensity: 9, w: 60, h: 30 },
  softTop: { color: "#fff6ee", intensity: 5, w: 50, h: 35 },
  env: 0.55,
};

/** 后期调色：对比 +0.26、饱和 ×1.1、略偏冷、暗角 0.36、轻辉光 */
export const GRADE = { contrast: 0.26, saturation: 1.1, cool: 0.35, vignette: 0.36, bloom: 0.14, bloomThreshold: 1.3 };

/** 字体：平台只用系统的 Noto Sans CJK SC；用粗字重 + 圆角描边做出圆润感 */
export const FONT = {
  family: '"Noto Sans CJK SC", "Noto Sans SC", sans-serif',
};

/** 2D 叠层的颜色 */
export const UI = {
  pill: "rgba(18,20,26,0.62)",
  tag: "rgba(18,20,26,0.8)",
  text: "#ffffff",
  accent: COL.yellow,
  second: "#ff4b3e",
};
