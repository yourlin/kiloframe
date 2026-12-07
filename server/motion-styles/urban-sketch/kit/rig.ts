// 速写人物和道具（带类型的入口）。人物 = 3D 骨架正交投影 + 横截面躯干 + 渐细的四肢管 + 头发一整团（脸留白）。
import { RGB, hex } from "./core";
import { Prims } from "./prims";
import * as I from "./rig-impl";

export type V3 = [number, number, number];
/** 角色造型：颜色都是 [r,g,b] */
export type Look = {
  skin: RGB;
  top: RGB;
  bottom?: RGB;
  hair: RGB;
  shoe?: RGB;
  /** 连衣裙 */
  dress?: 1 | boolean;
  /** 袖子：短袖（默认）/ 'long' / 'none' */
  sleeve?: "long" | "none";
  hairLong?: 1 | boolean;
  curly?: 1 | boolean;
  hairVol?: number;
  pants?: 1 | boolean;
  /** 躯干宽度 [臀, 腰, 肩]（身高的比例） */
  torso?: [number, number, number];
  flare?: number;
};
/** 姿势参数：角度是弧度，handL/handR/footL/footR 是身体坐标里的 IK 目标（单位 = 身高，y 向上，z 向前） */
export type Pose = Record<string, number | number[] | undefined>;
/** 放在页面上：(x,y) 是脚底的页面坐标，S 是身高（像素），yaw 朝向（0 背对镜头，-π/2 朝画面左，π/2 朝右，π 朝镜头） */
export type Place = { x: number; y: number; S: number; yaw?: number; pitch?: number };

/** 一个速写人物 → 图元。o.boil 传 boilOf(t)，线和色每 1/12 秒换一次种子（"沸腾"）。prims.head / prims.hand 给挂道具用 */
export const figure = (look: Look, pose: Pose, place: Place, o: { seed?: number; boil?: number; lw?: number } = {}): Prims => I.figure(look, pose, place, o);
/** 草帽（或任何帽檐 + 帽冠的圆形道具）：c 中心、r 帽檐半径（像素）、rot [绕x, 绕y, 绕z]，可以任意翻转 */
export const hat = (c: [number, number] | number[], r: number, rot: [number, number, number], o: { seed?: number; pitch?: number; lw?: number; color?: number } = {}): Prims => I.hat(c, r, rot, o);
/** 自行车（和骑车人共用 place），ph = 踏板相位（弧度），col = 车架颜色 */
export const bike = (place: Place, ph: number, col: RGB, o: { seed?: number; lw?: number } = {}): Prims => I.bike(place, ph, col, o);
export const STRAW: RGB = I.STRAW;
export const BAND: RGB = I.BAND;

// ---------- 姿势库 ----------
export const sit = (o: Pose = {}): Pose => I.sit(o);
/** 跑：ph 相位（弧度，一个循环 = 两步），k 强度 0..1 */
export const run = (ph: number, k = 1, o: Pose = {}): Pose => I.run(ph, k, o);
export const walk = (ph: number, o: Pose = {}): Pose => I.walk(ph, o);
export const stand = (o: Pose = {}): Pose => I.stand(o);
/** 骑车：踏板相位 */
export const cycle = (ph: number): Pose => I.cycle(ph);
/** 扑：p 0..1（腾空 → 伸直 → 落地） */
export const dive = (p: number, catchHand?: V3): Pose => I.dive(p, catchHand);
export const prone = (p = 0): Pose => I.prone(p);
/** 挥手 / 举起手里的东西 */
export const wave = (ph: number, o: Pose = {}): Pose => I.wave(ph, o);
/** 两个姿势按 t 混合（起身、收步） */
export const mixPose = (a: Pose, b: Pose, t: number): Pose => I.mixPose(a, b, t);
export const V = (x: number, y: number, z: number): V3 => [x, y, z];

/** 常用造型（通用路人；颜色按题材换，原则：几种颜料、肤色暖、阴影统一混紫） */
export const LOOKS: Record<string, Look> = {
  sundress: { skin: hex("#eec3a4"), top: hex("#eeebe2"), hair: hex("#8a5a3c"), dress: 1, sleeve: "none", hairLong: 1, torso: [0.082, 0.066, 0.09], flare: 0.17, shoe: hex("#b98a60") },
  curly: { skin: hex("#d9a383"), top: hex("#7187a6"), bottom: hex("#c8b48e"), hair: hex("#2f2622"), curly: 1, hairVol: 1.1, torso: [0.078, 0.086, 0.108], shoe: hex("#e8e4da") },
  cyclist: { skin: hex("#e2b394"), top: hex("#f1efe8"), bottom: hex("#2f3440"), hair: hex("#4a3a30"), shoe: hex("#333333") },
  coral: { skin: hex("#b07a5c"), top: hex("#c9796a"), bottom: hex("#5a6173"), hair: hex("#231c1a") },
  jogger: { skin: hex("#c89274"), top: hex("#8fb3a0"), bottom: hex("#3b3f4a"), hair: hex("#2e2622") },
  lilac: { skin: hex("#e8c0a0"), top: hex("#b58fb0"), bottom: hex("#d8cbb0"), hair: hex("#c49a5c"), hairLong: 1 },
  mustard: { skin: hex("#9c6a50"), top: hex("#e2c46a"), bottom: hex("#6a6a70"), hair: hex("#231c1a"), curly: 1 },
  chef: { skin: hex("#e5b898"), top: hex("#f3f0e8"), bottom: hex("#5f6f8f"), hair: hex("#6a4a34"), sleeve: "long", pants: 1 },
  coat: { skin: hex("#c48a6a"), top: hex("#8b93a6"), bottom: hex("#4a4f5c"), hair: hex("#2e2622"), sleeve: "long", pants: 1 },
};
