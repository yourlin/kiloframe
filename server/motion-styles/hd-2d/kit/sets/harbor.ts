// 示范布景「夜港」：石砌码头 + 木筋房 + 栈桥 + 火盆 + 街灯 + 帆船 + 像素海 + 远处岬角灯塔 + 远山远船 + 两个像素人物。
// 给做片当起点：拿去改房子、灯和人物的摆放，别原样照搬。harborSet() 搭好全部东西；ambient(t, cam) 每帧更新火、灯、海、粒子；
// 相机、灯塔亮度、人物调度留给镜头自己写。
import * as THREE from "three";
import { mulberry, flick, seg, ss } from "../math";
import { cobbles, rock, woodPlanks } from "../pixel";
import { mats, mat, mesh, box, house, crate, barrel, ridge, lampPost, brazier, glow } from "../build";
import { sea } from "../fx";
import { KEYS, lightRig, carriedLight, dust, embers, sailboat, lighthouse, farShips, foamStrip } from "../rigs";
import { makeChar } from "../chars";

export function harborSet(o: { chars?: boolean } = {}) {
  const scene = new THREE.Scene();
  const MM = mats();
  const SEA_Y = -1.3;
  const rig = lightRig(scene, KEYS.nightHarbor, { moonDir: new THREE.Vector3(-0.55, 0.3, -1) });
  // 码头
  const cob = mat(cobbles(96, 96, { seed: 4 }));
  const stone = mat(rock(96, 96, { seed: 2, cols: ["#15141a", "#26252c", "#383640", "#4b4852", "#615d66"] }));
  scene.add(mesh(new THREE.BoxGeometry(46, 0.4, 50).translate(-17, -0.2, -19), cob));
  scene.add(mesh(new THREE.BoxGeometry(46, 3.2, 0.6).translate(-17, -1.8, 5.7), stone));
  scene.add(mesh(new THREE.BoxGeometry(0.6, 3.2, 50).translate(5.7, -1.8, -19), stone));
  scene.add(mesh(new THREE.BoxGeometry(46.4, 0.22, 0.7).translate(-17, 0.02, 5.7), stone));
  scene.add(mesh(new THREE.BoxGeometry(0.7, 0.22, 50).translate(5.7, 0.02, -19), stone));
  // 栈桥
  const deckM = mat(woodPlanks(96, 96, { pw: 5, len: 96, seed: 8 }));
  scene.add(mesh(new THREE.BoxGeometry(14, 0.22, 3).translate(12.5, -0.11, 0.5), deckM, { swap: true }));
  for (let x = 6; x <= 19; x += 2.1) for (const z of [-0.95, 1.95]) scene.add(mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.4, 8).translate(x, -1.8, z), MM.beam));
  for (let x = 12.7; x <= 19; x += 3.1) {
    const b = box(0.16, 0.7, 0.16, MM.beam);
    b.position.set(x, 0, -0.95);
    scene.add(b);
  }
  const rail = box(6.4, 0.1, 0.12, MM.beam);
  rail.position.set(15.8, 0.66, -0.95);
  scene.add(rail);
  // 房屋
  [
    house({ x: -12, z: -6, w: 6, d: 5, h: 4.2, wall: "wall", roof: "roof", door: 1.4, windows: [[-1.6, 2.1]], upper: [[-1.3, 3.5], [1.4, 3.5]], side: [[0, 2.3, 1]] }),
    house({ x: -4.6, z: -5.5, w: 5.4, d: 4.6, h: 4.9, wall: "wall3", roof: "roof3", door: -1.3, windows: [[1.1, 2.1]], upper: [[-1.1, 3.9], [1.2, 3.9]], side: [[-0.5, 2.4, 1], [-0.5, 4, 1]] }),
    house({ x: -18.5, z: -6.3, w: 5.2, d: 5, h: 3.8, wall: "wall2", roof: "roof2", door: 0.8, windows: [[-1.2, 2]], upper: [[0.9, 3.2]] }),
    house({ x: 1.6, z: -8.5, w: 4.2, d: 4.2, h: 3.6, wall: "wall2", roof: "roof", chimney: false, windows: [[-0.8, 2]], side: [[0.3, 2.2, 1]] }),
    house({ x: -9, z: -15.5, w: 6, d: 5, h: 6.4, wall: "wall3", roof: "roof2", windows: [[-1.5, 3.2], [1.5, 3.2]], upper: [[0, 5.1]] }),
    house({ x: -17, z: -16, w: 5, d: 5, h: 5.2, wall: "wall", roof: "roof3", windows: [[0, 2.6]], upper: [[0, 4.1]] }),
    house({ x: -1.5, z: -17, w: 5, d: 5, h: 5.8, wall: "wall", roof: "roof", windows: [[-1, 3]], upper: [[1.2, 4.6]] }),
    house({ x: -25, z: -7, w: 5, d: 5, h: 4.5, wall: "wall3", roof: "roof", windows: [[0, 2.2]] }),
  ].forEach((hh) => scene.add(hh));
  const winLights = ([[-13, 2.4, -3], [-4.2, 2.8, -2.8], [-18.5, 2.2, -3.4], [1, 2.2, -6]] as [number, number, number][]).map(([x, y, z]) => {
    const L = new THREE.PointLight("#ff9d4a", 9, 9, 2);
    L.position.set(x, y, z);
    scene.add(L);
    return L;
  });
  // 道具
  const R = mulberry(12);
  ([[3.2, -1.8], [3.9, -1.2], [-7.4, -1.8], [-15.2, -2.3]] as [number, number][]).forEach(([x, z], i) => {
    const c = crate(0.75 + R() * 0.2);
    c.position.set(x, 0, z);
    c.rotation.y = R() * 0.6;
    scene.add(c);
    if (i === 0) {
      const c2 = crate(0.6);
      c2.position.set(x + 0.1, 0.8, z + 0.05);
      c2.rotation.y = 0.4;
      scene.add(c2);
    }
  });
  ([[4.3, 2.8], [4.9, 3.4], [-9.4, -2.6], [-1.6, -2.4], [-2.3, -2.1]] as [number, number][]).forEach(([x, z]) => {
    const b = barrel();
    b.position.set(x, 0, z);
    scene.add(b);
  });
  ([[13, 1.9], [17, 1.9], [8, -0.9], [14.5, -0.9]] as [number, number][]).forEach(([x, z]) => scene.add(mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.4, 8).translate(x, 0.2, z), MM.plankDark)));
  const lamps = [lampPost(-1.2, 3.6, { seed: 5 }), lampPost(18.2, 1.8, { h: 2.6, seed: 8 })];
  lamps.forEach((l) => scene.add(l.g));
  const fireBowl = brazier(9.7, -0.55);
  scene.add(fireBowl.g);
  const boat = sailboat();
  boat.g.position.set(12, SEA_Y + 0.15, -3.3);
  scene.add(boat.g);
  const foams = [foamStrip(-40, 6.25, 6.25, 6.25, SEA_Y + 0.03), foamStrip(6.25, 6.25, 6.25, -44, SEA_Y + 0.03)];
  foams.forEach((f) => scene.add(f));
  const SEA = sea(1400, { ppm: 9 });
  SEA.mesh.position.y = SEA_Y;
  scene.add(SEA.mesh);
  const LH = lighthouse(58, SEA_Y + 14.3, -64);
  scene.add(LH.g);
  ([[-420, -520, 520, 70, "#1b2944", 3], [120, -560, 700, 60, "#15213a", 7], [-100, -600, 900, 110, "#121c33", 11]] as [number, number, number, number, string, number][]).forEach(([x, z, w, h, c, s]) => {
    const r = ridge(w, h, c, s, { ppm: 1.4 });
    r.position.set(x, SEA_Y - 2, z);
    scene.add(r);
  });
  const ships = farShips([[-24, -78, 1.7], [12, -104, 1.5], [36, -70, 1.8], [-52, -118, 1.4], [70, -126, 1.5], [26, -150, 1.2]], SEA_Y);
  ships.forEach((s) => scene.add(s.m, s.g));
  const D = dust(160, [-22, 0, -12, 18, 6, 8]);
  scene.add(D);
  const E = embers(40, 9.7, 1.1, -0.55);
  scene.add(E);
  // 人物
  const W0 = new THREE.Vector3(7.6, 0, 0.75);
  const hero = makeChar("hero");
  const elder = makeChar("elder");
  hero.root.visible = elder.root.visible = o.chars ?? true;
  scene.add(hero.root, elder.root);
  const carried = carriedLight(scene, { col: "#ffb050", intensity: 2.6, dist: 10, decay: 2, fillI: 1.8, halo: 1.1, haloA: 0.8, halo2: 0 });
  const tip = glow("#ffc070", 0.5, 1.4);
  tip.material.opacity = 0;
  scene.add(tip);
  const c1 = new THREE.Color("#fff0c8");
  const c2 = new THREE.Color("#ff8c3a");
  const c3 = new THREE.Color("#ffae55");
  const c4 = new THREE.Color("#ffb45a");
  const c5 = new THREE.Color("#ff9d4a");
  const c6 = new THREE.Color("#ffc070");
  /** 每帧：火、窗、街灯、海面、浪沫、浮尘、火星、远船灯（shipsOn = 每艘 0~1）、海面倒影 */
  function ambient(t: number, cam: THREE.Camera, lh: number, shipsOn: number[] = []) {
    rig.update(t);
    SEA.update(t, cam, rig.fog);
    fireBowl.update(t, cam);
    winLights.forEach((L, i) => (L.intensity = 8 * (1 + 0.04 * Math.sin(t * 3 + i))));
    lamps.forEach((l) => l.update(t));
    D.userData.update(t);
    E.userData.update(t);
    foams.forEach((f, i) => f.userData.update(t, i));
    ships.forEach((s, i) => {
      const on = shipsOn[i] ?? 0;
      s.g.material.opacity = on * 1.6;
      s.m.lookAt(cam.position.x, s.m.position.y, cam.position.z);
    });
    const fk = flick(t, 1);
    const lights = [
      { p: LH.top, c: c1, i: lh * 1.2 }, { p: new THREE.Vector3(9.7, 1.2, -0.55), c: c2, i: 0.9 * fk }, { p: new THREE.Vector3(-0.7, 2.6, 3.6), c: c3, i: 0.7 },
      { p: new THREE.Vector3(18.7, 2.2, 1.8), c: c3, i: 0.8 }, { p: new THREE.Vector3(8.1, 0.4, -3.3), c: c4, i: 0.4 }, { p: new THREE.Vector3(-4.2, 2.5, -2.5), c: c5, i: 0.35 },
    ];
    ships.forEach((s) => lights.push({ p: s.g.position, c: c6, i: (s.g.material.opacity as number) * 0.5 }));
    SEA.setLights(lights);
  }
  void seg;
  void ss;
  return { scene, rig, SEA, SEA_Y, LH, ships, lamps, fireBowl, boat, hero, elder, carried, tip, W0, ambient };
}
