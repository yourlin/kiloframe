// 素材库 3D 模型 → 全息线框模型：按折边提取线条（EdgesGeometry），按零件节点分组，拆解位移取自模型自带的拆解步骤。
// 只用 three 的几何计算，不建画布；结果交给 Holo.draw，和手写的线框模型一样能扫描、锁定、拆开、实心。
import * as THREE from "three";
import type { WireModelJSON, WirePart, WirePiece } from "./holo";

export type AssetLike = {
  factory: (options?: Record<string, unknown>) => THREE.Object3D;
  card?: { name?: string; parts?: { id: string; name?: string }[] };
};

/**
 * wireFromObject(obj, opts)：
 * - edgeAngle：折边角度阈值（度，默认 25；越小线越多）
 * - maxFaces：实心全息面的上限（默认 6000 个三角形，按比例抽样）
 * - nodes：{零件 id: 节点}，默认取 obj.userData.sculptRuntime.nodes；不在任何节点下的网格归到 "body"
 * - explode：{零件 id: [dx,dy,dz]}，默认把 sculptRuntime.explode 每一步的位移加起来
 */
export function wireFromObject(obj: THREE.Object3D, o: {
  edgeAngle?: number; maxFaces?: number; nodes?: Record<string, THREE.Object3D>; explode?: Record<string, number[]>; name?: string;
} = {}): WireModelJSON {
  const rt = obj.userData?.sculptRuntime ?? {};
  const nodes: Record<string, THREE.Object3D> = o.nodes ?? rt.nodes ?? {};
  obj.updateMatrixWorld(true);
  const nodeOf = new Map<THREE.Object3D, string>();
  for (const [id, n] of Object.entries(nodes)) nodeOf.set(n, id);
  // 拆解位移：局部位移换成世界方向
  const ex: Record<string, number[]> = { ...(o.explode || {}) };
  if (!o.explode) for (const st of rt.explode?.steps ?? []) for (const p of st.parts ?? []) {
    const n = nodes[p.id]; if (!n || !Array.isArray(p.offset)) continue;
    const v = new THREE.Vector3(p.offset[0] ?? 0, p.offset[1] ?? 0, p.offset[2] ?? 0);
    if (n.parent) v.transformDirection(n.parent.matrixWorld).multiplyScalar(new THREE.Vector3(p.offset[0] ?? 0, p.offset[1] ?? 0, p.offset[2] ?? 0).length() * n.parent.matrixWorld.getMaxScaleOnAxis());
    const cur = ex[p.id] || [0, 0, 0];
    ex[p.id] = [cur[0] + v.x, cur[1] + v.y, cur[2] + v.z];
  }
  const groups: Record<string, THREE.Mesh[]> = {};
  let totalTris = 0;
  obj.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    let p: THREE.Object3D | null = mesh, id = "body";
    while (p) { if (nodeOf.has(p)) { id = nodeOf.get(p)!; break; } p = p.parent; }
    (groups[id] ??= []).push(mesh);
    const g = mesh.geometry as THREE.BufferGeometry;
    totalTris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  const keepEvery = Math.max(1, Math.ceil(totalTris / (o.maxFaces ?? 6000)));
  const parts: WirePart[] = [];
  const vtmp = new THREE.Vector3();
  for (const [id, meshes] of Object.entries(groups)) {
    const v: number[] = [], e: number[] = [], q: number[] = [];
    const box = new THREE.Box3();
    for (const mesh of meshes) {
      const geo = mesh.geometry as THREE.BufferGeometry;
      const eg = new THREE.EdgesGeometry(geo, o.edgeAngle ?? 25);
      const pa = eg.attributes.position;
      const base = v.length / 3;
      for (let i = 0; i < pa.count; i++) {
        vtmp.fromBufferAttribute(pa, i).applyMatrix4(mesh.matrixWorld);
        v.push(vtmp.x, vtmp.y, vtmp.z); box.expandByPoint(vtmp);
      }
      for (let i = 0; i < pa.count; i += 2) e.push(base + i, base + i + 1);
      eg.dispose();
      // 实心全息面：三角形写成退化四边形 (a, b, c, c)
      const pos = geo.attributes.position, idx = geo.index;
      const nt = (idx ? idx.count : pos.count) / 3, fb = v.length / 3;
      const map = new Map<number, number>();
      const vid = (k: number) => {
        let r = map.get(k);
        if (r === undefined) { vtmp.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld); v.push(vtmp.x, vtmp.y, vtmp.z); r = fb + map.size; map.set(k, r); }
        return r;
      };
      for (let t = 0; t < nt; t += keepEvery) {
        const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        const A = vid(a), B = vid(b), C = vid(c);
        q.push(A, B, C, C);
      }
    }
    if (!e.length) continue;
    const c = box.getCenter(new THREE.Vector3());
    const piece: WirePiece = { id, v, e, q, explode: ex[id] || [0, 0, 0] };
    parts.push({ id, anchor: [c.x, c.y, box.max.z], center: [c.x, c.y, c.z], pieces: [piece] });
  }
  return { name: o.name || obj.name || "MODEL", parts };
}

/** 素材库模型（model.js 的工厂函数 + asset.json）→ 线框模型。在 useMemo 里调一次 */
export function wireFromAsset(asset: AssetLike, o: Parameters<typeof wireFromObject>[1] = {}): WireModelJSON {
  const obj = asset.factory();
  const m = wireFromObject(obj, { name: asset.card?.name, ...o });
  obj.traverse((x) => { const mesh = x as THREE.Mesh; if (mesh.isMesh) mesh.geometry?.dispose?.(); });
  return m;
}
