// 动作库：每个动作一拍读得懂。u = 本卡开始后的拍数（1 拍 0.4 s；普通卡 4 拍，快切卡 2 拍）。
// 新动作照这里的写法加：关键动作（出手、触球、落地、举起）落在整数拍；道具只用圆、环、胶囊线段、直线。
import React from "react";
import { E, inv, lerp, mod } from "./motion";
import { joints, keyPose, Key, lerpPose, runCycle, walkCycle, arcPath, Pose, Pt } from "./figure";
import { P, PoseDef } from "./Figure";

const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** 冲刺：一拍一个步频循环，身后速度线 */
const sprint: PoseDef = {
  iconU: 0.25,
  pose: (u) => ({ ...runCycle(u, 1, 16), head: -6 }),
  back: (_J, _u, C) => P.speed(-0.35, -0.05, 0.9, 5, C, 0.8),
};

/** 慢跑 / 长跑：两个人成团，幅度收小 */
const jog: PoseDef = {
  iconU: 0.25,
  fig: { x: 0.18 },
  pose: (u) => ({ ...runCycle(u, 0.72, 8), head: -2 }),
  second: (u) => ({ ...runCycle(u + 0.5, 0.72, 8), head: -2 }),
  secondX: [-0.46, 0],
  back: (_J, u, C) => (
    <g>
      {P.dashes(0.46, u, 0.7, C, 0.5)}
      {P.ground(0.46, C, -1.6, 1.6)}
    </g>
  ),
};

/** 走路 */
const walk: PoseDef = {
  iconU: 0.25,
  pose: (u) => walkCycle(u / 2),
  back: (_J, u, C) => <g>{P.dashes(0.46, u, 0.25, C, 0.42)}</g>,
};

/** 跨栏：每 2 拍过一个栏，第 0.55 拍腾空 */
const hurdles: PoseDef = {
  iconU: 0.62,
  pose: (u) => ({
    ...keyPose(
      [
        { b: 0, ...runCycle(0.25, 1, 14) },
        { b: 0.55, torso: 38, y: -0.12, lR1: 92, lR2: 92, lL1: -60, lL2: -150, aR1: -40, aR2: 20, aL1: 120, aL2: 95, e: "o3" },
        { b: 1.2, torso: 26, y: -0.08, lR1: 40, lR2: 10, lL1: 20, lL2: -80, aR1: -10, aR2: 60, aL1: 70, aL2: 90 },
        { b: 2, ...runCycle(0.25, 1, 14), e: "io" },
      ],
      u,
      2,
    ),
    head: -8,
  }),
  back: (_J, u, C) => {
    const x = (0.62 - mod(u, 2)) * 1.1;
    return (
      <g>
        {[x - 2.2, x, x + 2.2].map((ox, i) => (
          <g key={i} fill={C.acc}>
            <rect x={ox - 0.14} y={0.12} width={0.28} height={0.035} />
            <rect x={ox - 0.13} y={0.12} width={0.018} height={0.34} />
            <rect x={ox + 0.112} y={0.12} width={0.018} height={0.34} />
          </g>
        ))}
        {P.ground(0.46, C, -1.6, 1.6)}
      </g>
    );
  },
};

/** 射门：第 1 拍触球，球飞向右上的球门 */
const kickKeys: Key[] = [
  { b: 0, torso: 6, lR1: -20, lR2: -45, lL1: 15, lL2: 5, aR1: -30, aR2: 10, aL1: 30, aL2: 60 },
  { b: 0.6, torso: -4, y: -0.01, lR1: -50, lR2: -120, lL1: 10, lL2: 0, aR1: -25, aR2: 0, aL1: 75, aL2: 80 },
  { b: 1, torso: -12, lR1: 35, lR2: 30, lL1: -4, lL2: -6, aR1: -50, aR2: -25, aL1: 100, aL2: 100, e: "i3" },
  { b: 1.4, torso: -20, y: -0.02, lR1: 100, lR2: 105, lL1: -8, lL2: -12, aR1: -65, aR2: -45, aL1: 115, aL2: 125, e: "o3" },
];
const kick: PoseDef = {
  loop: 2,
  iconU: 1.05,
  keys: kickKeys,
  back: (_J, _u, C) => (
    <g>
      {P.ground(0.46, C, -1.6, 1.6)}
      <g fill="none" stroke={C.line} strokeWidth={0.02}>
        <path d="M0.95 0.46 L0.95 -0.28 L1.55 -0.28" />
      </g>
    </g>
  ),
  front: (_J, u, C) => {
    const q = mod(u, 2);
    let p: Pt;
    if (q < 0.95) p = [lerp(-1.3, 0.31, E.o2(q / 0.95)), 0.4];
    else if (q < 1) p = [0.31, 0.4];
    else p = arcPath([0.31, 0.4], [1.55, -0.2], 0.12, E.o2(inv(1, 1.55, q)));
    return P.ball(p[0], p[1], 0.06, C, "kick-ball");
  },
};

