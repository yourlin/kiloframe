// 示范用的公园速写页（3840 × 2160）：天空、远处天际线、几排树、草坪、小路、路灯、远处的胡萝卜人、草的笔触，页边碎成色点。
// 墨线 A 层：从 ORIGIN（草坪上坐着的两个人）向外，越远越晚出现；B 层：天际线按笔顺画上去。
import {
  PageBuilder, PALETTES, Pt, When, building, carrotPerson, cloud, crownOf, grass, hex, lamp, lawn, mix3, path, sky, tree,
  CROWD_HAIR, CROWD_SKIN, CROWD_TOPS, rng, Building,
} from "../../kit/urban-sketch";

export const PW = 3840, PH = 2160;
export const HORIZON = 1290; // 草坪上沿
export const BASE = 1130; // 楼底（藏在树后）
export const ORIGIN: Pt = [2220, 1700];
export const COUPLE = { her: { x: 2290, y: 1812 }, him: { x: 2150, y: 1818 } };
export const LAMP = { x: 900, y: 1690, top: 1150 };
/** 深度比例：地平线 0.3 → 画面底 1.15 */
export const depthS = (y: number) => 0.3 + ((y - HORIZON) / 700) * 0.78;
export const FIG_H = 400;
export const PATH_PTS: Pt[] = [[-60, 1770], [320, 1712], [700, 1640], [1040, 1548], [1340, 1450], [1620, 1368], [1850, 1318], [2000, 1295]];

/** 线稿出现的时间：离 ORIGIN 越远越晚（startAt 起，每 1300 px 1 秒） */
export const inkTime = (x: number, y: number, startAt: number) => startAt + Math.hypot(x - ORIGIN[0], (y - ORIGIN[1]) * 1.3) / 1300;

