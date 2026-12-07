// 丝印旅行海报 · 内置场景：lake / waterfall / ridge / forest / coast
// 每个场景返回按印刷顺序排好的层（plane）：{ id, depth, parts:[{ ink, d, knock?, sub }] }
//   ink = 调色板键；sub = 1 是点缀色，晚半拍；depth = 视差系数（1 = 纸面，<1 更远，>1 更近）
// 另返回 trail：路线折线 [{x,y,plane}]，虚线由海报画
// 坐标：海报单位，1000×1500；画面区 x 26..974、y 26..1190
import { InkKey, mulberry } from "./theme";
import { PathB, Pt, bandSteps, facets, forestRow, mountainRange, pine, polyPath, rectPath, sunParts, unionPath, wavesPath } from "./paths";

export const PW = 1000, PH = 1500;
export const ART: [number, number, number, number] = [26, 26, 948, 1164];

export type Part = { ink: InkKey; d: string; knock?: string; sub?: 0 | 1 };
export type Plane = { id: string; depth: number; side?: number; parts: Part[] };
export type TrailPt = { x: number; y: number; plane: string };
export type Scene = { planes: Plane[]; trail: TrailPt[]; sun?: Pt; summit?: Pt };
export type SceneName = "lake" | "waterfall" | "ridge" | "forest" | "coast";

/** 天空层：sky1 铺满（太阳处镂空），sky2 在上部加阶梯色带 */
export function skyPlane(sunKnock: string | undefined, bandTop: number, bandBot: number, extraTop = 0): Plane {
  const flood = rectPath(-60, -60 - extraTop, PW + 120, 1700 + extraTop);
  const top = new PathB().rect(-60, -60 - extraTop, PW + 120, bandTop + 60 + extraTop).add(bandSteps(-60, PW + 120, bandTop, bandBot, 5, 10)).d;
  return { id: "sky", depth: 0.15, parts: [{ ink: "sky1", d: flood, knock: sunKnock, sub: 0 }, { ink: "sky2", d: top, sub: 1 }] };
}
const tr = (pts: [number, number, string][]): TrailPt[] => pts.map((q) => ({ x: q[0], y: q[1], plane: q[2] }));

function lake(seed: number): Scene {
  const sun = sunParts(640, 575, 92, 2);
  const peaks: Pt[] = [[120, 430], [300, 360], [470, 455], [610, 400], [800, 470], [930, 420]];
  const R = mountainRange(0, PW, 760, peaks, seed + 3, 26);
  const shore = forestRow(-40, 1040, 668, 26, 58, seed + 5, 1.3, 700);
  const lakeP = rectPath(-60, 660, PW + 120, 900);
  const glints = new PathB();
  for (let i = 0; i < 12; i++) { const y = 690 + i * 22 + i * i * 1.6, w = 170 - i * 9 + (i % 3) * 18; glints.rect(640 - w / 2 + ((i * 37) % 23) - 11, y, w, 4 + i * 0.7); }
  const refl = wavesPath(40, 900, 700, 1000, 22, seed + 7, 70);
  const near = new PathB();
  pine(near, 110, 1250, 1080, 330, 7); pine(near, 250, 1260, 760, 250, 6); pine(near, -20, 1250, 900, 300, 6);
  pine(near, 905, 1250, 820, 270, 6); pine(near, 1010, 1250, 1000, 300, 7);
  near.poly([[-60, 1030], [140, 1000], [300, 1022], [420, 1060], [560, 1045], [720, 1070], [860, 1020], [1060, 1000], [1060, 1600], [-60, 1600]]);
  near.poly([[560, 1045], [610, 990], [690, 975], [760, 1010], [790, 1060]]);
  const rockLit = polyPath([[610, 990], [690, 975], [705, 1000], [640, 1012]]);
  return {
    planes: [
      skyPlane(sun.knock, 150, 360),
      { id: "sun", depth: 0.15, parts: [{ ink: "sun", d: sun.disc }] },
      { id: "far", depth: 0.35, parts: [{ ink: "far", d: R }, { ink: "sky2", d: facets(peaks, 1, 110, seed + 11, 14), sub: 1 }] },
      { id: "mid", depth: 0.7, parts: [{ ink: "sky2", d: lakeP }, { ink: "sun", d: glints.d, sub: 1 }, { ink: "sky1", d: refl, sub: 1 }, { ink: "mid", d: shore }] },
      { id: "near", depth: 1.5, parts: [{ ink: "near", d: near.d }, { ink: "mid", d: rockLit, sub: 1 }] },
    ],
    trail: tr([[500, 1200, "near"], [470, 1150, "near"], [520, 1110, "near"], [640, 1090, "near"], [780, 1100, "near"], [880, 1080, "near"], [990, 1060, "near"]]),
    sun: [640, 575],
  };
}

