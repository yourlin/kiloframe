// 关节剪纸人：头、身、两节手臂、两节腿用铆钉连接，侧身朝右；表情是可换的脸片（不变形）。
// 一秒 12 步：调用时把姿态按 step12(t) 采样。近侧手脚亮一档、远侧暗一档。
import React from "react";
import { Pt, P, circleD, toD } from "./geom";
import { crescent, crescentRows, plum, rosette, sawRow, swirl, taperD, strands } from "./motifs";
import { Add, Cut, Inset, Piece } from "./Paper";
import { PAL } from "./theme";

/** 铆钉关节：at = 在父件坐标里的位置，a = 转角（度） */
export const Joint: React.FC<{ at: Pt; a?: number; flip?: boolean; children: React.ReactNode }> = ({ at, a = 0, flip, children }) => (
  <g transform={`translate(${at[0]} ${at[1]}) rotate(${a})${flip ? " scale(-1 1)" : ""}`}>{children}</g>
);
/** 铆钉（关节上的小圆点，可选） */
export const Rivet: React.FC<{ r?: number; color?: string }> = ({ r = 2.6, color = "#5a0a12" }) => <circle r={r} fill={color} />;

export type Face = "smile" | "surprise" | "scared" | "determined" | "asleep";
export type Pose = { lean?: number; neck?: number; sh1?: number; el1?: number; sh2?: number; el2?: number; hip1?: number; kn1?: number; hip2?: number; kn2?: number };
/** 几个常用姿态（度） */
export const POSES: Record<string, Pose> = {
  stand: { sh1: 10, el1: -20, sh2: -8, el2: -15, hip1: 4, kn1: 0, hip2: -4, kn2: 0 },
  walkA: { sh1: -28, el1: -30, sh2: 26, el2: -10, hip1: 24, kn1: 10, hip2: -18, kn2: 26 },
  walkB: { sh1: 26, el1: -10, sh2: -28, el2: -30, hip1: -18, kn1: 26, hip2: 24, kn2: 10 },
  cheer: { sh1: -150, el1: -20, sh2: -140, el2: -30, hip1: 6, kn1: 0, hip2: -6, kn2: 0, neck: -8 },
  point: { sh1: -80, el1: 0, sh2: 10, el2: -20, hip1: 4, hip2: -4 },
  duck: { lean: 18, neck: 14, sh1: 40, el1: -90, sh2: 30, el2: -100, hip1: 70, kn1: -110, hip2: 60, kn2: -100 },
};

/** 脸片（片坐标：头的中心为原点，半径 58，朝右）：返回要剪掉的形状 */
export function faceCuts(face: Face): string {
  const ex = 24, ey = -4;
  let d = "";
  if (face === "asleep") d += crescent(ex, ey - 6, 9, 0.35, Math.PI - 0.35, 3.2); // ∪
  else if (face === "determined") d += toD(P([[ex - 11, ey + 1], [ex, ey - 5], [ex + 10, ey - 2], [ex + 4, ey + 5], [ex - 6, ey + 5]], true, 0.2)) + taperD([[ex - 12, ey - 12], [ex, ey - 13], [ex + 11, ey - 9]], 3.4);
  else {
    const big = face === "surprise" || face === "scared" ? 1.25 : 1;
    // 上下眼皮两道月牙（留桥），中间瞳孔孔
    d += crescent(ex, ey + 2, 12 * big, Math.PI + 0.35, TAU2 - 0.35, 3.4) + crescent(ex, ey - 2, 12 * big, 0.45, Math.PI - 0.45, 2.4) + circleD(ex + 1, ey, 4.4 * big);
  }
  if (face === "smile" || face === "asleep") d += crescent(36, 22, 9, 0.3, Math.PI - 0.3, 3); // ∩ 的笑嘴（向下的月牙）
  else if (face === "surprise") d += circleD(38, 26, 5);
  else if (face === "scared") d += taperD([[30, 28], [36, 24], [42, 29], [47, 25]], 3);
  else d += taperD([[31, 26], [38, 27], [45, 25]], 3);
  if (face === "scared") d += taperD([[ex + 4, ey + 12], [ex + 5, ey + 22], [ex + 3, ey + 30]], 3.4); // 一滴泪
  return d;
}
const TAU2 = Math.PI * 2;

