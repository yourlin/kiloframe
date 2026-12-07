// 物件角色绑定：整个物件就是身体，脸长在身体正面，橡皮管四肢 + 白手套 + 大圆头鞋。
// cupChar：圆柱器皿（杯子、罐头、瓶子、灯泡座……）；boxChar：真透视的方盒（方糖、纸箱、书、电视机……）。
// 局部坐标原点 = 两脚之间的地面，y 向下。cupChar 默认高约 280。
import { P } from "./theme";
import { lerp, hash } from "./lib";
import { Toon, Pt, arc, ell, quad, ribbon, spline, hull, roundPoly } from "./toon";
import { pieEye, brow, mouth, glove, shoe, hose, steam, EyeOpts, BrowType, MouthType, HandType, SteamType, Leg } from "./parts";

const D2R = Math.PI / 180;

export type Arm = {
  /** 手的位置（角色局部坐标） */
  x: number; y: number;
  hand?: HandType;
  /** 手套朝向（弧度），默认沿手臂方向 */
  rot?: number;
  /** 手臂弯曲量 */
  bend?: number;
  /** true：画在身体前面 */
  front?: boolean;
  /** 橡皮管拉长：肩到手之间的途经点（任意长度、一镜到底） */
  via?: Pt[];
  /** 手套缩放 */
  hk?: number;
  flip?: boolean;
};
export type Face = {
  eyes?: EyeOpts;
  mouth?: { type: MouthType; open?: number; w?: number };
  brows?: BrowType;
  blush?: boolean;
};
export type CharBase = Face & {
  x: number; y: number;
  /** 整体缩放 */
  k?: number;
  /** 转身角度（度，+ 向右）：脸跟着转，> 105° 看到背面 */
  turn?: number;
  mirror?: boolean;
  /** 压扁拉伸（sx 横、sy 竖），预备动作 ~0.8，落地冲击后指数回弹 */
  sx?: number; sy?: number;
  /** 前倾（弧度），跑步约 −0.24 */
  lean?: number;
  /** 脸抖（惊吓、苦），像素 */
  shake?: number;
  /** 拍两格后的时间（蒸汽飘、抖动用） */
  t?: number;
  armL?: Arm; armR?: Arm;
  legL?: Leg; legR?: Leg;
};

export type CupOpts = CharBase & {
  /** 杯身半径（默认 104）、杯口高度（默认 250，杯底 70） */
  R?: number; top?: number;
  /** 身体颜色，默认角色白；深色角色用 P.dark */
  body?: string;
  /** 背光侧硬边阴影带颜色 */
  shadeCol?: string;
  /** 杯口下的环纹数（0..2） */
  rings?: number;
  /** 杯里：'dark' 黑咖啡（带白色月牙高光）、'light' 浅色液体、'empty' 空、'lid' 盖子 */
  contents?: "dark" | "light" | "empty" | "lid";
  /** 杯把（在背后，跟着转身） */
  handle?: boolean;
  steam?: SteamType;
  steamX?: number;
  /** 泡在液体里的东西：在杯口水线以上画（回调里用同一个 Toon 画） */
  inCup?: () => void;
  waterline?: number;
};

