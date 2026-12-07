// 像素人物：程序化逐像素绘制（朝右的 3/4 侧身），每个姿势一帧，拼成图集；立牌受场景光照、投镂空影子。
// 两个通用造型："hero"（兜帽斗篷 + 提灯的年轻主角）和 "elder"（长外套、鸭舌帽、白胡子的长者）。服色可换。
import * as THREE from "three";
import { PX, ramp, hex, texOf, Ramp, RGB } from "./pixel";
import { billboard, blob } from "./build";

/** 人物像素 → 米（34×50 像素 ≈ 1.13×1.67 米） */
export const SPX = 1 / 30;
export const FW = 34;
export const FH = 50;

/** 每个部位的色阶（3~5 色，暗→亮）。主角的斗篷是全片唯一的饱和服色 */
export type CharColors = {
  cloak: string[]; skin: string[]; hair: string[]; tunic: string[]; boot: string[]; brass: string[]; glass: string[];
  coat: string[]; beard: string[]; cap: string[]; scarf: string[];
};
export const DEFAULT_COLORS: CharColors = {
  cloak: ["#2e0b14", "#521620", "#7c222c", "#a4333a", "#c9503f"],
  skin: ["#b87a62", "#dea282", "#f3c9a6", "#ffe2c8"],
  hair: ["#2e1712", "#4f2a1c", "#74412a", "#95603c"],
  tunic: ["#6e5b41", "#a38b64", "#cdb58a", "#e9d8b0"],
  boot: ["#1a100c", "#2e1d15", "#4a3022"],
  brass: ["#3e2a10", "#7a5a24", "#b88c3e", "#e6c26a"],
  glass: ["#ff8a1c", "#ffc14a", "#ffe79a", "#fffbe6"],
  coat: ["#10131f", "#1d2438", "#2c3754", "#40507a", "#5a6c98"],
  beard: ["#6d6a70", "#9c99a0", "#c8c6cc", "#eceaf0"],
  cap: ["#0e0e16", "#1e1e2c", "#34344a"],
  scarf: ["#6a4a12", "#b08424", "#e0b640"],
};
/** 现成的服色方案（cloak 换色即可让主角在不同布景里都"找得到"） */
export const CLOAKS = {
  crimson: ["#2e0b14", "#521620", "#7c222c", "#a4333a", "#c9503f"],
  teal: ["#06201f", "#0d3a37", "#16585a", "#21807e", "#3aa8a0"],
  violet: ["#1c0b2a", "#331548", "#4f2470", "#6e3a98", "#9358c0"],
  ochre: ["#2a1806", "#4a2c0c", "#7a4a14", "#a8701e", "#d09a36"],
  forest: ["#0a1a0c", "#143018", "#1f4a24", "#2f6a32", "#4a8c44"],
};
type C = Record<keyof CharColors, Ramp>;
const INK: RGB = hex("#1a1016");

export type HeroPose = { step?: number; bob?: number; arm?: "low" | "fwd" | "up" | "hug" | "pour" | "none"; kneel?: number; lit?: number; blink?: number; closed?: number; look?: number; hem?: number; scarf?: number };
export type ElderPose = { arm?: "low" | "give" | "wave" | "taper"; bob?: number; look?: number; blink?: number; w?: number };