export type CutFigureProps = {
  x: number; y: number;
  /** 缩放：1 = 身高约 360 px */
  s?: number;
  pose?: Pose;
  face?: Face;
  color?: string;
  /** 近侧（亮一档）和远侧（暗一档）手脚 */
  nearColor?: string; farColor?: string;
  /** 朝左 */
  flip?: boolean;
  z?: number;
  /** 弹出那一步的放大（1 = 不弹） */
  popK?: number;
};
/** 通用关节剪纸人（侧身，原点 = 髋部铆钉，脚底在 y ≈ +170） */
export const CutFigure: React.FC<CutFigureProps> = ({ x, y, s = 1, pose = POSES.stand, face = "smile", color = PAL.red, nearColor = "#dc2a24", farColor = PAL.far, flip, z = 1, popK = 1 }) => {
  const p = { lean: 0, neck: 0, sh1: 0, el1: 0, sh2: 0, el2: 0, hip1: 0, kn1: 0, hip2: 0, kn2: 0, ...pose };
  const S = s * popK;
  const coat = toD(P([[-34, 6], [-30, -60], [-26, -118], [-14, -140], [18, -140], [30, -118], [38, -60], [46, 6], [6, 12]], true, 0.35, 3));
  const upper = (col: string, seed: number) => (
    <Piece box={[-16, -10, 16, 76]} color={col} scale={S} z={z} seed={seed}>
      <Add d={toD(P([[-11, -4], [11, -4], [10, 40], [8, 70], [-8, 70], [-10, 40]], true, 0.3, seed))} />
      <Cut d={swirl(0, 6, 6, 1.4, 2.2)} />
      <Cut d={sawRow([[-9, 62], [9, 62]], 6, 3.6, -1)} />
    </Piece>
  );
  const fore = (col: string, seed: number) => (
    <Piece box={[-14, -8, 18, 82]} color={col} scale={S} z={z} seed={seed}>
      <Add d={toD(P([[-9, -2], [9, -2], [8, 54], [13, 62], [12, 76], [2, 80], [-7, 72], [-8, 54]], true, 0.3, seed))} />
      <Cut d={taperD([[-2, 10], [0, 30], [-1, 48]], 2.2)} />
    </Piece>
  );
  const thigh = (col: string, seed: number) => (
    <Piece box={[-20, -10, 20, 92]} color={col} scale={S} z={z} seed={seed}>
      <Add d={toD(P([[-16, -4], [16, -4], [14, 50], [11, 88], [-11, 88], [-14, 50]], true, 0.3, seed))} />
      <Cut d={crescentRows(-12, 10, 12, 70, 7, 2.4)} />
    </Piece>
  );
  const shin = (col: string, seed: number) => (
    <Piece box={[-16, -8, 44, 92]} color={col} scale={S} z={z} seed={seed}>
      <Add d={toD(P([[-10, -2], [10, -2], [9, 66], [12, 72], [36, 74], [38, 86], [-12, 86], [-10, 66]], true, 0.3, seed))} />
      <Cut d={taperD([[-8, 70], [10, 69], [34, 78]], 2.2)} />
    </Piece>
  );
  const head = (
    <Piece box={[-74, -112, 74, 70]} color={color} scale={S} z={z} seed={12}>
      <Add d={circleD(6, 0, 58)} />
      {/* 发型：头顶 + 脑后发髻（旋涡）+ 锯齿刘海 */}
      <Add d={toD(P([[-56, 6], [-60, -30], [-36, -62], [8, -66], [46, -44], [58, -20], [40, -26], [20, -30], [-6, -24], [-30, 0], [-36, 30]], true, 0.4, 5))} />
      <Add d={circleD(-52, -50, 30)} />
      <Cut d={swirl(-52, -50, 22, 2, 3.4)} />
      <Cut d={plum(-14, -44, 9)} />
      <Cut d={strands([[-30, -40], [0, -50], [36, -40]], 3, 7, 2)} />
      <Cut d={sawRow([[18, -30], [56, -18]], 10, 5, 1)} />
      <Cut d={faceCuts(face)} />
      <Cut d={rosette(28, 22, 9, 5, 0.3, 0.25)} />
    </Piece>
  );
  return (
    <g transform={`translate(${x} ${y}) scale(${S * (flip ? -1 : 1)} ${S})`}>
      {/* 远侧手脚（暗一档） */}
      <Joint at={[4, 0]} a={p.hip2}><g>{thigh(farColor, 31)}<Joint at={[0, 84]} a={p.kn2}>{shin(farColor, 32)}</Joint></g></Joint>
      <g transform={`rotate(${p.lean})`}>
        <Joint at={[-4, -126]} a={p.sh2}><g>{upper(farColor, 33)}<Joint at={[0, 66]} a={p.el2}>{fore(farColor, 34)}</Joint></g></Joint>
      </g>
      {/* 近侧腿 */}
      <Joint at={[-2, 0]} a={p.hip1}><g>{thigh(nearColor, 21)}<Joint at={[0, 84]} a={p.kn1}>{shin(nearColor, 22)}</Joint></g></Joint>
      <g transform={`rotate(${p.lean})`}>
        {/* 身：棉袄（内刻线 + 月牙绗缝 + 胸前团花） */}
        <Piece box={[-40, -146, 52, 16]} color={color} scale={S} z={z} seed={11}>
          <Add d={coat} />
          <Inset d={coat} ins={3.5} gap={1.5} />
          <Cut d={rosette(8, -86, 16, 6, 0, 0.22)} />
          <Cut d={crescentRows(-24, -58, 40, -6, 8, 2.6)} />
          <Cut d={swirl(-14, -112, 9, 1.6, 2.4) + swirl(30, -112, 9, 1.6, 2.4, Math.PI, -1)} />
          <Cut d={sawRow([[-30, -2], [42, -2]], 8, 5, -1)} />
          <Cut d={taperD([[-20, -134], [2, -120], [22, -134]], 2.4)} />
        </Piece>
        {/* 头 */}
        <Joint at={[4, -140]} a={p.neck}><g transform="translate(0 -52)">
          {head}
        </g></Joint>
        {/* 近侧手臂（盖在身前，手放在脸前面） */}
        <Joint at={[2, -124]} a={p.sh1}><g>{upper(nearColor, 23)}<Joint at={[0, 66]} a={p.el1}>{fore(nearColor, 24)}</Joint></g></Joint>
      </g>
    </g>
  );
};

