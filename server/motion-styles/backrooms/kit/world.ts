// 把布局建成一个 three.js 场景：墙（合并成一个网格）、地面、吊顶、灯板、告示、信号灯牌和门、插座、摄像者的鞋、远处的剪影。
// 每帧用 world.update(state) 写灯阵、门、剪影；场景不进 R3F 的场景树，由 TapeCanvas 先渲到低分辨率的"磁带"上。
import * as THREE from "three";
import { BR, SIGNALS, Venue } from "./theme";
import { Layout, LN, LOFF, Light } from "./layout";
import * as TX from "./textures";
import { AO_AREA, ceilMat, floorMat, paintMat, silMat, trofMat, wallMat, WorldUniforms } from "./shaders";
import { drawThing } from "./thing2d";
import { hash } from "./util";

export type FigureState = { x: number; z: number; visible: boolean; wave: number; ph: number; tilt?: number };
export type ShoeState = { x: number; z: number; yaw: number; phase: number; amp: number };

/** 每帧写入的世界状态 */
export type WorldState = {
  t: number;
  /** 全局灯光亮度倍数（灯闪 = 短暂降到 0.025） */
  g: number;
  /** 每盏灯的额外倍数（灭某一盏、头顶有东西经过一盏盏挡住…），返回 1 = 不变 */
  lightK?: (L: Light, t: number) => number;
  /** 门打开程度 0～1 */
  door: number;
  /** 信号灯牌亮度 0～1 */
  signal: number;
  figure?: FigureState | null;
  shoes?: ShoeState | null;
  camPos: THREE.Vector3;
};

export type World = {
  scene: THREE.Scene;
  U: WorldUniforms;
  update: (s: WorldState) => void;
  dispose: () => void;
};