/** 跳投：第 2 拍出手，第 3 拍进框 */
const RIM: Pt = [1.02, -0.62];
const shootKeys: Key[] = [
  { b: 0, torso: 18, y: 0.03, lR1: 25, lR2: -5, lL1: -15, lL2: -35, aR1: 40, aR2: 20, aL1: -10, aL2: 40 },
  { b: 0.5, torso: 20, y: 0.04, lR1: 22, lR2: -8, lL1: -12, lL2: -32, aR1: 35, aR2: 10, aL1: -5, aL2: 45 },
  { b: 1, torso: 8, y: 0.07, lR1: 35, lR2: -12, lL1: 22, lL2: -25, aR1: 75, aR2: 140, aL1: 62, aL2: 130 },
  { b: 1.6, torso: -2, y: -0.15, lR1: 10, lR2: -10, lL1: -5, lL2: -25, aR1: 160, aR2: 170, aL1: 150, aL2: 172, e: "o3" },
  { b: 2, torso: -4, y: -0.19, lR1: 8, lR2: -14, lL1: -6, lL2: -28, aR1: 165, aR2: 150, aL1: 150, aL2: 175 },
  { b: 2.6, torso: -2, y: -0.13, lR1: 10, lR2: -12, lL1: -5, lL2: -26, aR1: 155, aR2: 110, aL1: 140, aL2: 165 },
  { b: 3.2, torso: 6, y: 0.03, lR1: 20, lR2: -10, lL1: 0, lL2: -22, aR1: 70, aR2: 60, aL1: 40, aL2: 55, e: "io" },
  { b: 4, torso: 8, y: 0.02, lR1: 18, lR2: -8, lL1: -4, lL2: -20, aR1: 25, aR2: 35, aL1: 10, aL2: 30 },
];
const shootRel = (() => {
  const h = joints(keyPose(shootKeys, 2)).aR[2];
  return [h[0] + 0.02, h[1] - 0.07] as Pt;
})();
const shoot: PoseDef = {
  iconU: 2.05,
  fig: { x: -0.28 },
  keys: shootKeys,
  back: (_J, _u, C) => (
    <g>
      {P.ground(0.46, C, -1.6, 1.8)}
      <rect x={1.2} y={-0.92} width={0.03} height={0.42} fill={C.line} />
      <rect x={1.2} y={-0.5} width={0.03} height={0.96} fill={C.line} />
      <rect x={RIM[0] - 0.13} y={RIM[1]} width={0.31} height={0.022} fill={C.acc} />
    </g>
  ),
  front: (J, u, C) => {
    const q = mod(u, 4);
    let p: Pt;
    if (q < 2) p = [J.aR[2][0] + 0.02, J.aR[2][1] - 0.07];
    else if (q < 3.05) p = arcPath(shootRel, [RIM[0], RIM[1] - 0.04], 0.5, (q - 2) / 1.05);
    else p = [RIM[0], lerp(RIM[1] - 0.04, RIM[1] + 0.3, E.i3(inv(3.05, 3.5, q)))];
    return P.ball(p[0], p[1], 0.065, C, "shoot-ball");
  },
};

