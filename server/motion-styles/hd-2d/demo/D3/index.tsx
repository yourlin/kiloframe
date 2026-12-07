// D3 · 宣传片尾：黄昏的小镇广场，极高俯视慢推 + 移轴（清晰带固定在 42%）；窗一扇接一扇亮起（每 0.3 s 一栋），接金色片名卡。
import React from "react";
import * as THREE from "three";
import {
  HD2DShot, HD2DStage, TitleCard, FadeBlack, World, KEYS, lightRig, house, mats, mesh, windowMat, lampPost, dust, track, stagger, fitFov, MatName,
} from "../../kit/hd-2d";

const ON = 0.6; // 第一扇窗亮起的时刻

const build = (): World => {
  const scene = new THREE.Scene();
  const rig = lightRig(scene, KEYS.dusk, { shadowR: 30 });
  const MM = mats();
  scene.add(mesh(new THREE.BoxGeometry(60, 0.4, 60).translate(0, -0.2, 0), MM.cobble));
  // 广场四周一圈房子，每栋自己的窗材质，好一栋一栋点亮
  const spots: [number, number, number, MatName, MatName][] = [
    [-9, -8, 0, "wall", "roof"], [-2.5, -9, 0, "wall3", "roof2"], [4, -8.5, 0, "wall2", "roof3"], [10.5, -7.5, 0, "wall", "roof2"],
    [-11, 0, Math.PI / 2, "wall3", "roof"], [11.5, 0.5, -Math.PI / 2, "wall2", "roof"], [-8, 8.5, Math.PI, "wall2", "roof3"], [0, 9, Math.PI, "wall", "roof"], [8, 8.5, Math.PI, "wall3", "roof2"],
  ];
  const homes = spots.map(([x, z, ry, wall, roof], i) => {
    const wm = windowMat(0);
    const g = house({ x, z, ry, w: 5 + (i % 3) * 0.6, d: 4.4, h: 3.8 + (i % 2) * 1.2, wall, roof, door: 0.9, windows: [[-1.4, 1.9], [1.4, 1.9]], upper: [[0, 3.3]], winMat: wm });
    scene.add(g);
    const L = new THREE.PointLight("#ff9d4a", 0, 9, 2);
    L.position.copy(new THREE.Vector3(0, 2.2, 3.4).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(new THREE.Vector3(x, 0, z)));
    scene.add(L);
    return { wm, L };
  });
  const lamps = [lampPost(-4, -2.5, { seed: 2 }), lampPost(4.5, 2.5, { seed: 7 }), lampPost(-3, 4, { seed: 4 })];
  lamps.forEach((l) => scene.add(l.g));
  // 广场中央的井台
  const well = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.7, 12), MM.stone);
  well.position.y = 0.35;
  well.castShadow = well.receiveShadow = true;
  scene.add(well);
  const motes = dust(120, [-14, 0, -12, 14, 6, 12], { col: [1, 0.85, 0.7], alpha: 0.2 });
  scene.add(motes);
  const camP = track([[0, [-13, 27, 27]], [6, [-11, 23.5, 23]]]);
  const order = [4, 0, 7, 2, 5, 1, 8, 3, 6];
  return {
    scene,
    update({ t, cam, post, aspect }) {
      cam.position.set(...camP(t));
      cam.fov = fitFov(34, aspect);
      cam.lookAt(0.5, 0.5, -1.5);
      rig.update(t, 1 - 0.25 * stagger(t, 0, 0, 1, 4)); // 天慢慢暗下去
      order.forEach((h, k) => {
        const on = stagger(t, k, ON, 0.3, 0.25);
        homes[h].wm.emissiveIntensity = 2.2 * on;
        homes[h].L.intensity = 8 * on;
      });
      lamps.forEach((l, i) => l.update(t, stagger(t, i, ON + 2.8, 0.3, 0.3)));
      motes.userData.update(t);
      post.focus = cam.position.distanceTo(new THREE.Vector3(0.5, 0.5, -0.5));
      post.aper = 480;
      post.tiltC = 0.42;
    },
  };
};

const D3: React.FC = () => (
  <HD2DShot>
    <HD2DStage build={build} tilt />
    <TitleCard title="万家灯火" tagline="每一扇亮着的窗，都有人在等你。" from={2.3} out={5.1} dim={0.45} />
    <FadeBlack head={0.4} tail={0.6} />
  </HD2DShot>
);
export default D3;
