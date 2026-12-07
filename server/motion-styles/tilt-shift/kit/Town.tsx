// 小城的静态部分：地面、建筑、标线、草地、树、路灯光池、红绿灯。
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { buildingMaterial, CURB, TownData } from "./town-data";
import { mulberry } from "./lib";
import { TS } from "./theme";
import { lightState, Signals } from "./traffic";
import { useStage } from "./Stage";

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();

export type TownProps = {
  town: TownData;
  /** 红绿灯配时和城市时钟（不传就不画信号灯颜色） */
  signals?: Signals;
  clock?: number;
};

export const Town: React.FC<TownProps> = ({ town, signals, clock = 0 }) => {
  const { night } = useStage();
  const M = useMemo(() => {
    const bm = buildingMaterial();
    const std = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    const markM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const grassM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: TS.asphalt, roughness: 0.92 }));
    ground.receiveShadow = true;
    const bld = new THREE.Mesh(town.geo.bld, bm), plain = new THREE.Mesh(town.geo.plain, std), mark = new THREE.Mesh(town.geo.mark, markM), grass = new THREE.Mesh(town.geo.grass, grassM);
    for (const o of [bld, plain]) { o.castShadow = true; o.receiveShadow = true; }
    mark.receiveShadow = true; grass.receiveShadow = true;
    // 树：树干 + 圆树冠（饱和的绿）
    const R = mulberry(5);
    const nT = town.trees.length;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: "#6b5440", roughness: 0.9 }), nT);
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), nT);
    const GREEN = ["#4f9a34", "#62a83c", "#3f8a3a", "#78b443", "#5a9e48", "#8cbf4a"];
    town.trees.forEach(([x, y, z, h], i) => {
      _q.identity(); _p.set(x, y, z); _s.set(1, h * 0.45, 1); _m.compose(_p, _q, _s); trunk.setMatrixAt(i, _m);
      const r = h * 0.32; _p.set(x, y + h * 0.62, z); _s.set(r, r * 0.95, r); _m.compose(_p, _q, _s); crown.setMatrixAt(i, _m);
      crown.setColorAt(i, _c.set(GREEN[Math.floor(R() * GREEN.length)]));
    });
    for (const o of [trunk, crown]) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
    // 路灯：灯杆 + 地面暖色光池（夜间可见）
    const nL = town.lamps.length;
    const pole = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 6, 0.16).translate(0, 3, 0), new THREE.MeshStandardMaterial({ color: "#5d6266", roughness: 0.6 }), nL);
    const headMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.18, 0.3).translate(0, 6, 0), headMat, nL);
    const poolTex = (() => {
      const d = new Uint8Array(64 * 64 * 4);
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const r = Math.hypot(x - 31.5, y - 31.5) / 32; const a = Math.max(0, 1 - r) ** 2; const i = (y * 64 + x) * 4; d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = a * 255; }
      const t = new THREE.DataTexture(d, 64, 64); t.needsUpdate = true; return t;
    })();
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: "#ffb35c", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(18, 18).rotateX(-Math.PI / 2), poolMat, nL);
    town.lamps.forEach(([x, z], i) => {
      _q.identity(); _s.set(1, 1, 1); _p.set(x, CURB, z); _m.compose(_p, _q, _s); pole.setMatrixAt(i, _m); head.setMatrixAt(i, _m);
      _p.set(x, 0.05, z); _m.compose(_p, _q, _s); pool.setMatrixAt(i, _m);
    });
    pole.castShadow = true;
    for (const o of [pole, head, pool]) o.frustumCulled = false;
    pool.renderOrder = 3;
    // 红绿灯：每个路口四根，灯头一颗发光球
    const TL: { X: number; Z: number; x: number; z: number; ns: boolean }[] = [];
    for (const { X, Z } of town.crossings) {
      const hx = town.avW(X) / 2, hz = town.stW(Z) / 2;
      TL.push({ X, Z, x: X - hx, z: Z - hz, ns: true }, { X, Z, x: X + hx, z: Z + hz, ns: true }, { X, Z, x: X + hx, z: Z - hz, ns: false }, { X, Z, x: X - hx, z: Z + hz, ns: false });
    }
    const tpole = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 5.6, 0.2).translate(0, 2.8, 0), new THREE.MeshStandardMaterial({ color: "#3a3e42", roughness: 0.6 }), TL.length);
    const tlamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }), TL.length);
    TL.forEach((L, i) => { _q.identity(); _s.set(1, 1, 1); _p.set(L.x, CURB, L.z); _m.compose(_p, _q, _s); tpole.setMatrixAt(i, _m); _p.set(L.x, 5.6, L.z); _m.compose(_p, _q, _s); tlamp.setMatrixAt(i, _m); tlamp.setColorAt(i, _c.set("#333")); });
    tpole.castShadow = true;
    for (const o of [tpole, tlamp]) o.frustumCulled = false;
    const group = new THREE.Group();
    group.add(ground, bld, plain, mark, grass, trunk, crown, pole, head, pool, tpole, tlamp);
    return { group, headMat, poolMat, tlamp, TL, mats: [bm, std, markM, grassM] };
  }, [town]);
  useEffect(() => () => { M.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry && !Object.values(town.geo).includes(m.geometry as THREE.BufferGeometry)) m.geometry.dispose(); }); }, [M, town]);

  M.headMat.color.setRGB(1, 0.62, 0.3).multiplyScalar(0.25 + 6 * night);
  M.poolMat.opacity = night * 0.22;
  if (signals) {
    const I = 0.9 + 1.5 * night;
    const cG = new THREE.Color(0.1, 1.6, 0.5).multiplyScalar(I), cY = new THREE.Color(1.8, 1, 0.1).multiplyScalar(I), cR = new THREE.Color(1.8, 0.1, 0.08).multiplyScalar(I);
    M.TL.forEach((L, i) => { const s = lightState(signals, L.X, L.Z, L.ns, clock); M.tlamp.setColorAt(i, s === 0 ? cG : s === 1 ? cY : cR); });
    if (M.tlamp.instanceColor) M.tlamp.instanceColor.needsUpdate = true;
  }
  return <primitive object={M.group} />;
};
