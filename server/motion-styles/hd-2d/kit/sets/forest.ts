// 示范布景「夜林」：月光极暗、雾重；3D 树干 + 立牌树冠、草丛蕨类实例化散布、发光蘑菇、月光柱和地面光斑、萤火、光柱浮尘；
// 提着灯的主角沿小径走。给做片当起点：换树、换地面颜色、换小径走向。forestSet() 搭好；ambient(t, cam) 每帧更新蘑菇、光柱、粒子。
import * as THREE from "three";
import { glow, mat, mesh, billboard } from "../build";
import { texOf, rock, radialTex } from "../pixel";
import { beamCard, particles } from "../fx";
import { KEYS, lightRig, carriedLight, fireflies } from "../rigs";
import { makeChar } from "../chars";
import { forestKit, pathZ, grassTuft, fern, mushroom, treeline } from "../forest";

export function forestSet() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#132540");
  const rig = lightRig(scene, KEYS.nightForest, { shadowR: 22 });
  scene.remove(rig.sky.mesh);
  const K = forestKit(31);
  const R = K.R;
  scene.add(K.groundPlane(48, 30, -3));
  for (let x = -16; x < 16; x += 2.6 + R() * 1.6) scene.add(K.tree(x + R(), -3.2 - R() * 2.8, 0.38 + R() * 0.3, 12, { b: (x * 7) & 1, cs: 6, ch: 0.6 }));
  for (let x = -18; x < 18; x += 3.4 + R() * 2) scene.add(K.tree(x, -8 - R() * 4, 0.5 + R() * 0.3, 12, { b: 1, cs: 7, ch: 0.45 }));
  ([[-8.6, 3.6, 0.42], [4.75, 3.3, 0.5]] as [number, number, number][]).forEach(([x, z, r], i) => scene.add(K.tree(x, z, r, 13, { b: i & 1, canopy: 0 })));
  ([[-6.8, -1.6], [-0.8, -1.9], [2.6, -1.5], [7.3, -1.8]] as [number, number][]).forEach(([x, z], i) => scene.add(K.tree(x, z, 0.22, 8, { b: i & 1, cs: 3.4, ch: 0.5, canopy: 2 })));
  {
    const lg = new THREE.CylinderGeometry(0.34, 0.42, 5.2, 9);
    lg.rotateZ(Math.PI / 2);
    lg.rotateY(0.18);
    lg.translate(1.2, 0.32, -2.6);
    scene.add(mesh(lg, K.barkM[1]));
  }
  const rockM = mat(rock(64, 64, { seed: 4, cols: ["#0b0c10", "#171820", "#24252e", "#33343e", "#474854"] }));
  ([[-4.4, -1.3, 0.45], [3.6, 1.35, 0.35], [6.2, -1.2, 0.55], [-8.4, 1.4, 0.5], [0.3, 1.5, 0.28]] as [number, number, number][]).forEach(([x, z, s]) => {
    const g = new THREE.DodecahedronGeometry(s, 0);
    g.scale(1.3, 0.75, 1);
    g.translate(x, s * 0.5, z);
    scene.add(mesh(g, rockM));
  });
  const offPath = (minD = 1.1): [number, number] => {
    for (let k = 0; k < 200; k++) {
      const x = -15 + R() * 30;
      const z = -6 + R() * 10;
      if (Math.abs(z - pathZ(x)) > minD) return [x, z];
    }
    return [0, -5];
  };
  [grassTuft(18, 12, 4), grassTuft(20, 14, 9), grassTuft(16, 10, 13)].forEach((c) =>
    scene.add(K.scatter(c, 0.75, 0.5, 70, () => {
      const [x, z] = offPath(0.75 + R() * 0.5);
      return [x, z, 0.8 + R() * 0.7];
    })),
  );
  [fern(44, 26, 2), fern(40, 24, 6)].forEach((c) =>
    scene.add(K.scatter(c, 1.7, 1.0, 26, () => {
      const [x, z] = offPath(1.3);
      return [x, z, 0.8 + R() * 0.6];
    })),
  );
  scene.add(K.scatter(fern(44, 26, 17), 2.6, 1.55, 10, (i) => [-14 + i * 3.1 + R() * 1.5, 4.9 + R() * 1.8, 1 + R() * 0.5]));
  for (let i = 0; i < 26; i++) {
    const [x, z] = offPath(1.6);
    if (z > 0) continue;
    const s = 1.4 + R() * 1.8;
    const b = billboard(K.canopyTex[i % 4], s, s * 0.69, { ay: 0.12 });
    b.position.set(x, 0, z - 0.4);
    scene.add(b);
  }
  const mushGlows: THREE.Sprite[] = [];
  ([[-5.1, -1.9], [-0.6, -2.4], [3.1, -1.9], [6.6, -1.35], [-3.2, 1.25], [8.8, 1.3]] as [number, number][]).forEach(([x, z], i) => {
    const m = mushroom(5 + i);
    const b = billboard(texOf(m.c), 0.5, 0.43, { em: texOf(m.e), emCol: "#9ff6ff", emI: 1.4, shadow: false });
    b.position.set(x, 0, z);
    scene.add(b);
    const g = glow("#6fe8ff", 0.9, 0.5);
    g.position.set(x, 0.2, z + 0.05);
    scene.add(g);
    mushGlows.push(g);
  });
  {
    const tl = new THREE.Mesh(new THREE.PlaneGeometry(70, 12).translate(0, 6, 0), new THREE.MeshBasicMaterial({ map: texOf(treeline(210, 36)), transparent: true, alphaTest: 0.5, fog: true }));
    tl.position.set(0, 0, -16);
    scene.add(tl);
  }
  const moonDir = new THREE.Vector3(0.36, -1, -0.3).normalize();
  const shafts = ([[-2.3, -0.6, 1.1], [4.2, -0.2, 0.8], [-9, -1.5, 0.9]] as [number, number, number][]).map(([x, z, k]) => {
    const top = new THREE.Vector3(x, 0, z).addScaledVector(moonDir, -16);
    const b = beamCard(16.5, 1.3, 2.4, "#a8c2ff", { k: 0.3 * k, fall: 0.35 });
    scene.add(b);
    const sp = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.7),
      new THREE.MeshBasicMaterial({ map: radialTex("spot", [[0, "rgba(255,255,255,.9)"], [0.5, "rgba(255,255,255,.35)"], [1, "rgba(255,255,255,0)"]]), color: new THREE.Color("#7f9ee8").multiplyScalar(0.22 * k), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
    );
    sp.rotation.x = -Math.PI / 2;
    sp.position.set(x, 0.02, z);
    scene.add(sp);
    return { b, top, k };
  });
  const flies = fireflies(70, [-14, 0.3, -5, 14, 2.7, 3]);
  scene.add(flies);
  const DU = [...Array(90)].map((_, i) => {
    const s = shafts[i % 2];
    return [s.top.x + moonDir.x * (6 + R() * 10) + (R() - 0.5) * 1.8, R() * 5, s.top.z + moonDir.z * (6 + R() * 10) + (R() - 0.5) * 1, R() * 10];
  });
  const motes = particles(DU.length, (i, t, o) => {
    const d = DU[i];
    o.x = d[0] + Math.sin(t * 0.2 + d[3]) * 0.3;
    o.y = (d[1] + t * 0.06) % 5;
    o.z = d[2];
    o.a = 0.35 + 0.25 * Math.sin(t * 1.1 + d[3]);
    o.s = 0.03;
    o.r = 0.8;
    o.g = 0.9;
    o.b = 1.2;
  }, { soft: true });
  scene.add(motes);
  const hero = makeChar("hero", { cap: 1.35 });
  scene.add(hero.root);
  const carried = carriedLight(scene, { col: "#ffa648", intensity: 14, dist: 16, fillCol: "#8fa6e0", fillI: 1.2 });
  function ambient(t: number, cam: THREE.Camera) {
    rig.update(t);
    mushGlows.forEach((g, i) => (g.material.opacity = 0.35 + 0.15 * Math.sin(t * 1.3 + i * 2)));
    shafts.forEach((s) => {
      const side = s.b.userData.aim(s.top, moonDir, cam);
      const u = (s.b.material as THREE.ShaderMaterial).uniforms;
      u.k.value = 0.28 * s.k * side;
      u.t.value = t;
    });
    flies.userData.update(t);
    motes.userData.update(t);
  }
  return { scene, rig, hero, carried, ambient, pathZ };
}