/** 墙体占用图（俯视，0.1 m 一格）模糊后当作地面/吊顶的接缝 AO */
function aoTexture(lay: Layout) {
  const W = Math.round(AO_AREA.w / AO_AREA.res);
  const H = Math.round(AO_AREA.h / AO_AREA.res);
  let a = new Float32Array(W * H);
  const mark = (x0: number, z0: number, x1: number, z1: number) => {
    const i0 = Math.max(0, Math.floor((x0 - AO_AREA.x0) / AO_AREA.res));
    const i1 = Math.min(W - 1, Math.ceil((x1 - AO_AREA.x0) / AO_AREA.res));
    const j0 = Math.max(0, Math.floor((z0 - AO_AREA.z0) / AO_AREA.res));
    const j1 = Math.min(H - 1, Math.ceil((z1 - AO_AREA.z0) / AO_AREA.res));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) a[j * W + i] = 1;
  };
  const t = BR.wallT / 2;
  for (const w of lay.walls) {
    if (w.a === "x") mark(w.s0, w.c - t, w.s1, w.c + t);
    else mark(w.c - t, w.s0, w.c + t, w.s1);
  }
  for (const [x, z] of lay.pillars) mark(x - 0.24, z - 0.24, x + 0.24, z + 0.24);
  // 三次盒式模糊 ≈ 高斯，半径 3 格（0.3 m）
  const b = new Float32Array(W * H);
  const r = 3;
  for (let k = 0; k < 3; k++) {
    for (let j = 0; j < H; j++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += a[j * W + Math.min(W - 1, Math.max(0, i))];
      for (let i = 0; i < W; i++) {
        b[j * W + i] = s / (2 * r + 1);
        s += a[j * W + Math.min(W - 1, i + r + 1)] - a[j * W + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < W; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += b[Math.min(H - 1, Math.max(0, j)) * W + i];
      for (let j = 0; j < H; j++) {
        a[j * W + i] = s / (2 * r + 1);
        s += b[Math.min(H - 1, j + r + 1) * W + i] - b[Math.max(0, j - r) * W + i];
      }
    }
  }
  const u8 = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) u8[k] = Math.round(Math.min(1, a[k] * 1.6) * 255);
  const tx = new THREE.DataTexture(u8, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  tx.magFilter = tx.minFilter = THREE.LinearFilter;
  tx.needsUpdate = true;
  a = new Float32Array(0);
  return tx;
}

function boxInto(pos: number[], nor: number[], uv: number[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const ni = g.toNonIndexed();
  pos.push(...(ni.attributes.position.array as Float32Array));
  nor.push(...(ni.attributes.normal.array as Float32Array));
  uv.push(...(ni.attributes.uv.array as Float32Array));
  g.dispose();
  ni.dispose();
}
function merged(pos: number[], nor: number[], uv: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** 摄像者的鞋（低头时入画，只露鞋尖和一截地面，从不露裤腿） */
function shoeGeo(w: number, L: number, h: number, bevel: number) {
  const sh = new THREE.Shape();
  const n = 40;
  for (let k = 0; k <= n; k++) {
    const a = (k / n) * Math.PI * 2;
    const c = Math.cos(a);
    const zf = Math.sin(a);
    const wid =
      (w / 2) *
      (0.78 + 0.22 * Math.sin(((zf + 1) / 2) * Math.PI * 1.1)) *
      (zf > 0.55 ? Math.sqrt(Math.max(0, 1 - ((zf - 0.55) / 0.5) ** 2)) * 0.35 + 0.65 : 1);
    const x = c * wid - (zf > 0 ? 0.006 * zf : 0);
    const z = (zf * L) / 2;
    if (k) sh.lineTo(x, z);
    else sh.moveTo(x, z);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 4, curveSegments: 24 });
  g.rotateX(-Math.PI / 2);
  g.scale(1, 1, -1);
  return g;
}

export function buildWorld(lay: Layout, venue: Venue): World {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0, 0, 0);
  const H = BR.ceilH;
  const WT = BR.wallT;
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => {
    disposables.push(x);
    return x;
  };

  const lightData = new Float32Array(LN * LN * 4);
  const lightTex = keep(new THREE.DataTexture(lightData, LN, LN, THREE.RGBAFormat, THREE.FloatType));
  lightTex.magFilter = lightTex.minFilter = THREE.NearestFilter;
  lightTex.needsUpdate = true;
  const sig = lay.door ? SIGNALS[lay.door.signal] : SIGNALS.red;
  const U: WorldUniforms = {
    uLights: { value: lightTex },
    uAO: { value: keep(aoTexture(lay)) },
    uAmb: { value: 0.16 },
    uI: { value: 2.2 },
    uSigPos: { value: new THREE.Vector3(0, -100, 0) },
    uSigCol: { value: new THREE.Vector3(...sig.light) },
    uSigI: { value: 0 },
    uFogCol: { value: new THREE.Color(...venue.fog) },
    uFogD: { value: 0.032 },
    uFogG: { value: 1 },
    uDecay: { value: 1 },
  };
  const P = (o: Parameters<typeof paintMat>[1]) => keep(paintMat(U, o));

  // 墙 + 柱 + 门楣
  const T = { wall: keep(TX.wallpaper(venue)), floor: keep(TX.floorTex(venue)), ceil: keep(TX.ceilingTex(venue)), trof: keep(TX.trofferTex()) };
  {
    const p: number[] = [];
    const n: number[] = [];
    const u: number[] = [];
    for (const w of lay.walls) {
      if (w.a === "x") boxInto(p, n, u, w.s0, 0, w.c - WT / 2, w.s1, H, w.c + WT / 2);
      else boxInto(p, n, u, w.c - WT / 2, 0, w.s0, w.c + WT / 2, H, w.s1);
    }
    for (const [x, z] of lay.pillars) boxInto(p, n, u, x - 0.24, 0, z - 0.24, x + 0.24, H, z + 0.24);
    if (lay.lintel) boxInto(p, n, u, lay.lintel.x - WT / 2, lay.lintel.y0, lay.lintel.z0, lay.lintel.x + WT / 2, H, lay.lintel.z1);
    const g = keep(merged(p, n, u));
    scene.add(new THREE.Mesh(g, keep(wallMat(U, T.wall, venue.trim))));
  }
  {
    const g = keep(new THREE.PlaneGeometry(260, 260));
    const floor = new THREE.Mesh(g, keep(floorMat(U, T.floor, venue.floorKind === "carpet")));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -60);
    scene.add(floor);
    const ceil = new THREE.Mesh(g, keep(ceilMat(U, T.ceil)));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, H, -60);
    scene.add(ceil);
  }
  {
    const tp: number[] = [];
    const tn: number[] = [];
    const tu: number[] = [];
    for (const L of lay.lights) {
      const x0 = L.x - 0.3;
      const x1 = L.x + 0.3;
      const z0 = L.z - 0.6;
      const z1 = L.z + 0.6;
      const y = H - 0.004;
      tp.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1);
      for (let k = 0; k < 6; k++) tn.push(0, -1, 0);
      tu.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
    scene.add(new THREE.Mesh(keep(merged(tp, tn, tu)), keep(trofMat(U, T.trof))));
  }

  // 告示
  const corkT = keep(TX.corkTex());
  const NW = 0.34;
  const NH = 0.46;
  lay.notices.forEach((n, k) => {
    const g = new THREE.Group();
    g.position.set(n.x, 0, n.z);
    g.rotation.y = n.ry;
    const y = n.y ?? 1.42;
    const tx = keep(TX.noticeTex(n.text, { age: n.age ?? 0.7, seed: 5 + k }));
    const tilt = n.tilt ?? (hash(k * 3.1) - 0.5) * 0.04;
    if (n.board) {
      const frame = new THREE.Mesh(keep(new THREE.BoxGeometry(0.86, 0.66, 0.03)), P({ color: "#5a4630" }));
      frame.position.set(0, y + 0.01, 0.015);
      const board = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.8, 0.6)), P({ map: corkT }));
      board.position.set(0, y + 0.01, 0.031);
      const sheet = new THREE.Mesh(keep(new THREE.PlaneGeometry(NW * 0.95, NH * 0.95)), P({ map: tx }));
      sheet.position.set(0.08, y, 0.034);
      sheet.rotation.z = tilt;
      const memo = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.12, 0.1)), P({ color: "#e9df9a" }));
      memo.position.set(-0.26, y + 0.14, 0.033);
      memo.rotation.z = 0.08;
      g.add(frame, board, sheet, memo);
      for (const [px, py] of [[-0.07, y + 0.2], [0.23, y + 0.2], [-0.26, y + 0.185]]) {
        const pin = new THREE.Mesh(keep(new THREE.SphereGeometry(0.009, 8, 6)), P({ color: "#b3261e", shin: 40, spec: 0.3 }));
        pin.position.set(px, py, 0.04);
        g.add(pin);
      }
    } else {
      const sheet = new THREE.Mesh(keep(new THREE.PlaneGeometry(NW, NH)), P({ map: tx }));
      sheet.position.set(0, y, 0.002);
      sheet.rotation.z = tilt;
      g.add(sheet);
      for (const [px, py, r] of [[-0.15, y + 0.22, 0.5], [0.15, y + 0.225, -0.4], [-0.155, y - 0.22, -0.5], [0.16, y - 0.225, 0.6]]) {
        const tape = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.06, 0.02)), P({ color: "#d8c98a", spec: 0.02 }));
        tape.position.set(px, py, 0.004);
        tape.rotation.z = r;
        g.add(tape);
      }
    }
    scene.add(g);
  });

  // 信号灯牌 + 门 + 门框
  let doorPivot: THREE.Group | null = null;
  if (lay.door) {
    const d = lay.door;
    const s = d.s;
    const signal = SIGNALS[d.signal];
    const sg = new THREE.Group();
    sg.position.set(d.x - (s * WT) / 2, 2.34, d.z);
    sg.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    const box = new THREE.Mesh(keep(new THREE.BoxGeometry(0.38, 0.2, 0.07)), P({ color: "#d9d4c4" }));
    box.position.z = 0.035;
    const face = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.34, 0.17)), P({ map: keep(TX.signTex(d.sign, signal.color)), color: "#ffffff", emit: signal.emit }));
    face.position.z = 0.0705;
    sg.add(box, face);
    scene.add(sg);
    U.uSigPos.value.set(d.x - s * 0.12, 2.32, d.z);

    doorPivot = new THREE.Group();
    doorPivot.position.set(d.x + (s * WT) / 2, 0, d.z + d.w / 2);
    const dm = new THREE.Mesh(keep(new THREE.BoxGeometry(0.045, d.h - 0.01, d.w - 0.02)), P({ color: "#a39a86", shin: 30, spec: 0.05 }));
    dm.position.set(-s * 0.03, d.h / 2, -(d.w - 0.02) / 2);
    const bar = new THREE.Mesh(keep(new THREE.BoxGeometry(0.05, 0.04, 0.6)), P({ color: "#6f6a5e", shin: 60, spec: 0.4 }));
    bar.position.set(-s * 0.075, 1.0, -0.46);
    const kick = new THREE.Mesh(keep(new THREE.BoxGeometry(0.047, 0.25, d.w - 0.03)), P({ color: "#6c6556", shin: 20, spec: 0.1 }));
    kick.position.set(-s * 0.03, 0.14, -(d.w - 0.02) / 2);
    doorPivot.add(dm, bar, kick);
    scene.add(doorPivot);
    const fm = P({ color: "#7d7462", shin: 20, spec: 0.05 });
    for (const dz of [-d.w / 2 - 0.03, d.w / 2 + 0.03]) {
      const j = new THREE.Mesh(keep(new THREE.BoxGeometry(0.2, d.h + 0.05, 0.06)), fm);
      j.position.set(d.x, (d.h + 0.05) / 2, d.z + dz);
      scene.add(j);
    }
    const hd = new THREE.Mesh(keep(new THREE.BoxGeometry(0.2, 0.06, d.w + 0.12)), fm);
    hd.position.set(d.x, d.h + 0.03, d.z);
    scene.add(hd);
  }

  // 插座：主走廊墙上离地 0.32 m
  {
    const m = P({ map: keep(TX.outletTex()) });
    const pg = keep(new THREE.PlaneGeometry(0.07, 0.12));
    for (const w of lay.walls) {
      if (w.a !== "z" || (Math.abs(w.c - (-1.6)) > 0.01 && Math.abs(w.c - 1.8) > 0.01) || w.s1 - w.s0 < 3) continue;
      const sd = w.c < 0 ? 1 : -1;
      const o = new THREE.Mesh(pg, m);
      o.position.set(w.c + sd * (WT / 2 + 0.003), 0.32, (w.s0 + w.s1) / 2 + 0.7);
      o.rotation.y = (sd * Math.PI) / 2;
      scene.add(o);
    }
  }

  // 摄像者的鞋
  const shoes = new THREE.Group();
  {
    const leather = P({ color: "#2a2521", shin: 60, spec: 0.14 });
    const sole = P({ color: "#6b6457" });
    const lace = P({ color: "#3a342e" });
    const upperG = keep(shoeGeo(0.1, 0.28, 0.045, 0.025));
    const soleG = keep(shoeGeo(0.112, 0.295, 0.012, 0.004));
    for (let i = 0; i < 2; i++) {
      const sgp = new THREE.Group();
      const so = new THREE.Mesh(soleG, sole);
      so.position.y = 0.004;
      const up = new THREE.Mesh(upperG, leather);
      up.position.y = 0.02;
      const tongue = new THREE.Mesh(keep(new THREE.CapsuleGeometry(0.03, 0.08, 4, 10)), leather);
      tongue.rotation.x = Math.PI / 2 - 0.25;
      tongue.scale.set(1.2, 1, 0.7);
      tongue.position.set(0, 0.085, -0.02);
      sgp.add(so, up, tongue);
      for (let k = 0; k < 4; k++) {
        const l = new THREE.Mesh(keep(new THREE.BoxGeometry(0.05, 0.006, 0.007)), lace);
        l.position.set(0, 0.1 - k * 0.006, -0.05 + k * 0.022);
        l.rotation.x = -0.25;
        sgp.add(l);
      }
      shoes.add(sgp);
    }
    shoes.visible = false;
    scene.add(shoes);
  }

  // 剪影：面片 + 每帧重画的有机轮廓
  const PX = 300;
  const FW = 1.6;
  const FH = 2.8;
  const fcv = document.createElement("canvas");
  fcv.width = FW * PX;
  fcv.height = FH * PX;
  const fctx = fcv.getContext("2d")!;
  const ftex = keep(new THREE.CanvasTexture(fcv));
  const fgeo = keep(new THREE.PlaneGeometry(FW, FH));
  fgeo.translate(0, FH / 2, 0);
  const figure = new THREE.Mesh(fgeo, keep(silMat(U, ftex)));
  figure.visible = false;
  scene.add(figure);
  let lastPose = "";

  const update = (s: WorldState) => {
    lightData.fill(0);
    for (const L of lay.lights) {
      let k = L.base;
      if (L.kind === "flicker") {
        const st = Math.floor(s.t * 24 + L.ph);
        const h1 = hash(st * 1.7 + L.ph);
        const h2 = hash(Math.floor(s.t * 1.3 + L.ph));
        k *= h2 < 0.35 ? (h1 < 0.5 ? 0.15 : 0.9) : 1.0;
      }
      if (s.lightK) k *= s.lightK(L, s.t);
      const o = ((L.j + LOFF) * LN + (L.i + LOFF)) * 4;
      lightData[o] = L.col[0] * k * s.g;
      lightData[o + 1] = L.col[1] * k * s.g;
      lightData[o + 2] = L.col[2] * k * s.g;
      lightData[o + 3] = 1;
    }
    lightTex.needsUpdate = true;
    U.uSigI.value = lay.door ? 0.42 * (0.96 + 0.04 * Math.sin(s.t * 90)) * (s.g > 0.5 ? 1 : 0.6) * s.signal : 0;
    U.uFogG.value = 0.35 + 0.65 * s.g;
    (scene.background as THREE.Color).copy(U.uFogCol.value).multiplyScalar(U.uFogG.value * 0.15);
    if (doorPivot && lay.door) doorPivot.rotation.y = -lay.door.s * 1.25 * s.door;
    // 鞋
    if (s.shoes) {
      const b = s.shoes;
      shoes.visible = true;
      const fw = new THREE.Vector3(-Math.sin(b.yaw), 0, -Math.cos(b.yaw));
      const rt = new THREE.Vector3(Math.cos(b.yaw), 0, -Math.sin(b.yaw));
      shoes.children.forEach((p, i) => {
        const sd = i ? 1 : -1;
        const ph = b.phase + i * Math.PI;
        const fwd = Math.sin(ph) * 0.26 * b.amp + 0.15;
        const lift = Math.max(0, Math.cos(ph)) * 0.06 * b.amp;
        const ank = new THREE.Vector3(b.x, 0, b.z).addScaledVector(fw, fwd).addScaledVector(rt, sd * 0.13);
        p.position.copy(ank).setY(lift);
        p.rotation.set(0, b.yaw + Math.PI - sd * 0.1, 0);
        p.rotateX(Math.max(0, Math.cos(ph)) * 0.2 * b.amp);
      });
    } else shoes.visible = false;
    // 剪影
    const f = s.figure;
    figure.visible = !!f?.visible;
    if (f && f.visible) {
      figure.position.set(f.x, 0, f.z);
      figure.rotation.y = Math.atan2(s.camPos.x - f.x, s.camPos.z - f.z);
      const key = `${f.wave.toFixed(3)}|${f.ph.toFixed(3)}|${f.tilt ?? 0.28}`;
      if (key !== lastPose) {
        lastPose = key;
        fctx.clearRect(0, 0, fcv.width, fcv.height);
        fctx.save();
        fctx.translate(fcv.width / 2, fcv.height - 4);
        drawThing(fctx, PX, { wave: f.wave, ph: f.ph, tilt: f.tilt ?? 0.28, color: "#000" });
        fctx.restore();
        ftex.needsUpdate = true;
      }
    }
  };

  return {
    scene,
    U,
    update,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
