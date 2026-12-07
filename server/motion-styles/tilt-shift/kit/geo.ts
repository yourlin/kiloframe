// 几何构建器：把成千上万个盒子/面片合并成一个 BufferGeometry（一次 draw call）。
// 属性：position / normal / color / uv（立面坐标：u = 沿立面米数，v = 离地高度；非立面 u=-1）/ wp（开间宽、层高、窗型*1000+种子）
import * as THREE from "three";

type V3 = [number, number, number];
type Col = string | THREE.Color;
const _c = new THREE.Color();

export class GB {
  p: number[] = []; n: number[] = []; c: number[] = []; uv: number[] = []; wp: number[] = [];
  col(hex: Col) { return hex instanceof THREE.Color ? hex : _c.set(hex).clone(); }
  /** 四边形 a,b,c,d 逆时针（从外面看） */
  quad(a: V3, b: V3, c: V3, d: V3, nrm: V3, col: Col, uvs: [number, number][] | null = null, wp: V3 = [0, 0, 0]) {
    const C = this.col(col), U = uvs || [[-1, -1], [-1, -1], [-1, -1], [-1, -1]], P = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const v = P[i];
      this.p.push(v[0], v[1], v[2]); this.n.push(nrm[0], nrm[1], nrm[2]);
      this.c.push(C.r, C.g, C.b); this.uv.push(U[i][0], U[i][1]); this.wp.push(wp[0], wp[1], wp[2]);
    }
  }
  tri(a: V3, b: V3, c: V3, nrm: V3, col: Col) {
    const C = this.col(col);
    for (const v of [a, b, c]) { this.p.push(...v); this.n.push(...nrm); this.c.push(C.r, C.g, C.b); this.uv.push(-1, -1); this.wp.push(0, 0, 0); }
  }
  /** 轴对齐盒子；facade=true 时墙面带立面 uv（着色器开窗） */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, wall: Col, roof: Col = wall, o: { facade?: boolean; wp?: V3; noSides?: boolean; noTop?: boolean } = {}) {
    const W = this.col(wall), R = this.col(roof), wp = o.wp || [0, 0, 0], fac = !!o.facade;
    const fu = (u0: number, u1: number): [number, number][] | null => (fac ? [[u0, y0], [u1, y0], [u1, y1], [u0, y1]] : null);
    const dx = x1 - x0, dz = z1 - z0;
    if (!o.noSides) {
      this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], W, fu(0, dx), wp);
      this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], W, fu(0, dx), wp);
      this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], W, fu(0, dz), wp);
      this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], W, fu(0, dz), wp);
    }
    if (!o.noTop) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], R);
  }
  /** 水平面片 */
  flat(x0: number, x1: number, z0: number, z1: number, y: number, col: Col) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], col);
  }
  /** 人字屋顶（屋脊沿 x） */
  gable(x0: number, x1: number, z0: number, z1: number, y0: number, h: number, col: Col, wallCol: Col) {
    const zm = (z0 + z1) / 2, yt = y0 + h, sl = Math.hypot(h, (z1 - z0) / 2), ny = (z1 - z0) / 2 / sl, nz = h / sl;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, yt, zm], [x0, yt, zm], [0, ny, nz], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, yt, zm], [x1, yt, zm], [0, ny, -nz], col);
    this.tri([x1, y0, z1], [x1, y0, z0], [x1, yt, zm], [1, 0, 0], wallCol);
    this.tri([x0, y0, z0], [x0, y0, z1], [x0, yt, zm], [-1, 0, 0], wallCol);
  }
  /** 竖直圆柱 */
  cyl(x: number, z: number, r: number, y0: number, y1: number, col: Col, seg = 10, top = true) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const p0 = [x + Math.cos(a0) * r, z + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, z + Math.sin(a1) * r];
      this.quad([p1[0], y0, p1[1]], [p0[0], y0, p0[1]], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [Math.cos(am), 0, Math.sin(am)], col);
      if (top) this.tri([x, y1, z], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]], [0, 1, 0], col);
    }
  }
  /** 地面椭圆片（池塘、花坛） */
  disc(x: number, z: number, rx: number, rz: number, y: number, col: Col, seg = 40) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      this.tri([x, y, z], [x + Math.cos(a1) * rx, y, z + Math.sin(a1) * rz], [x + Math.cos(a0) * rx, y, z + Math.sin(a0) * rz], [0, 1, 0], col);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("wp", new THREE.Float32BufferAttribute(this.wp, 3));
    g.computeBoundingSphere();
    return g;
  }
}
