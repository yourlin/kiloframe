// 剪影角色：特工 Agent（窄檐帽、宽肩外套、尖鞋、一条热色领带）、信使 Courier（宽平檐帽、A 字风衣、热色内衬、手腕上拴着钥匙）。
// 坐标：脚底中点为原点，y 向下，面朝 +x。s = 缩放（s=1 时特工约 540px 高 = 半个 1080 画面）。
// 永远侧面；所有表演靠轮廓和时间。人物的位置和姿势按一拍二（twos）取整。
import React from "react";
import { Piece, Silhouette, Slit, useSpy } from "./Stage";
import { circP, ellP, Poly, rough, roughC, smooth, toD } from "./rough";

const R = Math;
const deg = (r: number) => (r * 180) / Math.PI;
const P = (key: string, fn: () => Poly, seed: number, amp = 1.3, step = 9) => roughC(key, fn, seed, amp, step);
const limbP = (len: number, w0: number, w1: number, cap0 = 0.5, cap1 = 0.5): Poly => {
  const a = w0 / 2, b = w1 / 2;
  return smooth([[-a, -a * cap0], [0, -a * cap0 * 1.6], [a, -a * cap0], [b * 1.05, len * 0.55], [b, len], [0, len + b * cap1 * 1.4], [-b, len], [-a * 1.05, len * 0.45]], 1);
};
const Part: React.FC<{ poly: Poly; fill: string; x: number; y: number; rot: number; gap?: number; shadow?: boolean }> = ({ poly, fill, x, y, rot, gap, shadow }) => (
  <Piece poly={poly} fill={fill} transform={`translate(${x} ${y}) rotate(${deg(rot)})`} gap={gap} shadow={shadow} />
);
/** 已在剪影图层里就直接画，否则包一层剪影 */
const Sil: React.FC<{ children?: React.ReactNode; opacity?: number }> = ({ children, opacity }) => {
  const { inLayer } = useSpy();
  return inLayer ? <>{children}</> : <Silhouette opacity={opacity}>{children}</Silhouette>;
};

// ═══════════════ 姿势 ═══════════════
/** 角色姿势（弧度）：lean 前倾、bob 上下、th 大腿、kn 膝、ft 脚、sh 肩、el 肘；F 近侧、B 远侧；tie 领带飘起 0～1；tph 领带波相位 */
export type Pose = {
  lean: number; bob: number; head: number;
  thF: number; knF: number; ftF: number; thB: number; knB: number; ftB: number;
  shF: number; elF: number; shB: number; elB: number;
  tie: number; tph: number;
  eye?: "peek" | "open"; suck?: number; headFlip?: boolean;
  /** 信使：风衣后摆飞起 0～1、摆动相位、钥匙链摆角 */
  flare?: number; ph?: number; key?: number;
};

