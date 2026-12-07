import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// A small toy robot (animation look): rounded body, head on a neck node, two arms on shoulder joints, antenna.
// Actions: idle (breathing loop), wave (one-shot), spin (360° turn of the head, loop).
function toonRamp() {
  const data = new Uint8Array([70, 70, 70, 255, 140, 140, 140, 255, 205, 205, 205, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createRobotModel(options = {}) {
  const ramp = toonRamp();
  const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: ramp });
  const body = toon(0x4f8fd8);
  const trim = toon(0xf2c14e);
  const dark = toon(0x2b3442);
  const glow = new THREE.MeshStandardMaterial({ color: 0x9ff3ff, emissive: 0x4fe0ff, emissiveIntensity: 1.4 });

  const root = new THREE.Group();
  root.name = 'robot';

  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.set(0, 0.55, 0);
  root.add(hips);

  const torso = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.8, 0.6, 6, 0.18), body);
  torso.position.y = 0.4;
  hips.add(torso);
  const belly = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.32, 0.08, 4, 0.05), trim);
  belly.position.set(0, 0.36, 0.31);
  hips.add(belly);

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.32, 6, 16), dark);
    leg.position.set(0.22 * side, -0.25, 0);
    hips.add(leg);
    const foot = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.12, 0.36, 4, 0.05), trim);
    foot.position.set(0.22 * side, -0.5, 0.05);
    hips.add(foot);
  }

  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.set(0, 0.82, 0);
  hips.add(neck);
  const head = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.52, 0.56, 6, 0.16), body);
  head.position.y = 0.3;
  neck.add(head);
  const visor = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.22, 0.06, 4, 0.05), dark);
  visor.position.set(0, 0.32, 0.28);
  neck.add(visor);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), glow);
    eye.position.set(0.13 * side, 0.32, 0.315);
    neck.add(eye);
  }
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8), dark);
  antenna.position.set(0, 0.66, 0);
  neck.add(antenna);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), glow);
  tip.position.set(0, 0.79, 0);
  neck.add(tip);

  for (const [side, name] of [
    [-1, 'shoulderR'],
    [1, 'shoulderL'],
  ]) {
    const shoulder = new THREE.Group();
    shoulder.name = name;
    shoulder.position.set(0.52 * side, 0.65, 0);
    hips.add(shoulder);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.38, 6, 16), dark);
    arm.position.y = -0.26;
    shoulder.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14), trim);
    hand.position.y = -0.52;
    shoulder.add(hand);
  }
  return root;
}

const TAU = Math.PI * 2;
export const actions = {
  idle(root, t) {
    const k = Math.sin((t / 2) * TAU);
    root.getObjectByName('hips').position.y = 0.55 + 0.015 * k;
    root.getObjectByName('neck').rotation.z = 0.04 * k;
  },
  wave(root, t) {
    const u = Math.min(1, t / 1.6);
    const up = Math.sin(u * Math.PI);
    const s = root.getObjectByName('shoulderR');
    s.rotation.z = -2.4 * up;
    s.rotation.x = 0.25 * Math.sin(u * TAU * 3) * up;
  },
  spin(root, t) {
    root.getObjectByName('neck').rotation.y = (t / 2) * TAU;
  },
};

export const info = {
  actions: {
    idle: { loop: true, period: 2, note: 'Breathing: body bobs, head tilts a little' },
    wave: { duration: 1.6, note: 'Raises the right arm and waves three times, then lowers it' },
    spin: { loop: true, period: 2, note: 'The head turns a full circle every 2 s' },
  },
  notes: 'Faces +Z; about 1.9 units tall',
};