function waterfall(seed: number): Scene {
  const sun = sunParts(810, 190, 52, 1);
  const peaks: Pt[] = [[90, 330], [260, 280], [430, 350], [640, 300], [860, 360]];
  const R = mountainRange(0, PW, 700, peaks, seed + 3, 20);
  const cliff = polyPath([[-60, 430], [120, 398], [260, 412], [380, 440], [452, 478], [470, 520], [530, 520], [550, 476], [640, 452], [780, 424], [900, 440], [1060, 420], [1060, 1300], [-60, 1300]]);
  const fall = polyPath([[470, 516], [530, 516], [538, 600], [552, 760], [578, 950], [422, 950], [448, 760], [462, 600]]);
  const shadows = unionPath([
    polyPath([[-60, 440], [120, 398], [70, 520], [130, 640], [60, 780], [140, 920], [80, 1000], [-60, 1000]]),
    polyPath([[1060, 420], [900, 440], [950, 560], [880, 700], [960, 840], [900, 1000], [1060, 1000]]),
    polyPath([[380, 441], [452, 478], [463, 600], [449, 760], [423, 950], [352, 950], [392, 770], [404, 600], [370, 520]]),
    polyPath([[550, 476], [640, 453], [612, 540], [602, 700], [622, 850], [646, 950], [578, 950], [552, 760], [538, 600]])]);
  const lit = unionPath([polyPath([[120, 398], [260, 412], [380, 440], [452, 478], [456, 492], [380, 456], [260, 424], [124, 410]]), polyPath([[550, 476], [640, 452], [780, 424], [900, 440], [900, 452], [780, 437], [640, 465], [552, 490]])]);
  const streaks = new PathB(); for (let i = 0; i < 5; i++) { const x0 = 480 + i * 10, x1 = 452 + i * 24; streaks.poly([[x0, 560 + i * 20], [x0 + 3, 560 + i * 20], [x1 + 4, 940], [x1, 940]]); }
  const topForest = unionPath([forestRow(-40, 230, 418, 40, 84, seed + 6, 0.8, 424), forestRow(700, 1040, 448, 40, 88, seed + 7, 0.8, 452)]);
  const pool = new PathB().ellipse(500, 985, 250, 48).d;
  const foam = new PathB();
  for (let i = 0; i < 2; i++) { const rx = 150 + i * 70, y = 978 + i * 18; foam.moveTo(500 - rx, y).quadTo(500, y + 10, 500 + rx, y).quadTo(500, y + 16, 500 - rx, y).close(); }
  foam.poly([[422, 950], [578, 950], [600, 968], [400, 968]]);
  const slopeForest = unionPath([forestRow(-40, 300, 1010, 90, 170, seed + 8, 0.8, 1300), forestRow(700, 1040, 1000, 90, 180, seed + 9, 0.8, 1300)]);
  const near = new PathB();
  pine(near, 40, 1260, 1000, 300, 7); pine(near, 180, 1270, 620, 210, 5); pine(near, 920, 1260, 1060, 320, 8); pine(near, 1040, 1260, 820, 260, 6);
  near.poly([[-60, 1080], [200, 1060], [330, 1110], [520, 1120], [700, 1100], [880, 1070], [1060, 1090], [1060, 1600], [-60, 1600]]);
  const ferns = new PathB(); for (let i = 0; i < 9; i++) { const x = 250 + i * 64, y = 1112 - (i % 3) * 6; ferns.poly([[x, y], [x + 22, y - 44 - (i % 2) * 18], [x + 32, y - 40], [x + 16, y]]); }
  return {
    planes: [
      skyPlane(sun.knock, 110, 270),
      { id: "sun", depth: 0.15, parts: [{ ink: "sun", d: sun.disc }] },
      { id: "far", depth: 0.35, parts: [{ ink: "sky2", d: R }, { ink: "sky1", d: facets(peaks, -1, 70, seed + 12, 10), sub: 1 }] },
      { id: "mid", depth: 0.7, parts: [{ ink: "far", d: cliff, knock: fall }, { ink: "near", d: shadows, sub: 1 }, { ink: "sky1", d: lit, sub: 1 }, { ink: "sky1", d: streaks.d, sub: 1 }, { ink: "sky2", d: pool, knock: foam.d }, { ink: "near", d: topForest }, { ink: "mid", d: slopeForest }] },
      { id: "near", depth: 1.5, parts: [{ ink: "near", d: near.d }, { ink: "mid", d: ferns.d, sub: 1 }] },
    ],
    trail: tr([[330, 1200, "near"], [360, 1150, "near"], [300, 1120, "near"], [360, 1090, "near"], [440, 1080, "near"]]),
  };
}