export const POSE: Record<"stand" | "flatten" | "skid" | "overShoulder" | "leap" | "reach" | "lookBack", Pose> = {
  stand: { lean: 0, bob: 0, head: 0, thF: 0.04, knF: 0.02, ftF: 0, thB: -0.04, knB: 0.02, ftB: 0, shF: 0.05, elF: 0.12, shB: -0.04, elB: 0.1, tie: 0, tph: 0, flare: 0, ph: 0, key: 0 },
  /** 贴墙收腹（藏在字母后面） */
  flatten: { lean: -0.03, bob: -6, head: -0.12, thF: 0.02, knF: 0, ftF: 0.55, thB: -0.02, knB: 0, ftB: 0.55, shF: -0.08, elF: -0.05, shB: -0.1, elB: -0.05, tie: -0.95, tph: 1.2, eye: "peek", suck: 1 },
  /** 急停 */
  skid: { lean: -0.42, bob: 34, head: 0.2, thF: 1.05, knF: 0.05, ftF: -0.45, thB: 0.1, knB: 1.55, ftB: 0.2, shF: -1.4, elF: 0.4, shB: -1.9, elB: 0.5, tie: 0.1, tph: 1 },
  /** 回头看 */
  overShoulder: { lean: -0.05, bob: 0, head: 0, thF: 0.3, knF: 0.2, ftF: 0, thB: -0.2, knB: 0.35, ftB: 0, shF: 0.4, elF: 0.9, shB: -0.3, elB: 0.4, tie: 0.15, tph: 2, headFlip: true, eye: "open" },
  /** 跨越（跳车厢、跳楼） */
  leap: { lean: 0.38, bob: -30, head: -0.15, thF: 1.3, knF: 1.25, ftF: 0.1, thB: -0.95, knB: 0.55, ftB: 0.5, shF: 1.95, elF: 0.35, shB: -1.25, elB: 0.45, tie: 1.05, tph: 3 },
  /** 向上伸手抓 */
  reach: { lean: 0.15, bob: -40, head: -0.5, thF: 0.5, knF: 1.4, ftF: 0.2, thB: -0.4, knB: 1.2, ftB: 0.4, shF: 2.9, elF: 0.1, shB: 0.6, elB: 1.2, tie: 1.0, tph: 4, eye: "open" },
  /** 信使回头 */
  lookBack: { lean: -0.04, bob: 0, head: 0, thF: 0.1, knF: 0.05, ftF: 0, thB: -0.12, knB: 0.1, ftB: 0, shF: 0.15, elF: 0.3, shB: -0.1, elB: 0.2, tie: 0, tph: 0, flare: 0.05, ph: 0, key: 0.25, headFlip: true },
};

/** 跑步循环：p ∈ [0,1) 一个循环 = 两步（= 2 拍）。前倾 0.3，领带向后飘约 65° */
export function runPose(p: number, o: { lean?: number; tie?: number } = {}): Pose {
  const f = p * R.PI * 2;
  const leg = (q: number) => {
    const s = R.sin(q);
    return [0.18 + 0.78 * s, 0.12 + 1.5 * R.pow(R.max(0, R.sin(q + 2.1)), 1.4) + 0.15 * R.max(0, -s), -0.05 + 0.7 * R.max(0, R.sin(q + 2.6))];
  };
  const [thF, knF, ftF] = leg(f), [thB, knB, ftB] = leg(f + R.PI);
  return {
    lean: o.lean ?? 0.3, bob: -14 * R.abs(R.cos(f)) + 6, head: -0.12, thF, knF, ftF, thB, knB, ftB,
    shF: 0.1 - 0.72 * R.sin(f), elF: 1.7 + 0.2 * R.sin(f), shB: 0.1 + 0.72 * R.sin(f), elB: 1.7 - 0.2 * R.sin(f),
    tie: o.tie ?? 0.72, tph: f * 1.3, flare: 0.95, ph: p * R.PI * 4, key: R.sin(f + 1) * 0.9 - 0.6,
  };
}
/** 走路循环：一步一拍，外套摆动 */
export function walkPose(p: number, o: { lean?: number; flare?: number } = {}): Pose {
  const f = p * R.PI * 2;
  const leg = (q: number) => [0.02 + 0.42 * R.sin(q), 0.1 + 0.7 * R.pow(R.max(0, R.sin(q + 1.7)), 2), -0.05 + 0.3 * R.max(0, R.sin(q + 2.4))];
  const [thF, knF, ftF] = leg(f), [thB, knB, ftB] = leg(f + R.PI);
  return { lean: o.lean ?? 0.06, bob: -6 * R.abs(R.cos(f)) + 3, head: 0, thF, knF, ftF, thB, knB, ftB, shF: 0.05 - 0.45 * R.sin(f), elF: 0.35, shB: 0.05 + 0.45 * R.sin(f), elB: 0.35, tie: 0.2, tph: f, flare: o.flare ?? 0.12, ph: f, key: R.sin(f + 0.8) * 0.5 };
}
/** 偷偷摸摸地走（跑步姿势收一半） */
export const sneakPose = (p: number) => blendPose(POSE.stand, runPose(p, { lean: 0.14, tie: 0.25 }), 0.45);
/** 两个姿势插值 */
export function blendPose(a: Pose, b: Pose, u: number): Pose {
  const o: Record<string, unknown> = { ...a };
  for (const k of Object.keys(b)) {
    const av = (a as Record<string, unknown>)[k], bv = (b as Record<string, unknown>)[k];
    o[k] = typeof av === "number" && typeof bv === "number" ? av + (bv - av) * u : u > 0.5 ? bv : av;
  }
  return o as Pose;
}