/** 提灯：lit 0~1 控制火苗大小；E 画布同时画发光层 */
function lantern(c: C, P: PX, E: PX | null, x: number, y: number, lit = 1, tilt = 0) {
  P.set(x + 2, y - 2, c.brass(0.4, 0, 0));
  P.set(x + 1, y - 1, c.brass(0.6, 0, 0));
  P.set(x + 3, y - 1, c.brass(0.6, 0, 0));
  P.rect(x, y, 5, 1, c.brass(0.85, 0, 0));
  P.set(x + 2, y - 1, c.brass(0.95, 0, 0));
  for (let j = 1; j <= 5; j++)
    for (let i = 0; i < 5; i++) {
      if (i === 0 || i === 4) {
        P.set(x + i, y + j, c.brass(i === 0 ? 0.7 : 0.35, i, j));
        continue;
      }
      const cx = i - 2;
      const cy = j - 3.2 + tilt * cx * 0.3;
      const r = Math.hypot(cx * 1.1, cy * 0.8);
      const f = lit * (1.35 - r * 0.45);
      if (lit > 0.05 && f > 0.35) {
        const col = c.glass(Math.min(0.99, f * 0.75), x + i, y + j);
        P.set(x + i, y + j, col);
        if (E) E.set(x + i, y + j, col);
      } else P.set(x + i, y + j, lit > 0.05 ? c.glass(0.05, 0, 0) : hex("#3a3440"));
    }
  P.rect(x, y + 6, 5, 1, c.brass(0.55, 0, 0));
}