/** 举重：第 1.5 拍下蹲接杠，第 2 拍站起锁定 */
const lift: PoseDef = {
  fig: { x: -0.06, y: 0.04 },
  iconU: 2.4,
  keys: [
    { b: 0, y: 0.18, torso: 50, aR1: 0, aR2: 0, aL1: 0, aL2: 0, lR1: 75, lR2: -15, lL1: 71, lL2: -19 },
    { b: 0.6, y: 0.12, torso: 38, aR1: 0, aR2: 0, aL1: 0, aL2: 0, lR1: 45, lR2: -5, lL1: 41, lL2: -9, e: "io" },
    { b: 1.05, y: -0.03, torso: -8, aR1: 2, aR2: 2, aL1: 2, aL2: 2, lR1: 4, lR2: -6, lL1: 0, lL2: -10, e: "io3" },
    { b: 1.5, y: 0.29, torso: 22, aR1: 192, aR2: 192, aL1: 190, aL2: 190, lR1: 104, lR2: -26, lL1: 100, lL2: -30, e: "oExp" },
    { b: 2, y: 0, torso: 0, aR1: 198, aR2: 198, aL1: 196, aL2: 196, lR1: 3, lR2: -2, lL1: -3, lL2: -6, e: "o3" },
    { b: 4, y: 0, torso: 0, aR1: 198, aR2: 198, aL1: 196, aL2: 196, lR1: 3, lR2: -2, lL1: -3, lL2: -6 },
  ],
  back: (_J, _u, C) => P.ground(0.46, C, -0.8, 0.8),
  front: (J, u, C) => {
    const h = mid(J.aR[2], J.aL[2]);
    const shake = u > 2 && u < 2.8 ? Math.sin(u * 60) * 0.004 * (2.8 - u) : 0;
    const t = (u - 2) / 0.7;
    return (
      <g>
        {P.disc(h[0] + shake, h[1] - 0.02, 0.125, C.acc, "plate")}
        {P.ring(h[0] + shake, h[1] - 0.02, 0.088, 0.011, C.bg, "plate-r")}
        {P.disc(h[0] + shake, h[1] - 0.02, 0.03, C.bg, "plate-c")}
        {t > 0 && t < 1 ? P.ring(h[0], h[1] - 0.02, 0.15 + t * 0.25, 0.012, C.line, "lock") : null}
      </g>
    );
  },
};

/** 推 / 抛：第 3 拍出手，物体沿抛物线飞出 */
const throwKeys: Key[] = [
  { b: 0, x: -0.1, torso: 18, lR1: 30, lR2: -10, lL1: -26, lL2: -40, aR1: 120, aR2: 150, aL1: 80, aL2: 100 },
  { b: 1.5, x: -0.16, y: 0.06, torso: 32, lR1: 40, lR2: -20, lL1: -30, lL2: -50, aR1: 110, aR2: 150, aL1: 100, aL2: 120, e: "io" },
  { b: 2.6, x: -0.06, y: 0.02, torso: 10, lR1: -10, lR2: -24, lL1: 30, lL2: 10, aR1: 130, aR2: 150, aL1: 40, aL2: 60, e: "io" },
  { b: 3, x: 0.04, y: -0.05, torso: -10, head: -10, lR1: -30, lR2: -36, lL1: 20, lL2: 14, aR1: 160, aR2: 160, aL1: -20, aL2: 0, e: "iExp" },
  { b: 4, x: 0.02, y: 0, torso: -2, lR1: -10, lR2: -14, lL1: 10, lL2: 6, aR1: 120, aR2: 110, aL1: -10, aL2: 10, e: "o3" },
];
const throwRel = joints(keyPose(throwKeys, 3)).aR[2];
const toss: PoseDef = {
  iconU: 3,
  keys: throwKeys,
  back: (_J, _u, C) => P.ground(0.46, C, -1.6, 1.6),
  front: (J, u, C) => {
    const t = mod(u, 4) - 3;
    const p: Pt = t < 0 ? J.aR[2] : [throwRel[0] + 0.95 * t, throwRel[1] - 0.9 * t + 0.8 * t * t];
    return (
      <g>
        {P.disc(p[0], p[1], 0.062, C.acc, "shot")}
        {t > 0 && t < 0.5 ? P.speed(p[0] - 0.08, p[1], 0.3 * (1 - t * 2), 3, C, 0.7, "shot-sp") : null}
      </g>
    );
  },
};

/** 自由泳：身体横躺（rot 90），两拍一个划臂循环，水面盖住下半身 */
const freeArm = (a: number): [number, number] => [a, a - 105 * Math.sin((Math.PI * -a) / 180)];
const swim: PoseDef = {
  iconU: 0.4,
  wide: true,
  pose: (u) => {
    const ph = mod(u, 2) / 2;
    const aN = freeArm(180 - 360 * ph), aF = freeArm(-360 * ph);
    const s = Math.sin(ph * Math.PI * 8);
    return { rot: 90, x: -0.06, torso: 0, head: 6, aR1: aN[0], aR2: aN[1], aL1: aF[0], aL2: aF[1], lR1: 4 + 10 * s, lR2: 8 + 12 * s, lL1: 4 - 10 * s, lL2: 8 - 12 * s };
  },
  back: (_J, u, C) => {
    let d = "M-1.6 0.04";
    for (let x = -1.6; x <= 1.6; x += 0.05) d += ` L${x.toFixed(2)} ${(0.04 + 0.015 * Math.sin(x * 9 + u * 3)).toFixed(3)}`;
    return <path key="wb" d={d + " L1.6 1.6 L-1.6 1.6 Z"} fill={C.line} opacity={0.25} />;
  },
  front: (_J, u, C) => {
    let d = "M-1.6 0.06";
    for (let x = -1.6; x <= 1.6; x += 0.05) d += ` L${x.toFixed(2)} ${(0.06 + 0.015 * Math.sin(x * 9 - u * 4)).toFixed(3)}`;
    return (
      <g>
        <path d={d + " L1.6 1.6 L-1.6 1.6 Z"} fill={C.bg} opacity={0.72} />
        {[0, 1, 2].map((i) => P.ring(-0.62 - i * 0.12, 0.06, 0.03 + ((mod(u, 1) + i * 0.33) % 1) * 0.05, 0.01, C.line, `wake${i}`))}
      </g>
    );
  },
};