// ═══════════════ 特工 ═══════════════
const AG = { hipY: -282, thigh: 136, shin: 132, uarm: 112, farm: 96, shoulder: [2, -150] as [number, number] };
const agJacket = (): Poly => [[-40, 46], [-30, -8], [-32, -96], [-30, -148], [-16, -170], [10, -178], [25, -170], [22, -152], [42, -128], [44, -92], [30, -26], [38, 22], [34, 40], [6, 36], [-12, 28], [-26, 50]];
const agHead = (): Poly => [[-12, 6], [-13, -12], [-22, -24], [-31, -46], [-26, -70], [-6, -82], [16, -78], [27, -64], [30, -52], [27, -47], [31, -43], [44, -33], [44, -30], [31, -28], [33, -23], [29, -20], [32, -16], [26, -7], [15, -2], [10, 6]];
const agBrim = (): Poly => [[-42, -63], [-22, -69], [14, -73], [44, -74], [55, -69], [48, -64], [18, -63], [-10, -61], [-34, -58]];
const agCrown = (): Poly => smooth([[-27, -70], [-25, -93], [-15, -104], [-2, -98], [9, -104], [22, -99], [29, -72]], 1);
const agFoot = (): Poly => [[-13, -8], [-15, 9], [44, 11], [56, 7], [44, -3], [16, -9]];
const agHand = (): Poly => [[-7, -3], [8, -3], [8, 16], [2, 36], [-5, 21]];
const agCollar = (): Poly => [[16, -170], [27, -164], [22, -150]];

function tiePoly(fly: number, ph: number, len = 96 + R.abs(fly) * 18) {
  let x = 0, y = 0;
  const n = 10, L: Poly = [], Rr: Poly = [];
  const base = 0.1 + fly * 1.45;
  for (let i = 0; i <= n; i++) {
    const u = i / n, w = i === n ? 0.5 : (7 - 2.2 * u) * (1 + 0.12 * R.sin(ph * 1.3 + u * 7));
    const a = base + R.sin(ph + u * 5.5) * (0.1 + R.abs(fly) * 0.5) * u;
    const dx = -R.sin(a), dy = R.cos(a);
    if (i > 0) { x += (dx * len) / n; y += (dy * len) / n; }
    L.push([x + dy * w, y - dx * w]);
    Rr.push([x - dy * w, y + dx * w]);
  }
  return { body: L.concat(Rr.reverse()), knot: [[-6, -4], [6, -4], [4, 7], [-4, 7]] as Poly };
}

export type FigureProps = {
  /** 脚底中点（像素） */
  x: number;
  y: number;
  /** 缩放：1 ≈ 540px 高 */
  s?: number;
  pose?: Partial<Pose>;
  /** 面朝左 */
  flip?: boolean;
  /** 墨色（默认 inks.ink） */
  col?: string;
  /** 颜色点（领带 / 内衬，默认 inks.hot） */
  accent?: string;
  opacity?: number;
};

