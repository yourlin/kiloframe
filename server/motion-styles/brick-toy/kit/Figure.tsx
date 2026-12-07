// 积木小人：完全用积木拼成（1×1 方砖当腿、2×2 砖当身体、1×1 圆砖当手臂、2×2 圆砖当头盔），
// 不是任何品牌的人仔轮廓。四肢绕髋、肩转动，头可以点、转、歪；什么都不弯、不变形。
import React from "react";
import * as THREE from "three";
import { Brick, Plate, RoundBrick } from "./Bricks.tsx";
import { plastic } from "./bricks";
import { BRICK, BrickColor, PLATE } from "./theme";
import type { Vec3 } from "./motion";

export const HIP = PLATE + 2 * BRICK; // 2.8
export const SHOULDER = HIP + PLATE + 2 * BRICK; // 5.6
export const ARM_L = 3 * BRICK; // 3.6
/** 小人总高（到头盔顶） */
export const FIGURE_H = SHOULDER + PLATE + 2 * BRICK; // 8.4

/** 姿态：角度都是弧度 */
export type Pose = {
  /** 手臂 [前后摆 x（负值向前抬，-2.9 是举过头顶）, 侧抬 z] */
  armL?: [number, number];
  armR?: [number, number];
  /** 腿 [左, 右] 前后摆 */
  legs?: [number, number];
  /** 身体上下（走路起伏、小跳） */
  bob?: number;
  /** 身体前倾 */
  lean?: number;
  /** 坐下 0~1 */
  sit?: number;
  /** 点头（正值低头）、左右看、歪头 */
  nod?: number;
  look?: number;
  tilt?: number;
  /** 眨眼 */
  blink?: boolean;
  /** 天线顶灯亮度（默认 2） */
  glow?: number;
};

/** 走路：phi 是步伐相位；腿摆 ±amp（默认 0.55），手臂 0.6 倍反向，身体上下 0.18 */
export function walkPose(phi: number, amp = 0.55): Pose {
  const s = Math.sin(phi);
  return { legs: [s * amp, -s * amp], armL: [-s * amp * 0.6, 0.06], armR: [s * amp * 0.6, 0.06], bob: Math.abs(Math.cos(phi)) * 0.18 };
}

/** 几个现成的大姿态（定格动画靠姿态说话，每个姿态停几格） */
export const POSES: Record<string, Pose> = {
  stand: {},
  proud: { armL: [-0.15, 2.4], armR: [-0.15, 2.4], nod: -0.45 }, // V 字举手：得意
  alarm: { armL: [-0.5, 2.6], armR: [-0.5, 2.6], nod: -0.3 }, // 双臂上甩：惊慌
  sad: { armL: [-0.25, 0.1], armR: [-0.25, 0.1], nod: 0.35 }, // 低头：难过
  carry: { armL: [-0.95, 0.05], armR: [-0.95, 0.05], nod: 0.25 }, // 端着东西
  cheer: { armL: [-2.9, 0.15], armR: [-2.9, 0.15], nod: -0.2 }, // 双手举过头：开心
  wave: { armR: [-0.2, 2.7], armL: [0, 0.1], nod: -0.1, look: -0.3 },
  think: { armR: [-1.9, 0.5], nod: 0.15, tilt: 0.2 },
};

export type BrickFigureProps = {
  position?: Vec3;
  /** 朝向（绕 y，0 = 面朝 +z） */
  rotY?: number;
  pose?: Pose;
  visible?: boolean;
  /** 身体颜色（默认白色太空服） */
  suit?: BrickColor;
  /** 髋、领、背包的颜色 */
  trim?: BrickColor;
  /** 面罩颜色（深色高光泽） */
  visor?: string;
  /** 胸口三个按钮 */
  buttons?: [BrickColor, BrickColor, BrickColor];
  /** 头顶天线 */
  antenna?: boolean;
  /** 背包 */
  pack?: boolean;
  /** 整体缩放（1 = 标准 8.4 格高） */
  scale?: number;
};

const visorMat = new Map<string, THREE.MeshPhysicalMaterial>();
const eyeMat = new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#d8f0ff", emissiveIntensity: 0.8 });
const tipMat = new THREE.MeshStandardMaterial({ color: "#ff3b30", emissive: "#ff2a1a", emissiveIntensity: 2 });

