// 素材库模型 → 蓝图线稿"装配体"（rig）：换成蓝图画法（平涂 + 外轮廓 + 折边线），
// 按 asset.json 的步骤拆解/合上，零件高亮、虚化（隐藏线）、显隐、额外位姿（转动等），全部由传入的数值决定。
// 不改模型文件本身；姿态每帧从静止位置重新算，不累加。
import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { z } from "zod";
import { BP, LW } from "./theme";
import { EASE } from "./motion";
import { makeEdgeMaterial, makeFillMaterial, makeHullMaterial, makeSweepUniforms, SweepUniforms } from "./shaders";

/** 素材卡（asset.json）里组件库用到的字段 */
export const assetCardSchema = z.object({
  name: z.string(),
  factory: z.string().optional(),
  parts: z.array(z.object({ id: z.string(), name: z.string(), note: z.string().optional() })),
  explode: z
    .object({ steps: z.array(z.object({ label: z.string(), parts: z.array(z.string()) })) })
    .optional(),
  size: z.array(z.number()).optional(),
  units: z.string().optional(),
  up: z.string().optional(),
  forward: z.string().optional(),
});
export type AssetCard = z.infer<typeof assetCardSchema>;

/** 素材库模型：工厂函数 + 素材卡。用 defineAsset() 注册 */
export type BlueprintAsset = {
  id: string;
  factory: (options?: Record<string, unknown>) => THREE.Object3D;
  card: AssetCard;
};
export const defineAsset = (
  id: string,
  factory: (options?: Record<string, unknown>) => THREE.Object3D,
  card: unknown,
): BlueprintAsset => ({ id, factory, card: assetCardSchema.parse(card) });

export type Vec3 = [number, number, number];

/** 每帧的姿态 */
export type BlueprintPose = {
  /**
   * 拆解进度。数字：0 = 装好，步数 = 全拆开，第 i 步在 i~i+1 之间完成（缓入缓出，同 kit-3d 的 explodeAt）；
   * 数组：每一步各自的进度 0~1（已经缓动好，用 explodeTimeline() 生成，可以重叠错开）
   */
  explode?: number | number[];
  /** 零件高亮 0~1：平涂提亮 + 剖面线 + 线条加粗 */
  highlight?: Record<string, number>;
  /** 零件虚化 0~1：变成虚线（隐藏线画法），用来看里面 */
  ghost?: Record<string, number>;
  /** 零件可见度 0~1（不写为 1）：拆下的零件淡出 */
  visible?: Record<string, number>;
  /** 额外位姿：在拆解位置之上再平移（模型单位）/ 设定转角（弧度）。键可以是零件 id，也可以是 sculptRuntime.meshes 里的网格名 */
  transforms?: Record<string, { offset?: Vec3; rotation?: Vec3 }>;
  /** 线稿画出进度 0~1（默认 1 = 全画好） */
  draw?: number;
  /** 平涂扫出进度 0~1（默认跟在线稿后面：(draw-0.35)/0.65） */
  fill?: number;
  /** 线宽倍数（默认按相机距离自动算：缩放^0.65） */
  lineScale?: number;
};

type NodeLook = {
  fills: THREE.ShaderMaterial[];
  hull: THREE.ShaderMaterial | null;
  hulls: THREE.Mesh[];
  edge: LineMaterial;
  bleed: LineMaterial;
};

export type ExplodeStep = { label: string; parts: { id: string; offset: Vec3 }[] };

export type BlueprintRig = {
  asset: BlueprintAsset;
  model: THREE.Object3D;
  nodes: Record<string, THREE.Object3D>;
  /** 零件中文名（素材卡 parts.name），没有时返回 id */
  name: (id: string) => string;
  /** 拆解步骤（offset 来自模型，label 来自素材卡） */
  steps: ExplodeStep[];
  /** 第 i 步的零件 id */
  stepParts: (i: number) => string[];
  /** 装好时整机的包围盒 */
  assembledBox: THREE.Box3;
  /** 全部拆开时的包围盒（取景用，否则拆开后会出画） */
  explodedBox: THREE.Box3;
  /** 模型尺寸（包围盒对角线长） */
  size: number;
  /** 装好时的底面高度（地面网格放在这里） */
  groundY: number;
  /** 线宽 = 基础值时的相机距离 */
  refDist: number;
  sweep: SweepUniforms;
  looks: Record<string, NodeLook>;
  rest: Map<THREE.Object3D, { p: THREE.Vector3; r: THREE.Euler }>;
};

