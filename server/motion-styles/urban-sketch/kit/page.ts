// 静态页：整张速写本页面的颜色层（淡彩，乘法叠色，白 = 纸）+ 两层墨线（每层带"这一笔第几秒被画到"的时间层）。
// 页面只建一次（按 id 缓存），之后每帧由 GL 合成器按时间揭开墨线、按颜色到达场洇开淡彩。实现在 page-impl.ts。
import { LeafPalette, Poly, RGB } from "./core";
import { PenOpts, Stroke } from "./pen";
import { Crown, FoliageOpts, WashOpts } from "./wash";
import * as I from "./page-impl";
import { Prim } from "./prims";
import { ArrivalSource } from "./arrival";

/** 一笔什么时候画：t0 开始、dur 画完（秒，镜头内时间）；layer 0/1 两层墨线各有一个时间窗 */
export type When = { t0: number; dur: number; layer?: number };

export type EdgeOpts = {
  /** 页边距（页面像素）[上, 右, 下, 左]，传 null 的那一边不碎（画到页外） */
  margin?: [number | null, number | null, number | null, number | null];
  /** 边界噪声幅度（像素），默认 80（±80 px） */
  amp?: number;
  /** 边缘外侧飞溅色点的颜色 */
  spray?: RGB[];
  seed?: number;
  /** 页面里留空的椭圆（写标题、注记的空白角），{x, y, rx, ry} */
  blank?: { x: number; y: number; rx: number; ry: number }[];
};
export type PageSpec = {
  /** 缓存用的唯一名字（同一个 id 只建一次） */
  id: string;
  /** 页面尺寸（页面像素），常用 3840×2160；整页拉远时 z = 屏幕宽 / W */
  W: number;
  H: number;
  /** 两层墨线的时间窗 [开始秒, 时长秒]，时间精度 = 时长 / 253 */
  windows?: [[number, number], [number, number]];
  /** 页面边缘碎成色点；false = 不碎（整页都画满时） */
  edge?: EdgeOpts | false;
  build: (b: PageBuilder) => void;
};
export type Page = {
  id: string;
  W: number;
  H: number;
  color: HTMLCanvasElement;
  ink: Uint8Array;
  time: Uint8Array;
  windows: [[number, number], [number, number]];
  /** 在页面内（边缘以内）为 true */
  inPage: (x: number, y: number, m?: number) => boolean;
  /** build 里登记的楼、树（给颜色到达的遮罩、道具定位用） */
  buildings: Building[];
  trees: Tree[];
};

export type Building = {
  x: number;
  /** 楼底的 y（一般藏在树后或地平线下） */
  base: number;
  /** 从下往上的台阶：[[顶 y, 半宽], …] */
  tiers: [number, number][];
  col: RGB;
  /** 远景：混雾色、线更细、窗更少 */
  far?: boolean;
  seed?: number;
  /** 尖塔 [底 y, 顶 y] */
  spire?: [number, number];
  /** 金字塔顶 [底 y, 顶 y] */
  pyramid?: [number, number];
  /** 屋顶水箱 */
  tank?: boolean;
  /** 玻璃楼：一条竖向的天空倒影留白 */
  glassy?: boolean;
  /** 墨线按台阶画上去：t0 开始，span 秒画完一整栋 */
  ink?: { t0: number; span: number; layer?: number };
};
export type Tree = {
  x: number;
  /** 树根所在的地面 y */
  gy: number;
  crown: Crown;
  seed?: number;
  far?: boolean;
  /** 前景大树（粗干、分枝） */
  big?: boolean;
  /** 叶点大小倍数 */
  scale?: number;
  /** 墨线线宽 */
  lw?: number;
  ink?: When;
  pal?: LeafPalette;
};

export type PageBuilder = {
  W: number;
  H: number;
  /** 颜色层（乘法叠色；直接用 wash/reserve/dab/foliage 画上去） */
  color: CanvasRenderingContext2D;
  /** 带种子的随机数 */
  R: () => number;
  /** 一笔墨线；when 不传 = 镜头开始时就在 */
  pen: (pts: Poly, o?: PenOpts, when?: When) => Stroke;
  /** 已经生成的笔（penStroke）直接烘进去 */
  bakeStroke: (st: Stroke, when?: When) => void;
  wash: (poly: Poly, col: RGB, o?: WashOpts) => void;
  reserve: (poly: Poly, a?: number, j?: number, seed?: number) => void;
  dab: (x: number, y: number, r: number, ang: number, col: RGB, a: number, seed: number) => void;
  foliage: (crown: Crown, o?: FoliageOpts) => void;
  /** 一组图元（sketchShape、figure、hat 的结果）烘进静态页；ink 的时间按顺序铺满 when */
  prims: (prims: Prim[], when?: When) => void;
  /** 擦掉某一层里这个形状范围内的墨线（近处的东西挡住远处的线） */
  eraseInk: (poly: Poly, layer?: number) => void;
  inPage: (x: number, y: number, m?: number) => boolean;
  buildings: Building[];
  trees: Tree[];
};

