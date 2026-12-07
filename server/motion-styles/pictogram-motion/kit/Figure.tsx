// 画象形人和几何道具（SVG，单位 = 身高，原点 = 髋部）。
// 画的顺序：远侧腿、远侧手臂（far 色）→ 躯干 → 近侧腿、近侧手臂 → 头（fg 色）。圆头、圆角线段、没有脸。
import React from "react";
import { FigColors, mix } from "./theme";
import { joints, Joints, LEN, Pose, Pt, WID, keyPose, Key } from "./figure";

const seg = (a: Pt, b: Pt, w: number, col: string, k: string) => (
  <line key={k} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={col} strokeWidth={w} strokeLinecap="round" />
);

/** 一个人形（在单位坐标里）。near = 近侧颜色，far = 远侧颜色 */
export const FigureShape: React.FC<{ J: Joints; near: string; far: string }> = ({ J, near, far }) => {
  const limb = (L: [Pt, Pt, Pt], w: number, c: string, k: string) => [seg(L[0], L[1], w, c, k + "1"), seg(L[1], L[2], w * 0.92, c, k + "2")];
  const neckEnd: Pt = [J.neck[0] - J.up[0] * 0.02, J.neck[1] - J.up[1] * 0.02];
  return (
    <g>
      {limb(J.lL, WID.leg, far, "lL")}
      {limb(J.aL, WID.arm, far, "aL")}
      {seg(J.hip, neckEnd, WID.torso, near, "t")}
      {limb(J.lR, WID.leg, near, "lR")}
      {limb(J.aR, WID.arm, near, "aR")}
      <circle cx={J.head[0]} cy={J.head[1]} r={LEN.head} fill={near} />
    </g>
  );
};

/** 一个动作的定义。u = 本卡开始后的拍数；关键动作（出手、击球、落地）要落在整数拍 */
export type PoseDef = {
  /** 每拍的姿势；或者用 keys + loop */
  pose?: (u: number) => Pose;
  keys?: Key[];
  loop?: number;
  /** 人形后面的道具 / 环境（单位坐标） */
  back?: (J: Joints, u: number, C: FigColors) => React.ReactNode;
  /** 人形前面的道具（球、拍、杠铃…） */
  front?: (J: Joints, u: number, C: FigColors) => React.ReactNode;
  /** 第二个人（对手 / 队友），画在后面，颜色 C.far2 */
  second?: (u: number) => Pose;
  secondX?: Pt;
  secondFace?: -1 | 1;
  /** 人形在舞台里的缩放和偏移（身高单位） */
  fig?: { s?: number; x?: number; y?: number };
  /** 图标墙里定格在第几拍 */
  iconU?: number;
  /** 横躺的动作（游泳、爬）：版式会把舞台往外挪 */
  wide?: boolean;
};

export const poseAt = (def: PoseDef, u: number): Pose => (def.pose ? def.pose(u) : def.keys ? keyPose(def.keys, u, def.loop) : {});

/** 按动作定义画完整的一组：道具（后）→ 第二人 → 主人形 → 道具（前）。单位坐标 */
export const FigureUnits: React.FC<{ def: PoseDef; u: number; C: FigColors }> = ({ def, u, C }) => {
  const J = joints(poseAt(def, u));
  const f = def.fig ?? {};
  let second: React.ReactNode = null;
  if (def.second) {
    const J2 = joints(def.second(u));
    const o = def.secondX ?? [0, 0];
    second = (
      <g transform={`translate(${o[0]} ${o[1]}) scale(${def.secondFace === -1 ? -1 : 1} 1)`}>
        <FigureShape J={J2} near={C.far2} far={mix(C.far2, C.bg, 0.35)} />
      </g>
    );
  }
  return (
    <g transform={`translate(${f.x ?? 0} ${f.y ?? 0}) scale(${f.s ?? 1})`}>
      {def.back?.(J, u, C)}
      {second}
      <FigureShape J={J} near={C.fg} far={C.far} />
      {def.front?.(J, u, C)}
    </g>
  );
};

// ───────── 几何道具（单位坐标）：圆、环、胶囊线段、直线 ─────────
export const P = {
  /** 球：实心圆，右上角被背景色咬掉一块（"缝线"） */
  ball: (x: number, y: number, r: number, C: FigColors, k = "ball") => (
    <g key={k}>
      <clipPath id={`${k}-clip`}>
        <circle cx={x} cy={y} r={r} />
      </clipPath>
      <circle cx={x} cy={y} r={r} fill={C.acc} />
      <circle cx={x + r * 0.9} cy={y - r * 0.9} r={r * 0.95} fill={C.bg} clipPath={`url(#${k}-clip)`} />
    </g>
  ),
  disc: (x: number, y: number, r: number, col: string, k = "disc") => <circle key={k} cx={x} cy={y} r={r} fill={col} />,
  ring: (x: number, y: number, r: number, w: number, col: string, k = "ring") => <circle key={k} cx={x} cy={y} r={r} fill="none" stroke={col} strokeWidth={w} />,
  bar: (a: Pt, b: Pt, w: number, col: string, k = "bar") => seg(a, b, w, col, k),
  /** 地面细线 */
  ground: (y: number, C: FigColors, x0 = -1.2, x1 = 1.2, k = "ground") => <rect key={k} x={x0} y={y} width={x1 - x0} height={0.012} fill={C.line} />,
  /** 速度线：从 (x,y) 往后拉 n 条 */
  speed: (x: number, y: number, len: number, n: number, C: FigColors, a = 1, k = "speed") => (
    <g key={k} opacity={a}>
      {Array.from({ length: n }, (_, i) => (
        <rect key={i} x={x - len * (0.6 + (0.4 * ((i * 37) % 10)) / 10)} y={y + (i - (n - 1) / 2) * 0.07} width={len * (0.5 + (0.5 * ((i * 53) % 10)) / 10)} height={0.012} fill={C.line} />
      ))}
    </g>
  ),
  /** 地面刻度线（跑道分道标记），按 u*speed 左移 */
  dashes: (y: number, u: number, speed: number, C: FigColors, gap = 0.5, k = "dashes") => {
    const off = (((u * speed) % gap) + gap) % gap;
    const out: React.ReactNode[] = [];
    for (let x = -1.6 - off, i = 0; x < 1.6; x += gap, i++) out.push(<rect key={i} x={x} y={y} width={gap * 0.45} height={0.012} fill={C.line} />);
    return <g key={k}>{out}</g>;
  },
};

/** 一个静止的人形（不需要动作定义时） */
export const StandingFigure: React.FC<{ C: FigColors; pose?: Pose }> = ({ C, pose = {} }) => <FigureShape J={joints(pose)} near={C.fg} far={C.far} />;
