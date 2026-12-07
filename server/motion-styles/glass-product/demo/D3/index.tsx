// 示范 3（宣传）：片尾。两只透镜舱悬在打开的鹅卵石盒上方、3/4 朝向镜头，一道光扫划过，
// 片名用极细宽字距字跟着光扫亮一下；两只落回托槽（3.0～3.8 s），盒底的磨砂玻璃像充电一样透出柔光，镜头慢慢拉远。
import React from "react";
import * as THREE from "three";
import {
  GlassShot, GlassStage, GlassTitle, GlassKicker, useGlassWorld, makeLensPod, makePebbleCase, poseAlong, LID_OPEN,
  glowAt, setPulses, useShotTime, eio, ss, seg, lerp, during, fadeEnv, BlackFade, GP,
} from "../../kit/glass-product";

const SETTLE: [number, number] = [3.0, 3.8];

const D3: React.FC = () => {
  const T = useShotTime();
  const t = T.t;
  const w = useGlassWorld((scene) => {
    const box = makePebbleCase();
    const pods = [makeLensPod(-1), makeLensPod(1)];
    scene.add(box.root, pods[0].root, pods[1].root);
    return { box, pods };
  });
  const { box, pods } = w.objs;
  box.lid.rotation.x = -LID_OPEN;
  const su = eio(seg(t, SETTLE[0], SETTLE[1]));
  const wu = seg(t, 0, T.dur);
  const we = eio(seg(t, 3.6, 5.6));
  const az = lerp(-0.26, -0.06, eio(wu)), el = lerp(0.2, 0.28, eio(wu)), d = lerp(228, 244, wu) + 26 * we;
  const cam = new THREE.Vector3(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
  [0, 1].forEach((i) => {
    const bp = box.cradles[i].clone().add(new THREE.Vector3(0, 17 * (1 - su), 0));
    const toC = cam.clone().sub(bp).normalize();
    const dir = new THREE.Vector3(0, 0.7, 0).addScaledVector(toC, 0.75).add(new THREE.Vector3(i ? 0.12 : -0.12, 0, 0)).normalize().lerp(new THREE.Vector3(0, 1, 0), su);
    poseAlong(pods[i].root, bp, dir, i ? -0.3 : 0.4);
    const g = glowAt(t, "cruise", [{ t: 0.9, big: true }], i ? 0 : 0.5);
    setPulses(pods[i].ring, g.ring, g.ringBase);
    setPulses(pods[i].spiral, g.line, g.lineBase);
    pods[i].glow.intensity = g.pointLight;
  });
  const glowI = 0.35 + 0.65 * ss(seg(t, SETTLE[1], SETTLE[1] + 0.6));
  box.setGlow(glowI);
  const s = during(t, 0.9, 2.2);
  const sweep = s != null ? { x: lerp(-1, 1, s), I: 6 * Math.sin(s * Math.PI) } : null;
  const titleA = fadeEnv(t, 1.1, Infinity, 0.8);
  return (
    <GlassShot>
      <GlassStage
        world={w}
        view={{
          camera: { pos: cam, look: [0, lerp(31, 26, we), -6], fov: 27 },
          light: { strips: { back: 2.6, left: 1.3, right: 1.3, front: 0, top: 1.5 }, sweep, bg: 1.1 },
          floor: { time: t * 0.6, spot: 0.04 },
          dof: { focus: [0, 14, 0], aper: 160 },
          bloom: 0.3,
        }}
      />
      <GlassKicker text="MEET" y={78 / 1080} size={20} tracking={10} weight={500} opacity={0.85 * fadeEnv(t, 1.2, 4.2, 0.4, 0.6)} />
      <GlassTitle text="AURA" y={150 / 1080} size={132} tracking={64} opacity={titleA} glint={s != null ? lerp(0.2, 0.8, s) : null} />
      <GlassKicker text="听见光。" y={238 / 1080} size={36} tracking={6} weight={300} color={GP.text} opacity={fadeEnv(t, 2.4, Infinity, 0.6)} />
      <BlackFade opacity={ss(seg(t, T.dur - 0.6, T.dur))} />
    </GlassShot>
  );
};
export default D3;
