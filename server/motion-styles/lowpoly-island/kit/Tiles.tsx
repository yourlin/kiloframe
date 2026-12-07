// 六边形地块：侧柱（土色）+ 0.16 厚的顶帽（草/沙/岩），侧柱顶下沉 0.1 藏进顶帽里（不然会 z-fighting）。
// 地块之间留缝（顶帽半径 .985、侧柱 .97），阴影把缝画暗。升起时自动带水圈、水滴和岸边浪花圈。
import React, { useMemo } from "react";
import * as THREE from "three";
import { useIsland } from "./context";
import { hex2w, HexCell, tileColors } from "./hex";
import { flat, jit } from "./materials";
import { clamp01, hash, riseY, TAU } from "./motion";

const Y0 = -2.4; // 侧柱底（藏在水下）
const GEO = {
  cap: new THREE.CylinderGeometry(0.985, 0.985, 0.16, 6, 1),
  foam: new THREE.RingGeometry(0.99, 1.12, 6, 1, Math.PI / 6),
  splash: new THREE.RingGeometry(1.08, 1.2, 6, 1, Math.PI / 6),
  drop: new THREE.TetrahedronGeometry(0.09, 0),
};
const bodyGeo = new Map<number, THREE.CylinderGeometry>();
const body = (h: number) => {
  const k = Math.round(h * 100);
  let g = bodyGeo.get(k);
  if (!g) {
    g = new THREE.CylinderGeometry(0.97, 0.97, k / 100 - 0.1 - Y0, 6, 1);
    bodyGeo.set(k, g);
  }
  return g;
};
const FOAM_NIGHT = new THREE.Color("#8f9fd0");
const DROP_MAT = new THREE.MeshBasicMaterial({ color: "#f4fdff" });

/** 一块地。s = t − 到位时刻；没有 at 就一直在 */
export const HexTile: React.FC<{ cell: HexCell; i: number }> = ({ cell, i }) => {
  const { t, night } = useIsland();
  const [x, z] = hex2w(cell.q, cell.r);
  const s = cell.at === undefined ? 10 : t - cell.at;
  const big = cell.h > 1.5 ? 1.4 : 1;
  const y = riseY(s, cell.h + 2.6, big);
  const j = (hash(cell.q * 17 + cell.r * 31) - 0.5) * 0.08; // 明度 ±4%
  const { top, side } = tileColors(cell);
  const capM = flat(jit(top, j));
  const sideM = flat(jit(side, j * 0.7));
  const foamM = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false }), []);
  const splM = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false }), []);
  const bt = cell.h - 0.1;
  // 岸边浪花圈：升出水面后淡入，轻轻呼吸
  foamM.color.set("#ffffff").lerp(FOAM_NIGHT, night);
  foamM.opacity = 0.32 * clamp01((s + 0.1) / 0.5) * (0.7 + 0.3 * Math.sin(t * 1.7 + i)) * (1 - 0.45 * night);
  const foamS = 1 + 0.05 * Math.sin(t * 1.3 + i * 1.7);
  // 水花：冲出水面那一刻（到位前 0.12 s）炸开，0.9 s 散完
  const sp = s + 0.12;
  const splashOn = sp > 0 && sp < 0.9;
  splM.opacity = splashOn ? 0.6 * (1 - sp / 0.9) : 0;
  const drops: React.ReactNode[] = [];
  if (splashOn) {
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU + hash(i * 31 + k);
      const v = 1.6 + hash(k * 7 + i) * 1.6;
      const vy = 3.2 + hash(k * 3 + i * 5) * 2.4 * big;
      const yy = vy * sp - (9.8 * sp * sp) / 1.3;
      if (yy < -0.1) continue;
      drops.push(
        <mesh
          key={k}
          geometry={GEO.drop}
          material={DROP_MAT}
          position={[x + Math.cos(a) * (0.9 + v * sp), yy, z + Math.sin(a) * (0.9 + v * sp)]}
          rotation={[sp * 9 + k, sp * 7, 0]}
          scale={1 - sp / 1.1}
        />,
      );
    }
  }
  return (
    <>
      <group position={[x, y ?? 0, z]} visible={y !== null}>
        <mesh geometry={body(cell.h)} material={sideM} position-y={(bt + Y0) / 2} castShadow receiveShadow />
        <mesh geometry={GEO.cap} material={capM} position-y={cell.h - 0.08} castShadow receiveShadow />
      </group>
      <mesh geometry={GEO.foam} material={foamM} rotation-x={-Math.PI / 2} position={[x, 0.07, z]} scale={foamS} visible={s > -0.1} renderOrder={2} />
      <mesh geometry={GEO.splash} material={splM} rotation-x={-Math.PI / 2} position={[x, 0.09, z]} scale={1 + Math.max(0, sp) * 1.3} visible={splashOn} renderOrder={2} />
      {drops}
    </>
  );
};

export const HexTiles: React.FC<{ cells: HexCell[] }> = ({ cells }) => (
  <>
    {cells.map((c, i) => (
      <HexTile key={c.q + "," + c.r} cell={c} i={i} />
    ))}
  </>
);

/** 格子上表面的世界坐标（放道具用）：onCell(cells, q, r) → [x, 顶面高, z] */
export const onCell = (cells: HexCell[], q: number, r: number, dx = 0, dz = 0): [number, number, number] => {
  const c = cells.find((k) => k.q === q && k.r === r);
  const [x, z] = hex2w(q, r);
  return [x + dx, c ? c.h : 0, z + dz];
};
