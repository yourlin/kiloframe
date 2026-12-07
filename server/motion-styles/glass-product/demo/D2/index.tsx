// 示范 2（讲解）：爆炸视图。零件沿一条和视线成 ~40° 的斜轴慢慢飘开（3 s 缓出），悬停微漂，
// 在拍点 4.5 s 用 0.25 s 缓入猛地合拢，同一帧光纹第一次亮起，镜头顺势推近、两帧微震。
import React from "react";
import * as THREE from "three";
import {
  GlassShot, GlassStage, useGlassWorld, makeLensPod, poseAlong, explodeParts, explodeCurve, snapShake,
  glowAt, setPulses, syncopatedKicks, wavesAt, useShotTime, eio, eo, seg, lerp,
} from "../../kit/glass-product";

const SNAP = 4.5;
const KICKS = syncopatedKicks(SNAP, 2);

const D2: React.FC = () => {
  const T = useShotTime();
  const t = T.t;
  const w = useGlassWorld((scene) => {
    const pod = makeLensPod(1);
    scene.add(pod.root);
    return { pod };
  });
  const { pod } = w.objs;
  const p = new THREE.Vector3(0, 20, 0);
  // 零件轴：和视线成 ~40°，略微上扬（近大远小的斜线）
  const A0 = 0.35;
  const toC = new THREE.Vector3(Math.sin(A0), 0, Math.cos(A0));
  const side = new THREE.Vector3(Math.cos(A0), 0, -Math.sin(A0));
  const dir = toC.clone().multiplyScalar(Math.cos(0.7)).addScaledVector(side, -Math.sin(0.7)).add(new THREE.Vector3(0, 0.38, 0)).normalize();
  const e = explodeCurve(t, { start: 0.4, open: 3, snap: SNAP });
  poseAlong(pod.root, p, dir, 0.3);
  explodeParts(pod.parts, e, t * 1.4);
  const g = glowAt(t, t >= SNAP ? "beat" : "off", KICKS);
  setPulses(pod.ring, g.ring, g.ringBase);
  setPulses(pod.spiral, g.line, g.lineBase);
  pod.glow.intensity = g.pointLight;
  const az = lerp(0.26, 0.44, eio(seg(t, 0, T.dur)));
  const d = lerp(66, 60, eio(seg(t, 0, T.dur)));
  const push = eo(seg(t, SNAP, SNAP + 0.9));
  const [sx, sy] = snapShake(t, SNAP, T.fps);
  const cam = p.clone().add(new THREE.Vector3(Math.sin(az) * (d - 22 * push) + sx, 14 - 4 * push + sy, Math.cos(az) * (d - 22 * push)));
  const lit = t >= SNAP;
  return (
    <GlassShot>
      <GlassStage
        world={w}
        view={{
          camera: { pos: cam, look: p.clone().addScaledVector(dir, 3 * e).add(new THREE.Vector3(0, -1, 0)), fov: 34 },
          light: {
            strips: { left: 1.4, right: 1.4, top: 1.5, front: 0.6, back: 1.6, key: 1.3 },
            topBox: { I: 9, at: [p.x, p.y, p.z] },
            accentCard: { I: g.flash * 0.9 },
            bg: 0.9,
          },
          floor: {
            time: t * 0.6,
            caustics: lit ? [{ x: p.x, z: p.z, r: 10 + (p.y + 15) * 0.3, I: 0.6 * (0.35 + g.flash * 0.5) }] : [],
            waves: wavesAt(t, KICKS, [{ x: p.x, z: p.z }]),
          },
          dof: { focus: p.clone().addScaledVector(dir, 6 * e), aper: lerp(70, 160, push) },
          bloom: 0.16 + (t >= SNAP ? 0.12 : 0) + g.flash * 0.08,
        }}
      />
    </GlassShot>
  );
};
export default D2;