const srgbLum = (c: THREE.Color) => {
  const o = c.getRGB({ r: 0, g: 0, b: 0 } as THREE.RGB, THREE.SRGBColorSpace);
  return 0.3 * o.r + 0.59 * o.g + 0.11 * o.b;
};

const ROOT = "__root";

/** 建 rig：调工厂函数、换蓝图画法。镜头里不要直接调，用 useBlueprint()（它用 useMemo 建、卸载时释放） */
export function createRig(asset: BlueprintAsset, opts: { edgeAngle?: number } = {}): BlueprintRig {
  const model = asset.factory();
  const rt = model.userData?.sculptRuntime ?? {};
  const nodes: Record<string, THREE.Object3D> = { ...(rt.nodes ?? {}) };
  const sweep = makeSweepUniforms();

  model.updateMatrixWorld(true);
  const assembledBox = new THREE.Box3().setFromObject(model);
  const size = assembledBox.getSize(new THREE.Vector3()).length() || 1;

  // 每个网格归到最近的零件节点
  const nodeOf = new Map<THREE.Object3D, string>();
  for (const [id, n] of Object.entries(nodes)) nodeOf.set(n, id);
  const meshesBy: Record<string, THREE.Mesh[]> = {};
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let p: THREE.Object3D | null = m;
    let id = ROOT;
    while (p) {
      if (nodeOf.has(p)) {
        id = nodeOf.get(p)!;
        break;
      }
      p = p.parent;
    }
    (meshesBy[id] ??= []).push(m);
  });
  if (meshesBy[ROOT]) nodes[ROOT] = model;

  const looks: Record<string, NodeLook> = {};
  const hullW = size * 0.0024;
  for (const [id, meshes] of Object.entries(meshesBy)) {
    const tone: Record<string, THREE.ShaderMaterial> = {};
    const fillFor = (lum: number) => {
      const k = lum < 0.3 ? "dark" : lum < 0.65 ? "mid" : "light";
      return (tone[k] ??= makeFillMaterial(
        k === "dark" ? BP.fillDark : k === "mid" ? BP.fillMid : BP.fillLight,
        BP.fillHi,
        BP.line,
        sweep,
      ));
    };
    const L: NodeLook = {
      fills: [],
      hull: null,
      hulls: [],
      edge: makeEdgeMaterial(BP.line, LW.edge, 0.95, sweep),
      bleed: makeEdgeMaterial(BP.line, LW.edge * 3.2, 0.12, sweep),
    };
    for (const m of meshes) {
      const orig = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      const lum = orig?.color ? srgbLum(orig.color) : 0.6;
      m.userData.__bpOrig = m.material;
      m.material = fillFor(lum);
      m.castShadow = false;
      m.receiveShadow = false;
      // 封闭实体才描外轮廓（双面薄片、透明件外扩会盖住零件）
      const solid = !orig?.transparent && (orig?.side ?? THREE.FrontSide) === THREE.FrontSide;
      if (solid) {
        L.hull ??= makeHullMaterial(BP.line, hullW, sweep);
        const hull = new THREE.Mesh(m.geometry, L.hull);
        hull.userData.__bpChild = true;
        m.add(hull);
        L.hulls.push(hull);
      }
      // 折边线 + 一层很淡的宽线（晒图的线微微晕开）
      const lg = new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(m.geometry, opts.edgeAngle ?? 30));
      const res = new THREE.Vector2();
      for (const mat of [L.bleed, L.edge]) {
        const line = new LineSegments2(lg, mat);
        line.computeLineDistances();
        line.userData.__bpChild = true;
        line.onBeforeRender = (renderer) => {
          renderer.getDrawingBufferSize(res);
          mat.resolution.copy(res);
        };
        m.add(line);
      }
    }
    L.fills = Object.values(tone);
    looks[id] = L;
  }

  // 拆解步骤：位移来自模型（sculptRuntime.explode），名称来自素材卡
  const rtSteps: { label?: string; parts?: { id: string; offset: number[] }[] }[] = rt.explode?.steps ?? [];
  const cardSteps = asset.card.explode?.steps ?? [];
  const steps: ExplodeStep[] = rtSteps.map((s, i) => ({
    label: cardSteps[i]?.label ?? s.label ?? `第 ${i + 1} 步`,
    parts: (s.parts ?? [])
      .filter((p) => nodes[p.id] && Array.isArray(p.offset))
      .map((p) => ({ id: p.id, offset: [p.offset[0] ?? 0, p.offset[1] ?? 0, p.offset[2] ?? 0] as Vec3 })),
  }));

  const rest = new Map<THREE.Object3D, { p: THREE.Vector3; r: THREE.Euler }>();
  for (const n of Object.values(nodes)) rest.set(n, { p: n.position.clone(), r: n.rotation.clone() });

  const names = new Map(asset.card.parts.map((p) => [p.id, p.name]));
  const rig: BlueprintRig = {
    asset,
    model,
    nodes,
    name: (id) => names.get(id) ?? id,
    steps,
    stepParts: (i) => steps[i]?.parts.map((p) => p.id) ?? [],
    assembledBox,
    explodedBox: assembledBox.clone(),
    size,
    groundY: assembledBox.min.y,
    refDist: size * 2.6,
    sweep,
    looks,
    rest,
  };
  setExplode(rig, steps.map(() => 1));
  model.updateMatrixWorld(true);
  rig.explodedBox = new THREE.Box3().setFromObject(model);
  setExplode(rig, steps.map(() => 0));
  model.updateMatrixWorld(true);
  return rig;
}