export function buildPark(b: PageBuilder, o: { startA: number; skylineT0?: number }) {
  const R = rng(4242), P = PALETTES.park;
  const whenA = (x: number, y: number, dur = 0.12): When => ({ t0: inkTime(x, y, o.startA) + R() * 0.1, dur, layer: 0 });
  // 天空和云
  sky(b, { x0: 500, x1: 3400, y0: 120, y1: 1100, n: 80 });
  for (const [x, y, rx, ry] of [[1150, 700, 200, 70], [1420, 640, 150, 60], [2600, 540, 230, 85], [2860, 600, 180, 70], [2350, 620, 120, 45]]) cloud(b, x, y, rx, ry);
  // 天际线：远处一排矮楼 + 几栋主楼（B 层按笔顺）
  const t0 = o.skylineT0 ?? -1;
  const bs: Building[] = [];
  for (let i = 0; i < 13; i++) {
    const x = 950 + i * 170 + R() * 60, hw = 45 + R() * 45, top = 720 + R() * 150;
    if (Math.abs(x - 2000) < 120) continue;
    bs.push({ x, base: BASE, tiers: [[top, hw]], col: R() < 0.5 ? P.stone : P.glass, far: true, seed: i, ink: { t0: t0 + 0.4 + R() * 0.6, span: 0.6, layer: 1 } });
  }
  const main: [number, number, [number, number][], ReturnType<typeof hex>, Partial<Building>][] = [
    [1290, 72, [[525, 72], [450, 52]], P.ochre, { pyramid: [450, 350] }],
    [1620, 90, [[675, 90], [615, 70]], P.limestone, {}],
    [2250, 75, [[660, 75]], P.brick, { tank: true }],
    [2440, 84, [[570, 84]], P.stone, {}],
    [2840, 75, [[525, 75], [480, 63]], hex("#7892ad"), { glassy: true }],
    [1065, 60, [[615, 60]], P.stone, {}],
    [3040, 68, [[675, 68]], P.limestone, {}],
    [1990, 112, [[735, 112], [570, 88], [450, 66], [352, 45], [304, 27]], P.limestone, { spire: [304, 180] }],
  ];
  main.forEach(([x, hw, tiers, col, extra], k) => {
    void hw;
    bs.push({ x, base: BASE, tiers, col, seed: 31 + k, ink: { t0: t0 + Math.abs(x - 1990) / 1400 * 1.2 + (k === 7 ? 0 : 0.15), span: k === 7 ? 1.8 : 0.8, layer: 1 }, ...extra });
  });
  for (const bd of bs) building(b, bd);
  // 草坪
  lawn(b, { y0: HORIZON, depth: depthS });
  // 树：远排 + 中排 + 两棵近树
  for (let i = 0; i < 17; i++) {
    const x = -60 + i * 240 + R() * 70, y = 1090 + R() * 60, r = 110 + R() * 50;
    tree(b, { x, gy: 1305, crown: crownOf(x, y, r, 900 + i), far: true, seed: 900 + i, scale: 0.6, ink: whenA(x, y, 0.5) });
  }
  for (let i = 0; i < 11; i++) {
    const x = -30 + i * 380 + R() * 110;
    if (x > 1500 && x < 2600) continue;
    const y = 1140 + R() * 60, r = 140 + R() * 70;
    tree(b, { x, gy: 1320 + R() * 15, crown: crownOf(x, y, r, 950 + i), seed: 950 + i, scale: 0.75, ink: whenA(x, y, 0.6) });
  }
  tree(b, { x: 330, gy: 1470, crown: crownOf(330, 1230, 190, 990), seed: 990, scale: 0.95, ink: whenA(330, 1300, 0.7) });
  tree(b, { x: 3200, gy: 1450, crown: crownOf(3200, 1210, 180, 991), seed: 991, scale: 0.92, ink: whenA(3200, 1300, 0.7) });
  // 小路、路灯
  const pathPoly = path(b, PATH_PTS, { width: (y) => 150 * depthS(y) + 16, when: (x, y) => whenA(x, y) });
  lamp(b, LAMP.x, LAMP.y, LAMP.top, whenA(LAMP.x, LAMP.y, 0.5));
  // 远处的人群（胡萝卜人），成群出现
  const Rp = rng(777);
  for (let g = 0; g < 12; g++) {
    const gx = 120 + Rp() * 3600, gy = 1300 + Rp() * 70, n = 1 + ((Rp() * 4) | 0);
    if (Math.abs(gx - 2000) < 70 || !b.inPage(gx, gy, 150)) continue;
    for (let k = 0; k < n; k++) {
      const x = gx + (k - n / 2) * 20 + Rp() * 10, y = gy + Rp() * 12;
      carrotPerson(b, x, y, FIG_H * depthS(y) * 0.62, { top: CROWD_TOPS[(Rp() * 8) | 0], skin: CROWD_SKIN[(Rp() * 4) | 0], hair: CROWD_HAIR[(Rp() * 4) | 0], walk: Rp() < 0.6, when: whenA(x, y, 0.08) });
    }
  }
  // 毯子（坐着的两个人底下），一块浅格子布
  const blanket: Pt[] = [[2020, 1858], [2430, 1862], [2397, 1772], [2046, 1767]];
  b.reserve(blanket, 0.8, 2, 600);
  b.wash(blanket, hex("#dcd4c0"), { a: 0.5, j: 3, edge: 0.3, seed: 602 });
  for (let k = 1; k < 6; k++) {
    const u = k / 6;
    const p: Pt = [blanket[0][0] + (blanket[1][0] - blanket[0][0]) * u, 1860], q: Pt = [blanket[3][0] + (blanket[2][0] - blanket[3][0]) * u, 1769];
    b.wash([[p[0] - 9, p[1]], [p[0] + 9, p[1]], [q[0] + 8, q[1]], [q[0] - 8, q[1]]], hex("#7d8fae"), { a: 0.3, j: 1, edge: 0, seed: 610 + k });
  }
  b.wash([[2030, 1835], [2420, 1838], [2410, 1812], [2036, 1808]], hex("#c07a68"), { a: 0.25, j: 1, edge: 0, seed: 620 });
  b.pen([...blanket, blanket[0]], { w: 2.4, wob: 1, seed: 640, smooth: false, gap: 0.5 }, whenA(2220, 1810, 0.3));
  // 草的笔触
  grass(b, { y0: HORIZON + 20, n: 1800, depth: depthS, avoid: [pathPoly, blanket], when: (x, y) => whenA(x, y, 0.05) });
  void mix3;
}
