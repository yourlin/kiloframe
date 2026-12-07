// 示范 D1（宣传类片头）：绿底板上的发射台，积木一块块沿弧线飞来咔哒卡位，小人每卡一块就摆个姿势；片名按 12 格步进弹出。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  BASEPLATE_TOP,
  Baseplate,
  BRICK,
  Brick,
  BrickFigure,
  BrickStage,
  BrickTitle,
  ConeBrick,
  CamSpec,
  eio,
  flyIn,
  HazardStrip,
  Mug,
  PartsPile,
  Plate,
  PLATE,
  POSES,
  Pose,
  seg,
  stepT,
  Vec3,
  blinkAt,
} from "../../kit/brick-toy";

const PAD: Vec3 = [8, BASEPLATE_TOP, -2];
const TOP = PAD[1] + PLATE;
const LAYERS = ["red", "white", "white", "red", "white"] as const;
const LAND = [0.6, 1.45, 2.3, 3.15, 4.0];
const CONE_LAND = 4.85;
const FIG: Vec3 = [1.5, BASEPLATE_TOP, 2.5];

export default function D1() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const ts = stepT(t);
  const hands: Vec3 = [FIG[0] + 1.2, FIG[1] + 9.5, FIG[2] - 0.5];

  // 小人：抛砖时双手上举，落定后举手庆祝，最后 V 字得意
  const last = LAND.filter((l) => ts >= l).length;
  const sinceLand = last ? ts - LAND[last - 1] : 9;
  let pose: Pose = { ...POSES.carry, nod: -0.3 };
  const next = LAND.find((l) => ts < l) ?? CONE_LAND;
  if (ts > next - 0.5 && ts < next) pose = { armL: [-2.95, 0.12], armR: [-2.95, 0.12], nod: -0.45 };
  else if (sinceLand < 0.35) pose = { ...POSES.cheer, bob: Math.sin((sinceLand / 0.35) * Math.PI) * 0.6 };
  if (ts >= CONE_LAND + 0.1) pose = POSES.proud;
  pose = { ...pose, blink: blinkAt(ts) };

  const u = eio(seg(t, 0, 6));
  const cam: CamSpec = {
    pos: [-3 + 1.5 * u, 13.5 - 1 * u, 21 - 3 * u],
    look: [5, 5.6, -1],
    fov: 34,
    focus: [FIG[0] + 1, 5, FIG[2]],
    aperture: 600,
  };

  return (
    <AbsoluteFill style={{ background: "#2a1d14" }}>
      <BrickStage camera={cam} room="studio" span={34} deskTint="#c8ccd2">
        <Baseplate w={32} d={24} position={[0, 0, 0]} />
        <Plate w={8} d={8} color="dgray" position={PAD} />
        <HazardStrip n={8} position={[PAD[0], TOP, PAD[2] + 4.5]} />
        {LAYERS.map((c, i) => {
          const f = flyIn(ts, { from: hands, to: [PAD[0], TOP + i * BRICK, PAD[2]], land: LAND[i], lift: 2 });
          return <Brick key={i} w={2} d={4} color={c} position={f.pos} rotation={[f.rotX, f.rotY, 0]} visible={f.visible} />;
        })}
        {(() => {
          const f = flyIn(ts, { from: hands, to: [PAD[0], TOP + LAYERS.length * BRICK, PAD[2]], land: CONE_LAND, lift: 4, spin: 1 });
          return <ConeBrick r={1} h={1.6} color="red" position={f.pos} rotation={[0, f.rotY, 0]} visible={f.visible} />;
        })()}
        <BrickFigure position={FIG} rotY={Math.atan2(PAD[0] - FIG[0], PAD[2] - FIG[2])} pose={pose} />
        <PartsPile center={[-8, BASEPLATE_TOP, 4]} radius={6} count={9} seed={5} avoid={[[FIG[0], FIG[2], 3]]} />
        <PartsPile center={[-30, 0, 4]} radius={18} count={14} seed={9} avoid={[[0, 0, 19]]} />
        <Mug position={[-30, 0, -40]} rotY={0.6} color="#e9e4da" />
      </BrickStage>
      <BrickTitle title="零件拼出的火箭" sub="积木玩具" from={1.0} to={5.6} at={[0.5, 0.13]} />
    </AbsoluteFill>
  );
}
