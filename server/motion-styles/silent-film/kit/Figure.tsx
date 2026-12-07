// 人物：写实比例（成人 7.5 头、儿童约 5 头）的二维关节骨架，墨线淡彩画法，默片妆（苍白皮肤、深眼睑和唇）。
// 朝向：side=1 朝右、-1 朝左（侧面），0 正面。姿势是一组关节角（弧度），用 mixPose / poseAt 平滑过渡。
// 身份靠剪影标记：帽子、外衣、围裙、裙子、工具。
import React from "react";
import { catmull, ellipsePts, Pt } from "./geom";
import { InkForm, InkStroke } from "./Ink";
import { lerp, ss } from "./motion";
import { grey, SF } from "./theme";

export type Pose = {
  /** 上身前倾（+ 朝面向方向） */
  lean: number;
  /** 低头（+）/ 抬头（-） */
  nod: number;
  /** 大腿与竖直的夹角（+ 向前） */
  hipL: number;
  hipR: number;
  /** 膝弯（+ 小腿向后） */
  kneeL: number;
  kneeR: number;
  /** 上臂与竖直向下的夹角（+ 向前抬；正面时是向外展开） */
  shL: number;
  shR: number;
  /** 肘弯（+ 前臂向前上折） */
  elL: number;
  elR: number;
  /** 整个人离地（头高单位，跳起） */
  lift: number;
  /** 表情 */
  brow: number; // -1 皱眉 … 0 … 1 扬眉
  eyes: "open" | "wide" | "closed" | "wink";
  mouth: "flat" | "o" | "smile" | "down";
};

export const P0 = (): Pose => ({
  lean: 0.02,
  nod: 0.03,
  hipL: 0.1,
  hipR: -0.08,
  kneeL: 0.06,
  kneeR: 0.02,
  shL: 0.06,
  shR: -0.04,
  elL: 0.28,
  elR: 0.2,
  lift: 0,
  brow: 0,
  eyes: "open",
  mouth: "flat",
});

/** 姿势插值：数值线性插值，表情在一半时切换 */
export const mixPose = (a: Pose, b: Pose, t: number): Pose => {
  const o = { ...a } as Pose;
  (Object.keys(a) as (keyof Pose)[]).forEach((k) => {
    const va = a[k];
    const vb = b[k];
    if (typeof va === "number" && typeof vb === "number") (o as Record<string, unknown>)[k] = lerp(va, vb, t);
    else (o as Record<string, unknown>)[k] = t < 0.5 ? va : vb;
  });
  return o;
};

/** 关键帧姿势列表：[[秒, 姿势], …]，段间 smoothstep。只有刻意的噱头才用硬切（两个关键帧时间相同） */
export const poseAt = (keys: [number, Pose][], t: number): Pose => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, a] = keys[i - 1];
      const [t1, b] = keys[i];
      return t1 === t0 ? b : mixPose(a, b, ss((t - t0) / (t1 - t0)));
    }
  }
  return keys[keys.length - 1][1];
};

const P = (o: Partial<Pose>): Pose => ({ ...P0(), ...o });

