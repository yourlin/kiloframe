// 镜头里用素材库模型的唯一入口：建 rig（useMemo 调工厂函数，卸载时释放）、
// 每帧写入姿态和相机，再提供"零件 → 屏幕坐标"的投影（标注、引线、尺寸线都用它）。
// 顺序固定为：建模 → 姿态 → 相机 → 投影，所以标注总是对得上当帧的零件位置。
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useVideoConfig } from "remotion";
import { applyCamSpec, CamSpec } from "./camera";
import {
  applyPose,
  BlueprintAsset,
  BlueprintPose,
  BlueprintRig,
  createRig,
  disposeRig,
  partsBox,
  Vec3,
} from "./rig";

export type ScreenPoint = { x: number; y: number; visible: boolean };

/** 零件上取哪个点：包围盒中心、某个面的中心，或者包围盒里的相对位置 [u,v,w]（0~1） */
export type Anchor = "center" | "top" | "bottom" | "left" | "right" | "front" | "back" | Vec3;

const ANCHORS: Record<string, Vec3> = {
  center: [0.5, 0.5, 0.5],
  top: [0.5, 1, 0.5],
  bottom: [0.5, 0, 0.5],
  left: [0, 0.5, 0.5],
  right: [1, 0.5, 0.5],
  front: [0.5, 0.5, 1],
  back: [0.5, 0.5, 0],
};

export type PaperView = { x: number; y: number; zoom: number };

export type UseBlueprintOpts = {
  /** 相机：CamSpec，或者用 rig 算（比如 rig => focusBox(partsBoxAt(rig, ids, 8), {...})） */
  camera: CamSpec | ((rig: BlueprintRig) => CamSpec);
  /** 这一帧的姿态，或者用 rig 算（比如要 explodeTimeline(rig, ...)、rig.stepParts(i)） */
  pose?: BlueprintPose | ((rig: BlueprintRig) => BlueprintPose);
  /** 折边角度阈值（度，默认 30）：越小线越多 */
  edgeAngle?: number;
};

export type Blueprint = {
  rig: BlueprintRig;
  cam: THREE.PerspectiveCamera;
  camSpec: CamSpec;
  pose: BlueprintPose;
  width: number;
  height: number;
  /** 纸面跟着相机轻微移动（眼睛在图纸上移动的感觉） */
  paperView: PaperView;
  /** 零件（或几个零件合起来）在画面上的位置（像素） */
  point: (ids: string | string[], anchor?: Anchor) => ScreenPoint;
  /** 任意模型坐标点在画面上的位置 */
  project: (p: Vec3 | THREE.Vector3) => ScreenPoint;
  /** 零件当前的包围盒 */
  box: (ids?: string[]) => THREE.Box3;
  /** 零件中文名 */
  name: (id: string) => string;
};

export function useBlueprint(asset: BlueprintAsset, opts: UseBlueprintOpts): Blueprint {
  const { width, height } = useVideoConfig();
  const rig = useMemo(() => createRig(asset, { edgeAngle: opts.edgeAngle }), [asset, opts.edgeAngle]);
  useEffect(() => () => disposeRig(rig), [rig]);
  const cam = useMemo(() => new THREE.PerspectiveCamera(), []);

  const pose = typeof opts.pose === "function" ? opts.pose(rig) : (opts.pose ?? {});
  const camSpec = typeof opts.camera === "function" ? opts.camera(rig) : opts.camera;
  applyCamSpec(cam, camSpec, width, height);
  applyPose(rig, pose, cam);

  const project = (p: Vec3 | THREE.Vector3): ScreenPoint => {
    const v = Array.isArray(p) ? new THREE.Vector3(...p) : p.clone();
    const q = v.project(cam);
    return {
      x: ((q.x + 1) / 2) * width,
      y: ((1 - q.y) / 2) * height,
      visible: q.z > -1 && q.z < 1 && Math.abs(q.x) <= 1.05 && Math.abs(q.y) <= 1.05,
    };
  };
  const point = (ids: string | string[], anchor: Anchor = "center") => {
    const b = partsBox(rig, ([] as string[]).concat(ids));
    if (b.isEmpty()) return { x: width / 2, y: height / 2, visible: false };
    const a = Array.isArray(anchor) ? anchor : ANCHORS[anchor];
    return project(
      new THREE.Vector3(
        b.min.x + (b.max.x - b.min.x) * a[0],
        b.min.y + (b.max.y - b.min.y) * a[1],
        b.min.z + (b.max.z - b.min.z) * a[2],
      ),
    );
  };
  const zoom = rig.refDist / camSpec.dist;
  const paperView = {
    x: 1600 + camSpec.az * 5,
    y: 1100 - (camSpec.el - 20) * 6,
    zoom: 0.8 * Math.pow(zoom, 0.25),
  };
  return {
    rig,
    cam,
    camSpec,
    pose,
    width,
    height,
    paperView,
    point,
    project,
    box: (ids) => partsBox(rig, ids),
    name: rig.name,
  };
}

