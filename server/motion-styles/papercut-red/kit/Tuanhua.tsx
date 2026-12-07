// 团花：只设计一个 45° 楔形（片坐标，半径 TR = 400，原点 = 纸中心），再按 D4 镜像 8 份。
// 中圈阳刻（整带剪空、只留红线网 + 灯笼 + 如意卷），内外圈阴刻（红面上剪孔），外缘 16 瓣花边 + 细锯齿。
import React from "react";
import { Pt, Mat, TAU, curve, matStr, pol, toD, circleD } from "./geom";
import { along, crescentPts, plum, sawRow, taperD } from "./motifs";
import { Add, AddLine, Cut, InvertInk, Piece, usePaperId } from "./Paper";
import { PAL } from "./theme";

export const TR = 400;
const Q = Math.PI / 4;
/** 外轮廓半径（16 瓣花边） */
export const outerR = (a: number) => TR * (0.9 + 0.1 * Math.pow(Math.abs(Math.cos(a * 8)), 0.6));
export const wedgePoly = (m = 0.012): Pt[] => { const pts: Pt[] = [[0, 0]]; for (let i = 0; i <= 90; i++) { const a = -m + ((Q + 2 * m) * i) / 90; pts.push(pol(outerR(a), a)); } return pts; };
/** 折好的三角（楔形所在的那一块纸）：(0,0)-(TR,0)-(TR,TR) */
export const TRI: Pt[] = [[0, 0], [TR, 0], [TR, TR]];
export const outlineD = () => { const p: Pt[] = []; for (let i = 0; i < 256; i++) { const a = (i / 256) * TAU; p.push(pol(outerR(a), a)); } return toD(p); };