/** 常用姿势 */
export const POSES = {
  stand: P0(),
  /** 蓄力下蹲（举起前） */
  crouch: P({ lean: 0.35, hipL: 0.9, hipR: 0.7, kneeL: 1.5, kneeR: 1.3, shL: 0.5, shR: 0.4, elL: 0.3, elR: 0.3 }),
  /** 双手高举（骄傲） */
  lift: P({ lean: -0.1, nod: -0.2, shL: 2.35, shR: 2.2, elL: 0.6, elR: 0.7, brow: 0.3 }),
  /** 前倾把东西放到身前的桌上（手在腰高） */
  place: P({ lean: 0.4, nod: 0.25, hipL: 0.35, hipR: -0.15, kneeL: 0.3, kneeR: 0.05, shL: 0.95, shR: 0.85, elL: 0.45, elR: 0.55 }),
  /** 向前伸手去抓 */
  reach: P({ lean: 0.55, hipL: 0.5, hipR: -0.3, kneeL: 0.6, kneeR: 0.3, shL: 1.5, shR: 0.4, elL: 0.05, elR: 0.6 }),
  /** 双手撑膝（喘气） */
  handsOnKnees: P({ lean: 0.9, nod: -0.3, hipL: 0.35, hipR: 0.25, kneeL: 0.45, kneeR: 0.35, shL: 0.5, shR: 0.45, elL: 0.1, elR: 0.1, mouth: "o" }),
  /** 单膝跪下 */
  kneel: P({ lean: 0.12, nod: 0.25, hipL: 1.55, hipR: -0.1, kneeL: 1.6, kneeR: 1.85, shL: 0.7, shR: 0.3, elL: 0.6, elR: 0.3 }),
  /** 愣住（双眼睁大、扬眉） */
  take: P({ lean: -0.12, nod: -0.1, shL: 0.35, shR: 0.3, elL: 0.9, elR: 0.9, brow: 1, eyes: "wide", mouth: "o" }),
  /** 耸肩摊手 */
  shrug: P({ shL: 0.55, shR: 0.5, elL: 1.4, elR: 1.4, brow: 0.6, mouth: "down" }),
  /** 向观众眨眼 */
  wink: P({ nod: -0.05, eyes: "wink", mouth: "smile", brow: 0.4 }),
  /** 指向前方 */
  point: P({ shL: 1.55, elL: 0.02, lean: 0.05 }),
} satisfies Record<string, Pose>;

/** 走路：ph 是步伐相位（每走一步 +0.5），k 幅度 */
export const walkPose = (ph: number, k = 1): Pose => {
  const s = Math.sin(ph * Math.PI * 2);
  const c = Math.cos(ph * Math.PI * 2);
  return P({
    lean: 0.05,
    hipL: 0.38 * s * k,
    hipR: -0.38 * s * k,
    kneeL: (0.15 + Math.max(0, -c) * 0.55) * k,
    kneeR: (0.15 + Math.max(0, c) * 0.55) * k,
    shL: -0.35 * s * k,
    shR: 0.35 * s * k,
    elL: 0.3,
    elR: 0.3,
  });
};

/** 跑：幅度更大，上身前倾，手臂弯曲摆动 */
export const runPose = (ph: number, k = 1): Pose => {
  const s = Math.sin(ph * Math.PI * 2);
  const c = Math.cos(ph * Math.PI * 2);
  return P({
    lean: 0.32 * k,
    hipL: (0.15 + 0.75 * s) * k,
    hipR: (0.15 - 0.75 * s) * k,
    kneeL: (0.35 + Math.max(0, -c) * 1.4) * k,
    kneeR: (0.35 + Math.max(0, c) * 1.4) * k,
    shL: -0.85 * s * k,
    shR: 0.85 * s * k,
    elL: 1.35,
    elR: 1.35,
  });
};
/** 跑步时身体的上下起伏（头高单位） */
export const runBob = (ph: number) => Math.abs(Math.sin(ph * Math.PI * 2)) * 0.12;

export type Hat = "none" | "cap" | "flatcap" | "boater" | "helmet" | "cloche" | "topper" | "beret";

export type Costume = {
  /** 儿童比例（约 5 头） */
  child?: boolean;
  skin?: number;
  hair?: number;
  /** 上衣（衬衫）灰值 */
  shirt?: number;
  /** 背心灰值（不要就不给） */
  vest?: number;
  /** 外套灰值（长到臀部，盖住上臂） */
  coat?: number;
  /** 裤子灰值 */
  trousers?: number;
  /** 围裙灰值（胸到膝） */
  apron?: number;
  /** 裙子：灰值和长度（头高单位，从腰往下） */
  skirt?: { v: number; len: number };
  shoes?: number;
  hat?: Hat;
  hatV?: number;
  /** 小胡子（不要用牙刷胡） */
  moustache?: boolean;
  /** 袖子卷起（前臂露皮肤） */
  rolled?: boolean;
  /** 长发（女孩、女士）：发尾到肩 */
  longHair?: boolean;
};