/** 欢呼：第 1 拍双臂举起，第 2 拍跳起 */
const cheer: PoseDef = {
  iconU: 2,
  loop: 4,
  keys: [
    { b: 0, torso: 2, aR1: 20, aR2: 40, aL1: -20, aL2: 10, lR1: 6, lR2: 2, lL1: -6, lL2: -8 },
    { b: 1, torso: -4, y: 0.05, aR1: 160, aR2: 170, aL1: 150, aL2: 165, lR1: 30, lR2: -20, lL1: 20, lL2: -30, e: "oExp" },
    { b: 2, torso: -6, y: -0.18, aR1: 175, aR2: 185, aL1: 165, aL2: 175, lR1: 14, lR2: -30, lL1: -10, lL2: -50, e: "o3" },
    { b: 3, torso: 0, y: 0.02, aR1: 140, aR2: 160, aL1: 130, aL2: 150, lR1: 10, lR2: 0, lL1: -6, lL2: -10, e: "i3" },
  ],
  back: (_J, _u, C) => P.ground(0.46, C, -0.9, 0.9),
};

/** 搬箱子：第 1 拍抱起，第 2～3 拍举到肩上 */
const carry: PoseDef = {
  iconU: 2,
  loop: 4,
  keys: [
    { b: 0, y: 0.14, torso: 48, aR1: 10, aR2: 10, aL1: 6, aL2: 6, lR1: 60, lR2: -20, lL1: 54, lL2: -26 },
    { b: 1, y: 0, torso: 2, aR1: 60, aR2: 120, aL1: 55, aL2: 115, lR1: 6, lR2: 0, lL1: -4, lL2: -8, e: "oExp" },
    { b: 2, y: 0, torso: -4, aR1: 150, aR2: 175, aL1: 145, aL2: 170, lR1: 4, lR2: 0, lL1: -4, lL2: -8, e: "o3" },
    { b: 3.4, y: 0, torso: -4, aR1: 150, aR2: 175, aL1: 145, aL2: 170, lR1: 4, lR2: 0, lL1: -4, lL2: -8 },
  ],
  back: (_J, _u, C) => P.ground(0.46, C, -0.9, 0.9),
  front: (J, _u, C) => {
    const h = mid(J.aR[2], J.aL[2]);
    return (
      <g key="box">
        <rect x={h[0] - 0.13} y={h[1] - 0.22} width={0.26} height={0.22} fill={C.acc} />
        <rect x={h[0] - 0.13} y={h[1] - 0.13} width={0.26} height={0.025} fill={C.bg} />
      </g>
    );
  },
};

/** 倒水：第 1 拍抬杯，第 2 拍倾倒，水柱落进下面的碗（道具动作） */
const pour: PoseDef = {
  iconU: 2,
  loop: 4,
  keys: [
    { b: 0, torso: 6, aR1: 30, aR2: 70, aL1: 20, aL2: 60, lR1: 4, lR2: 4, lL1: -4, lL2: -4 },
    { b: 1, torso: 10, aR1: 80, aR2: 100, aL1: 30, aL2: 70, e: "oExp" },
    { b: 2, torso: 14, aR1: 95, aR2: 140, aL1: 30, aL2: 70, e: "o3" },
    { b: 3.4, torso: 14, aR1: 95, aR2: 140, aL1: 30, aL2: 70 },
  ],
  back: (_J, _u, C) => (
    <g>
      {P.ground(0.46, C, -0.9, 1.2)}
      <rect x={0.42} y={0.2} width={0.5} height={0.26} fill={C.line} />
      <path d="M0.42 0.04 A 0.25 0.16 0 0 0 0.92 0.04 Z" fill={C.acc} />
    </g>
  ),
  front: (J, u, C) => {
    const h = J.aR[2];
    const tilt = E.o3(inv(1, 2, mod(u, 4))) * 100;
    const flow = inv(1.8, 2.2, mod(u, 4)) * (1 - inv(3.2, 3.5, mod(u, 4)));
    return (
      <g>
        <g transform={`translate(${h[0]} ${h[1]}) rotate(${tilt})`}>
          <rect x={-0.05} y={-0.14} width={0.1} height={0.14} fill={C.acc} />
        </g>
        {flow > 0 ? <rect x={h[0] + 0.08} y={h[1]} width={0.025} height={(0.06 - h[1] + 0.02) * flow} fill={C.line} /> : null}
      </g>
    );
  },
};