export const BrickFigure: React.FC<BrickFigureProps> = ({
  position = [0, 0, 0],
  rotY = 0,
  pose = {},
  visible = true,
  suit = "white",
  trim = "lgray",
  visor = "#0f2036",
  buttons = ["red", "yellow", "blue"],
  antenna = true,
  pack = true,
  scale = 1,
}) => {
  const p = pose;
  const sit = p.sit ?? 0;
  const aL = p.armL ?? [0, 0];
  const aR = p.armR ?? [0, 0];
  const legs = p.legs ?? [0, 0];
  if (!visorMat.has(visor))
    visorMat.set(visor, new THREE.MeshPhysicalMaterial({ color: visor, roughness: 0.04, metalness: 0.3, clearcoat: 1, envMapIntensity: 1.8, side: THREE.DoubleSide }));
  const tm = (p.glow ?? 2) === 2 ? tipMat : new THREE.MeshStandardMaterial({ color: "#ff3b30", emissive: "#ff2a1a", emissiveIntensity: p.glow });
  return (
    <group position={position} rotation={[0, rotY, 0]} visible={visible} scale={scale}>
      <group position={[0, (p.bob ?? 0) - sit * (HIP - 0.55), 0]} rotation={[p.lean ?? 0, 0, 0]}>
        {/* 腿：两根 1×1 方砖柱 + 脚板 */}
        {[-0.5, 0.5].map((x, i) => (
          <group key={i} position={[x, HIP, 0]} rotation={[legs[i] - sit * 1.45, 0, 0]}>
            <Brick w={1} d={1} color={suit} position={[0, -HIP + PLATE, 0]} />
            <Brick w={1} d={1} color={suit} position={[0, -HIP + PLATE + BRICK, 0]} />
            <Plate w={1} d={2} color="dgray" position={[0, -HIP, 0.3]} />
          </group>
        ))}
        <Plate w={2} d={2} color={trim} position={[0, HIP, 0]} />
        <Brick w={2} d={2} color={suit} position={[0, HIP + PLATE, 0]} />
        <Brick w={2} d={2} color={suit} position={[0, HIP + PLATE + BRICK, 0]} />
        {buttons.map((c, i) => (
          <mesh key={i} material={plastic(c)} position={[(i - 1) * 0.45, HIP + PLATE + BRICK * 1.45, 1.03]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.16, 0.1, 20]} />
          </mesh>
        ))}
        {pack ? <Brick w={2} d={1} color={trim} position={[0, HIP + PLATE + 0.2, -1.5]} /> : null}
        {/* 手臂：三节 1×1 圆砖，绕肩转 */}
        {[-1.5, 1.5].map((x, i) => {
          const a = i === 0 ? aL : aR;
          return (
            <group key={i} position={[x, SHOULDER - 0.1, 0]} rotation={[a[0], 0, i === 0 ? -a[1] : a[1]]}>
              {[0, 1, 2].map((k) => (
                <RoundBrick key={k} r={0.5} color={suit} position={[0, -ARM_L + k * BRICK, 0]} />
              ))}
            </group>
          );
        })}
        <Plate w={2} d={2} color={trim} position={[0, SHOULDER, 0]} />
        {/* 头：2×2 圆砖头盔 + 弧形面罩（开口圆柱片，不用球面片）+ 发光眼睛 + 天线 */}
        <group position={[0, SHOULDER + PLATE, 0]} rotation={[p.nod ?? 0, p.look ?? 0, p.tilt ?? 0]}>
          <RoundBrick r={1} h={BRICK * 2} color={suit} scale={[1.12, 1, 1.12]} />
          <mesh position={[0, BRICK, 0]} material={visorMat.get(visor)}>
            <cylinderGeometry args={[1.17, 1.17, 1.45, 40, 1, true, -1.0, 2.0]} />
          </mesh>
          {[-0.3, 0.3].map((ex, i) => (
            <mesh key={i} position={[ex * 1.3, BRICK * 1.05, 1.2]} scale={[1, p.blink ? 0.15 : 1, 1]} material={eyeMat}>
              <sphereGeometry args={[0.16, 16, 12]} />
            </mesh>
          ))}
          {antenna ? (
            <>
              <mesh position={[1.35, BRICK * 1.9, -0.2]} rotation={[0, 0, -0.5]} material={plastic("lgray")} castShadow>
                <cylinderGeometry args={[0.05, 0.05, 1.4, 8]} />
              </mesh>
              <mesh position={[1.7, BRICK * 1.9 + 0.62, -0.2]} material={tm}>
                <sphereGeometry args={[0.18, 16, 12]} />
              </mesh>
            </>
          ) : null}
        </group>
      </group>
    </group>
  );
};

/**
 * 小人手的位置（世界坐标），用来让积木从手里飞出、让小人端着东西。
 * hold = "up" 双手举过头顶（抛砖），"front" 端在胸前（carry 姿态），"down" 垂手。
 */
export function figureHands(position: Vec3, rotY = 0, hold: "up" | "front" | "down" = "up", scale = 1): Vec3 {
  const f = { up: [0.4, 9.6], front: [2.4, 3.6], down: [0.3, 2.2] }[hold];
  return [position[0] + Math.sin(rotY) * f[0] * scale, position[1] + f[1] * scale, position[2] + Math.cos(rotY) * f[0] * scale];
}

/** 眨眼：每 37 个定格（12fps）眨一次 */
export const blinkAt = (t: number) => Math.floor(t * 12) % 37 === 0;

