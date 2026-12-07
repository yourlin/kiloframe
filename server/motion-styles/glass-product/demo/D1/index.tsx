// 示范 1（讲解）：微距。透镜舱从托槽上方浮起，镜头贴着玻璃穹顶慢慢推近，对焦从玻璃表面拉到里面的振膜；
// 每拍一道短光扫划过穹顶（色散彩边），第 4 秒起鼓点进来，光纹第一次跟着拍子亮。
import React from "react";
import * as THREE from "three";
import {
  GlassShot, GlassStage, useGlassWorld, makeLensPod, poseAlong, glowAt, setPulses, syncopatedKicks,
  useShotTime, eio, ss, seg, lerp, during, BlackFade,
} from "../../kit/glass-product";

const KICKS = syncopatedKicks(4, 2);

const D1: React.FC = () => {
  const T = useShotTime();
  const t = T.t;
  const w = useGlassWorld((scene) => {
    const pod = makeLensPod(1);
    scene.add(pod.root);
    return { pod };
  });
  const { pod } = w.objs;
  const u = eio(seg(t, 0, T.dur));
  const lift = eio(seg(t, 0, 1.4));
  const p = new THREE.Vector3(0, 6 + 12 * lift, 0);
  poseAlong(pod.root, p, [-0.25 * lift, 1, 0.35 * lift], -0.3 + lift * 0.6 + t * 0.04);
  const g = glowAt(t, t < 4 ? "idle" : "beat", KICKS);
  setPulses(pod.ring, g.ring, g.ringBase);
  setPulses(pod.spiral, g.line, g.lineBase);
  pod.glow.intensity = g.pointLight;
  // 每拍（1 s）一道 0.45 s 的短光扫
  let sweep: { x: number; I: number; tilt: number } | null = null;
  for (const st of [0.5, 1.5, 2.5, 3.5]) {
    const s = during(t, st, st + 0.45);
    if (s != null) sweep = { x: lerp(-1, 1, s), I: 5 * Math.sin(s * Math.PI), tilt: -0.35 };
  }
  const cam = p.clone().add(new THREE.Vector3(-21, 15, 24).lerp(new THREE.Vector3(-15, 11, 20), u));
  const focus = p.clone().add(new THREE.Vector3(-4, 5, 5)).lerp(p.clone().add(new THREE.Vector3(0, 1, 0)), ss(seg(t, 1.2, 1.9)));
  return (
    <GlassShot>
      <GlassStage
        world={w}
        view={{
          camera: { pos: cam, look: p.clone().add(new THREE.Vector3(-4.5, 5.5, -1)), fov: 30 },
          light: { sweep, accentCard: { I: g.flash * 0.9 }, bg: 0.15 },
          floor: { time: t * 0.6, caustics: [{ x: p.x, z: p.z, r: 10 + (p.y + 15) * 0.3, I: 0.3 + g.flash * 0.3 }] },
          dof: { focus, aper: 900 },
          bloom: 0.16 + g.flash * 0.05,
        }}
      />
      <BlackFade opacity={1 - ss(seg(t, 0.1, 0.5))} />
    </GlassShot>
  );
};
export default D1;