function drawHero(c: C, P: PX, E: PX, p: HeroPose) {
  const by = (p.bob || 0) + (p.kneel ? 8 : 0);
  const hx = 16;
  const hy = 12 + by;
  if (!p.kneel) {
    const st = p.step ?? -1;
    const legs: [number, number][] = st < 0 ? [[13, 0], [18, 0]] : ([[[11, 0], [20, -1]], [[14, -1], [17, 0]], [[20, -1], [11, 0]], [[17, 0], [14, -1]]] as [number, number][][])[st];
    legs.forEach(([lx, ly], i) => {
      for (let y = 40; y < 48 + ly; y++) for (let x = lx; x < lx + 4; x++) P.set(x, y, c.boot(y > 44 + ly ? 0.35 : (i ? 0.6 : 0.9) - (x === lx ? 0.3 : 0), x, y));
      P.rect(lx, 47 + ly, 5, 1, c.boot(0.1, 0, 0));
    });
  }
  const hem = p.hem || 0;
  const top = 18 + by;
  const bot = p.kneel ? 47 : 41;
  const shL = 10;
  const shR = 22;
  const hmL = p.kneel ? 5 : 8 - hem;
  const hmR = p.kneel ? 27 : 24 + hem;
  P.poly([[shL, top], [shR, top], [hmR, bot], [hmL + 1, bot], [hmL, bot - 1]], (x, y) => {
    const u = (y - top) / (bot - top);
    const l = hmL * u + shL * (1 - u);
    const r = hmR * u + shR * (1 - u);
    const s = (x - l) / (r - l);
    let v = 0.62 - s * 0.45 + (1 - u) * 0.15;
    if ((x + (y >> 2)) % 5 === 0 && u > 0.25) v -= 0.18;
    if (s < 0.12) v += 0.12;
    return c.cloak(v, x, y);
  });
  if (!p.kneel) {
    for (let y = top + 2; y < bot - 3; y++) for (let x = 19; x < 21; x++) P.set(x, y, c.tunic(0.75 - (x - 19) * 0.3 - (y > top + 12 ? 0.15 : 0), x, y));
    P.rect(18, top + 11, 4, 1, c.hair(0.25, 0, 0));
    P.set(20, top + 11, c.brass(0.9, 0, 0));
  }
  P.rect(12, top - 1, 9, 2, c.scarf(0.6, 0, 0));
  P.rect(12, top - 1, 9, 1, c.scarf(0.9, 0, 0));
  P.set(11, top, c.scarf(0.3, 0, 0));
  if (p.scarf) {
    P.set(10, top + 1, c.scarf(0.4, 0, 0));
    P.set(9, top + 1 + (p.scarf > 1 ? 1 : 0), c.scarf(0.3, 0, 0));
    P.set(8, top + 2, c.scarf(0.2, 0, 0));
  }
  P.ellipse(hx - 0.5, hy - 0.5, 7.5, 7.5, (x, y, dx, dy) => c.cloak(0.72 - dx * 0.35 - dy * 0.25, x, y));
  const fx = hx + 2 + (p.look || 0);
  const fy = hy + 1.2 + (p.kneel ? 1 : 0);
  P.ellipse(fx, fy, 4.6, 4.6, (x, y, dx, dy) => c.skin(0.62 - dx * 0.1 - dy * 0.3 + (dx > 0.55 ? -0.2 : 0), x, y));
  for (let x = Math.floor(fx - 4); x <= fx + 4; x++) {
    const d = 1 + ((x * 7) % 3 === 0 ? 1 : 0);
    for (let y = Math.floor(fy - 4.5); y < fy - 4.5 + d + 1; y++) P.set(x, y, c.hair(0.55 + (x - fx) * 0.05, x, y));
  }
  for (let y = Math.floor(fy - 3); y < fy + 3; y++) P.set(Math.floor(fx - 4), y, c.hair(0.35, 0, y));
  for (let y = Math.floor(fy - 2); y < fy + 4; y++) P.set(Math.floor(fx + 4), y, c.hair(0.45, 0, y));
  for (let y = Math.floor(fy - 1); y < fy + 5; y++) P.set(Math.floor(fx - 4), y, c.hair(0.3, 0, y));
  const ey = Math.round(fy);
  const ex1 = Math.round(fx + 2);
  const ex2 = Math.round(fx - 1);
  if (p.blink) {
    P.set(ex1, ey, c.skin(0.2, 0, 0));
    P.set(ex2, ey, c.skin(0.2, 0, 0));
  } else if (p.closed) {
    P.set(ex1, ey, INK);
    P.set(ex1 - 1, ey, INK);
    P.set(ex2, ey, INK);
    P.set(ex2 - 1, ey, INK);
  } else {
    P.set(ex1, ey, INK);
    P.set(ex1, ey - 1, hex("#3a2a40"));
    P.set(ex2, ey, INK);
    P.set(ex2, ey - 1, INK);
  }
  P.set(Math.round(fx + 3), ey + 2, hex("#e8907a"));
  P.set(Math.round(fx - 2), ey + 2, hex("#e8907a"));
  P.set(Math.round(fx + 4), ey + 1, c.skin(0.4, 0, 0));
  const lit = p.lit ?? 1;
  const arm = p.arm || "low";
  const sleeve = (pts: [number, number][]) =>
    pts.forEach(([x, y]) => {
      P.set(x, y, c.cloak(0.55, x, y));
      P.set(x, y + 1, c.cloak(0.3, x, y));
    });
  if (arm === "low") {
    sleeve([[21, top + 2], [22, top + 3], [23, top + 4], [23, top + 5], [23, top + 6], [23, top + 7]]);
    P.rect(23, top + 8, 2, 2, c.skin(0.6, 0, 0));
    lantern(c, P, E, 22, top + 12, lit);
  }
  if (arm === "fwd") {
    sleeve([[21, top + 2], [22, top + 3], [23, top + 3], [24, top + 4], [25, top + 5], [26, top + 5]]);
    P.rect(27, top + 5, 2, 2, c.skin(0.6, 0, 0));
    lantern(c, P, E, 26, top + 9, lit);
  }
  if (arm === "up") {
    sleeve([[21, top + 1], [22, top], [23, top - 2], [24, top - 4], [24, top - 6], [25, top - 8]]);
    P.rect(25, top - 10, 2, 2, c.skin(0.6, 0, 0));
    lantern(c, P, E, 24, top - 6, lit);
  }
  if (arm === "pour") {
    sleeve([[21, top + 1], [22, top], [23, top - 1], [24, top - 2], [25, top - 3], [26, top - 4]]);
    P.rect(27, top - 5, 2, 2, c.skin(0.6, 0, 0));
    lantern(c, P, E, 27, top - 2, lit, 1);
  }
  if (arm === "hug") {
    lantern(c, P, E, 19, top + 6, lit);
    for (let y = top + 3; y < top + 14; y++) for (let x = 22; x < 26 - (y > top + 10 ? 1 : 0); x++) P.set(x, y, c.cloak(0.45 - (x - 22) * 0.08, x, y));
    P.rect(18, top + 12, 3, 2, c.skin(0.55, 0, 0));
    P.rect(23, top + 7, 2, 2, c.skin(0.5, 0, 0));
  }
  if (arm === "none") {
    sleeve([[21, top + 2], [22, top + 3], [22, top + 5], [22, top + 7]]);
    P.rect(22, top + 9, 2, 2, c.skin(0.6, 0, 0));
  }
  if (!p.kneel && arm !== "hug") P.set(9, top + 9, c.skin(0.35, 0, 0));
}

