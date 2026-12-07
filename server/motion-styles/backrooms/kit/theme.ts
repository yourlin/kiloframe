// 配色和固定尺寸。场所材质 = 一种主导的"病态"色 + 同色系的深色收边和斑驳地面；吊顶和灯板近白偏暖。
// 全片唯一的饱和色是"信号"（红色出口灯、绿色应急灯、琥珀警示灯），只有它会泛光。

export type Venue = {
  /** 墙纸底色 */
  wall: string;
  /** 墙纸竖条 / 菱形图案的颜色（rgb 三元组，0～255） */
  ink: [number, number, number];
  /** 墙纸图案：竖条 + 菱形列（办公）、方瓷砖（泳池/医院）、竖条无花（学校） */
  pattern: "stripes" | "tiles" | "plain";
  /** 踢脚线 / 收边 */
  trim: string;
  /** 地面 */
  floor: string;
  /** 地面质地：地毯（绒面 + 潮斑）、瓷砖（方格 + 微光）、油毡（大块 + 反光） */
  floorKind: "carpet" | "tile" | "linoleum";
  /** 吊顶矿棉板 */
  ceiling: string;
  /** 雾色（线性，0～1） */
  fog: [number, number, number];
};

export const VENUES: Record<string, Venue> = {
  /** 无尽办公层：芥末黄墙纸、深棕踢脚、潮湿的芥末棕地毯（原示范片） */
  office: {
    wall: "#d5bd66",
    ink: [140, 112, 40],
    pattern: "stripes",
    trim: "#4d3d26",
    floor: "#8c763c",
    floorKind: "carpet",
    ceiling: "#d9d3b8",
    fog: [0.19, 0.16, 0.075],
  },
  /** 室内泳池 / 浴室：青绿瓷砖、白色勾缝、水色 */
  pool: {
    wall: "#9fc7c0",
    ink: [230, 236, 230],
    pattern: "tiles",
    trim: "#5e8f96",
    floor: "#a9cfc8",
    floorKind: "tile",
    ceiling: "#d8dcd2",
    fog: [0.1, 0.16, 0.15],
  },
  /** 学校走廊：灰绿墙、储物柜绿收边、米褐油毡 */
  school: {
    wall: "#b9c49a",
    ink: [111, 127, 102],
    pattern: "plain",
    trim: "#6f7f66",
    floor: "#a89a7d",
    floorKind: "linoleum",
    ceiling: "#d6d4c0",
    fog: [0.13, 0.15, 0.09],
  },
  /** 医院侧翼：淡蓝墙、深蓝灰收边、浅灰油毡 【推】 */
  hospital: {
    wall: "#a9bcc4",
    ink: [120, 140, 150],
    pattern: "plain",
    trim: "#4c5c66",
    floor: "#b4b2a6",
    floorKind: "linoleum",
    ceiling: "#dcdbd0",
    fog: [0.12, 0.14, 0.14],
  },
};

/** 信号色（全片只用一种）。emit = 发光倍数，要高到能越过泛光阈值：纯红亮度低，要 ×9 */
export const SIGNALS = {
  red: { color: "#ff2a1a", light: [1, 0.08, 0.04] as [number, number, number], emit: 9 },
  green: { color: "#1aff5a", light: [0.08, 1, 0.25] as [number, number, number], emit: 4 },
  amber: { color: "#ffa20f", light: [1, 0.55, 0.06] as [number, number, number], emit: 5 },
};
export type SignalName = keyof typeof SIGNALS;

/** 尺寸（米）和渲染分辨率 */
export const BR = {
  /** 吊顶高度 */
  ceilH: 2.7,
  /** 灯阵间距 */
  lightStep: 2.4,
  /** 墙厚 */
  wallT: 0.16,
  /** 3D 画面的"磁带"分辨率：低分辨率是质感的一部分，VHS 后期再放大 */
  tapeW: 720,
  tapeH: 540,
  /** 黑边颜色 */
  bar: "#000000",
  /** OSD 白 */
  osd: "#f4f4ee",
  /** REC 红点 */
  rec: "#e8261c",
  /** 字幕 */
  capFg: "#f2f2f2",
  capBg: "#000000",
  font: "'Noto Sans CJK SC', sans-serif",
};