/** 特工：侧影，红领带是唯一的颜色，跑起来向后飘 */
export const Agent: React.FC<FigureProps> = ({ x, y, s = 1, pose, flip, col, accent, opacity }) => {
  const { inks } = useSpy();
  const p: Pose = { ...POSE.stand, ...pose } as Pose;
  const ink = col ?? inks.ink, hot = accent ?? inks.hot;
  const hip: [number, number] = [0, AG.hipY + p.bob];
  const L = p.lean;
  const T = (px: number, py: number): [number, number] => [hip[0] + px * R.cos(L) - py * R.sin(L), hip[1] + px * R.sin(L) + py * R.cos(L)];
  const sh = T(AG.shoulder[0], AG.shoulder[1]), neck = T(12, -170);
  const leg = (th: number, kn: number, ft: number, front: boolean) => {
    const knee: [number, number] = [hip[0] + R.sin(th) * AG.thigh, hip[1] + R.cos(th) * AG.thigh];
    const sa = th - kn;
    const ank: [number, number] = [knee[0] + R.sin(sa) * AG.shin, knee[1] + R.cos(sa) * AG.shin];
    return (
      <g>
        <Part poly={P("agThigh", () => limbP(AG.thigh, 32, 21), 11)} fill={ink} x={hip[0]} y={hip[1]} rot={-th} />
        <Part poly={P("agShin", () => limbP(AG.shin, 21, 14), 12)} fill={ink} x={knee[0]} y={knee[1]} rot={-sa} />
        <Part poly={P("agFoot", agFoot, 13)} fill={ink} x={ank[0]} y={ank[1]} rot={-sa + ft} />
        <Slit x={knee[0]} y={knee[1]} ang={-sa} len={30} />
        {front && <Slit x={hip[0] + R.sin(th) * 44} y={hip[1] + R.cos(th) * 44} ang={-th} len={38} />}
      </g>
    );
  };
  const arm = (shA: number, el: number, front: boolean) => {
    const elb: [number, number] = [sh[0] + R.sin(shA) * AG.uarm, sh[1] + R.cos(shA) * AG.uarm];
    const fa = shA + el;
    const wr: [number, number] = [elb[0] + R.sin(fa) * AG.farm, elb[1] + R.cos(fa) * AG.farm];
    return (
      <g>
        <Part poly={P("agUarm", () => limbP(AG.uarm, 26, 19), 21)} fill={ink} x={sh[0]} y={sh[1]} rot={-shA} />
        <Part poly={P("agFarm", () => limbP(AG.farm, 19, 15), 22)} fill={ink} x={elb[0]} y={elb[1]} rot={-fa} />
        <Part poly={P("agHand", agHand, 24)} fill={ink} x={wr[0] + R.sin(fa) * 4} y={wr[1] + R.cos(fa) * 4} rot={-fa} />
        {front && <Part poly={P("agCuff", () => [[-8, -2], [8, -2], [8, 3], [-8, 3]], 23, 0.5)} fill={inks.paper} x={wr[0]} y={wr[1]} rot={-fa} />}
        {front && <Slit x={sh[0] + R.sin(shA) * 10} y={sh[1] + R.cos(shA) * 10} ang={-shA} len={30} />}
        <Slit x={elb[0]} y={elb[1]} ang={-fa} len={24} />
      </g>
    );
  };
  const ta = T(27, -160);
  const tp = tiePoly(p.tie, p.tph);
  const ey: Poly | null = p.eye === "peek" ? [[16, -52], [26, -54], [25, -50], [16, -49]] : p.eye === "open" ? [[15, -53], [25, -55], [24, -49], [15, -48]] : null;
  return (
    <Sil opacity={opacity}>
      <g transform={`translate(${x} ${y}) scale(${s * (flip ? -1 : 1)} ${s})`}>
        {arm(p.shB, p.elB, false)}
        {leg(p.thB, p.knB, p.ftB, false)}
        <g transform={`translate(${hip[0]} ${hip[1]}) rotate(${deg(L)}) scale(${p.suck ? 0.86 : 1} 1)`}>
          <Piece poly={P("agJacket", agJacket, 31)} fill={ink} />
          <Piece poly={P("agCollar", agCollar, 32, 0.5)} fill={inks.paper} />
        </g>
        <g transform={`translate(${neck[0]} ${neck[1]}) rotate(${deg(p.head + L * 0.4)}) scale(${p.headFlip ? -1 : 1} 1)`}>
          <Piece poly={P("agHead", agHead, 41, 1.0, 7)} fill={ink} />
          {ey && <Piece poly={ey} fill={inks.paper} />}
          <Piece poly={P("agBrim", agBrim, 42, 0.9, 7)} fill={ink} />
          <Piece poly={P("agCrown", agCrown, 43, 1.0, 7)} fill={ink} />
          <Slit x={1} y={-71.5} ang={-0.035} len={56} w={2.2} />
        </g>
        {leg(p.thF, p.knF, p.ftF, true)}
        <g transform={`translate(${ta[0]} ${ta[1]}) rotate(${deg(L * (1 - p.tie * 0.6))})`}>
          <Piece poly={rough(tp.body, 51, 0.6, 6)} fill={hot} />
          <Piece poly={tp.knot} fill={hot} />
        </g>
        {arm(p.shF, p.elF, true)}
      </g>
    </Sil>
  );
};

