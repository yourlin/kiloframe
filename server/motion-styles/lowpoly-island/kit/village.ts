// 一座现成的小村庄布局（半径 3 的岛）：中心岩顶空着（放灯塔、地标），第 2 圈 12 格正好每 30° 一格，
// 其中 8 格放房子、3 格放树、1 格放风车；第 1 圈种树，沙滩上两棵椰子、三盏灯柱、一个码头。
// 只给位置，不给时间：时间由镜头按拍子网格自己排（hex.ts 的 growOrder / schedule）。
import { hex2w, HexCell, islandCells } from "./hex";
import { hash, TAU } from "./motion";
import type { V3 } from "./props";

export type VillageHouse = { q: number; r: number; k: number; pos: V3; rotY: number; floors: number; idx: number };
export type Village = {
  cells: HexCell[];
  /** 第 2 圈按角度编号 k（从 +x 方向起每 30° 一格），房子按 k 排序 = 空间顺序 */
  houses: VillageHouse[];
  trees: { pos: V3; kind: "pine" | "round" | "palm"; seed: number }[];
  mill: { pos: V3; rotY: number };
  dock: { from: [number, number]; angle: number };
  lamps: V3[];
  flowers: V3[];
  /** 中心岩顶面 */
  center: V3;
};

const cellTop = (cells: HexCell[], q: number, r: number, dx = 0, dz = 0): V3 => {
  const c = cells.find((k) => k.q === q && k.r === r);
  const [x, z] = hex2w(q, r);
  return [x + dx, c ? c.h : 0, z + dz];
};

export const village = (seed = 0): Village => {
  const cells = islandCells(3, { remove: ["0,-3", "-3,0", "3,-3", "-1,3"], rocks: ["-2,-1", "-3,1"], seed });
  const ring2 = cells
    .filter((c) => Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.q + c.r)) === 2)
    .map((c) => {
      const [x, z] = hex2w(c.q, c.r);
      const k = Math.round(((Math.atan2(z, x) + TAU) % TAU) / (TAU / 12)) % 12;
      return { c, k, x, z };
    })
    .sort((a, b) => a.k - b.k);
  const HOUSE_K = [0, 1, 3, 4, 6, 7, 9, 10];
  const HF = [2, 1, 2, 1, 1, 2, 1, 2];
  const houses: VillageHouse[] = [];
  const trees: Village["trees"] = [];
  let mill: Village["mill"] = { pos: [0, 0, 0], rotY: 0 };
  ring2.forEach(({ c, k, x, z }) => {
    const pos: V3 = [x, c.h, z];
    if (HOUSE_K.includes(k)) {
      const i = houses.length;
      houses.push({ q: c.q, r: c.r, k, pos, rotY: Math.atan2(x, z) + (hash(i + seed) - 0.5) * 0.3, floors: HF[i % 8], idx: i });
    } else if (k === 5) mill = { pos, rotY: Math.atan2(x, z) + 0.5 };
    else trees.push({ pos, kind: trees.length === 1 ? "pine" : "round", seed: k + seed });
  });
  cells
    .filter((c) => Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.q + c.r)) === 1)
    .forEach((c, i) => {
      if (i === 4) return;
      const n = c.h > 1.25 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const dx = n > 1 ? (k - 0.5) * 0.5 : (hash(i + seed) - 0.5) * 0.3;
        const dz = n > 1 ? (hash(i + k + seed) - 0.5) * 0.4 : (hash(i + 9 + seed) - 0.5) * 0.3;
        trees.push({ pos: cellTop(cells, c.q, c.r, dx, dz), kind: c.h > 1.25 ? "pine" : "round", seed: i * 2 + k + seed });
      }
    });
  trees.push({ pos: cellTop(cells, 2, 1), kind: "palm", seed: 41 }, { pos: cellTop(cells, -1, -2), kind: "palm", seed: 42 });
  const [dx, dz] = hex2w(-3, 2);
  const dock = { from: [dx, dz] as [number, number], angle: Math.atan2(dz, dx) + 0.12 };
  const lamps = ([[-2, 3], [1, 2], [-3, 3]] as [number, number][]).map(([q, r]) => cellTop(cells, q, r, 0.35, -0.2));
  const flowers: V3[] = [];
  cells
    .filter((c) => c.type === "grass" && Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.q + c.r)) >= 2)
    .forEach((c, i) => {
      const top = cellTop(cells, c.q, c.r);
      for (let k = 0; k < 3; k++) {
        const a = hash(i * 9 + k) * TAU;
        const r = 0.55 + hash(i * 3 + k) * 0.25;
        flowers.push([top[0] + Math.cos(a) * r, top[1], top[2] + Math.sin(a) * r]);
      }
    });
  return { cells, houses, trees, mill, dock, lamps, flowers, center: cellTop(cells, 0, 0) };
};