/** 圆柱器皿角色（旧版"马克杯"绑定的通用版） */
export function cupChar(T: Toon, p: CupOpts) {
  const R = p.R ?? 104, y0 = -70, y1 = -(p.top ?? 250), th = (p.turn || 0) * D2R;
  const bodyCol = p.body ?? P.white, dark = bodyCol !== P.white && bodyCol !== P.paper && bodyCol !== P.pale;
  T.push(); T.translate(p.x, p.y); if (p.mirror) T.scale(-1, 1); T.scale(p.k || 1);
  T.scale(p.sx || 1, p.sy || 1); if (p.lean) T.rotate(p.lean);
  const hipY = y0 + 6;
  const legs: [Leg | undefined, number][] = [[p.legL, -1], [p.legR, 1]];
  for (const [L0, s] of legs) { const L = L0 || { x: s * 36, y: 0 }; hose(T, [s * 30, hipY], [L.x, L.y - 8], L.bend ?? s * 4, 14); }
  for (const [L0, s] of legs) { const L = L0 || { x: s * 36, y: 0 }; const dir = L.dir ?? (Math.abs(p.turn || 0) > 20 ? 1 : s); shoe(T, L.x - dir * 6, L.y, dir, 1, L.ang || 0); }
  const shoulderY = lerp(y0, y1, 0.445);
  const arm = (A: Arm | undefined, s: number) => {
    if (!A) return;
    const sh: Pt = [s * (R - 8), shoulderY];
    let ang: number;
    if (A.via) {
      const c = spline([sh, ...A.via, [A.x, A.y]], false, 10);
      T.shape(ribbon(c, 13, 13), { fill: P.ink, lw: T.lw * 0.8 });
      const q = c[c.length - 3]; ang = A.rot ?? Math.atan2(A.y - q[1], A.x - q[0]);
    } else { hose(T, sh, [A.x, A.y], A.bend ?? s * -14, 13); ang = A.rot ?? Math.atan2(A.y - sh[1], A.x - sh[0]); }
    glove(T, A.x, A.y, ang, A.hand || "open", A.hk || 1, { flip: A.flip ?? s < 0 });
  };
  if (!p.armL?.front) arm(p.armL, -1);
  if (!p.armR?.front) arm(p.armR, 1);
  // 杯把（背后方位 −120°）
  const ha = th - 120 * D2R, hs = Math.sin(ha), hz = Math.cos(ha);
  const handle = () => {
    if (p.handle === false) return;
    const pts: Pt[] = [], n = 18, ya = lerp(y1, y0, 0.2), yb = lerp(y1, y0, 0.73);
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI, r = R + 2 + Math.sin(a) * 60 * (R / 104); pts.push([r * hs, lerp(ya, yb, (1 - Math.cos(a)) / 2) + Math.sin(a) * 6]); }
    const P2 = T.shape(pts, { closed: false, stroke: false }), g = T.g, zk = T.zoom();
    g.setTransform(1, 0, 0, 1, 0, 0); g.lineCap = "round"; g.lineJoin = "round";
    g.strokeStyle = P.ink; g.lineWidth = 24 * zk + T.lw * 2 * T.u; g.stroke(P2);
    g.strokeStyle = bodyCol; g.lineWidth = 24 * zk; g.stroke(P2);
    g.strokeStyle = dark ? P.ink : P.light; g.lineWidth = 7 * zk; g.globalAlpha = 0.9; g.stroke(P2); g.globalAlpha = 1;
  };
  if (hz <= 0) handle();
  const ry = 24 * (R / 104), rb = R * 0.9;
  const side = (s: number) => quad([s * R, y1], [s * R * 1.1, (y1 + y0) / 2], [s * rb, y0 - 6], 12);
  const outline = [...arc(0, y1, R, ry, Math.PI, Math.PI * 2, 24), ...side(1).slice(1), ...arc(0, y0 - 6, rb, ry * 0.95, 0, Math.PI, 24).slice(1), ...side(-1).reverse().slice(1)];
  const rings = p.rings ?? 2;
  T.shape(outline, {
    fill: bodyCol, shade: () => {
      // 右侧硬边暗面（光从左上来）：一条浅灰带，不是渐变
      const sh: Pt[] = [];
      for (let i = 0; i <= 20; i++) { const v = i / 20; sh.push([R * 0.6 + Math.sin(v * Math.PI) * 4, lerp(y1, y0 + 20, v)]); }
      T.fillLocal([...sh, [R + 20, y0 + 30], [R + 20, y1 - 30]], p.shadeCol ?? (dark ? P.ink : P.light));
      if (rings > 0) T.line(arc(0, y1 + 17, R + 2, ry, 0, Math.PI, 24), T.lw * 1.9, { boil: 0.6 });
      if (rings > 1) T.line(arc(0, y1 + 33, R + 2, ry, 0, Math.PI, 24), T.lw * 0.7, { boil: 0.6 });
    },
  });
  T.shape(ell(0, y1, R, ry, 60), { fill: bodyCol, lw: T.lw * 0.9 });
  const c = p.contents ?? "dark";
  if (c === "dark" || c === "light") {
    T.shape(ell(0, y1 + 1.5, R - 11, ry - 6, 60), { fill: c === "dark" ? P.ink : P.mid, lw: T.lw * 0.6 });
    T.shape(ribbon(arc(-8, y1 + 1, R - 26, ry - 11, Math.PI * 1.12, Math.PI * 1.55, 10), 3, 6), { fill: P.white, stroke: false, boil: 0.3 });
  } else if (c === "empty") T.shape(ell(0, y1 + 1.5, R - 11, ry - 6, 60), { fill: P.dmid, lw: T.lw * 0.6 });
  else { T.shape(arc(0, y1 + 2, R * 0.92, ry * 2.2, Math.PI, Math.PI * 2, 24), { fill: bodyCol }); T.shape(ell(0, y1 - ry * 2.2, 12, 9, 20), { fill: P.dmid }); }
  if (p.inCup) {
    const g = T.g, wl = y1 + (p.waterline ?? 7);
    g.save(); const top = T.shape([[-R * 3, y1 - 600], [R * 3, y1 - 600], [R * 3, wl], [-R * 3, wl]], { stroke: false, boil: 0 });
    g.setTransform(1, 0, 0, 1, 0, 0); g.clip(top); p.inCup(); g.restore();
    T.line(arc(0, wl - 2, 52, 9, Math.PI * 0.05, Math.PI * 0.95, 14), T.lw * 0.6, { line: P.mid });
  }
  if (hz > 0) handle();
  // 脸
  if (Math.cos(th) > -0.25) {
    const fx = R * 0.7 * Math.sin(th), fk = 0.56 + 0.44 * Math.cos(th), fy = lerp(y1, y0, 0.43);
    const sj = p.shake ? [Math.sin((p.t ?? 0) * 97) * p.shake, Math.cos((p.t ?? 0) * 83) * p.shake * 0.5] : [0, 0];
    T.push(); T.translate(sj[0], sj[1]);
    drawFace(T, p, { fx, fy, fk, th, lidCol: bodyCol, dark });
    T.pop();
  }
  if (p.armL?.front) arm(p.armL, -1);
  if (p.armR?.front) arm(p.armR, 1);
  if ((p.steam ?? "none") !== "none") steam(T, p.steamX || 0, y1 - 8, p.steam, p.t || 0, R / 104);
  T.pop();
}

