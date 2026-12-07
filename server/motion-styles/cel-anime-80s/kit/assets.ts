// 预先画好的大背景（背景美术）：每张都是颜色图 c + 同形状的发光图 e，逐帧只做平移。
// 懒加载：第一次读到某张时才画（一张 4800×700 的街景约 0.3～1 秒），之后整个渲染进程复用。
import { streetPlate, skylinePlate, smear, reflectPlate, tallFar, tallNear } from "./bg";

/** 一张背景：c 颜色图、e 发光图、w/h 尺寸（tallNear 另有 base：街面所在的 y） */
export type Plate = { c: HTMLCanvasElement; e: HTMLCanvasElement; w: number; h: number; base?: number };
export type CelAssets = {
  /** 夜街楼群 4800×700（已横向拖影 16 px，可循环平移） */ street: Plate;
  /** 夜街湿路倒影 4800×340 */ refl: Plate;
  /** 夜空天际线 3840×560 */ sky: Plate;
  /** 黎明街景 / 倒影 / 天际线 */ streetDawn: Plate; reflDawn: Plate; skyDawn: Plate;
  /** 下摇用纵向长画：远景（天空、月、云、远楼）3200 高 */ tallFar: Plate;
  /** 下摇用纵向长画：近景楼面 + 招牌 + 街面 3600 高 */ tallNear: Plate;
};

const cache: Partial<CelAssets> = {};
const lazy = <K extends keyof CelAssets>(k: K, make: () => CelAssets[K]) => () => (cache[k] ??= make());
const getStreet = lazy("street", () => smear(streetPlate(4800, 700, 3, "night"), 16, 8) as Plate);
const getStreetDawn = lazy("streetDawn", () => smear(streetPlate(4800, 700, 11, "dawn"), 16, 8) as Plate);
const raw = { street: null as any };
const getRawStreet = () => (raw.street ??= streetPlate(4800, 700, 3, "night"));
const makers: { [K in keyof CelAssets]: () => CelAssets[K] } = {
  street: getStreet,
  refl: lazy("refl", () => reflectPlate(getStreet(), 340, .8) as Plate),
  sky: lazy("sky", () => skylinePlate(3840, 560, 9, "night") as Plate),
  streetDawn: getStreetDawn,
  reflDawn: lazy("reflDawn", () => reflectPlate(getStreetDawn(), 340, .5) as Plate),
  skyDawn: lazy("skyDawn", () => skylinePlate(3840, 560, 5, "dawn") as Plate),
  tallFar: lazy("tallFar", () => tallFar(3200) as Plate),
  tallNear: lazy("tallNear", () => tallNear(getRawStreet(), 3600) as Plate),
};
const A = {} as CelAssets;
for (const k of Object.keys(makers) as (keyof CelAssets)[]) Object.defineProperty(A, k, { get: makers[k], enumerable: true });
/** 全部背景（属性是懒加载的 getter） */
export const assets = () => A;
