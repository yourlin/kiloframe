// 六边形网格：尖顶朝 z 的六边形，1 个世界单位 = 地块外接圆半径。axial (q, r) → 世界 x = √3(q + r/2)，z = 1.5r。
import { hash, TAU } from "./motion";
import { TILE, TileType } from "./theme";

const SQ3 = Math.sqrt(3);
export const hex2w = (q: number, r: number): [number, number] => [SQ3 * (q + r / 2), 1.5 * r];
/** 到原点的格数（第几圈） */
export const hdist = (q: number, r: number) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));

/** 一块地 */
export type HexCell = {
  q: number;
  r: number;
  type: TileType;
  /** 顶面高度（世界单位，海面 = 0）。沙 0.36–0.42、草 0.74–0.9、丘 1.1–1.4、岩 1.95 */
  h: number;
  /** 升出水面、到位的时刻（秒，镜头内）。不给 = 第 0 帧就在 */
  at?: number;
  /** 顶面颜色覆盖（比如雪地、红土） */
  top?: string;
  side?: string;
};

/** 半径 R 以内的全部格（含中心），按圈和角度排序 */
export const hexDisk = (R: number) => {
  const out: { q: number; r: number; d: number; x: number; z: number; ang: number }[] = [];
  for (let q = -R; q <= R; q++)
    for (let r = -R; r <= R; r++) {
      const d = hdist(q, r);
      if (d > R) continue;
      const [x, z] = hex2w(q, r);
      out.push({ q, r, d, x, z, ang: (Math.atan2(z, x) + TAU) % TAU });
    }
  return out.sort((a, b) => a.d - b.d || a.ang - b.ang);
};

/**
 * 一座标准小岛：中心岩（1.95）→ 第 1 圈丘陵（1.1–1.4）→ 中间草地（0.74–0.9）→ 最外圈沙滩（0.36–0.42）。
 * radius 圈数（2~5），remove 去掉的海岸格 "q,r"，seed 改变高度起伏。返回的格没有 at，自己用 growOrder 排。
 */
export const islandCells = (radius = 3, opts: { remove?: string[]; seed?: number; rocks?: string[] } = {}): HexCell[] => {
  const rm = new Set(opts.remove ?? []);
  const rocks = new Set(opts.rocks ?? []);
  const sd = opts.seed ?? 0;
  return hexDisk(radius)
    .filter((c) => !rm.has(c.q + "," + c.r))
    .map((c) => {
      const key = c.q + "," + c.r;
      let type: TileType = "grass";
      let h = 0.74 + (hash(c.q * 7 + c.r * 13 + sd) > 0.5 ? 0.16 : 0);
      if (c.d === 0) {
        type = "rock";
        h = 1.95;
      } else if (c.d === 1 && radius >= 3) {
        type = hash(c.q * 5 - c.r * 11 + sd) > 0.4 ? "hill" : "grass";
        h = 1.1 + hash(c.q * 3.3 + c.r * 1.7 + sd) * 0.3;
      } else if (c.d === radius) {
        type = "sand";
        h = 0.36 + hash(c.q * 3 + c.r * 5 + sd) * 0.06;
      }
      if (rocks.has(key)) {
        type = "stone";
        h = 0.62;
      }
      return { q: c.q, r: c.r, type, h };
    });
};

/**
 * 生长顺序：从 first 格开始按距离向外（加一点随机，seed），返回排好序的格。
 * 时间用 schedule() 排到拍子网格上。
 */
export const growOrder = (cells: HexCell[], first: [number, number] = [0, 0], seed = 0, jitter = 2.2) => {
  const [fx, fz] = hex2w(first[0], first[1]);
  return cells
    .map((c) => {
      const [x, z] = hex2w(c.q, c.r);
      return { c, s: Math.hypot(x - fx, z - fz) + hash(c.q * 13.1 + c.r * 7.7 + seed) * jitter };
    })
    .sort((a, b) => a.s - b.s)
    .map((o) => o.c);
};

/**
 * 把 n 件东西排进拍子网格：groups = [[起点秒, 间隔秒, 件数], …]，一格一件（“一格一个音”）。
 * 例：schedule([[0.4, BEAT * 2, 1], [1.65, BEAT, 4], [4.15, BEAT / 2, 8]]) → 先半小节一件，再一拍一件，再半拍一件
 */
export const schedule = (groups: [number, number, number][]) => {
  const out: number[] = [];
  for (const [t0, dt, n] of groups) for (let i = 0; i < n; i++) out.push(t0 + i * dt);
  return out;
};

/** 给格子按顺序套上时刻；一格时刻可以放多块（per 块） */
export const withTimes = (ordered: HexCell[], times: number[], per = 1): HexCell[] =>
  ordered.map((c, i) => ({ ...c, at: times[Math.min(times.length - 1, Math.floor(i / per))] }));

/** 格子的默认顶面/侧面色 */
export const tileColors = (c: HexCell) => ({ top: c.top ?? TILE[c.type].top, side: c.side ?? TILE[c.type].side });
