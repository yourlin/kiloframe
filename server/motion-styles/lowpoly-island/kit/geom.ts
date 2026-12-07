// 几何件：双坡屋顶（三棱柱）、山墙、三角帆、海鸥翅膀、光带网格。都是低面数，配 flatShading。
import * as THREE from "three";

const fromVerts = (v: number[]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
};

/** 双坡屋顶坡面：沿 x 的屋脊，宽 w、深 d、高 h，挑檐 over */
export const gableGeo = (w: number, d: number, h: number, over = 0.08) => {
  const W = w / 2 + over;
  const D = d / 2 + over;
  return fromVerts([
    -W, 0, -D, W, 0, -D, W, h, 0, -W, 0, -D, W, h, 0, -W, h, 0,
    -W, 0, D, -W, h, 0, W, h, 0, -W, 0, D, W, h, 0, W, 0, D,
    -W, 0, -D, -W, 0, D, W, 0, D, -W, 0, -D, W, 0, D, W, 0, -D,
  ]);
};

/** 山墙（两端三角，和墙同色） */
export const gableEndsGeo = (w: number, d: number, h: number) => {
  const W = w / 2;
  const D = d / 2;
  return fromVerts([W, 0, -D, W, 0, D, W, h, 0, -W, 0, D, -W, 0, -D, -W, h, 0]);
};

/** 三角帆（双面） */
export const sailGeo = () => fromVerts([0, 0, 0, -0.5, 0, 0, 0, 0.72, 0, 0, 0, 0, 0, 0.72, 0, -0.5, 0, 0]);

/** 海鸥翅膀（一片三角） */
export const wingGeo = () => fromVerts([0, 0, -0.06, 0, 0, 0.06, 0.34, 0, 0]);

/** 船体：压窄船头的方盒 */
export const hullGeo = () => {
  const g = new THREE.BoxGeometry(0.95, 0.24, 0.42, 2, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    if (x > 0.3) p.setZ(i, p.getZ(i) * 0.15);
    if (p.getY(i) < 0) p.setZ(i, p.getZ(i) * 0.7);
  }
  g.computeVertexNormals();
  return g;
};

/** 光带网格：沿 +x 长 L，横向属性 across ∈ [−1, 1]，宽度随距离变宽（0.3 + 0.1x） */
export const beamGeo = (L: number) => {
  const g = new THREE.BufferGeometry();
  const P: number[] = [];
  const A: number[] = [];
  const I: number[] = [];
  const NX = 24;
  const NY = 8;
  for (let i = 0; i <= NX; i++)
    for (let j = 0; j <= NY; j++) {
      const x = L * Math.pow(i / NX, 1.3);
      const a = (j / NY) * 2 - 1;
      const w = 0.3 + x * 0.1;
      P.push(x, (a * w) / 2, 0);
      A.push(a);
    }
  for (let i = 0; i < NX; i++)
    for (let j = 0; j < NY; j++) {
      const k = i * (NY + 1) + j;
      I.push(k, k + NY + 1, k + 1, k + 1, k + NY + 1, k + NY + 2);
    }
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("across", new THREE.Float32BufferAttribute(A, 1));
  g.setIndex(I);
  return g;
};