function drawElder(c: C, P: PX, E: PX, p: ElderPose) {
  const by = p.bob || 0;
  const hx = 15;
  const hy = 12 + by + 1;
  for (const [lx, sh] of [[11, 0.5], [17, 0.8]]) {
    for (let y = 41; y < 49; y++) for (let x = lx; x < lx + 5; x++) P.set(x, y, c.coat(sh * 0.5 - (x === lx ? 0.1 : 0), x, y));
    P.rect(lx, 48, 6, 2, c.boot(0.3, 0, 0));
    P.rect(lx + 1, 48, 5, 1, c.boot(0.6, 0, 0));
  }
  const top = 19 + by;
  const bot = 42;
  P.poly([[9, top + 1], [22, top], [25, bot], [7, bot]], (x, y) => {
    const u = (y - top) / (bot - top);
    const l = 9 - 2 * u;
    const r = 22 + 3 * u;
    const s = (x - l) / (r - l);
    let v = 0.7 - s * 0.5 + (1 - u) * 0.1;
    if (s > 0.62 && s < 0.68) v -= 0.25;
    return c.coat(v, x, y);
  });
  for (let y = top + 4; y < bot - 2; y += 5) P.set(21, y, c.brass(0.9, 0, 0));
  P.rect(8, top + 13, 17, 2, c.boot(0.5, 0, 0));
  P.set(19, top + 13, c.brass(0.95, 0, 0));
  P.ellipse(hx + 1, hy, 5.5, 6, (x, y, dx, dy) => c.skin(0.6 - dx * 0.15 - dy * 0.25, x, y));
  P.ellipse(hx - 2.5, hy + 1, 3, 4.5, (x, y, _dx, dy) => c.beard(0.7 - dy * 0.2, x, y));
  P.ellipse(hx + 0.5, hy - 4, 6.5, 3.2, (x, y, _dx, dy) => c.cap(0.6 - dy * 0.3, x, y));
  P.rect(hx + 3, hy - 3, 6, 1, c.cap(0.2, 0, 0));
  const look = p.look || 0;
  P.poly([[hx - 2, hy + 1], [hx + 6, hy + 1 - look], [hx + 6, hy + 5 - look], [hx + 3, hy + 10], [hx - 1, hy + 8]], (x, y) => c.beard(0.75 - (y - hy) * 0.04 + ((x + y) % 4 === 0 ? -0.15 : 0), x, y));
  P.rect(hx + 2, hy - 2 - look, 3, 1, c.beard(0.95, 0, 0));
  P.set(hx + 4, hy - 1 - look, p.blink ? c.skin(0.2, 0, 0) : INK);
  P.set(hx + 1, hy - 1 - look, INK);
  P.rect(hx + 5, hy - look, 2, 2, c.skin(0.8, 0, 0));
  P.set(hx + 6, hy + 1 - look, c.skin(0.45, 0, 0));
  const arm = p.arm || "low";
  const sl = (pts: [number, number][]) =>
    pts.forEach(([x, y]) => {
      P.set(x, y, c.coat(0.75, x, y));
      P.set(x, y + 1, c.coat(0.45, x, y));
      P.set(x - 1, y + 1, c.coat(0.35, x, y));
    });
  if (arm === "low") {
    sl([[21, top + 3], [22, top + 5], [22, top + 7], [22, top + 9], [22, top + 11]]);
    P.rect(21, top + 13, 3, 2, c.skin(0.55, 0, 0));
  }
  if (arm === "taper") {
    sl([[21, top + 3], [23, top + 4], [24, top + 5], [25, top + 6]]);
    P.rect(26, top + 6, 2, 2, c.skin(0.6, 0, 0));
    P.line(27, top + 6, 32, top + 1, c.hair(0.5, 0, 0));
    P.set(33, top, c.glass(0.95, 0, 0));
    E.set(33, top, c.glass(0.95, 0, 0));
    P.set(33, top - 1, c.glass(0.6, 0, 0));
    E.set(33, top - 1, c.glass(0.6, 0, 0));
  }
  if (arm === "give") {
    sl([[21, top + 3], [23, top + 4], [25, top + 5], [26, top + 6]]);
    P.rect(27, top + 6, 3, 2, c.skin(0.6, 0, 0));
  }
  if (arm === "wave") {
    sl([[21, top + 2], [22, top], [23, top - 2], [24, top - 4], [24, top - 6]]);
    P.rect(23 + (p.w || 0), top - 9, 3, 3, c.skin(0.6, 0, 0));
  }
}

