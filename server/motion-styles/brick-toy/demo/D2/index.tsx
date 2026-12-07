// 示范 D2（讲解类）：低机位，先对焦在后面的马克杯（真实世界的尺度），再拉焦到积木塔；
// 塔一层层往上卡，摇晃后倒塌成散落的零件，倒塌时镜头手持抖动。
import React from "react";
import * as THREE from "three";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  BRICK,
  Brick,
  BrickFigure,
  BrickStage,
  CamSpec,
  centerToBase,
  collapse,
  eio,
  flyIn,
  lerp,
  Mug,
  PartsPile,
  POSES,
  seg,
  shake,
  stepT,
  Teapot,
  Vec3,
} from "../../kit/brick-toy";

const COLORS = ["red", "white", "white", "red", "white", "white", "white", "red", "white", "white"] as const;
const PRE = 6; // 开场已经搭好的层数
const LAND = [1.6, 2.2, 2.8, 3.4]; // 后几层落定
const FALL = 4.3;
const BASE: Vec3 = [0, 0, 0];

export default function D2() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const ts = stepT(t);

  const sim = collapse({
    bodies: COLORS.map((_, i) => ({ pos: [BASE[0], BASE[1] + i * BRICK + BRICK / 2, BASE[2]] as Vec3, half: [1, 0.6, 2] as Vec3 })),
    pivot: [BASE[0] + 1, 0, BASE[2]],
    side: 1,
    ground: 0,
    seed: 23,
  });
  // 摇晃：倒塌前 0.9 秒绕底边小幅摆动
  const w = seg(t, FALL - 0.9, FALL);
  const wob = 0.025 * Math.sin((t - (FALL - 0.9)) * 2 * Math.PI * 2.1) * w + 0.01 * w;

  const rf = seg(t, 0.4, 1.3);
  const camFocus: Vec3 = [lerp(-12, 0, eio(rf)), lerp(6, 5, eio(rf)), lerp(-30, 1.5, eio(rf))];
  const sh = shake(t, FALL, 1.8, 0.9);
  const cam: CamSpec = {
    pos: [6 + sh[0], 3.6 + sh[1], 18],
    look: [-1, 6.2, 0],
    fov: 40,
    focus: camFocus,
    aperture: 1000,
  };
  const figPose = t < FALL ? { ...POSES.proud, nod: -0.5 } : ts < FALL + 0.6 ? POSES.alarm : POSES.sad;

  return (
    <AbsoluteFill>
      <BrickStage camera={cam} room="studio" span={30}>
        {COLORS.map((c, i) => {
          let pos: Vec3 = [BASE[0], BASE[1] + i * BRICK, BASE[2]];
          let quat = new THREE.Quaternion();
          let visible = true;
          if (i >= PRE) {
            const f = flyIn(ts, { from: [-9, 9, 6], to: pos, land: LAND[i - PRE], fly: 0.45, lift: 3 });
            pos = f.pos;
            visible = f.visible;
            quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(f.rotX, f.rotY, 0));
          }
          if (t >= FALL - 0.9 && t < FALL) {
            const piv = new THREE.Vector3(BASE[0] + 1, 0, BASE[2]);
            const c0 = new THREE.Vector3(pos[0], pos[1] + BRICK / 2, pos[2]).sub(piv).applyAxisAngle(new THREE.Vector3(0, 0, 1), -wob).add(piv);
            quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -wob);
            pos = centerToBase(c0, quat, BRICK);
          } else if (t >= FALL) {
            const s = sim.at(i, ts - FALL);
            quat = s.quat;
            pos = centerToBase(s.pos, s.quat, BRICK);
          }
          return <Brick key={i} w={2} d={4} color={c} position={pos} quaternion={quat} visible={visible} />;
        })}
        <BrickFigure position={[-1.5, 0, 10.5]} rotY={2.6} pose={figPose} />
        <Mug position={[-12, 0, -30]} rotY={0.4} />
        <Teapot position={[22, 0, -70]} rotY={-0.6} />
        <PartsPile center={[-12, 0, 6]} radius={7} count={7} seed={3} />
      </BrickStage>
    </AbsoluteFill>
  );
}