/** 拆解进度（数字或数组）→ 每一步的进度数组 */
export const stepProgress = (rig: BlueprintRig, explode: number | number[] | undefined): number[] =>
  rig.steps.map((_, i) =>
    Array.isArray(explode) ? Math.min(1.1, Math.max(-0.1, explode[i] ?? 0)) : EASE.inOut((explode ?? 0) - i),
  );

const v3 = new THREE.Vector3();
function setExplode(rig: BlueprintRig, prog: number[]) {
  for (const [n, r] of rig.rest) {
    n.position.copy(r.p);
    n.rotation.copy(r.r);
  }
  rig.steps.forEach((s, i) => {
    for (const part of s.parts) {
      const n = rig.nodes[part.id];
      n.position.addScaledVector(v3.fromArray(part.offset), prog[i] ?? 0);
    }
  });
}

const findObj = (rig: BlueprintRig, id: string): THREE.Object3D | undefined =>
  rig.nodes[id] ?? (rig.model.userData?.sculptRuntime?.meshes?.[id] as THREE.Object3D | undefined);

/** 写入一帧的姿态（每帧都要调，姿态从静止位置重新算）。cam 给了就按相机算线宽和画出方向 */
export function applyPose(rig: BlueprintRig, pose: BlueprintPose, cam?: THREE.PerspectiveCamera) {
  setExplode(rig, stepProgress(rig, pose.explode));
  // 额外位姿
  for (const [id, t] of Object.entries(pose.transforms ?? {})) {
    const o = findObj(rig, id);
    if (!o) continue;
    if (!rig.rest.has(o)) rig.rest.set(o, { p: o.position.clone(), r: o.rotation.clone() });
    if (t.offset) o.position.add(v3.fromArray(t.offset));
    if (t.rotation) o.rotation.set(t.rotation[0], t.rotation[1], t.rotation[2]);
  }
  // 画出
  const draw = Math.min(1, Math.max(0, pose.draw ?? 1));
  rig.sweep.uDraw.value = draw;
  rig.sweep.uFill.value = Math.min(1, Math.max(0, pose.fill ?? (draw - 0.35) / 0.65));
  let lineScale = pose.lineScale ?? 1;
  if (cam) {
    // 扫描方向 = 相机的右方向；范围 = 整机包围盒在这个方向上的投影
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
    const b = rig.explodedBox;
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < 8; k++) {
      v3.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z);
      const d = v3.dot(right);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    rig.sweep.uSweepAxis.value.copy(right);
    rig.sweep.uSweepRange.value.set(lo, hi);
    if (pose.lineScale === undefined) {
      const dist = cam.position.distanceTo(rig.assembledBox.getCenter(v3));
      lineScale = Math.pow(rig.refDist / Math.max(1e-4, dist), 0.65);
    }
  }
  lineScale = Math.min(2.2, Math.max(0.55, lineScale));
  // 每个零件的外观
  for (const [id, L] of Object.entries(rig.looks)) {
    const node = rig.nodes[id];
    const vis = Math.min(1, Math.max(0, pose.visible?.[id] ?? 1));
    const g = Math.min(1, Math.max(0, pose.ghost?.[id] ?? 0));
    const h = Math.min(1, Math.max(0, pose.highlight?.[id] ?? 0));
    node.visible = vis > 0.004;
    const fillOp = vis * (1 - g);
    for (const m of L.fills) {
      m.uniforms.uHigh.value = h;
      m.uniforms.uOpacity.value = fillOp;
      m.transparent = fillOp < 0.999;
      m.depthWrite = fillOp > 0.5;
      m.colorWrite = fillOp > 0.004;
    }
    if (L.hull) {
      L.hull.uniforms.uOpacity.value = vis * (1 - g);
      L.hull.transparent = vis * (1 - g) < 0.999;
      for (const hm of L.hulls) hm.visible = g < 0.6;
    }
    const dashed = g > 0.5;
    L.edge.linewidth = LW.edge * lineScale * (1 + 0.55 * h);
    L.edge.opacity = 0.95 * vis * (1 - 0.4 * g);
    L.bleed.linewidth = LW.edge * 3.2 * lineScale * (1 + 0.4 * h);
    L.bleed.opacity = (0.12 + 0.1 * h) * vis * (1 - g);
    for (const lm of [L.edge, L.bleed]) {
      if (lm.dashed !== dashed) lm.dashed = dashed;
      lm.dashSize = rig.size * 0.012;
      lm.gapSize = rig.size * 0.008;
    }
  }
  rig.model.updateMatrixWorld(true);
}