/** 主角姿势表：名字 → 参数。走路 w0~w3、风中 g0~g3、待机 idle0/idle1/blink、举灯 up、跪下护灯 kneel… */
export const HERO_POSES: Record<string, HeroPose> = {
  idle0: { arm: "low" }, idle1: { arm: "low", bob: 1 }, blink: { arm: "low", blink: 1 },
  w0: { step: 0, arm: "low", hem: 1, scarf: 1 }, w1: { step: 1, arm: "low", bob: -1, scarf: 2 }, w2: { step: 2, arm: "low", hem: -1, scarf: 1 }, w3: { step: 3, arm: "low", bob: -1, scarf: 2 },
  fwd: { arm: "fwd" }, fwd1: { arm: "fwd", bob: 1 }, empty: { arm: "fwd", lit: 0 }, emptyLow: { arm: "low", lit: 0 },
  upE: { arm: "up", lit: 0 }, up: { arm: "up" }, up1: { arm: "up", bob: 1 }, pour: { arm: "pour", lit: 0.6 }, pourEnd: { arm: "pour", lit: 0 },
  kneel: { kneel: 1, arm: "hug", closed: 1 }, kneelDim: { kneel: 1, arm: "hug", lit: 0.25, closed: 1 }, kneelOut: { kneel: 1, arm: "hug", lit: 0.08, closed: 1 }, kneelOpen: { kneel: 1, arm: "hug" },
  g0: { step: 0, arm: "fwd", hem: 3, scarf: 2 }, g1: { step: 1, arm: "fwd", hem: 4, bob: -1, scarf: 2 }, g2: { step: 2, arm: "fwd", hem: 3, scarf: 2 }, g3: { step: 3, arm: "fwd", hem: 4, bob: -1, scarf: 2 },
  gDim: { arm: "fwd", hem: 4, lit: 0.3, scarf: 2 },
  bare0: { arm: "none" }, bare1: { arm: "none", bob: 1 },
  bw0: { step: 0, arm: "none", hem: 1, scarf: 1 }, bw1: { step: 1, arm: "none", bob: -1, scarf: 2 }, bw2: { step: 2, arm: "none", hem: -1, scarf: 1 }, bw3: { step: 3, arm: "none", bob: -1, scarf: 2 },
};
/** 长者姿势表 */
export const ELDER_POSES: Record<string, ElderPose> = {
  idle0: { arm: "low" }, idle1: { arm: "low", bob: 1 }, blink: { arm: "low", blink: 1 },
  taper: { arm: "taper" }, give: { arm: "give" }, look: { arm: "low", look: 1 }, look1: { arm: "low", look: 1, bob: 1 },
  wave0: { arm: "wave", look: 1 }, wave1: { arm: "wave", look: 1, w: 1 },
};

