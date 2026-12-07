// 四色墨。每支片子选一套 InkSet，整片只用这四色加它们的"暗色纸"（只为纵深）。
export type InkSet = {
  /** 墨黑：剪影、字、夜景底 */
  ink: string;
  /** 纸色：亮场底、暗场上的字 */
  paper: string;
  /** 热色：主角唯一的颜色点、危险 */
  hot: string;
  /** 暖色副色：被追的东西 */
  warm: string;
  /** 暗色纸（只做远景道具、阴影层） */
  hotD: string;
  warmD: string;
  inkL: string;
  paperD: string;
};

export const INKS: Record<"classic" | "teal" | "cobalt", InkSet> = {
  /** 旧版示范片：墨黑 / 奶油 / 信号红 / 芥末 */
  classic: { ink: "#1b1714", paper: "#efe4c9", hot: "#d23a22", warm: "#e2a52a", hotD: "#9a2a18", warmD: "#b07e1c", inkL: "#3a322b", paperD: "#d9ccae" },
  /** 墨蓝 / 骨白 / 青绿 / 橙 */
  teal: { ink: "#161a22", paper: "#ece6d6", hot: "#f07a28", warm: "#1f8a8a", hotD: "#b5561a", warmD: "#166262", inkL: "#2e3542", paperD: "#d6cfbc" },
  /** 墨黑 / 淡粉 / 钴蓝 / 柠檬 */
  cobalt: { ink: "#1b1714", paper: "#f3d6cc", hot: "#2a46b8", warm: "#f0d23a", hotD: "#1d3080", warmD: "#b39a22", inkL: "#3a322b", paperD: "#dcbcb1" },
};

/** 默认墨（旧版示范片的四色） */
export const C = INKS.classic;

/** 字体：只用系统的 Noto Sans CJK SC。布景字横向压窄到 CONDENSE 再逐字重剪 */
export const FONT = '"Noto Sans CJK SC", "Noto Sans SC", sans-serif';
export const CONDENSE = 0.86;

/** 斜切线：与竖直成 30°（劈开、网格 A 族、碎裂条、片名飞入方向） */
export const CUT_ANG = (30 * Math.PI) / 180;
/** 切线方向（向右上）和法线（向右下），单位向量 */
export const DIR: [number, number] = [Math.sin(CUT_ANG), -Math.cos(CUT_ANG)];
export const NRM: [number, number] = [Math.cos(CUT_ANG), Math.sin(CUT_ANG)];

/** 纸片层次：切缝宽、纸影 */
export const PAPER = { gap: 2.4, shadowX: 2.5, shadowY: 3.5, shadowBlur: 5, shadowAlpha: 0.3 };
