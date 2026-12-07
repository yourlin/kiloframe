// 程序化小城：路网、街区、带窗建筑（着色器开窗 + 夜间亮窗）、屋顶杂物、雨篷、树、路灯光池、公园池塘、广场、停车场、铁路站台、城外农田。
// buildTown() 只算一次（放进 useMemo），返回几何和布局数据；<Town> 组件把它放进场景。
import * as THREE from "three";
import { GB } from "./geo";
import { clamp, mulberry } from "./lib";
import { AWNING, FACADE, ROOF, TILE, TOWER, TS } from "./theme";

export const CURB = 0.16;
export const SW = 4;

/** 着色器共享参数：night 夜间系数 0~1，lit 亮窗比例，sky 天色（玻璃反射） */
export const TOWN_U = { uNight: { value: 0 }, uSky: { value: new THREE.Color("#8fb4d8") }, uLit: { value: 1 } };

export type Block = { x0: number; x1: number; z0: number; z1: number; cx: number; cz: number; kind: "city" | "park" | "plaza" | "parking" | "rail" };
export type Lot = { x0: number; x1: number; z0: number; z1: number; h: number };
export type Tree = [number, number, number, number]; // x, y, z, 树高
export type ParkedCar = { x: number; z: number; yaw: number; col: string };

export type TownOpts = {
  seed?: number;
  /** 南北向大道 x 坐标（米） */
  av?: number[];
  /** 东西向街道 z 坐标（米） */
  st?: number[];
  /** 主干道（加宽、双黄线、双车道） */
  mainAv?: number;
  mainSt?: number;
  /** 特殊街区：用街区中心附近的一点指定 [x, z, 类型] */
  special?: [number, number, "park" | "plaza" | "parking"][];
  /** 北侧铁路和站台（默认有） */
  rail?: boolean;
  /** 楼高倍数（默认 1；>1.4 容易挡住街道） */
  height?: number;
};

export type TownData = {
  opts: Required<Omit<TownOpts, "special">> & { special: TownOpts["special"] };
  avW: (x: number) => number;
  stW: (z: number) => number;
  ext: { x0: number; x1: number; z0: number; z1: number };
  rail: { z: number; z2: number; pz0: number; pz1: number; px0: number; px1: number } | null;
  blocks: Block[];
  lots: Lot[];
  trees: Tree[];
  lamps: [number, number][];
  parked: ParkedCar[];
  /** 南北向大道的北端（有铁路时到铁路为止） */
  zTop: number;
  /** 路口（每个大道 × 街道交叉点） */
  crossings: { X: number; Z: number }[];
  geo: { bld: THREE.BufferGeometry; plain: THREE.BufferGeometry; mark: THREE.BufferGeometry; grass: THREE.BufferGeometry };
};