export type CharKind = "hero" | "elder";
export type Char = {
  root: THREE.Group;
  mesh: THREE.Mesh;
  shadowBlob: THREE.Mesh;
  names: string[];
  /** 切到某一帧（姿势名） */
  frame: (name: string) => void;
  /** 立牌转向相机；flip = 朝左 */
  face: (cam: THREE.Camera, flip?: boolean) => void;
  /** 提灯在世界里的位置（按这一帧的像素坐标） */
  lanternPos: (name: string, flip?: boolean) => THREE.Vector3;
};
/** 造一个像素人物。cols 换服色（如 { cloak: CLOAKS.teal }），poses 加姿势（参数见 HeroPose / ElderPose） */
export function makeChar(kind: CharKind, o: { cols?: Partial<CharColors>; poses?: Record<string, HeroPose | ElderPose>; cap?: number } = {}): Char {
  const cols = { ...DEFAULT_COLORS, ...(o.cols ?? {}) };
  const c = Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, ramp(v, 0.22)])) as C;
  const TB: Record<string, HeroPose | ElderPose> = { ...(kind === "hero" ? HERO_POSES : ELDER_POSES), ...(o.poses ?? {}) };
  const names = Object.keys(TB);
  const n = names.length;
  const P = new PX(FW * n, FH);
  const E = new PX(FW * n, FH);
  names.forEach((k, i) => {
    const p1 = new PX(FW, FH);
    const e1 = new PX(FW, FH);
    if (kind === "hero") drawHero(c, p1, e1, TB[k] as HeroPose);
    else drawElder(c, p1, e1, TB[k] as ElderPose);
    p1.outline(0.3);
    for (let y = 0; y < FH; y++)
      for (let x = 0; x < FW; x++) {
        const a = p1.get(x, y);
        if (a) P.set(i * FW + x, y, [a[0], a[1], a[2]]);
        const e = e1.get(x, y);
        if (e) E.set(i * FW + x, y, [e[0], e[1], e[2]]);
      }
  });
  const tex = texOf(P.done());
  const em = texOf(E.done());
  for (const t of [tex, em]) t.repeat.set(1 / n, 1);
  const mesh = billboard(tex, FW * SPX, FH * SPX, { em, emCol: "#ffffff", emI: 2.2 });
  if (o.cap) {
    // 受光上限（灯贴着人物时）：见 capSpriteLight
    const m = mesh.material as THREE.Material;
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `outgoingLight = min(outgoingLight, diffuseColor.rgb * ${o.cap!.toFixed(3)} + totalEmissiveRadiance);\n#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => "charcap" + o.cap;
  }
  const root = new THREE.Group();
  root.add(mesh);
  root.userData.char = kind;
  const sh = blob(0.42, 0.55);
  sh.position.y = 0.015;
  root.add(sh);
  const LP: Record<string, [number, number]> = { low: [24.5, 33], fwd: [28.5, 30], up: [26.5, 15], pour: [29.5, 19], hug: [21.5, 29], none: [23, 29] };
  const Y = new THREE.Vector3(0, 1, 0);
  return {
    root, mesh, shadowBlob: sh, names,
    frame(name) {
      const i = names.indexOf(name);
      if (i < 0) throw new Error("没有这个姿势：" + name);
      tex.offset.x = em.offset.x = i / n;
    },
    face(cam, flip = false) {
      root.rotation.y = Math.atan2(cam.position.x - root.position.x, cam.position.z - root.position.z);
      mesh.scale.x = flip ? -1 : 1;
    },
    lanternPos(name, flip = false) {
      const p = (TB[name] || {}) as HeroPose;
      const k = LP[p.arm || "low"] ?? LP.low;
      const by = p.bob || 0;
      const lx = (k[0] - FW / 2) * SPX * (flip ? -1 : 1);
      const ly = (FH - k[1] - by) * SPX;
      const v = new THREE.Vector3(lx, ly, 0.08);
      v.applyAxisAngle(Y, root.rotation.y);
      return v.add(root.position);
    },
  };
}