type Op = { k: "add" | "cut"; d: string } | { k: "line"; d: string; w: number };
const arcPts = (r: number, a0: number, a1: number, n = 24): Pt[] => { const o: Pt[] = []; for (let i = 0; i <= n; i++) o.push(pol(r, a0 + ((a1 - a0) * i) / n)); return o; };
let OPS: Op[] | null = null;
/** 楔形里的全部剪纹（顺序执行） */
export function wedgeOps(): Op[] {
  if (OPS) return OPS;
  const R = TR, mid = Q / 2, o: Op[] = [];
  const cut = (d: string) => o.push({ k: "cut", d }), add = (d: string) => o.push({ k: "add", d }), line = (d: string, w: number) => o.push({ k: "line", d, w });
  // 花心：花瓣孔 + 中心孔 + 小圆孔 + 月牙 + 锯齿圈
  const PP = (u: number, v: number) => `${(Math.cos(mid) * u - Math.sin(mid) * v).toFixed(2)} ${(Math.sin(mid) * u + Math.cos(mid) * v).toFixed(2)}`;
  cut(`M${PP(R * 0.045, 0)}Q${PP(R * 0.12, R * 0.075)} ${PP(R * 0.21, 0)}Q${PP(R * 0.12, -R * 0.075)} ${PP(R * 0.045, 0)}Z`);
  cut(circleD(0, 0, R * 0.026));
  for (const a of [Q * 0.18, Q * 0.82]) { const p = pol(R * 0.16, a); cut(circleD(p[0], p[1], R * 0.018)); }
  cut(toD(crescentPts(0, 0, R * 0.29, mid - 0.32, mid + 0.32, R * 0.05, 16)));
  for (const a of [0, Q]) cut(toD(crescentPts(0, 0, R * 0.29, a - 0.12, a + 0.12, R * 0.03, 8)));
  cut(sawRow(curve([pol(R * 0.335, -0.02), pol(R * 0.335, mid), pol(R * 0.335, Q + 0.02)], false, 2), R * 0.045, R * 0.02, -1, 0.72));
  // 中圈：整带剪空，再留红线（阳刻）
  const r0 = R * 0.38, r1 = R * 0.69;
  cut(toD(arcPts(r0, -0.05, Q + 0.05).concat(arcPts(r1, Q + 0.05, -0.05))));
  line(toD(arcPts(r0 + R * 0.006, -0.05, Q + 0.05), false), R * 0.016);
  line(toD(arcPts(r1 - R * 0.006, -0.05, Q + 0.05), false), R * 0.016);
  for (const [r, s] of [[r0 + R * 0.012, 1], [r1 - R * 0.012, -1]] as const) {
    const S = along(arcPts(r, -0.03, Q + 0.03, 40), R * 0.03);
    let d = "";
    for (let i = 0; i < S.length - 1; i++) { const A = S[i], B = S[i + 1], m: Pt = [(A.x + B.x) / 2, (A.y + B.y) / 2], dd = Math.hypot(m[0], m[1]); d += toD([[A.x, A.y], [B.x, B.y], [m[0] + (m[0] / dd) * s * R * 0.032, m[1] + (m[1] / dd) * s * R * 0.032]]); }
    add(d);
  }
  // 折线上的如意云卷（镜像后成对）
  for (const [a, dir] of [[0, 1], [Q, -1]] as const) {
    const c = pol(R * 0.535, a), pts: Pt[] = [];
    for (let i = 0; i <= 60; i++) { const uu = i / 60, an = a + dir * (Math.PI * 0.5 + uu * Math.PI * 2.1), rr = R * 0.085 * (1 - uu * 0.85); pts.push([c[0] + Math.cos(an) * rr, c[1] + Math.sin(an) * rr]); }
    line(toD(pts, false), R * 0.014);
    line(toD([pts[0], pol(r1 - R * 0.01, a)], false), R * 0.014);
    line(toD([pol(R * 0.535 - R * 0.085, a), pol(r0 + R * 0.01, a)], false), R * 0.014);
  }
  // 灯笼（阳刻）：灯身 + 4 条月牙竖窗 + 灯帽 + 挂绳 + 流苏
  {
    const c = pol(R * 0.535, mid), h = R * 0.2, w = R * 0.15, ux = Math.cos(mid), uy = Math.sin(mid), vx = -uy, vy = ux;
    const L = (u: number, v: number): Pt => [c[0] + ux * u + vx * v, c[1] + uy * u + vy * v];
    const body: Pt[] = []; for (let i = 0; i <= 40; i++) { const t = (i / 40) * TAU; body.push(L((Math.cos(t) * h) / 2, (Math.sin(t) * w) / 2)); }
    add(toD(body));
    for (const v of [-0.36, -0.12, 0.12, 0.36]) { const pts: Pt[] = []; for (let i = 0; i <= 16; i++) { const uu = -h * 0.38 + (h * 0.76 * i) / 16, b = Math.sqrt(Math.max(0, 1 - (uu / (h * 0.5)) ** 2)); pts.push(L(uu, v * w * b)); } cut(taperD(pts, w * 0.13)); }
    add(toD([L(-h * 0.57, -w * 0.24), L(-h * 0.57, w * 0.24), L(-h * 0.47, w * 0.3), L(-h * 0.47, -w * 0.3)]));
    add(toD([L(h * 0.57, -w * 0.2), L(h * 0.57, w * 0.2), L(h * 0.47, w * 0.28), L(h * 0.47, -w * 0.28)]));
    line(toD([L(-h * 0.56, 0), pol(TR * 0.385, mid)], false), w * 0.08);
    line(toD([L(h * 0.56, 0), pol(TR * 0.685, mid)], false), w * 0.07);
    for (const v of [-0.14, 0.14]) line(toD([L(h * 0.58, 0), L(h * 0.78, v * w)], false), w * 0.05);
  }
  // 灯笼两侧小梅花（红）
  for (const a of [mid - 0.24, mid + 0.24]) {
    const c = pol(R * 0.6, a);
    let d = ""; for (let k = 0; k < 5; k++) { const an = (k * TAU) / 5; d += circleD(c[0] + Math.cos(an) * R * 0.016, c[1] + Math.sin(an) * R * 0.016, R * 0.014); }
    add(d); cut(circleD(c[0], c[1], R * 0.007));
    line(toD([c, pol(R * 0.64, a + (a < mid ? 0.08 : -0.08))], false), R * 0.008);
  }
  // 外圈：每瓣一把放射叶脉 + 月牙；折线上梅花孔；外缘细锯齿
  for (const pa of [Q * 0.25, Q * 0.75]) {
    for (let k = -3; k <= 3; k++) { const an = pa + k * 0.055, Ln = R * (0.13 - Math.abs(k) * 0.012), p0 = pol(R * 0.735, pa + k * 0.02), p1: Pt = [p0[0] + Math.cos(an) * Ln, p0[1] + Math.sin(an) * Ln]; cut(taperD([p0, [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], p1], R * 0.022)); }
    const cc = pol(R * 0.74, pa); cut(toD(crescentPts(cc[0], cc[1], R * 0.06, pa + Math.PI - 1.1, pa + Math.PI + 1.1, R * 0.02, 10)));
  }
  for (const a of [0, Q]) { const p = pol(R * 0.8, a); cut(plum(p[0], p[1], R * 0.032, a)); }
  { const p = pol(R * 0.79, mid); cut(plum(p[0], p[1], R * 0.026, mid)); }
  const edge: Pt[] = []; for (let i = 0; i <= 60; i++) { const a = -0.01 + ((Q + 0.02) * i) / 60; edge.push(pol(outerR(a) - R * 0.03, a)); }
  cut(sawRow(edge, R * 0.026, R * 0.016, 1, 0.7));
  OPS = o;
  return o;
}
/** D4 的 8 个变换：R(kπ/2) 和 R(kπ/2)·沿 π/4 镜像 */
export const D4: Mat[] = [];
for (let k = 0; k < 4; k++) {
  const c = Math.round(Math.cos((k * Math.PI) / 2)), s = Math.round(Math.sin((k * Math.PI) / 2));
  D4.push([c, s, -s, c, 0, 0]);
  D4.push([-s, c, c, s, 0, 0]);
}
/** 一个楔形的蒙版内容（已裁进楔形） */
export const WedgeMask: React.FC<{ transform?: string }> = ({ transform }) => {
  const id = usePaperId();
  const ops = wedgeOps();
  return (
    <g transform={transform}>
      <clipPath id={id}><path d={toD(wedgePoly(0.012))} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <Add d={toD(wedgePoly(0.012))} />
        {ops.map((op, i) => (op.k === "line" ? <AddLine key={i} d={op.d} w={op.w} /> : op.k === "add" ? <Add key={i} d={op.d} /> : <Cut key={i} d={op.d} />))}
      </g>
    </g>
  );
};