// ═══════════════ 信使 ═══════════════
const CO = { hipY: -300, thigh: 142, shin: 138, uarm: 118, farm: 108 };
function coatPoly(flare: number, ph: number): Poly {
  const bx = -78 - flare * 70, by = 150 - flare * 70;
  const fx = 62 + R.sin(ph) * 6 * flare, fy = 150 - flare * 10;
  return smooth([[30, -232], [44, -212], [46, -150], [42, -60], [fx, fy], [(fx + bx) * 0.5 + 8, (fy + by) * 0.5 + 6 + flare * 18], [bx, by], [-42, -90], [-40, -180], [-30, -222], [-22, -250], [-6, -232], [14, -238]], 1);
}
const coHead = (): Poly => [[-14, 4], [-18, -16], [-26, -34], [-24, -62], [-6, -76], [16, -72], [26, -58], [30, -46], [40, -34], [30, -28], [26, -14], [14, -4], [10, 4]];
const coBrim = (): Poly => [[-66, -70], [-30, -76], [30, -78], [82, -76], [84, -70], [30, -68], [-30, -66], [-64, -64]];
const coCrown = (): Poly => [[-30, -74], [-27, -104], [-4, -108], [22, -106], [28, -76]];
const coGlove = (): Poly => [[-10, -3], [11, -3], [12, 18], [3, 40], [-7, 24]];
const coShoe = (): Poly => [[-12, -8], [-14, 9], [40, 11], [50, 6], [38, -3], [14, -9]];