const BODY = {
  adult: { neck: 2.42, headUp: 0.56, shoulderY: 1.98, shZ: 0.66, hipZ: 0.36, thigh: 1.78, shin: 1.72, ankle: 0.28, foot: 0.95, upper: 1.4, fore: 1.18, hand: 0.6,
    rows: [[2.36, 0.44, 0.22, -0.27], [2.1, 0.8, 0.4, -0.39], [1.9, 0.82, 0.46, -0.4], [1.62, 0.72, 0.47, -0.37], [1.3, 0.67, 0.42, -0.31], [0.95, 0.59, 0.36, -0.25], [0.55, 0.67, 0.38, -0.34], [0.15, 0.73, 0.41, -0.43], [-0.14, 0.69, 0.36, -0.4]] },
  child: { neck: 1.64, headUp: 0.54, shoulderY: 1.38, shZ: 0.48, hipZ: 0.28, thigh: 1.08, shin: 1.0, ankle: 0.2, foot: 0.66, upper: 0.92, fore: 0.8, hand: 0.44,
    rows: [[1.58, 0.4, 0.22, -0.24], [1.36, 0.64, 0.36, -0.34], [1.16, 0.62, 0.4, -0.34], [0.9, 0.6, 0.42, -0.32], [0.6, 0.6, 0.42, -0.3], [0.3, 0.6, 0.4, -0.32], [0, 0.6, 0.38, -0.36], [-0.1, 0.56, 0.34, -0.34]] },
} as const;

const PROFILE: Pt[] = [[0, -0.5], [0.2, -0.47], [0.33, -0.36], [0.39, -0.2], [0.41, -0.06], [0.39, 0.02], [0.43, 0.08], [0.495, 0.17], [0.455, 0.21], [0.41, 0.23], [0.42, 0.28],
  [0.405, 0.32], [0.415, 0.35], [0.37, 0.39], [0.39, 0.45], [0.35, 0.49], [0.26, 0.52], [0.12, 0.5], [-0.02, 0.45], [-0.12, 0.37], [-0.22, 0.3], [-0.34, 0.22], [-0.46, 0.06], [-0.5, -0.1],
  [-0.47, -0.28], [-0.38, -0.41], [-0.24, -0.48], [-0.12, -0.5]];
const FRONT: Pt[] = [[0, -0.5], [0.18, -0.47], [0.29, -0.38], [0.335, -0.24], [0.35, -0.12], [0.357, -0.02], [0.365, 0.06], [0.362, 0.12], [0.35, 0.17], [0.338, 0.21], [0.326, 0.25],
  [0.314, 0.29], [0.305, 0.33], [0.285, 0.37], [0.24, 0.42], [0.17, 0.47], [0.09, 0.5], [0, 0.51], [-0.09, 0.5], [-0.17, 0.47], [-0.25, 0.4], [-0.3, 0.34], [-0.325, 0.24], [-0.358, 0.12],
  [-0.36, 0], [-0.345, -0.2], [-0.29, -0.36], [-0.17, -0.47]];

/** 两个关节之间的肢体：两端半径 ra、rb 的圆头锥形 */
export const limbPts = (a: Pt, b: Pt, ra: number, rb: number): Pt[] => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy) || 1e-3;
  const ux = dx / L;
  const uy = dy / L;
  const nx = -uy;
  const ny = ux;
  const out: Pt[] = [];
  const n = 7;
  const cap = (c: Pt, r: number, t0: number) => {
    for (let i = 0; i <= n; i++) {
      const t = t0 + (i / n) * Math.PI;
      out.push([c[0] + (Math.cos(t) * ux + Math.sin(t) * nx) * r, c[1] + (Math.cos(t) * uy + Math.sin(t) * ny) * r]);
    }
  };
  cap(a, ra, Math.PI / 2);
  cap(b, rb, -Math.PI / 2);
  return out;
};

export type FigureJoints = {
  pelvis: Pt;
  neck: Pt;
  head: Pt;
  shoulder: [Pt, Pt];
  elbow: [Pt, Pt];
  wrist: [Pt, Pt];
  hand: [Pt, Pt];
  hip: [Pt, Pt];
  knee: [Pt, Pt];
  ankle: [Pt, Pt];
  toe: [Pt, Pt];
  /** 一个头高的像素 */
  u: number;
};

export type FigureProps = {
  /** 脚的位置（胶片坐标）：x 是两脚中间，ground 是地面 y */
  x: number;
  ground: number;
  /** 一个头高多少像素（全景 50～70，远景 25～40） */
  u: number;
  /** 1 朝右，-1 朝左，0 正面 */
  side: 1 | -1 | 0;
  pose: Pose;
  costume: Costume;
  /** 手里拿的东西：拿到双手位置的回调，返回 SVG 元素（画在近侧手臂之下） */
  hold?: (j: FigureJoints) => React.ReactNode;
  seed?: number;
};

