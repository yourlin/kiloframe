// 3D 素材（可选）：素材库的 three.js 模型放在纸上，按瑞士排版的规矩画——白纸、墨线、平涂，没有光影；正交相机；
// 机位只在拍上动（yaw/pitch 用 snap/track 算）或线性慢转；拆解按步数（explodeAt）；高亮的零件是唯一用信号色的东西。
// 只在用到模型的镜头里 import 这个文件（import { ModelPlate } from "../../kit/swiss-motion/Model"），工程才会走 3D 渲染。
import React, { useMemo } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { applyLook, explodeAt, explodedBox } from "../../lib/kit-3d";
import { SW, useTheme } from "./theme";

export type ModelPlateProps = {
  /** 素材库 model.js 的工厂函数（createXxxModel），或已经建好的 Object3D */
  model: THREE.Object3D | (() => THREE.Object3D);
  /** 画布在所在坐标系里的位置和大小（像素；放在 Paper 里就是作品局部坐标） */
  x?: number;
  y?: number;
  w: number;
  h: number;
  /** 画法：line 线稿加平涂（默认，最像瑞士排版）、toon 卡通着色、clay 素模、pbr 原样 */
  look?: "line" | "toon" | "clay" | "pbr";
  /** 水平转角（度，绕竖轴；用 snap/track 按拍算，或线性慢转）默认 −35 */
  yaw?: number;
  /** 俯仰角（度，向下看为正）默认 24 */
  pitch?: number;
  /** 1 = 模型（按 fit 的包围盒、任何转角）刚好装满画布，默认 0.92 */
  zoom?: number;
  /** 拆解进度：0 装好，n 第 n 步拆完（explodeAt 的 t） */
  explode?: number;
  /** 取景按装好的（model）还是全拆开的（exploded）包围盒；要拆解就用 exploded，不然拆开后出画 */
  fit?: "model" | "exploded";
  /** 线稿的平涂色（默认纸白）和线色（默认墨） */
  fill?: string;
  line?: string;
  /** 线宽（像素），默认 1.5 */
  lineWidth?: number;
  /** 高亮的零件（sculptRuntime.nodes 的键）：平涂成信号色。给 `{ id, mix }` 可以让颜色在 0.25 秒里渐变过去（mix 用 snap 算），不要一帧变色 */
  highlight?: (string | { id: string; mix: number })[];
  /** 每帧对模型做姿态（转动曲轴、摆臂）：按 useCurrentFrame 算出来再设，不要累加 */
  pose?: (model: THREE.Object3D) => void;
  /** 画布底色，默认透明（露出下面的纸） */
  background?: string;
};

const deg = (d: number) => (d * Math.PI) / 180;

/** 每次渲染把正交相机摆到位（Remotion 里不用 useFrame，渲染时同步即可）。
 *  取景按包围盒：水平半径 rxz（绕竖轴转一圈都不出画）、半高 hy，按俯仰角算出需要的视野，zoom = 1 刚好装满短边 */
const Rig: React.FC<{ center: THREE.Vector3; rxz: number; hy: number; yaw: number; pitch: number; zoom: number; aspect: number }> = ({
  center, rxz, hy, yaw, pitch, zoom, aspect,
}) => {
  const camera = useThree((s) => s.camera) as THREE.OrthographicCamera & { manual?: boolean };
  camera.manual = true; // 不让 R3F 按画布尺寸重设视锥，取景由这里按包围盒算
  const p = deg(pitch);
  const needW = rxz; // 水平方向：任何转角下都装得下
  const needH = hy * Math.cos(p) + rxz * Math.sin(p); // 俯视时上下还要看到顶面和底面
  const V = Math.max(needW / aspect, needH) / Math.max(0.05, zoom); // 视野半高
  const dir = new THREE.Vector3(Math.sin(deg(yaw)) * Math.cos(p), Math.sin(p), Math.cos(deg(yaw)) * Math.cos(p));
  const radius = Math.hypot(rxz, hy);
  camera.position.copy(center).addScaledVector(dir, radius * 6);
  camera.up.set(0, 1, 0);
  camera.lookAt(center);
  camera.left = -V * aspect;
  camera.right = V * aspect;
  camera.top = V;
  camera.bottom = -V;
  camera.near = 0.01;
  camera.far = radius * 20;
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return null;
};

export const ModelPlate: React.FC<ModelPlateProps> = ({
  model, x = 0, y = 0, w, h, look = "line", yaw = -35, pitch = 24, zoom = 0.92, explode = 0, fit = "model", fill, line, lineWidth = 1.5,
  highlight, pose, background,
}) => {
  const th = useTheme();
  const fillColor = fill ?? SW.paper;
  const lineColor = line ?? th.ink;
  // 建模型、换画法：只做一次
  const obj = useMemo(() => {
    const m = typeof model === "function" ? model() : model;
    applyLook(m, look, {
      fill: look === "line" ? fillColor : undefined, line: lineColor, width: lineWidth, palette: [fillColor, SW.second, SW.mute, lineColor],
      outline: lineColor, color: SW.second,
    });
    m.traverse((o: any) => {  // 记住平涂色，高亮后能恢复
      if (o.isMesh && o.material?.color && !o.userData.__flat) o.userData.__flat = o.material.color.clone();
    });
    return m;
  }, [model, look, fillColor, lineColor, lineWidth]);
  // 取景：包围盒（装好的或全拆开的）
  const frame = useMemo(() => {
    const box = fit === "exploded" ? explodedBox(obj) : (obj.updateMatrixWorld(true), new THREE.Box3().setFromObject(obj));
    const c = box.getCenter(new THREE.Vector3());
    const rxz = Math.max(1e-3, Math.hypot(box.max.x - c.x, box.max.z - c.z));
    const hy = Math.max(1e-3, (box.max.y - box.min.y) / 2);
    return { center: c, rxz, hy };
  }, [obj, fit]);
  // 这一帧的姿态：拆解、自定义姿态、高亮
  explodeAt(obj, explode);
  pose?.(obj);
  const nodes = (obj.userData.sculptRuntime?.nodes || {}) as Record<string, THREE.Object3D>;
  const hot = new Map<THREE.Object3D, number>();
  for (const h of highlight || []) {
    const id = typeof h === "string" ? h : h.id;
    const mix = typeof h === "string" ? 1 : Math.max(0, Math.min(1, h.mix));
    if (mix > 0) nodes[id]?.traverse((o: any) => o.isMesh && hot.set(o, Math.max(mix, hot.get(o) ?? 0)));
  }
  const signal = new THREE.Color(th.signal);
  obj.traverse((o: any) => {
    if (o.isMesh && o.userData.__flat && o.material?.color) o.material.color.copy(o.userData.__flat).lerp(signal, hot.get(o) ?? 0);
  });
  obj.updateMatrixWorld(true);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h, background: background ?? "transparent", overflow: "hidden" }}>
      <ThreeCanvas width={w} height={h} orthographic flat linear gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
        style={{ position: "absolute", inset: 0 }}>
        <Rig center={frame.center} rxz={frame.rxz} hy={frame.hy} yaw={yaw} pitch={pitch} zoom={zoom} aspect={w / h} />
        <ambientLight intensity={look === "line" ? 1 : 0.9} />
        <directionalLight position={[3, 6, 4]} intensity={look === "line" ? 0 : 1.1} />
        <primitive object={obj} />
      </ThreeCanvas>
    </div>
  );
};