// —— 建筑材质：着色器开窗（四种窗型）、窗框、腰线、近地压暗、世界坐标污渍、夜间亮窗、玻璃更光滑 ——
export function buildingMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, TOWN_U);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 wp; varying vec3 vWp; varying vec2 vFac; varying vec3 vWP;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvWp = wp; vFac = uv; vWP = (modelMatrix * vec4(position, 1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
      varying vec3 vWp; varying vec2 vFac; varying vec3 vWP; uniform float uNight; uniform vec3 uSky; uniform float uLit;
      float hh(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); float a = hh(vec3(i,1.)), b = hh(vec3(i+vec2(1,0),1.)), c = hh(vec3(i+vec2(0,1),1.)), d = hh(vec3(i+vec2(1,1),1.)); return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
      float gWin = 0.; float gLit = 0.;`,
      )
      .replace(
        "#include <color_fragment>",
        // nosemgrep: html-in-template-string -- GLSL shader source, not HTML
        `#include <color_fragment>
      { float gn = vn(vWP.xz * .7 + vWP.y * .13) * .6 + vn(vWP.xz * 3.1 - vWP.y * .9) * .4; diffuseColor.rgb *= .9 + .18 * gn; diffuseColor.rgb *= mix(.62, 1., smoothstep(${CURB.toFixed(2)}, ${(CURB + 2.6).toFixed(2)}, vWP.y)); }
      if (vFac.x >= 0. && vWp.x > 0.) {
        vec2 cs = vWp.xy; vec2 q = vFac / cs; vec2 id = floor(q); vec2 f = fract(q);
        float gf = step(vFac.y, vWp.y + ${CURB.toFixed(2)});
        float ty = floor(vWp.z / 1000.);
        float wx = .24, wy0 = .32, wy1 = .82;
        if (ty == 1.) { wx = .03; wy0 = .36; wy1 = .78; }
        else if (ty == 2.) { wx = .05; wy0 = .07; wy1 = .95; }
        else if (ty == 3.) { wx = .32; wy0 = .34; wy1 = .76; }
        if (gf > .5) { wx = .06; wy0 = .06; wy1 = .8; }
        vec2 fw = fwidth(q) * 1.2;
        float win = smoothstep(wx-fw.x, wx+fw.x, f.x) * (1.-smoothstep(1.-wx-fw.x, 1.-wx+fw.x, f.x))
                  * smoothstep(wy0-fw.y, wy0+fw.y, f.y) * (1.-smoothstep(wy1-fw.y, wy1+fw.y, f.y));
        float lod = clamp(max(fw.x, fw.y) * 2.5 - .35, 0., 1.);
        win = mix(win, (1.-2.*wx)*(wy1-wy0), lod);
        float r = hh(vec3(id, fract(vWp.z / 1000.) * 97.));
        vec3 glass = mix(vec3(.05,.07,.10), uSky * .8, .2 + .4*r);
        if (gf > .5) glass = mix(vec3(.06,.06,.07), vec3(.42,.36,.3), .35*r);
        gWin = win;
        float inY = (f.y - wy0) / (wy1 - wy0), inX = (f.x - wx) / (1. - 2.*wx);
        glass *= mix(1., .55 + .45 * smoothstep(.72, 1., 1. - inY), 1. - lod) * mix(1., .75 + .25 * smoothstep(0., .18, inX), 1. - lod);
        float frame = win * (1. - smoothstep(0., fw.y * 2.5 + .03, min(min(inY, 1. - inY) * (wy1-wy0) * cs.y, min(inX, 1.-inX) * (1.-2.*wx) * cs.x) - .06));
        diffuseColor.rgb = mix(diffuseColor.rgb, glass, win);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.92, .91, .88), frame * (1. - lod) * .7);
        float band = 1. - smoothstep(0., fw.y*2., abs(f.y - .02)) * .12 * (1.-lod);
        diffuseColor.rgb *= band;
        gLit = win * step(r, .2) * step(.55, hh(vec3(vWp.z, id.y, id.x*.37))) * (1. - lod * .6) * step(hh(vec3(id.yx, 3.3)), uLit);
      }`,
      )
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n      roughnessFactor = mix(roughnessFactor, floor(vWp.z / 1000.) == 2. ? .08 : .22, gWin);`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n      metalnessFactor = mix(metalnessFactor, .35, gWin);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n      totalEmissiveRadiance += gLit * uNight * vec3(1.0, .72, .42) * 1.25;`);
  };
  return m;
}

export function buildTown(o: TownOpts = {}): TownData {
  const opts = {
    seed: o.seed ?? 20260925,
    av: o.av ?? [-270, -180, -90, 0, 90, 180, 270],
    st: o.st ?? [-180, -120, -60, 0, 60, 120, 180],
    mainAv: o.mainAv ?? 0,
    mainSt: o.mainSt ?? 0,
    special: o.special ?? [[40, 30, "park"], [-40, 30, "plaza"], [130, 30, "parking"], [-130, -90, "park"]],
    rail: o.rail ?? true,
    height: o.height ?? 1,
  };
  const { av: AV, st: ST } = opts;
  const R = mulberry(opts.seed);
  const avW = (x: number) => (x === opts.mainAv ? 24 : 12);
  const stW = (z: number) => (z === opts.mainSt ? 20 : 12);
  const ext = { x0: AV[0] - 66, x1: AV[AV.length - 1] + 66, z0: ST[0] - 70, z1: ST[ST.length - 1] + 66 };
  const bld = new GB(), plain = new GB(), mark = new GB(), grass = new GB();
  const blocks: Block[] = [], lots: Lot[] = [], trees: Tree[] = [], lamps: [number, number][] = [], parked: ParkedCar[] = [];

  // —— 街区 ——
  const xs = [ext.x0, ...AV, ext.x1], zs = [ext.z0, ...ST, ext.z1];
  for (let i = 0; i < xs.length - 1; i++)
    for (let j = 0; j < zs.length - 1; j++) {
      const x0 = xs[i] + (i > 0 ? avW(xs[i]) / 2 : 0), x1 = xs[i + 1] - (i + 1 < xs.length - 1 ? avW(xs[i + 1]) / 2 : 0);
      const z0 = zs[j] + (j > 0 ? stW(zs[j]) / 2 : 0), z1 = zs[j + 1] - (j + 1 < zs.length - 1 ? stW(zs[j + 1]) / 2 : 0);
      blocks.push({ x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, kind: opts.rail && j === 0 ? "rail" : "city" });
    }
  for (const [x, z, k] of opts.special ?? []) {
    const b = blocks.find((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
    if (b && b.kind === "city") b.kind = k;
  }
  // 人行道底座
  for (const b of blocks) if (b.kind !== "rail") plain.box(b.x0, b.x1, 0, CURB, b.z0, b.z1, TS.sidewalk, "#c9c5bc");

  const downtown = (x: number, z: number) => Math.exp(-((x * x) / (230 * 230) + (z * z) / (190 * 190)));
  function building(x0: number, x1: number, z0: number, z1: number, floors: number, tower: boolean) {
    const fh = 3.1 + R() * 0.4, h = floors * fh * (floors > 3 ? opts.height : 1) + CURB;
    const ty = tower ? (R() < 0.6 ? 2 : 1) : R() < 0.55 ? 0 : R() < 0.5 ? 3 : 1;
    const bay = ty === 2 ? 1.6 + R() * 0.5 : ty === 3 ? 2.6 + R() * 0.8 : 1.9 + R() * 0.9;
    const wall = tower ? TOWER[Math.floor(R() * TOWER.length)] : FACADE[Math.floor(R() * FACADE.length)];
    const roof = ROOF[Math.floor(R() * ROOF.length)];
    bld.box(x0, x1, CURB, h, z0, z1, wall, roof, { facade: true, wp: [bay, fh, ty * 1000 + R() * 97] });
    lots.push({ x0, x1, z0, z1, h });
    const w = x1 - x0, d = z1 - z0;
    // 底商雨篷
    if (floors >= 2 && R() < 0.4 && ty !== 2) {
      const A = AWNING[Math.floor(R() * AWNING.length)], y = CURB + fh * 0.95, dp = 1.4;
      plain.box(x0 + 0.5, x1 - 0.5, y, y + 0.35, z1, z1 + dp, A);
      plain.box(x0 + 0.5, x1 - 0.5, y, y + 0.35, z0 - dp, z0, A);
    }
    // 女儿墙
    if (w > 4) {
      const pw = 0.35, ph = 0.7;
      plain.box(x0, x1, h, h + ph, z0, z0 + pw, wall); plain.box(x0, x1, h, h + ph, z1 - pw, z1, wall);
      plain.box(x0, x0 + pw, h, h + ph, z0, z1, wall); plain.box(x1 - pw, x1, h, h + ph, z0, z1, wall);
    }
    if (w > 6 && d > 6) {
      const n = 1 + Math.floor(R() * 4);
      for (let k = 0; k < n; k++) { // 空调机组
        const s = 1 + R() * 1.6, px = x0 + 1.2 + R() * (w - 2.4 - s), pz = z0 + 1.2 + R() * (d - 2.4 - s);
        plain.box(px, px + s, h, h + 0.8 + R() * 0.8, pz, pz + s * (0.7 + R() * 0.8), R() < 0.5 ? "#d9d9d6" : "#9ea3a8");
      }
      if (R() < 0.35) { const s = 3 + R() * 2, px = x0 + 1 + R() * (w - s - 2), pz = z0 + 1 + R() * (d - s - 2); plain.box(px, px + s, h, h + 2.6, pz, pz + s, wall, roof); } // 楼梯间
      if (R() < 0.22 && floors > 4) { // 木水塔
        const px = x0 + 2 + R() * (w - 4), pz = z0 + 2 + R() * (d - 4);
        for (const [ox, oz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) plain.box(px + ox - 0.1, px + ox + 0.1, h, h + 2, pz + oz - 0.1, pz + oz + 0.1, "#4a4440");
        plain.cyl(px, pz, 1.5, h + 2, h + 4.6, "#8b6a4c", 10); plain.cyl(px, pz, 1.6, h + 4.6, h + 5.3, "#5a4a40", 10);
      }
      if (R() < 0.12) grass.box(x0 + 0.8, x1 - 0.8, h + 0.02, h + 0.12, z0 + 0.8, z1 - 0.8, "#6f9a4a", "#77a352", { noSides: true });
      if (R() < 0.18 && floors < 7) { const nx = Math.floor((w - 3) / 2.2); for (let k = 0; k < nx; k++) plain.box(x0 + 1.5 + k * 2.2, x0 + 3.3 + k * 2.2, h + 0.3, h + 0.45, z0 + 1.5, z0 + Math.min(d - 1.5, 5), "#27406e", "#2f4f8a"); } // 太阳能板
    }
  }
  function house(x0: number, x1: number, z0: number, z1: number) {
    const wall = FACADE[Math.floor(R() * FACADE.length)], h = CURB + 3 + R() * 3;
    bld.box(x0, x1, CURB, h, z0, z1, wall, wall, { facade: true, wp: [2.4, 3, 0 * 1000 + R() * 97], noTop: true });
    plain.gable(x0 - 0.3, x1 + 0.3, z0 - 0.4, z1 + 0.4, h, 1.6 + R() * 1.2, TILE[Math.floor(R() * TILE.length)], wall);
    lots.push({ x0, x1, z0, z1, h: h + 2 });
  }

  for (const b of blocks) {
    const ix0 = b.x0 + SW, ix1 = b.x1 - SW, iz0 = b.z0 + SW, iz1 = b.z1 - SW;
    if (b.kind === "park") {
      grass.flat(b.x0 + 2, b.x1 - 2, b.z0 + 2, b.z1 - 2, CURB + 0.02, TS.park);
      const px = b.cx + 4, pz = b.cz + 4, rx = (b.x1 - b.x0) * 0.26, rz = (b.z1 - b.z0) * 0.24;
      mark.disc(px, pz, rx + 1.2, rz + 1.2, CURB + 0.03, "#d9cfb0", 40);
      mark.disc(px, pz, rx, rz, CURB + 0.05, TS.water, 40);
      for (let k = 0; k < 18; k++) {
        const x = b.x0 + 5 + R() * (b.x1 - b.x0 - 10), z = b.z0 + 5 + R() * (b.z1 - b.z0 - 10);
        if (((x - px) / (rx + 4)) ** 2 + ((z - pz) / (rz + 4)) ** 2 < 1) continue;
        trees.push([x, CURB, z, 4 + R() * 3]);
      }
      // 小路
      mark.flat(b.x0 + 2, b.x1 - 2, b.z1 - 9, b.z1 - 7, CURB + 0.03, "#d9cfb0");
      continue;
    }
    if (b.kind === "plaza") {
      mark.flat(b.x0 + 1, b.x1 - 1, b.z0 + 1, b.z1 - 1, CURB + 0.01, "#ddd3c0");
      for (let k = 1; k < 8; k++) mark.flat(b.x0 + 1, b.x1 - 1, b.z0 + k * ((b.z1 - b.z0) / 8), b.z0 + k * ((b.z1 - b.z0) / 8) + 0.12, CURB + 0.02, "#cbbfa8");
      plain.cyl(b.cx, b.cz, 5, CURB, CURB + 0.6, "#bdb4a4", 24); mark.disc(b.cx, b.cz, 4.4, 4.4, CURB + 0.62, TS.water, 24);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; trees.push([b.cx + Math.cos(a) * 14, CURB, b.cz + Math.sin(a) * 12, 3.5]); }
      // 北侧一排楼
      for (let x = ix0; x < ix1 - 8; ) { const w = 10 + R() * 8, e = Math.min(x + w, ix1); building(x, e, iz0, iz0 + 12, 3 + Math.floor(R() * 4), false); x = e + 0.6; }
      continue;
    }
    if (b.kind === "parking") {
      mark.flat(ix0, ix1, iz0, iz1, CURB + 0.01, "#55585d");
      for (let x = ix0 + 2; x < ix1 - 2; x += 2.8)
        for (const zr of [iz0 + 6, iz1 - 6]) {
          mark.flat(x - 0.06, x + 0.06, zr - 2.5, zr + 2.5, CURB + 0.03, TS.marking);
          if (R() < 0.7) parked.push({ x: x + 1.4, z: zr, yaw: Math.PI / 2, col: ["#f4f4f0", "#2a2d33", "#c9ccd0", "#1f4e9c", "#b8272c", "#8a8f96", "#f2c230"][Math.floor(R() * 7)] });
        }
      continue;
    }
    if (b.kind === "rail") continue;
    // 普通街区：两排背靠背的楼
    const f = downtown(b.cx, b.cz), low = f < 0.2;
    const mid = (iz0 + iz1) / 2;
    for (const [za, zb] of [[iz0, mid - 0.4], [mid + 0.4, iz1]]) {
      for (let x = ix0; x < ix1 - 4; ) {
        const w = low ? 8 + R() * 6 : 9 + R() * 12, e = Math.min(x + w, ix1);
        if (e - x < 5) break;
        const depth = zb - za;
        if (low && R() < 0.55) {
          const dz = Math.min(depth, 9 + R() * 3), front = za === iz0 ? za : zb - dz;
          house(x + 1, e - 1, front, front + dz);
          if (R() < 0.6) trees.push([(x + e) / 2, CURB, za === iz0 ? front + dz + 2.5 : front - 2.5, 3 + R() * 2]);
        } else {
          let n = Math.round(2 + f * 4.5 + R() * (1.5 + 3 * f));
          n = clamp(n, 2, 10);
          const tower = f > 0.6 && R() < 0.18;
          if (tower) n = 11 + Math.floor(R() * 5);
          building(x, e, za, zb, n, tower);
        }
        x = e + (R() < 0.3 ? 2 + R() * 3 : 0.4);
      }
    }
  }

  // —— 铁路和站台（北侧一排街区） ——
  let rail: TownData["rail"] = null;
  if (opts.rail) {
    const z0 = ext.z0, z1 = ST[0] - stW(ST[0]) / 2;
    const zA = z0 + (z1 - z0) * 0.45, zB = zA + 6, pz0 = zB + 2.2, pz1 = pz0 + 5;
    rail = { z: zB, z2: zA, pz0, pz1, px0: -80, px1: 80 };
    mark.flat(ext.x0 - 400, ext.x1 + 400, zA - 3, zB + 3, 0.02, "#7d756b"); // 道床
    const rowEnd = ST[0] - stW(ST[0]) / 2, zt = pz1 + 14;
    grass.flat(ext.x0, ext.x1, z0, zA - 3, 0.01, "#7aa64c");
    grass.flat(ext.x0, ext.x1, zB + 3, zt, 0.01, "#7aa64c");
    mark.flat(-100, 100, pz1, zt, 0.03, "#d6cfc0"); // 站前广场铺地
    for (let x = -96; x < 96; x += 8) mark.flat(x, x + 0.12, pz1, zt, 0.04, "#c4bba9");
    const xsA = [ext.x0, ...AV.flatMap((X) => [X - avW(X) / 2, X + avW(X) / 2]), ext.x1];
    for (let i = 0; i < xsA.length; i += 2) grass.flat(xsA[i], xsA[i + 1], zt, rowEnd, 0.01, "#7aa64c");
    for (const zz of [zA, zB]) {
      for (let x = ext.x0 - 400; x < ext.x1 + 400; x += 1.2) mark.flat(x, x + 0.5, zz - 1.3, zz + 1.3, 0.06, "#5a4a3e");
      for (const s of [-0.72, 0.72]) plain.box(ext.x0 - 400, ext.x1 + 400, 0.06, 0.22, zz + s - 0.05, zz + s + 0.05, "#9aa0a6");
    }
    plain.box(rail.px0, rail.px1, 0, 1.1, pz0, pz1, "#c9c5bc", "#d4d0c6");
    mark.flat(rail.px0, rail.px1, pz0 + 0.2, pz0 + 0.5, 1.12, "#e8c24a");
    for (let x = rail.px0 + 6; x < rail.px1 - 4; x += 14) { plain.box(x - 0.1, x + 0.1, 1.1, 4.4, pz1 - 1, pz1 - 0.8, "#6a6e72"); }
    for (const cx of [-40, 30]) { // 蓝顶小候车亭 + 长椅
      plain.box(cx - 3, cx + 3, 1.1, 3.4, pz1 - 1.6, pz1 - 1.4, "#cfd6dc");
      plain.box(cx - 3.3, cx + 3.3, 3.4, 3.6, pz1 - 2.4, pz1 - 0.4, "#2f6fb8", "#2f6fb8");
    }
    for (let x = rail.px0 + 12; x < rail.px1 - 8; x += 22) plain.box(x, x + 2.2, 1.1, 1.55, pz1 - 1.2, pz1 - 0.7, "#7a5a40");
    // 铁路北侧：一排人字顶小房子和树（从站台看过去的背景）
    for (let x = ext.x0 + 4; x < ext.x1 - 14; x += 13 + R() * 4) {
      if (R() < 0.75) house(x, x + 8 + R() * 3, zA - 16 - R() * 3, zA - 7);
      else trees.push([x + 4, 0, zA - 11, 4 + R() * 2]);
      if (R() < 0.6) trees.push([x + 11, 0, zA - 6 + R(), 3.5 + R() * 2]);
    }
    for (let x = ext.x0; x < ext.x1; x += 26) trees.push([x + R() * 10, 0, z0 + 4 + R() * 6, 4 + R() * 2]);
    for (let x = ext.x0; x < ext.x1; x += 30) { const w = 10 + R() * 6; if (Math.abs(x) > 90 && !AV.some((X) => x < X + avW(X) / 2 + 2 && x + w > X - avW(X) / 2 - 2)) house(x, x + w, pz1 + 3, pz1 + 12); }
  }

  // —— 道路标线 ——
  const MY = 0.012, WHITE = TS.marking, YEL = TS.yellowLine;
  const dash = (ax: "x" | "z", a0: number, a1: number, c: number, w: number, col: string, L = 3, G = 4) => {
    for (let a = a0; a < a1; a += L + G) { const e = Math.min(a + L, a1); if (ax === "z") mark.flat(c - w / 2, c + w / 2, a, e, MY, col); else mark.flat(a, e, c - w / 2, c + w / 2, MY, col); }
  };
  const spans = (cs: number[], wf: (c: number) => number, lo: number, hi: number) => {
    const out: [number, number][] = []; let a = lo;
    for (const c of cs) { out.push([a, c - wf(c) / 2 - 6]); a = c + wf(c) / 2 + 6; }
    out.push([a, hi]); return out;
  };
  const zTop = rail ? rail.pz1 + 14 : ext.z0;
  for (const X of AV) for (const [a, b] of spans(ST, stW, zTop, ext.z1)) {
    if (X === opts.mainAv) { mark.flat(X - 0.35, X - 0.2, a, b, MY, YEL); mark.flat(X + 0.2, X + 0.35, a, b, MY, YEL); dash("z", a, b, X - 4.25, 0.15, WHITE); dash("z", a, b, X + 4.25, 0.15, WHITE); }
    else dash("z", a, b, X, 0.15, WHITE);
  }
  for (const Z of ST) for (const [a, b] of spans(AV, avW, ext.x0, ext.x1)) {
    if (Z === opts.mainSt) { mark.flat(a, b, Z - 0.35, Z - 0.2, MY, YEL); mark.flat(a, b, Z + 0.2, Z + 0.35, MY, YEL); dash("x", a, b, Z - 3.75, 0.15, WHITE); dash("x", a, b, Z + 3.75, 0.15, WHITE); }
    else dash("x", a, b, Z, 0.15, WHITE);
  }
  const crossings: { X: number; Z: number }[] = [];
  for (const X of AV) for (const Z of ST) {
    crossings.push({ X, Z });
    const hx = avW(X) / 2, hz = stW(Z) / 2;
    for (let s = X - hx + 0.4; s < X + hx - 0.4; s += 1.2) { mark.flat(s, s + 0.6, Z - hz - 4, Z - hz - 0.8, MY, WHITE); mark.flat(s, s + 0.6, Z + hz + 0.8, Z + hz + 4, MY, WHITE); }
    for (let s = Z - hz + 0.4; s < Z + hz - 0.4; s += 1.2) { mark.flat(X - hx - 4, X - hx - 0.8, s, s + 0.6, MY, WHITE); mark.flat(X + hx + 0.8, X + hx + 4, s, s + 0.6, MY, WHITE); }
    mark.flat(X - hx, X, Z - hz - 4.6, Z - hz - 4.2, MY, WHITE); mark.flat(X, X + hx, Z + hz + 4.2, Z + hz + 4.6, MY, WHITE);
    mark.flat(X - hx - 4.6, X - hx - 4.2, Z, Z + hz, MY, WHITE); mark.flat(X + hx + 4.2, X + hx + 4.6, Z - hz, Z, MY, WHITE);
  }
  // 沥青补丁、井盖、油渍（模型感的旧化）
  for (let k = 0; k < 500; k++) {
    const onAv = R() < 0.5, c = onAv ? AV[Math.floor(R() * AV.length)] : ST[Math.floor(R() * ST.length)];
    const a = (onAv ? ext.z0 : ext.x0) + R() * (onAv ? ext.z1 - ext.z0 : ext.x1 - ext.x0), off = (R() - 0.5) * 8;
    const [x, z] = onAv ? [c + off, a] : [a, c + off];
    if (R() < 0.4) mark.disc(x, z, 0.4, 0.4, 0.008, "#2b2d30", 10);
    else if (R() < 0.5) mark.flat(x - 1, x + 1 + R() * 2, z - 1, z + 1 + R() * 3, 0.006, ["#44474c", "#53565a", "#3e4146"][Math.floor(R() * 3)]);
    else mark.disc(x, z, 0.5 + R() * 0.9, 0.4 + R() * 0.6, 0.007, "#383b3f", 10);
  }
  // 行道树、路灯
  for (const [a, b] of spans(ST, stW, zTop + 8, ext.z1 - 8)) for (let z = a + 8; z < b - 6; z += 9) { const h = avW(opts.mainAv) / 2 + 1.6; trees.push([opts.mainAv - h, CURB, z, 3.2 + R()]); trees.push([opts.mainAv + h, CURB, z, 3.2 + R()]); }
  for (const X of AV) for (const [a, b] of spans(ST, stW, zTop + 8, ext.z1 - 8)) for (let z = a + 8; z < b - 5; z += 16) { lamps.push([X - avW(X) / 2 - 0.8, z]); lamps.push([X + avW(X) / 2 + 0.8, z + 8]); }
  for (const Z of ST) for (const [a, b] of spans(AV, avW, ext.x0 + 8, ext.x1 - 8)) for (let x = a + 8; x < b - 5; x += 16) { lamps.push([x, Z - stW(Z) / 2 - 0.8]); lamps.push([x + 8, Z + stW(Z) / 2 + 0.8]); }

  // —— 城外：农田和零星房子 ——
  const FIELD = ["#7fae4e", "#9ab955", "#c9b56a", "#6f9a44", "#a8c060", "#8a7a52"];
  for (let gx = ext.x0 - 600; gx < ext.x1 + 600; gx += 64)
    for (let gz = ext.z0 - 600; gz < ext.z1 + 600; gz += 50) {
      if (gx > ext.x0 - 64 && gx < ext.x1 && gz > ext.z0 - 50 && gz < ext.z1) continue;
      grass.flat(gx + 2, gx + 62, gz + 2, gz + 48, 0.015, FIELD[Math.floor(R() * FIELD.length)]);
      if (R() < 0.25) for (let k = 0; k < 5; k++) trees.push([gx + R() * 60, 0, gz + (R() < 0.5 ? 1 : 49), 5 + R() * 3]);
    }

  // 树不能长在楼里
  const freeTrees = trees.filter(([x, , z]) => !lots.some((l) => x > l.x0 - 0.8 && x < l.x1 + 0.8 && z > l.z0 - 0.8 && z < l.z1 + 0.8));
  return {
    opts, avW, stW, ext, rail, trees: freeTrees, zTop, blocks, lots, lamps, parked, crossings,
    geo: { bld: bld.build(), plain: plain.build(), mark: mark.build(), grass: grass.build() },
  };
}