/** 杯形角色的脸：派饼眼、眉、黑圆鼻（白高光）、嘴、腮红。fk = 转身时的横向压缩 */
function drawFace(T: Toon, p: Face & { turn?: number }, f: { fx: number; fy: number; fk: number; th: number; lidCol: string; dark: boolean }) {
  const { fx, fy, fk, th } = f;
  const E = p.eyes || {}, eyeDX = 24 * fk, erx = 23 * (0.7 + 0.3 * fk), ery = 33;
  const eyeFar = Math.abs(p.turn || 0) < 58, sgn = Math.sin(th) >= 0 ? 1 : -1;
  const eyeL: Pt = [fx - eyeDX, fy], eyeR: Pt = [fx + eyeDX, fy];
  pieEye(T, eyeL[0], eyeL[1], erx, ery, { ...E, lidCol: f.lidCol, side: 1 });
  if (eyeFar || sgn < 0) pieEye(T, eyeR[0], eyeR[1], erx, ery, { ...E, lidCol: f.lidCol, side: -1 });
  if (p.brows) { brow(T, eyeL[0], fy - ery - 10, 32, p.brows, -1); if (eyeFar) brow(T, eyeR[0], fy - ery - 10, 32, p.brows, 1); }
  const nx = fx + 14 * Math.sin(th) * 1.9, ny = fy + 36;
  T.shape(ell(nx, ny, 13 * (0.8 + 0.2 * fk), 10, 18), { fill: P.ink, lw: T.lw * 0.6 });
  T.shape(ell(nx - 3, ny - 3, 3.2, 2.2, 10), { fill: P.white, stroke: false, boil: 0 });
  const M = p.mouth || { type: "smile" as MouthType };
  mouth(T, fx + 8 * Math.sin(th), fy + 62, (M.w || 66) * (0.7 + 0.3 * fk), M.type, M);
  if (p.blush) {
    T.shape(ell(fx - eyeDX - 22, fy + 46, 12, 7, 16), { fill: f.dark ? P.dmid : P.light, stroke: false, boil: 0.3 });
    if (eyeFar) T.shape(ell(fx + eyeDX + 22, fy + 46, 12, 7, 16), { fill: f.dark ? P.dmid : P.light, stroke: false, boil: 0.3 });
  }
}