/** 伸展（瑜伽树式 → 举臂）：安静的动作，适合讲解类 */
const stretch: PoseDef = {
  iconU: 2,
  loop: 4,
  keys: [
    { b: 0, torso: 0, aR1: 10, aR2: 10, aL1: -10, aL2: -10, lR1: 2, lR2: 2, lL1: -2, lL2: -2 },
    { b: 1, torso: 0, aR1: 90, aR2: 90, aL1: -90, aL2: -90, lR1: 60, lR2: -60, lL1: -2, lL2: -2, e: "o3" },
    { b: 2, torso: 0, aR1: 178, aR2: 182, aL1: -178, aL2: -182, lR1: 60, lR2: -60, lL1: -2, lL2: -2, e: "o3" },
    { b: 3.4, torso: 0, aR1: 178, aR2: 182, aL1: -178, aL2: -182, lR1: 60, lR2: -60, lL1: -2, lL2: -2 },
  ],
  back: (_J, _u, C) => P.ground(0.46, C, -0.6, 0.6),
};

/** 骑行：车轮转、腿踩踏板，一拍一圈 */
const ride: PoseDef = {
  iconU: 0.25,
  pose: (u) => {
    const a = u * Math.PI * 2;
    const pedal = (ph: number): [number, number] => {
      const px = 0.1 * Math.cos(ph), py = 0.3 + 0.1 * Math.sin(ph);
      const d = Math.hypot(px, py), L = 0.45;
      const base = (Math.atan2(px, py) * 180) / Math.PI;
      const bend = (Math.acos(Math.min(1, d / L)) * 180) / Math.PI;
      return [base + bend, base - bend];
    };
    const r = pedal(a), l = pedal(a + Math.PI);
    return { torso: 52, y: -0.06, head: -20, aR1: 70, aR2: 80, aL1: 66, aL2: 76, lR1: r[0], lR2: r[1], lL1: l[0], lL2: l[1] };
  },
  back: (_J, u, C) => (
    <g>
      {P.ground(0.66, C, -1.4, 1.4)}
      {[-0.42, 0.5].map((x, i) => (
        <g key={i} transform={`translate(${x} 0.42) rotate(${u * 360})`}>
          <circle r={0.23} fill="none" stroke={C.acc} strokeWidth={0.035} />
          <line x1={-0.23} y1={0} x2={0.23} y2={0} stroke={C.line} strokeWidth={0.012} />
          <line x1={0} y1={-0.23} x2={0} y2={0.23} stroke={C.line} strokeWidth={0.012} />
        </g>
      ))}
      <path d="M-0.42 0.42 L0 0.24 L0.5 0.42 M0 0.24 L0.36 0.02 L0.5 0.42 M-0.02 0.24 L-0.04 0" fill="none" stroke={C.line} strokeWidth={0.03} strokeLinecap="round" />
    </g>
  ),
};

/** 站立挥手：最简单的"人"，讲解类介绍人物、角色时用 */
const wave: PoseDef = {
  iconU: 1,
  pose: (u) => {
    const s = Math.sin(u * Math.PI);
    return { torso: 0, aR1: 150 + 15 * s, aR2: 165 + 30 * s, aL1: -8, aL2: -4 } as Pose;
  },
  back: (_J, _u, C) => P.ground(0.46, C, -0.6, 0.6),
};

/** 动作库（名字 → 定义）。换题材时在镜头里照这个写法加新的 PoseDef */
export const POSES: Record<string, PoseDef> = { sprint, jog, walk, hurdles, kick, shoot, lift, toss, swim, cheer, carry, pour, stretch, ride, wave };
export type PoseName = keyof typeof POSES;

/** 姿势混合（给自己写的动作用）：跑动中逐渐过渡到某个关键帧 */
export const runInto = (u: number, ph: number, k: number, lean: number, key: Pose, t0: number, t1: number) => lerpPose(runCycle(ph, k, lean), key, E.io(inv(t0, t1, u)));