/** 信使（反派）：比特工高 1.2 倍，宽平檐帽、A 字风衣（跑起来翻出热色内衬），手腕上用链子拴着被追的东西 */
export const Courier: React.FC<FigureProps & { noKey?: boolean; keyCol?: string }> = ({ x, y, s = 1, pose, flip, col, accent, noKey, keyCol, opacity }) => {
  const { inks } = useSpy();
  const p: Pose = { ...POSE.stand, ...pose } as Pose;
  const ink = col ?? inks.ink, hot = accent ?? inks.hot;
  const flare = p.flare ?? 0;
  const hip: [number, number] = [0, CO.hipY + p.bob], L = p.lean;
  const T = (px: number, py: number): [number, number] => [hip[0] + px * R.cos(L) - py * R.sin(L), hip[1] + px * R.sin(L) + py * R.cos(L)];
  const sh = T(4, -190), neck = T(8, -236);
  const leg = (th: number, kn: number, ft: number) => {
    const knee: [number, number] = [hip[0] + R.sin(th) * CO.thigh, hip[1] + R.cos(th) * CO.thigh], sa = th - kn;
    const ank: [number, number] = [knee[0] + R.sin(sa) * CO.shin, knee[1] + R.cos(sa) * CO.shin];
    return (
      <g>
        <Part poly={P("coThigh", () => limbP(CO.thigh, 30, 22), 111)} fill={ink} x={hip[0]} y={hip[1]} rot={-th} />
        <Part poly={P("coShin", () => limbP(CO.shin, 20, 14), 112)} fill={ink} x={knee[0]} y={knee[1]} rot={-sa} />
        <Part poly={P("coShoe", coShoe, 113)} fill={ink} x={ank[0]} y={ank[1]} rot={-sa + ft} />
        <Slit x={knee[0]} y={knee[1]} ang={-sa} len={26} />
      </g>
    );
  };
  const armPts = (shA: number, el: number) => {
    const elb: [number, number] = [sh[0] + R.sin(shA) * CO.uarm, sh[1] + R.cos(shA) * CO.uarm], fa = shA + el;
    const wr: [number, number] = [elb[0] + R.sin(fa) * CO.farm, elb[1] + R.cos(fa) * CO.farm];
    return { elb, fa, wr };
  };
  const arm = (shA: number, el: number, front: boolean) => {
    const { elb, fa, wr } = armPts(shA, el);
    return (
      <g>
        <Part poly={P("coUarm", () => limbP(CO.uarm, 36, 30), 121)} fill={ink} x={sh[0]} y={sh[1]} rot={-shA} />
        <Part poly={P("coFarm", () => limbP(CO.farm, 30, 24), 122)} fill={ink} x={elb[0]} y={elb[1]} rot={-fa} />
        <Part poly={P("coGlove", coGlove, 123)} fill={ink} x={wr[0] + R.sin(fa) * 3} y={wr[1] + R.cos(fa) * 3} rot={-fa} />
        {front && (
          <>
            <Slit x={elb[0]} y={elb[1]} ang={-fa} len={32} />
            <Slit x={sh[0] + R.sin(shA) * 12} y={sh[1] + R.cos(shA) * 12} ang={-shA} len={40} />
            <Slit x={wr[0]} y={wr[1]} ang={-fa} len={26} />
          </>
        )}
      </g>
    );
  };
  const { wr } = armPts(p.shF, p.elF);
  const ka = p.key ?? 0, chainL = 46;
  const kx = wr[0] + R.sin(ka) * chainL, ky = wr[1] + 20 + R.cos(ka) * chainL;
  const k = (flare - 0.3) / 0.7, bx = -78 - flare * 70, by = 150 - flare * 70;
  return (
    <Sil opacity={opacity}>
      <g transform={`translate(${x} ${y}) scale(${s * (flip ? -1 : 1)} ${s})`}>
        {arm(p.shB, p.elB, false)}
        {leg(p.thB, p.knB, p.ftB)}
        {leg(p.thF, p.knF, p.ftF)}
        <g transform={`translate(${hip[0]} ${hip[1]}) rotate(${deg(L)})`}>
          {flare > 0.3 && <Piece poly={rough([[-24, 60], [bx - 4, by + 2], [bx + 26, by + 34 * k], [-18, 150 - k * 6]], 131, 1.0, 9)} fill={hot} />}
          <Piece poly={rough(coatPoly(flare, p.ph ?? 0), 132, 1.3, 9)} fill={ink} />
          <Slit x={2} y={-91.5} ang={-0.047} len={84} w={3} />
        </g>
        <g transform={`translate(${neck[0]} ${neck[1]}) rotate(${deg(p.head + L * 0.5)}) scale(${p.headFlip ? -1 : 1} 1)`}>
          <Piece poly={P("coHead", coHead, 141, 1.0, 7)} fill={ink} />
          <Piece poly={[[14, -52], [27, -54], [26, -49], [14, -47]]} fill={inks.paper} />
          <Piece poly={P("coCollar", () => [[-24, 8], [-30, -40], [-12, -18], [4, -6], [22, -30], [30, 6]], 142, 1.0, 7)} fill={ink} />
          <Piece poly={P("coBrim", coBrim, 143, 0.9, 7)} fill={ink} />
          <Piece poly={P("coCrown", coCrown, 144, 1.0, 7)} fill={ink} />
        </g>
        {arm(p.shF, p.elF, true)}
        {!noKey && (
          <g>
            {[1, 2, 3, 4, 5].map((i) => {
              const u = i / 6;
              return <Piece key={i} poly={ellP(wr[0] + (kx - wr[0]) * u, wr[1] + 20 + (ky - wr[1] - 20) * u, 3.2, 4.6, 10, ka)} fill={keyCol ?? inks.warm} />;
            })}
            <Key x={kx} y={ky} s={0.62} rot={-ka} col={keyCol} />
          </g>
        )}
      </g>
    </Sil>
  );
};