export type BoxOpts = CharBase & {
  /** 宽、高、深（默认 66 的正方体） */
  w?: number; h?: number; d?: number;
  /** 腿长（默认 28） */
  legLen?: number;
  /** 俯视角（弧度，默认 0.26：正视会读成高盒子） */
  elev?: number;
  /** 各面的灰：亮面、中间面、暗面 */
  tones?: [string, string, string];
  /** 面上的细点纹理（糖晶、纸纤维），0 不画 */
  speckle?: number;
  /** 脸的大小（相对正面的半边长），默认 1 */
  faceK?: number;
  sweat?: [number, number, number][];
};

/** 透视方盒角色（旧版"方糖"绑定的通用版）：真 3D 投影、左上光、圆角外轮廓、内棱线，脸仿射贴在正面 */
export function boxChar(T: Toon, p: BoxOpts) {
  const W = p.w ?? 66, H = p.h ?? W, D = p.d ?? W, e = p.elev ?? 0.26, legLen = p.legLen ?? 28, th = (p.turn || 0) * D2R;
  const tones = p.tones ?? [P.white, P.pale, P.light];
  T.push(); T.translate(p.x, p.y); if (p.mirror) T.scale(-1, 1); T.scale(p.k || 1); T.scale(p.sx || 1, p.sy || 1); if (p.lean) T.rotate(p.lean);
  const hw = W / 2, hd = D / 2, ce = Math.cos(e), se = Math.sin(e), ct = Math.cos(th), st = Math.sin(th);
  const pr = (X: number, Y: number, Z: number): Pt => { const x2 = X * ct + Z * st, z2 = -X * st + Z * ct; return [x2, -Y * ce + z2 * se - legLen]; };
  type F = { n: string; N: [number, number, number]; q: [number, number, number][] };
  const Fs: F[] = [
    { n: "front", N: [st, 0, ct], q: [[-hw, H, hd], [hw, H, hd], [hw, 0, hd], [-hw, 0, hd]] },
    { n: "right", N: [ct, 0, -st], q: [[hw, H, hd], [hw, H, -hd], [hw, 0, -hd], [hw, 0, hd]] },
    { n: "back", N: [-st, 0, -ct], q: [[hw, H, -hd], [-hw, H, -hd], [-hw, 0, -hd], [hw, 0, -hd]] },
    { n: "left", N: [-ct, 0, st], q: [[-hw, H, -hd], [-hw, H, hd], [-hw, 0, hd], [-hw, 0, -hd]] },
    { n: "top", N: [0, 1, 0], q: [[-hw, H, -hd], [hw, H, -hd], [hw, H, hd], [-hw, H, hd]] },
  ];
  const vis = Fs.filter((f) => f.n === "top" || f.N[2] > 0.02);
  const light = [-0.55, 0.75, 0.45];
  const tone = (f: F) => { const d = f.N[0] * light[0] + f.N[1] * light[1] + f.N[2] * light[2]; return d > 0.5 ? tones[0] : d > 0.05 ? tones[1] : tones[2]; };
  const lk = Math.min(W, 66) / 66;
  for (const [L0, s] of [[p.legL, -1], [p.legR, 1]] as [Leg | undefined, number][]) { const L = L0 || { x: s * 15 * lk * 1.4, y: 0 }; hose(T, [s * 13 * lk * 1.3, -legLen + 6], [L.x, L.y - 5], L.bend ?? s * 3, 8 * Math.max(1, lk)); }
  for (const [L0, s] of [[p.legL, -1], [p.legR, 1]] as [Leg | undefined, number][]) { const L = L0 || { x: s * 15 * lk * 1.4, y: 0 }; const dir = L.dir ?? (Math.abs(p.turn || 0) > 20 ? 1 : s); shoe(T, L.x - 4 * dir, L.y, dir, 0.56 * Math.max(1, lk), L.ang || 0); }
  const V: Pt[] = [];
  for (const X of [-hw, hw]) for (const Y of [0, H]) for (const Z of [-hd, hd]) V.push(pr(X, Y, Z));
  const hl = hull(V), xs = hl.map((q) => q[0]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), midY = -legLen - H * 0.45 * ce;
  const arm = (A: Arm | undefined, s: number) => {
    if (!A) return;
    const sh: Pt = [s > 0 ? maxX - 5 : minX + 5, midY];
    if (A.via) longArm(T, sh, A, 7.5);
    else { hose(T, sh, [A.x, A.y], A.bend ?? s * -8, 7.5 * Math.max(1, lk)); glove(T, A.x, A.y, A.rot ?? Math.atan2(A.y - sh[1], A.x - sh[0]), A.hand || "open", A.hk ?? 0.52 * Math.max(1, lk), { flip: A.flip ?? s < 0 }); }
  };
  if (!p.armL?.front) arm(p.armL, -1);
  if (!p.armR?.front) arm(p.armR, 1);
  const faceAffine = (f: F): [number, number, number, number, number, number] => {
    const c = f.q.map((q) => pr(q[0], q[1], q[2]));
    const o: Pt = [(c[0][0] + c[2][0]) / 2, (c[0][1] + c[2][1]) / 2];
    return [(c[1][0] - c[0][0]) / 2, (c[1][1] - c[0][1]) / 2, (c[3][0] - c[0][0]) / 2, (c[3][1] - c[0][1]) / 2, o[0], o[1]];
  };
  const speck = p.speckle ?? 16;
  T.shape(roundPoly(hl, 9 * lk), {
    fill: tones[0], shade: () => {
      for (const f of vis) {
        T.fillLocal(f.q.map((q) => pr(q[0], q[1], q[2])), tone(f));
        if (!speck) continue;
        T.push(); T.transform(...faceAffine(f));
        for (let i = 0; i < speck; i++) {
          const a = hash(i * 3.1 + f.n.length * 7) * 1.7 - 0.85, b = hash(i * 5.7 + f.n.length * 3) * 1.7 - 0.85, pt = T.tx(a, b), g = T.g;
          g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = f.n === "top" ? P.light : P.mid; g.globalAlpha = 0.55; g.fillRect(pt[0] - 1.2 * T.u, pt[1] - 1.2 * T.u, 2.6 * T.u, 2.4 * T.u); g.globalAlpha = 1;
        }
        T.pop();
      }
    },
  });
  for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
    const A = vis[i].q, B = vis[j].q, sh = A.filter((q) => B.some((r) => r[0] === q[0] && r[1] === q[1] && r[2] === q[2]));
    if (sh.length !== 2) continue;
    const [e0, e1] = sh.map((q) => pr(q[0], q[1], q[2])), k0 = 0.12;
    T.line([[lerp(e0[0], e1[0], k0), lerp(e0[1], e1[1], k0)], [lerp(e0[0], e1[0], 1 - k0), lerp(e0[1], e1[1], 1 - k0)]], T.lw * 0.6, { boil: 0.6 });
  }
  const front = vis.find((f) => f.n === "front");
  if (front && front.N[2] > 0.3) {
    T.push(); T.transform(...faceAffine(front));
    const fk = p.faceK ?? 1;
    T.scale(fk / 33, (fk / 33) * (W / H));
    const E = p.eyes || {}, ex = 11.5, ey = -7;
    pieEye(T, -ex, ey, 10.5, 15, { ...E, lidCol: tones[0], lwk: 0.7, side: 1 });
    pieEye(T, ex, ey, 10.5, 15, { ...E, lidCol: tones[0], lwk: 0.7, side: -1 });
    if (p.brows) { brow(T, -ex, ey - 20, 15, p.brows, -1); brow(T, ex, ey - 20, 15, p.brows, 1); }
    const M = p.mouth || { type: "smile" as MouthType };
    mouth(T, 0, 16, M.w || 25, M.type, M);
    if (p.blush !== false) { T.shape(ell(-21, 11, 5, 3, 12), { fill: P.light, stroke: false, boil: 0.3 }); T.shape(ell(21, 11, 5, 3, 12), { fill: P.light, stroke: false, boil: 0.3 }); }
    T.pop();
  }
  if (p.armL?.front) arm(p.armL, -1);
  if (p.armR?.front) arm(p.armR, 1);
  if (p.sweat) for (const [sx, sy, r] of p.sweat) T.shape(spline([[sx, sy - r * 1.6], [sx + r, sy], [sx, sy + r], [sx - r, sy]], true, 5), { fill: P.white, lw: T.lw * 0.6 });
  T.pop();
}

function longArm(T: Toon, sh: Pt, A: Arm, w: number) {
  const c = spline([sh, ...(A.via || []), [A.x, A.y]], false, 10);
  T.shape(ribbon(c, w, w), { fill: P.ink, lw: T.lw * 0.8 });
  const q = c[c.length - 3];
  glove(T, A.x, A.y, A.rot ?? Math.atan2(A.y - q[1], A.x - q[0]), A.hand || "open", A.hk ?? 0.52, { flip: A.flip });
}