function ridge(seed: number): Scene {
  const sun = sunParts(735, 400, 105, 2);
  const FR = mountainRange(0, PW, 800, [[80, 400], [250, 350], [420, 420], [900, 390]], seed + 2, 18);
  const summit: Pt = [470, 250];
  const main = polyPath([[-60, 620], [90, 540], [200, 470], [300, 380], [380, 330], summit, [520, 285], [560, 300], [610, 350], [680, 395], [760, 470], [860, 520], [1060, 600], [1060, 1600], [-60, 1600]]);
  const mainLit = polyPath([summit, [520, 285], [560, 300], [610, 350], [680, 395], [760, 470], [860, 520], [1060, 600], [1060, 660], [820, 610], [700, 540], [600, 470], [540, 400], [490, 320]]);
  const rim = polyPath([[380, 330], summit, [520, 285], [560, 300], [556, 309], [518, 296], [472, 262], [384, 339]]);
  const spurA = polyPath([[-60, 700], [80, 640], [200, 600], [300, 590], [420, 630], [540, 690], [650, 760], [700, 800], [700, 1600], [-60, 1600]]);
  const spurALit = polyPath([[200, 600], [300, 590], [420, 630], [540, 690], [650, 760], [560, 745], [440, 690], [330, 640]]);
  const spurB = polyPath([[1060, 760], [930, 720], [820, 700], [700, 730], [600, 790], [500, 870], [460, 920], [460, 1600], [1060, 1600]]);
  const spurBLit = polyPath([[820, 700], [700, 730], [600, 790], [500, 870], [560, 850], [660, 790], [760, 750]]);
  const spurC = polyPath([[-60, 900], [60, 860], [180, 850], [300, 880], [420, 950], [520, 1010], [560, 1060], [560, 1600], [-60, 1600]]);
  const spurCLit = polyPath([[60, 860], [180, 850], [300, 880], [420, 950], [340, 935], [200, 890]]);
  const near = new PathB(); pine(near, 60, 1300, 820, 260, 7); pine(near, -40, 1300, 1000, 300, 7); pine(near, 950, 1300, 760, 250, 6); pine(near, 1050, 1300, 980, 300, 7);
  near.add(forestRow(-60, 1060, 1060, 60, 130, seed + 8, 1.2, 1700));
  return {
    planes: [
      skyPlane(sun.knock, 120, 300, 200),
      { id: "sun", depth: 0.1, parts: [{ ink: "sun", d: sun.disc }] },
      { id: "far", depth: 0.25, parts: [{ ink: "far", d: FR }] },
      { id: "main", depth: 0.5, parts: [{ ink: "mid", d: main }, { ink: "far", d: mainLit, sub: 1 }, { ink: "glow", d: rim, sub: 1 }] },
      { id: "spurA", depth: 0.8, side: -1, parts: [{ ink: "far", d: spurA }, { ink: "glow", d: spurALit, sub: 1 }] },
      { id: "spurB", depth: 1.05, side: 1, parts: [{ ink: "mid", d: spurB }, { ink: "far", d: spurBLit, sub: 1 }] },
      { id: "spurC", depth: 1.3, side: -1, parts: [{ ink: "far", d: spurC }, { ink: "glow", d: spurCLit, sub: 1 }] },
      { id: "near", depth: 1.9, parts: [{ ink: "near", d: near.d }] },
    ],
    trail: tr([[500, 1200, "near"], [470, 1130, "near"], [520, 1060, "near"], [440, 1020, "spurC"], [360, 960, "spurC"], [470, 930, "spurB"], [560, 860, "spurB"], [640, 800, "spurB"], [560, 760, "spurA"], [430, 700, "spurA"], [330, 650, "spurA"], [380, 610, "main"], [440, 540, "main"], [400, 470, "main"], [455, 400, "main"], [430, 330, "main"], [470, 250, "main"]]),
    summit, sun: [735, 400],
  };
}