// ═══════════════ 被追的东西：钥匙、钥匙孔 ═══════════════
const keyOut = (): Poly => {
  const r = 26, pts: Poly = [];
  for (let i = 0; i <= 30; i++) {
    const a = R.PI * 0.5 + 0.36 + (i / 30) * (R.PI * 2 - 0.72);
    pts.push([R.cos(a) * r, R.sin(a) * r]);
  }
  const t = R.sin(0.36) * r;
  return pts.concat([[t, 72], [15, 76], [15, 88], [11, 90], [11, 96], [19, 100], [19, 114], [6, 118], [-6, 118], [-19, 114], [-19, 100], [-11, 96], [-11, 90], [-15, 88], [-15, 76], [-t, 72]]);
};

/** 钥匙（被追的东西）：原点 = 圆头中心，杆沿 +y，长约 145（s=1）。永远贴在一块黑衬底上（墨色描边），是画面里最亮的东西 */
export const Key: React.FC<{ x: number; y: number; s?: number; rot?: number; col?: string; backing?: number }> = ({ x, y, s = 1, rot = 0, col, backing = 3.2 }) => {
  const { inks } = useSpy();
  const out = P("keyOut", keyOut, 171, 0.7, 6);
  const hole = P("keyHole", () => circP(0, -4, 7, 16), 172, 0.3, 4);
  return (
    <g transform={`translate(${x} ${y}) rotate(${deg(rot)}) scale(${s})`}>
      {backing > 0 && <path d={toD(out)} fill={inks.ink} stroke={inks.ink} strokeWidth={backing * 2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
      <Piece poly={[out, hole]} fill={col ?? inks.warm} gap={0} />
      <Piece poly={[[-3, 0], [3, 0], [5, 12], [-5, 12]]} fill={inks.ink} gap={0} shadow={false} />
      <Piece poly={[[-4, 26], [-2, 26], [-2, 66], [-4, 66]]} fill="rgba(255,245,210,.55)" gap={0} shadow={false} />
    </g>
  );
};

/** 钥匙孔轮廓：圆 + 下宽的竖，高 154（k=1），原点 = 圆心 */
export function keyholeP(k = 1): Poly {
  const r = 31 * k, o: Poly = [];
  const a0 = Math.asin(12.5 / 31);
  for (let i = 0; i <= 32; i++) {
    const a = Math.PI / 2 + a0 + (i / 32) * (Math.PI * 2 - 2 * a0);
    o.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return o.concat([[12.5 * k, 60 * k], [23.5 * k, 123 * k], [-23.5 * k, 123 * k], [-12.5 * k, 60 * k]]);
}

/** 钥匙孔（冷开场的单个图形、片名锁板上的孔）：x,y = 圆心，h = 总高（像素），grow = 横向长开 0～1 */
export const Keyhole: React.FC<{ x: number; y: number; h: number; col?: string; grow?: number }> = ({ x, y, h, col, grow = 1 }) => {
  const { inks } = useSpy();
  const k = h / 154;
  return <Piece poly={roughC("khT", () => keyholeP(1), 301, 0.7, 6)} fill={col ?? inks.hot} gap={0} shadow={false} transform={`translate(${x} ${y}) scale(${k * Math.max(0.02, grow)} ${k})`} />;
};

/** 黑手套 + 袖子（从画外伸进来抓东西）。rot 弧度：袖子方向；fist = 握拳并攥着钥匙 */
export const Glove: React.FC<{ x: number; y: number; s?: number; rot?: number; fist?: boolean }> = ({ x, y, s = 1, rot = 0, fist }) => {
  const { inks } = useSpy();
  return (
    <Sil>
      <g transform={`translate(${x} ${y}) rotate(${deg(rot)}) scale(${s})`}>
        <Piece poly={rough([[-26, -400], [26, -400], [22, -10], [-22, -10]], 1300, 1.2, 10)} fill={inks.ink} />
        {!fist && <Piece poly={[[-20, -14], [22, -14], [26, 22], [16, 60], [8, 30], [2, 64], [-6, 30], [-14, 58], [-18, 26], [-30, 34], [-24, 4]]} fill={inks.ink} />}
        {fist && <Piece poly={rough([[-22, -14], [22, -14], [26, 26], [-24, 30]], 1301, 1, 8)} fill={inks.ink} />}
        {fist && <Key x={0} y={30} s={0.9} rot={0.2} />}
      </g>
    </Sil>
  );
};