/** 解出关节位置（胶片坐标）。镜头里要把道具放到手上、让光圈追着脸时用它 */
export const figureJoints = (p: Omit<FigureProps, "costume" | "hold" | "seed"> & { child?: boolean }): FigureJoints => {
  const B = p.child ? BODY.child : BODY.adult;
  const u = p.u;
  const q = p.pose;
  const f = p.side === 0 ? 1 : p.side;
  const front = p.side === 0;
  const down = (a: number, s = f): Pt => [s * Math.sin(a), Math.cos(a)];
  const up = (a: number): Pt => [f * Math.sin(a), -Math.cos(a)];
  const add = (a: Pt, d: Pt, k: number): Pt => [a[0] + d[0] * k * u, a[1] + d[1] * k * u];
  const legH = (hip: number, knee: number) => B.thigh * Math.cos(hip) + B.shin * Math.cos(hip - knee) + B.ankle;
  const hpx = Math.max(legH(q.hipL, q.kneeL), legH(q.hipR, q.kneeR));
  const pelvis: Pt = [p.x, p.ground - (hpx + q.lift) * u];
  const legs = ([["L", 1], ["R", -1]] as const).map(([s, sg]) => {
    const hipA = s === "L" ? q.hipL : q.hipR;
    const kn = s === "L" ? q.kneeL : q.kneeR;
    const hip: Pt = front ? [pelvis[0] + sg * B.hipZ * u, pelvis[1]] : [pelvis[0] - f * sg * 0.04 * u, pelvis[1]];
    const knee = front ? add(hip, down(Math.abs(hipA) * 0.25, sg), B.thigh * Math.cos(hipA * 0.6)) : add(hip, down(hipA), B.thigh);
    const ankle = front
      ? add(knee, down(0, sg), B.shin * Math.cos((kn - hipA) * 0.5))
      : add(knee, down(hipA - kn), B.shin);
    const footA = front ? 0 : hipA - kn;
    const toe: Pt = front
      ? [ankle[0] + sg * 0.12 * u, ankle[1] + B.ankle * u]
      : [ankle[0] + f * B.foot * 0.8 * u * Math.cos(Math.min(0.6, Math.max(-0.6, footA * 0.3))), ankle[1] + B.ankle * u];
    return { hip, knee, ankle, toe };
  });
  const neck = add(pelvis, up(q.lean), B.neck);
  const head = add(neck, up(q.lean + q.nod * 0.5), B.headUp);
  const shBase = add(pelvis, up(q.lean), B.shoulderY);
  const arms = ([["L", 1], ["R", -1]] as const).map(([s, sg]) => {
    const sh = s === "L" ? q.shL : q.shR;
    const el = s === "L" ? q.elL : q.elR;
    const shoulder: Pt = front ? [shBase[0] + sg * B.shZ * u * 0.8, shBase[1] + 0.05 * u] : [shBase[0] - f * sg * 0.05 * u, shBase[1] + 0.08 * u];
    const elbow = front ? add(shoulder, down(sh, sg), B.upper) : add(shoulder, down(sh), B.upper);
    const wrist = front ? add(elbow, down(sh - el * 0.8, sg), B.fore) : add(elbow, down(sh + el), B.fore);
    const hand = front ? add(wrist, down(sh - el * 0.8, sg), B.hand * 0.5) : add(wrist, down(sh + el), B.hand * 0.5);
    return { shoulder, elbow, wrist, hand };
  });
  return {
    pelvis,
    neck,
    head,
    shoulder: [arms[0].shoulder, arms[1].shoulder],
    elbow: [arms[0].elbow, arms[1].elbow],
    wrist: [arms[0].wrist, arms[1].wrist],
    hand: [arms[0].hand, arms[1].hand],
    hip: [legs[0].hip, legs[1].hip],
    knee: [legs[0].knee, legs[1].knee],
    ankle: [legs[0].ankle, legs[1].ankle],
    toe: [legs[0].toe, legs[1].toe],
    u,
  };
};