function forestScene(seed: number): Scene {
  const sun = sunParts(300, 300, 70, 1);
  const R = mountainRange(0, PW, 800, [[150, 420], [420, 380], [700, 430], [900, 400]], seed + 3, 18);
  const back = forestRow(-40, 1040, 640, 80, 170, seed + 4, 1, 900);
  const midF = forestRow(-40, 1040, 820, 150, 300, seed + 5, 0.9, 1300);
  const near = new PathB();
  for (let i = 0; i < 6; i++) { const x = [-10, 150, 330, 690, 850, 1000][i], top = 190 + (i % 3) * 40; near.poly([[x - 20 - (i % 2) * 8, top + 120], [x + 20 + (i % 2) * 8, top + 120], [x + 30, 1300], [x - 30, 1300]]); pine(near, x, top + 260, 300, 150 + (i % 2) * 40, 4); }
  near.poly([[-60, 1060], [300, 1040], [700, 1070], [1060, 1040], [1060, 1600], [-60, 1600]]);
  const shafts = new PathB(); for (let i = 0; i < 4; i++) { const x = 380 + i * 90; shafts.poly([[x, 700], [x + 30, 700], [x + 120, 1060], [x + 60, 1060]]); }
  return {
    planes: [
      skyPlane(sun.knock, 110, 280),
      { id: "sun", depth: 0.15, parts: [{ ink: "sun", d: sun.disc }] },
      { id: "far", depth: 0.35, parts: [{ ink: "far", d: R }, { ink: "far", d: back, sub: 1 }] },
      { id: "mid", depth: 0.7, parts: [{ ink: "mid", d: midF }, { ink: "sky1", d: shafts.d, sub: 1 }] },
      { id: "near", depth: 1.5, parts: [{ ink: "near", d: near.d }] },
    ],
    trail: tr([[500, 1200, "near"], [540, 1130, "near"], [480, 1080, "near"], [520, 1050, "near"]]),
  };
}

function coast(seed: number): Scene {
  const sun = sunParts(700, 520, 80, 2);
  const sea = rectPath(-60, 600, PW + 120, 1000);
  const swell = wavesPath(0, 1000, 620, 960, 30, seed + 4, 90);
  const stacks = unionPath([polyPath([[160, 600], [190, 470], [240, 440], [270, 600]]), polyPath([[300, 600], [315, 520], [345, 530], [360, 600]])]);
  const cliffs = polyPath([[-60, 520], [120, 540], [240, 610], [340, 700], [420, 820], [480, 960], [520, 1300], [-60, 1300]]);
  const cliffLit = polyPath([[120, 540], [240, 610], [340, 700], [420, 820], [380, 830], [300, 720], [200, 630]]);
  const near = polyPath([[-60, 1040], [200, 1010], [500, 1040], [800, 1000], [1060, 1020], [1060, 1600], [-60, 1600]]);
  const grass = new PathB(), r = mulberry(seed + 9);
  for (let i = 0; i < 40; i++) { const x = r() * 1000, y = 1000 + r() * 40; grass.poly([[x, y + 20], [x + 4 + r() * 10, y - 40 - r() * 60], [x + 8, y + 20]]); }
  return {
    planes: [
      skyPlane(sun.knock, 140, 330),
      { id: "sun", depth: 0.15, parts: [{ ink: "sun", d: sun.disc }] },
      { id: "far", depth: 0.35, parts: [{ ink: "sky2", d: sea }, { ink: "sky1", d: swell, sub: 1 }, { ink: "far", d: stacks }] },
      { id: "mid", depth: 0.7, parts: [{ ink: "mid", d: cliffs }, { ink: "far", d: cliffLit, sub: 1 }] },
      { id: "near", depth: 1.5, parts: [{ ink: "near", d: near }, { ink: "near", d: grass.d }] },
    ],
    trail: tr([[600, 1200, "near"], [640, 1120, "near"], [720, 1060, "near"], [820, 1020, "near"]]),
  };
}

const SCENES: Record<SceneName, (seed: number) => Scene> = { lake, waterfall, ridge, forest: forestScene, coast };
const cache = new Map<string, Scene>();
/** 取一个内置场景（同名同种子只建一次）。要新场景：照 Scene 的结构自己写 planes */
export function buildScene(name: SceneName, seed = 1): Scene {
  const k = `${name}:${seed}`;
  if (!cache.has(k)) cache.set(k, (SCENES[name] || SCENES.lake)(seed));
  return cache.get(k)!;
}
/** 层所属的刮印组：sun 跟天空一起刮，ridge 的几条山梁跟 mid 一起刮 */
export const planeGroup = (id: string) => (id === "sun" ? "sky" : ["main", "spurA", "spurB", "spurC"].includes(id) ? "mid" : id);