export type TuanhuaProps = {
  /** 圆心（画面 px） */
  x: number; y: number;
  /** 半径（画面 px） */
  r: number;
  color?: string;
  /** 旋转（弧度） */
  rot?: number;
  z?: number;
  /** 每个楔形的额外变换（展开动画用）；默认 D4 全部 8 份 */
  wedges?: Mat[];
  /** 保留折痕（淡淡的折线） */
  creases?: boolean;
  seed?: number;
  opacity?: number;
};
/** 一整张团花（带纸纹、刀口、纸影） */
export const Tuanhua: React.FC<TuanhuaProps> = ({ x, y, r, color = PAL.red, rot = 0, z = 1, wedges = D4, creases = true, seed = 61, opacity }) => {
  const s = r / TR;
  return (
    <g opacity={opacity}>
      <Piece box={[-TR - 10, -TR - 10, TR + 10, TR + 10]} color={color} transform={`translate(${x} ${y}) rotate(${(rot * 180) / Math.PI}) scale(${s})`} scale={s} z={z} seed={seed}>
        {wedges.map((M, i) => <WedgeMask key={i} transform={matStr(M)} />)}
      </Piece>
      {creases ? (
        <g transform={`translate(${x} ${y}) rotate(${(rot * 180) / Math.PI}) scale(${s})`} stroke="rgba(80,6,10,.22)" strokeWidth={1.2 / s} opacity={0.8}>
          {[0, 1, 2, 3].map((k) => { const a = (k * Math.PI) / 4; return <line key={k} x1={-Math.cos(a) * TR * 0.92} y1={-Math.sin(a) * TR * 0.92} x2={Math.cos(a) * TR * 0.92} y2={Math.sin(a) * TR * 0.92} />; })}
        </g>
      ) : null}
    </g>
  );
};
/** 团花的"孔"蒙版内容（孔 = 白，纸 = 黑），背光、投影纹样用。坐标为团花片坐标 */
export const TuanhuaHolesMask: React.FC = () => (
  <>
    <path d={outlineD()} fill="#fff" />
    <InvertInk>
      {D4.map((M, i) => <WedgeMask key={i} transform={matStr(M)} />)}
    </InvertInk>
  </>
);