/** 若干零件当前姿态下的包围盒（不给 ids = 整机） */
export function partsBox(rig: BlueprintRig, ids?: string[]) {
  rig.model.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const list = ids?.length ? ids : Object.keys(rig.nodes);
  for (const id of list) {
    const n = rig.nodes[id];
    if (!n) continue;
    n.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData.__bpChild) box.expandByObject(m, false);
    });
  }
  return box;
}

/** 指定拆解进度下若干零件的包围盒（聚焦取景用；会临时改姿态，之后要重新 applyPose，useBlueprint 已处理） */
export function partsBoxAt(rig: BlueprintRig, ids: string[] | undefined, explode: number | number[]) {
  setExplode(rig, stepProgress(rig, explode));
  return partsBox(rig, ids);
}

/** 释放几何体、材质、贴图（卸载时调用） */
export function disposeRig(rig: BlueprintRig) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  rig.model.traverse((o) => {
    const anyO = o as THREE.Mesh;
    if (anyO.geometry) geos.add(anyO.geometry);
    const ms = ([] as THREE.Material[]).concat((anyO.material as THREE.Material | THREE.Material[]) ?? []);
    ms.forEach((m) => m && mats.add(m));
    const orig = anyO.userData?.__bpOrig;
    if (orig) ([] as THREE.Material[]).concat(orig).forEach((m) => m && mats.add(m));
  });
  for (const L of Object.values(rig.looks)) {
    mats.add(L.edge);
    mats.add(L.bleed);
    if (L.hull) mats.add(L.hull);
    L.fills.forEach((m) => mats.add(m));
  }
  for (const m of mats) {
    for (const v of Object.values(m as unknown as Record<string, unknown>)) {
      if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
    }
    m.dispose();
  }
  geos.forEach((g) => g.dispose());
}
