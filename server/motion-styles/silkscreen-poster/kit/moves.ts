// 丝印旅行海报 · 招牌动作的数值：分层爬升（松版视差 → 一下套准）
import { Plane } from "./scenes";
import { EASE, seg } from "./motion";
import { clamp } from "./theme";

/** 爬升的进度曲线：起步缓、中段匀速、到顶减速 */
export const climbEase = (u: number) => (u < 0.5 ? EASE.ss(u * 2) * 0.5 * 0.7 + u * 0.3 : 0.5 + (1 - Math.pow(1 - (u - 0.5) * 2, 2)) * 0.5);

export type LooseOpts = {
  /** 当前秒 */
  t: number;
  /** 爬升区间 [起, 止]（秒） */
  climb: [number, number];
  /** 套准那一下的时刻（秒），一般在爬升结束后 0.2–0.6 s，配一记重拍 */
  clack: number;
  /** 相机当前看的 y、终点 y（海报单位） */
  camY: number; topY: number;
  /** 每层在爬升进度多少时被相机经过（经过时向 side 一侧让开 190 单位 × 深度） */
  pass?: Record<string, number>;
};
/** 松版：给 <Poster st={{ off, sep, reg }}> 用的三样东西。视差 (topY − camY) × (depth − 1) × 0.42；纸缝 3 单位、纸厚影 9 单位，套准时归零 */
export function looseLayers(o: LooseOpts) {
  const u = seg(o.t, o.climb[0], o.climb[1]);
  const settle = seg(o.t, o.climb[1], o.clack);
  const loose = 1 - EASE.ss(seg(o.t, o.clack - 0.02, o.clack + 0.04));
  const pass = o.pass || { near: 0.12, spurC: 0.3, spurB: 0.5, spurA: 0.7, main: 0.95 };
  const off = (id: string, pl: Plane): [number, number] => {
    const f = pl.depth, dy = (o.topY - o.camY) * (f - 1) * 0.42, side = pl.side || 0, pu = pass[id] ?? 1;
    const bump = Math.exp(-Math.pow((u - pu) / 0.16, 2)) * (1 - settle);
    const sx = side * 190 * bump * (f - 0.3), jig = loose * 5 * (1 - settle * 0.6);
    return [(sx + jig * Math.sin(f * 9)) * loose, (dy + bump * 40 * (f - 0.3) + jig * Math.cos(f * 7)) * loose];
  };
  const sep = loose * (settle > 0 ? 1 - 0.5 * settle : 1) * clamp(u * 6);
  return { off, sep, reg: 0.35 + loose * 1.25, u, loose, settle };
}
