// 积木零件的 React 组件（放在 BrickStage 里面）。position 是底面中心，单位是凸点间距。
import React from "react";
import * as THREE from "three";
import { brickGeo, coneGeo, plastic, PlasticOpts, roofGeo, roundGeo, slopeGeo } from "./bricks";
import { BRICK, BrickColor, PLATE } from "./theme";
import type { Vec3 } from "./motion";

export type PartProps = {
  color: BrickColor;
  position?: Vec3;
  /** 欧拉角（弧度） */
  rotation?: Vec3;
  quaternion?: THREE.Quaternion;
  scale?: number | Vec3;
  visible?: boolean;
  /** 材质选项：trans 半透明、matte 哑光、emissive 自发光、opacity */
  mat?: PlasticOpts;
};

const Part: React.FC<PartProps & { geo: THREE.BufferGeometry }> = ({ geo, color, position, rotation, quaternion, scale, visible = true, mat }) => (
  <mesh
    geometry={geo}
    material={plastic(color, mat)}
    position={position}
    rotation={quaternion ? undefined : rotation}
    quaternion={quaternion}
    scale={scale}
    visible={visible}
    castShadow
    receiveShadow
  />
);

/** 方砖：w×d 凸点，高 1.2（h 可改）；tile 为光面 */
export const Brick: React.FC<PartProps & { w: number; d: number; h?: number; tile?: boolean }> = ({ w, d, h = BRICK, tile, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <Part geo={brickGeo(w, d, h, tile)} {...p} />
);
/** 板：高 0.4 */
export const Plate: React.FC<PartProps & { w: number; d: number; tile?: boolean }> = ({ w, d, tile, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <Part geo={brickGeo(w, d, PLATE, tile)} {...p} />
);
/** 圆砖：r = 0.5（1×1）或 1（2×2），h 默认 1.2 */
export const RoundBrick: React.FC<PartProps & { r: number; h?: number }> = ({ r, h = BRICK, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <Part geo={roundGeo(r, h)} {...p} />
);
/** 锥头 */
// nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
export const ConeBrick: React.FC<PartProps & { r: number; h: number }> = ({ r, h, ...p }) => <Part geo={coneGeo(r, h)} {...p} />;
/** 楔形（尾翼）：沿 +x 伸出 */
export const SlopeBrick: React.FC<PartProps & { len: number; h?: number; d?: number }> = ({ len, h, d, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <Part geo={slopeGeo(len, h, d)} {...p} />
);
/** 屋顶斜坡砖：坡面朝 +z */
export const RoofBrick: React.FC<PartProps & { w: number; d: number; h?: number }> = ({ w, d, h, ...p }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <Part geo={roofGeo(w, d, h)} {...p} />
);

/** 一摞砖：colors 从下到上，每层 w×d */
export const BrickStack: React.FC<{ w: number; d: number; colors: BrickColor[]; position?: Vec3; rotation?: Vec3; count?: number }> = ({
  w,
  d,
  colors,
  position = [0, 0, 0],
  rotation,
  count,
}) => (
  <group position={position} rotation={rotation}>
    {colors.slice(0, count ?? colors.length).map((c, i) => (
      <Brick key={i} w={w} d={d} color={c} position={[0, i * BRICK, 0]} />
    ))}
  </group>
);