/** 一个人物（SVG 元素，放在 FilmScene 里） */
export const Figure: React.FC<FigureProps> = (p) => {
  const c = p.costume;
  const child = !!c.child;
  const B = child ? BODY.child : BODY.adult;
  const J = figureJoints({ ...p, child });
  const u = p.u;
  const f = p.side === 0 ? 1 : p.side;
  const front = p.side === 0;
  const q = p.pose;
  const lw = Math.max(1.1, u * 0.045);
  const skin = c.skin ?? 0.84;
  const shirt = c.shirt ?? 0.9;
  const trousers = c.trousers ?? 0.25;
  const shoes = c.shoes ?? 0.1;
  const upperV = c.coat ?? shirt;
  const foreV = c.rolled ? skin : c.coat ?? shirt;
  const seed = p.seed ?? 1;
  // 近侧 / 远侧：侧面时 L 是近侧（f=1 朝右时左手在后？统一：索引 0 近、1 远）
  const near = 0;
  const far = 1;
  const legW = child ? [0.42, 0.32, 0.28] : [0.5, 0.4, 0.3];
  const armW = child ? [0.28, 0.24, 0.2] : [0.33, 0.28, 0.24];
  const legOf = (i: number, dark: number) => {
    const hip = J.hip[i];
    const knee = J.knee[i];
    const ankle = J.ankle[i];
    const toe = J.toe[i];
    const tv = (c.skirt ? 0.3 : trousers) - dark;
    const heel: Pt = [ankle[0] - f * 0.18 * u, ankle[1] + B.ankle * u];
    const footPts: Pt[] = front
      ? ellipsePts(toe[0], toe[1] - 0.12 * u, 0.2 * u, 0.13 * u)
      : catmull(
          [
            [ankle[0] - f * 0.15 * u, ankle[1] - 0.05 * u],
            [ankle[0] + f * 0.15 * u, ankle[1] + 0.02 * u],
            [toe[0], toe[1] - 0.12 * u],
            [toe[0] + f * 0.02 * u, toe[1]],
            heel,
          ],
          true,
          4,
        );
    return (
      <g key={`leg${i}`}>
        <InkForm pts={limbPts(hip, knee, legW[0] * u * 0.5, legW[1] * u * 0.5)} v={tv} line={lw} seed={seed + 10 + i} cyl={Math.atan2(knee[1] - hip[1], knee[0] - hip[0])} />
        <InkForm pts={limbPts(knee, ankle, legW[1] * u * 0.5, legW[2] * u * 0.5)} v={tv} line={lw} seed={seed + 12 + i} />
        <InkForm pts={footPts} v={shoes} line={lw} seed={seed + 14 + i} hatch={0.2} />
      </g>
    );
  };
  const armOf = (i: number, dark: number) => {
    const s = J.shoulder[i];
    const e = J.elbow[i];
    const w = J.wrist[i];
    const h = J.hand[i];
    return (
      <g key={`arm${i}`}>
        <InkForm pts={limbPts(s, e, armW[0] * u * 0.5, armW[1] * u * 0.5)} v={upperV - dark} line={lw} seed={seed + 20 + i} grad={0.2} />
        <InkForm pts={limbPts(e, w, armW[1] * u * 0.5, armW[2] * u * 0.46)} v={foreV - dark} line={lw} seed={seed + 22 + i} grad={0.2} />
        <InkForm pts={ellipsePts(h[0], h[1], 0.15 * u, 0.2 * u, Math.atan2(h[1] - w[1], h[0] - w[0]) - Math.PI / 2)} v={skin - dark} line={lw * 0.9} seed={seed + 24 + i} />
      </g>
    );
  };
  // 躯干：按截面行在骨盆局部坐标里拼轮廓，再按前倾旋转
  const rot = (x: number, y: number): Pt => {
    const a = q.lean * f;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const X = x * u;
    const Y = -y * u;
    return [J.pelvis[0] + X * ca - Y * sa, J.pelvis[1] + X * sa + Y * ca];
  };
  const rows = B.rows;
  const torsoOutline = (y0: number, y1: number, inset = 0): Pt[] => {
    const rs = rows.filter((r) => r[0] <= y0 + 1e-6 && r[0] >= y1 - 1e-6);
    const A: Pt[] = [];
    const Bk: Pt[] = [];
    rs.forEach((r) => {
      if (front) {
        A.push(rot(r[1] - inset, r[0]));
        Bk.push(rot(-(r[1] - inset), r[0]));
      } else {
        A.push(rot(f * (r[2] - inset), r[0]));
        Bk.push(rot(f * (r[3] + inset), r[0]));
      }
    });
    return catmull(A.concat(Bk.reverse()), true, 4);
  };
  const top = rows[0][0];
  const torso = torsoOutline(top, rows[rows.length - 1][0]);
  const parts: React.ReactNode[] = [];
  // 远侧手臂、远侧腿
  if (!front) {
    parts.push(armOf(far, 0.08));
    parts.push(legOf(far, 0.06));
  } else {
    parts.push(legOf(0, 0));
    parts.push(legOf(1, 0));
  }
  if (!front) parts.push(legOf(near, 0));
  // 裙子
  const waistY = child ? 0.6 : 0.95;
  if (c.skirt) {
    const len = c.skirt.len;
    const hw = child ? 0.62 : 0.7;
    const sk = front
      ? [rot(-hw, waistY), rot(hw, waistY), rot(hw * 1.5, waistY - len), rot(-hw * 1.5, waistY - len)]
      : [rot(f * 0.4, waistY), rot(f * (0.55 + len * 0.14), waistY - len), rot(-f * (0.55 + len * 0.12), waistY - len), rot(-f * 0.35, waistY)];
    parts.push(<InkForm key="skirt" pts={catmull(sk, true, 3)} v={c.skirt.v} line={lw} seed={seed + 30} shade={u * 0.12} />);
  }
  parts.push(<InkForm key="torso" pts={torso} v={c.coat ?? shirt} line={lw} seed={seed + 31} grad={0.2} shade={u * 0.1} />);
  if (c.vest !== undefined && c.coat === undefined) {
    parts.push(<InkForm key="vest" pts={torsoOutline(top - 0.3, rows[rows.length - 2][0] + 0.2, 0.02)} v={c.vest} line={lw * 0.9} seed={seed + 32} />);
    if (front) parts.push(<InkForm key="vneck" pts={[rot(-0.28, top - 0.1), rot(0, top - 0.85), rot(0.28, top - 0.1)]} v={shirt} line={lw * 0.8} seed={seed + 33} />);
  }
  if (c.apron !== undefined) {
    // 围裙：上沿跟着躯干（胸前），腰以下按重力竖直垂到膝下，下摆略宽
    const len = child ? 1.3 : 2.5;
    const wTop = front ? [rot(-0.42, top - 0.45), rot(0.42, top - 0.45)] : [rot(f * 0.5, top - 0.45), rot(f * 0.2, top - 0.45)];
    const wa = front ? rot(0.55, waistY) : rot(f * 0.56, waistY);
    const wb = front ? rot(-0.55, waistY) : rot(-f * 0.2, waistY);
    const hang = (p0: Pt, dx: number): Pt => [p0[0] + dx * u, p0[1] + len * u];
    const ap: Pt[] = front
      ? [wTop[0], wTop[1], wa, hang(wa, 0.12), hang(wb, -0.12), wb]
      : [wTop[0], wa, hang(wa, f * 0.22), hang(wb, f * 0.05), wb, wTop[1]];
    parts.push(<InkForm key="apron" pts={catmull(ap, true, 3)} v={c.apron} line={lw} seed={seed + 34} hatch={0} shade={u * 0.06} />);
    parts.push(<InkStroke key="tie" pts={[rot(-f * 0.35, waistY + 0.08), rot(f * 0.5, waistY + 0.08)]} w={lw * 0.8} />);
    if (!front) parts.push(<InkStroke key="fold" pts={[hang(wa, f * 0.02), [(wa[0] + wb[0]) / 2 + f * 0.1 * u, wa[1] + len * u * 0.25]]} w={lw * 0.6} opacity={0.6} />);
  }
  // 脖子、头
  const hc = J.head;
  const hs = u;
  const prof = front ? FRONT : PROFILE;
  const tilt = (q.nod * 0.6 + q.lean * 0.3) * f;
  const headPts = catmull(
    prof.map(([x, y]) => {
      const X = x * f * hs;
      const Y = y * hs;
      return [hc[0] + X * Math.cos(tilt) - Y * Math.sin(tilt), hc[1] + X * Math.sin(tilt) + Y * Math.cos(tilt)] as Pt;
    }),
    true,
    3,
  );
  const hp = (x: number, y: number): Pt => {
    const X = x * f * hs;
    const Y = y * hs;
    return [hc[0] + X * Math.cos(tilt) - Y * Math.sin(tilt), hc[1] + X * Math.sin(tilt) + Y * Math.cos(tilt)];
  };
  parts.push(
    <InkForm key="neck" pts={limbPts(J.neck, hp(front ? 0 : -0.05, 0.3), 0.2 * u, 0.18 * u)} v={skin - 0.05} line={lw} seed={seed + 40} />,
  );
  if (c.longHair) {
    const lh = front
      ? [hp(-0.42, -0.2), hp(-0.46, 0.55), hp(-0.2, 0.62), hp(0.2, 0.62), hp(0.46, 0.55), hp(0.42, -0.2), hp(0, -0.56)]
      : [hp(0.1, -0.56), hp(-0.52, -0.2), hp(-0.56, 0.6), hp(-0.2, 0.66), hp(-0.1, 0.2), hp(0.3, -0.3)];
    parts.push(<InkForm key="hairBack" pts={catmull(lh, true, 4)} v={c.hair ?? 0.18} line={lw} seed={seed + 41} />);
  }
  parts.push(<InkForm key="head" pts={headPts} v={skin} line={lw} seed={seed + 42} grad={0.2} hatch={0} shade={u * 0.085} />);
  // 头发
  const hairV = c.hair ?? 0.14;
  const hairPts = front
    ? [hp(-0.37, -0.05), hp(-0.33, -0.36), hp(0, -0.53), hp(0.33, -0.36), hp(0.37, -0.05), hp(0.28, -0.22), hp(0, -0.3), hp(-0.28, -0.22)]
    : [hp(0.3, -0.38), hp(0.05, -0.53), hp(-0.36, -0.42), hp(-0.5, -0.1), hp(-0.44, 0.2), hp(-0.25, 0.12), hp(-0.12, -0.12), hp(0.18, -0.24)];
  parts.push(<InkForm key="hair" pts={catmull(hairPts, true, 4)} v={hairV} line={lw * 0.8} seed={seed + 43} />);
  // 脸：默片妆（深眼睑、深唇）
  const eyeY = -0.02;
  const browY = -0.12 - q.brow * 0.04;
  const eyes: Pt[] = front ? [hp(-0.14, eyeY), hp(0.14, eyeY)] : [hp(0.28, eyeY)];
  eyes.forEach((e, i) => {
    const wink = q.eyes === "closed" || (q.eyes === "wink" && i === (front ? 1 : 0));
    const big = q.eyes === "wide" ? 1.35 : 1;
    if (wink) {
      parts.push(<InkStroke key={`e${i}`} pts={[[e[0] - 0.07 * u, e[1]], [e[0], e[1] + 0.025 * u], [e[0] + 0.07 * u, e[1]]]} w={lw * 1.4} taper={0.2} />);
    } else {
      parts.push(<ellipse key={`el${i}`} cx={e[0]} cy={e[1]} rx={0.085 * u * big} ry={0.05 * u * big} fill={grey(0.35)} />);
      parts.push(<circle key={`ep${i}`} cx={e[0] + (front ? 0 : f * 0.02 * u)} cy={e[1]} r={0.03 * u * big} fill={SF.ink} />);
    }
    const bx = e[0];
    const by = hp(0, browY)[1];
    const inner = front ? (i === 0 ? 1 : -1) : -f;
    const lift = q.brow * 0.03 * u;
    parts.push(
      <InkStroke
        key={`b${i}`}
        pts={[[bx - inner * 0.1 * u, by + lift * 0.3], [bx + inner * 0.1 * u, by - lift]]}
        w={lw * 1.3}
        taper={0.25}
      />,
    );
  });
  const m = front ? hp(0, 0.3) : hp(0.34, 0.31);
  if (q.mouth === "o") parts.push(<ellipse key="m" cx={m[0]} cy={m[1]} rx={0.05 * u} ry={0.065 * u} fill={grey(0.18)} />);
  else {
    const curve = q.mouth === "smile" ? 0.035 : q.mouth === "down" ? -0.03 : 0;
    const mw = front ? 0.1 : 0.06;
    parts.push(
      <path
        key="m"
        d={`M${m[0] - mw * u} ${m[1] - curve * u}Q${m[0]} ${m[1] + curve * u * 1.6} ${m[0] + mw * u} ${m[1] - curve * u}`}
        stroke={grey(0.3)}
        strokeWidth={Math.max(1.4, 0.05 * u)}
        fill="none"
        strokeLinecap="round"
      />,
    );
  }
  if (c.moustache) {
    const mm = front ? hp(0, 0.22) : hp(0.36, 0.22);
    parts.push(<ellipse key="mo" cx={mm[0]} cy={mm[1]} rx={0.14 * u} ry={0.04 * u} fill={grey(0.12)} />);
  }
  // 帽子
  const hv = c.hatV ?? 0.15;
  const hat = c.hat ?? "none";
  if (hat !== "none") {
    let hpPts: Pt[] = [];
    let brim: Pt[] | null = null;
    if (hat === "cap") hpPts = [hp(-0.42, -0.26), hp(-0.5, -0.5), hp(-0.2, -0.7), hp(0.25, -0.7), hp(0.52, -0.5), hp(0.42, -0.26)];
    if (hat === "flatcap") {
      hpPts = [hp(-0.42, -0.24), hp(-0.38, -0.5), hp(0.1, -0.58), hp(0.55, -0.42), hp(0.62, -0.3), hp(0.3, -0.3)];
    }
    if (hat === "boater") {
      hpPts = [hp(-0.34, -0.3), hp(-0.33, -0.62), hp(0.33, -0.62), hp(0.34, -0.3)];
      brim = [hp(-0.62, -0.3), hp(0.62, -0.3), hp(0.62, -0.24), hp(-0.62, -0.24)];
    }
    if (hat === "topper") {
      hpPts = [hp(-0.33, -0.3), hp(-0.36, -1.05), hp(0.36, -1.05), hp(0.33, -0.3)];
      brim = [hp(-0.55, -0.3), hp(0.55, -0.3), hp(0.5, -0.23), hp(-0.5, -0.23)];
    }
    if (hat === "helmet") {
      hpPts = catmull([hp(-0.48, -0.22), hp(-0.42, -0.62), hp(0, -0.95), hp(0.42, -0.62), hp(0.48, -0.22)], true, 4);
      brim = [hp(-0.56, -0.24), hp(0.56, -0.24), hp(0.5, -0.17), hp(-0.5, -0.17)];
    }
    if (hat === "cloche") hpPts = catmull([hp(-0.48, 0.05), hp(-0.46, -0.45), hp(0, -0.62), hp(0.46, -0.45), hp(0.5, -0.1), hp(0.3, -0.16)], true, 4);
    if (hat === "beret") hpPts = catmull([hp(-0.5, -0.24), hp(-0.52, -0.46), hp(0, -0.66), hp(0.56, -0.44), hp(0.44, -0.26)], true, 4);
    if (hat === "cap" || hat === "flatcap") hpPts = catmull(hpPts, true, 4);
    parts.push(<InkForm key="hat" pts={hpPts} v={hv} line={lw} seed={seed + 50} grad={0.24} shade={u * 0.08} />);
    if (brim) parts.push(<InkForm key="brim" pts={brim} v={hv - 0.04} line={lw} seed={seed + 51} />);
  }
  if (p.hold) parts.push(<g key="hold">{p.hold(J)}</g>);
  // 近侧手臂
  if (!front) parts.push(armOf(near, 0));
  else {
    parts.push(armOf(0, 0));
    parts.push(armOf(1, 0));
  }
  return <g>{parts}</g>;
};

/** 接地阴影：脚下一块软的扁椭圆 */
export const ContactShadow: React.FC<{ x: number; y: number; rx: number; ry?: number; a?: number }> = ({ x, y, rx, ry = 8, a = 0.3 }) => (
  <ellipse cx={x} cy={y} rx={rx} ry={ry} fill={`rgba(20,16,12,${a})`} />
);
