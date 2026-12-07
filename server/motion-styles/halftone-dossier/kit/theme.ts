// 复古半调案卷的设计常量：油墨色、字体、线宽、版面。组件都从这里取值。

/** 油墨：纸色 + 一种深墨 + 四五种专色。一支片子最多五种墨加纸 */
export const C = {
  paper: "#F4ECDD", // 亮场景底色
  navy: "#1D2340", // 深墨：所有描边、正文、字幕条、淡出色
  blue: "#2E55D6", // 钴蓝：标题底、网点光圈、一层网点
  pink: "#FF5A87", // 热粉：错版阴影、字幕条偏移、点缀
  yellow: "#FFC628", // 明黄：关键词、巨型数字、爆炸星、文件夹
  red: "#E8384F", // 印章红：印章、警示、REC 点
  cream: "#FFF4E2", // 奶油：肚皮、爪子、深底上的字
  night: "#18203F", // 夜景底
  night2: "#2A3568", // 夜景网点
  orange: "#F58A34", // 角色专属：毛色
  ored: "#D9621E", // 角色专属：条纹
  pinkPale: "#FFD3DF", // 巨型数字的浅粉底
  folder: "#E9B949", // 文件夹后片
  mint: "#56C29E", // 极小点缀
  skin: "#F7C9A1", // 极小点缀
  white: "#FFFFFF",
} as const;

/** 字体：渲染环境只有 Noto Sans CJK SC（含 Black 900）。不同角色靠字重、描边、字距区分 */
export const FONT = {
  family: '"Noto Sans CJK SC", sans-serif',
} as const;

/** 文字角色：headline 大标题，display 胖圆数字/名字，cute 拟声，mono 数据，sans 字幕和印章 */
export type TypeRole = "headline" | "display" | "cute" | "mono" | "sans";
export const ROLE: Record<TypeRole, { weight: number; round: number; ls: number; tabular: boolean }> = {
  headline: { weight: 900, round: 0, ls: 0, tabular: false },
  display: { weight: 900, round: 0.07, ls: -0.02, tabular: true }, // round：同色圆角描边 = 字号 × round，模拟胖圆体
  cute: { weight: 900, round: 0.03, ls: 0.02, tabular: false },
  mono: { weight: 900, round: 0, ls: 0.04, tabular: true },
  sans: { weight: 900, round: 0, ls: 0, tabular: false },
};

/** 线宽（1080p 像素，组件内部会乘 u） */
export const LW = { outline: 7, prop: 6, thin: 4, stampBorder: 12 } as const;

/** 1080p 横屏的版面锚点（竖屏见 layoutOf） */
export const MARGIN = 120;