function cv(w: number, h: number, fill?: string): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  if (fill) {
    x.fillStyle = fill;
    x.fillRect(0, 0, w, h);
  }
  return [c, x];
}

/** 页边的距离场：>0 在页内 */
export const makeEdgeMask: (W: number, H: number, e: EdgeOpts) => (x: number, y: number) => number = I.makeEdgeMask;
/** 建一张页面（同 id 只建一次）。在组件里用 useMemo(() => buildPage(spec), []) */
export const buildPage: (spec: PageSpec) => Page = I.buildPage;

// ---------- 场景零件：都画进 PageBuilder（颜色 + 墨线）。数字是旧版公园页里用的 ----------
/** 天空：一片区域里 n 块大软边淡彩椭圆（浓度 0.14～0.26），中心最浓、越往上越淡越碎 */
export const sky: (b: PageBuilder, o: { x0: number; x1: number; y0: number; y1: number; col?: RGB; deep?: RGB; n?: number; seed?: number }) => void = I.sky;
/** 云：留白（擦回纸色）+ 云肚子一抹淡紫灰 */
export const cloud: (b: PageBuilder, x: number, y: number, rx: number, ry: number, belly?: RGB) => void = I.cloud;
/** 楼的真实轮廓（按台阶），给颜色到达的遮罩用 */
export const insideBuilding: (bd: Building, x: number, y: number, pad?: number) => boolean = I.insideBuilding;
/** 一栋楼：留白 + 固有色 + 背光面（混 45% 冷紫灰）+ 按台阶画上去的边线 + 一小片一小片的窗。远的先画 */
export const building: (b: PageBuilder, bd: Building) => void = I.building;
/** 楼画完线后才上色：每栋一个颜色源（按真实台阶轮廓遮罩），delay = 再晚几秒 */
export const buildingSources: (bs: Building[], o?: { v?: number; delay?: number }) => ArrivalSource[] = I.buildingSources;
/** 一棵树：地面阴影 + 树干 + 树冠留白 + 叶点 + 树干墨线 + 树冠外缘断续的扇贝线和叶簇；树冠擦掉后面已画的线 */
export const tree: (b: PageBuilder, t: Tree) => void = I.tree;
/** 四个圆组成的树冠（中心 x,y，主半径 r） */
export const crownOf: (x: number, y: number, r: number, seed?: number) => Crown = I.crownOf;
/** 草坪：一片底色 + 近处更黄更亮的横向带 + 光斑和暗块。y0 = 草坪上沿 */
export const lawn: (b: PageBuilder, o: { y0: number; depth?: (y: number) => number; seed?: number; far?: RGB; near?: RGB; lit?: RGB }) => void = I.lawn;
/** 草的笔触：每簇 2～4 笔短竖线，越近越密越大。avoid 里的多边形（路、池塘、毯子）不长草 */
export const grass: (b: PageBuilder, o: { y0: number; y1?: number; n?: number; depth?: (y: number) => number; avoid?: Poly[]; seed?: number; when?: (x: number, y: number) => When | undefined }) => void = I.grass;
/** 小路：沿中线 pts 的一条带子（宽度按深度），留白 + 淡彩 + 碎石色点 + 断续的边线；返回路面多边形 */
export const path: (b: PageBuilder, pts: Poly, o: { width: (y: number) => number; col?: RGB; edgeCol?: RGB; seed?: number; when?: (x: number, y: number) => When | undefined }) => Poly = I.path as any;
/** 路灯：深绿灯柱 + 留白的灯罩 + 地面阴影 */
export const lamp: (b: PageBuilder, x: number, y: number, top: number, when?: When) => void = I.lamp;
/** 远处人群："胡萝卜人"——一块衣服色、两条腿、一个头点。S = 人高（像素） */
export const carrotPerson: (b: PageBuilder, x: number, y: number, S: number, o: { top: RGB; skin: RGB; hair: RGB; walk?: boolean; seed?: number; when?: When }) => void = I.carrotPerson;
export const CROWD_TOPS: RGB[] = I.CROWD_TOPS;
export const CROWD_SKIN: RGB[] = I.CROWD_SKIN;
export const CROWD_HAIR: RGB[] = I.CROWD_HAIR;
