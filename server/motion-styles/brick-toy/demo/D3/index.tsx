// 示范 D3（宣传高潮）：暗房间里小人的头盔特写，歪头抬眼；推到胸口的微距；
// 切到发射台，火箭点火：积木火焰（每格抖动的半透明圆片 + 橙色点光）、白色圆砖烟向外滚，镜头抖动。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  BASEPLATE_TOP,
  Baseplate,
  BRICK,
  Brick,
  BrickFigure,
  BrickFlame,
  BrickSmoke,
  BrickStage,
  CamSpec,
  ConeBrick,
  eio,
  HazardStrip,
  lerp,
  PartsPile,
  Plate,
  PLATE,
  seg,
  shake,
  SHOULDER,
  SlopeBrick,
  stepT,
  Vec3,
  blinkAt,
} from "../../kit/brick-toy";

const CUT = 3.8;
const IGNITE = 4.3;
const PAD: Vec3 = [0, BASEPLATE_TOP, 0];
const TOP = PAD[1] + PLATE + 2.4; // 尾翼把主体垫高
const ROCKET = ["white", "white", "red", "white", "white", "red"] as const;

const Rocket: React.FC<{ lift: number; rotY: number }> = ({ lift, rotY }) => (
  <group position={[PAD[0], lift, PAD[2]]} rotation={[0, rotY, 0]}>
    {ROCKET.map((c, j) =>
      [-1, 1].map((s) => <Brick key={`${j}${s}`} w={2} d={4} color={c} position={[s, TOP + j * BRICK, 0]} />),
    )}
    {(
      [
        [2, 0, 0],
        [-2, 0, Math.PI],
        [0, 2, -Math.PI / 2],
        [0, -2, Math.PI / 2],
      ] as Vec3[]
    ).map(([dx, dz, ry], i) => (
      <SlopeBrick key={i} len={2.2} h={BRICK * 2.4} color="red" position={[dx, PAD[1] + PLATE, dz]} rotation={[0, ry, 0]} />
    ))}
    <Plate w={4} d={4} color="lgray" position={[0, TOP - PLATE, 0]} />
    <ConeBrick r={2} h={3} color="red" position={[0, TOP + ROCKET.length * BRICK, 0]} />
  </group>
);

export default function D3() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const ts = stepT(t);
  const FIG: Vec3 = [0, 0, 0];
  const head: Vec3 = [0, SHOULDER + 1.6, 0];

  if (t < CUT) {
    // 头盔特写 → 推到胸口
    const u = eio(seg(t, 0, CUT));
    const look: Vec3 = [lerp(-0.6, -0.4, u), lerp(head[1] + 0.2, 4.6, u), 0];
    const cam: CamSpec = {
      pos: [lerp(-5.5, -2.6, u), lerp(head[1] + 0.6, 4.8, u), lerp(12, 6.4, u)],
      look,
      fov: 26,
      focus: [0, lerp(head[1], 4.6, u), 1.1],
      aperture: 1100,
    };
    const up = seg(ts, 0.6, 0.9);
    return (
      <AbsoluteFill>
        <BrickStage camera={cam} room="dusk" span={14} lightAt={[0, 5, 0]}>
          <Baseplate w={16} d={16} color="tan" position={[0, 0, 0]} />
          <BrickFigure
            position={[FIG[0], BASEPLATE_TOP, FIG[2]]}
            rotY={-0.35}
            pose={{ nod: lerp(0.15, -0.3, up), tilt: lerp(0, -0.35, up), look: -0.15, armR: [-0.4, 0.15], armL: [-0.1, 0.1], blink: blinkAt(ts) }}
          />
          <Brick w={2} d={2} color="red" position={[-7, BASEPLATE_TOP, 6]} rotation={[0, 0.4, 0]} />
          <PartsPile center={[7, BASEPLATE_TOP, -7]} radius={5} count={8} seed={13} colors={["blue", "red", "orange", "red", "lgray"]} />
        </BrickStage>
      </AbsoluteFill>
    );
  }
  // 点火：先闪烁 0.5 秒（推力 0.2~0.5），再全开；火箭 4.9 秒开始升空
  const thrust = t < IGNITE ? 0.2 + 0.3 * seg(t, CUT, IGNITE) : 1;
  const ul = Math.max(0, t - 4.9);
  const lift = 2.2 * ul * ul + 0.6 * ul;
  const sh = shake(t, IGNITE, 2.0, 0.7);
  const cam: CamSpec = {
    pos: [-12 + sh[0], 3 + sh[1] + lift * 0.1, 24],
    look: [0, 7.5 + lift * 0.78, 0],
    fov: 34,
    focus: [0, 6 + lift, 0],
    aperture: 600,
  };
  return (
    <AbsoluteFill>
      <BrickStage camera={cam} room="dusk" span={40}>
        <Baseplate w={32} d={24} position={[0, 0, 0]} />
        <Plate w={8} d={8} color="dgray" position={PAD} />
        <HazardStrip n={8} position={[0, PAD[1] + PLATE, 4.5]} />
        <Rocket lift={lift} rotY={ul * 0.05} />
        <BrickFlame nozzle={[0, PAD[1] + PLATE - 0.2 + lift, 0]} thrust={thrust} t={t} />
        <BrickSmoke center={[0, PAD[1] + PLATE, 0]} age={t - IGNITE + 0.5} spread={0.6} />
        <BrickFigure position={[-9, BASEPLATE_TOP, 6]} rotY={0.9} pose={{ armL: [-0.5, 2.6], armR: [-0.5, 2.6], nod: -0.4 }} />
        <PartsPile center={[12, BASEPLATE_TOP, 7]} radius={4} count={5} seed={21} />
      </BrickStage>
    </AbsoluteFill>
  );
}
