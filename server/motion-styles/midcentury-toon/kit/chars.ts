// 角色和产品：几何化的讲解员（蛋形头、鼻子是脸轮廓的一部分、四指手套）、四种手形、
// 一个圆形机器人产品和它的充电座（示范用的通用产品，换题材时照着这个写法画自己的产品）。
// 有限动画：身体是一张定住的画，只有胳膊、手、眼睛、嘴和手里的道具动。
import { PAL, Ctx, Pt, shape, ink, ellipse, spline, xform, move, rrect, rect, TAU, clamp, reg, path } from "./toon";

export const NAVY = "#3B4766";
export const NAVYD = "#2A3350";

export type HandKind = "open" | "flat" | "point" | "grip";
export type Face = "neutral" | "happy" | "wow" | "focus" | "wink";
export type View = "q" | "front" | "side" | "back";
export type Arm = { a1: number; a2: number };
export type Prop =
  | { kind: "phone"; hand?: "F" | "B"; behind?: boolean; dx?: number; dy?: number; rot?: number; screen?: string }
  | { kind: "dock"; hand?: "F" | "B"; behind?: boolean; dx?: number; dy?: number; s?: number; rot?: number }
  | { kind: "cable"; hand?: "F" | "B"; behind?: boolean; len?: number };
/** 讲解员的配色：上衣（主色）、上衣暗面、裤子、裤子暗面、头发、发带、皮肤 */
export type PresenterColors = { top: string; topD: string; legs: string; legsD: string; hair: string; band: string; skin: string; belt: string };
export const PRESENTER_DEFAULT: PresenterColors = {
  top: PAL.coral, topD: PAL.coralD, legs: NAVY, legsD: NAVYD, hair: PAL.hair, band: PAL.mustard, skin: PAL.skin, belt: PAL.mustard,
};
/**
 * 姿势。单位：脚底在 (0,0)，头顶约 -560（s=1 时人高约 560 px）。
 * 角度：0 = 向右，π/2 = 向下（镜像 dir 之前的屏幕方向）。
 */
export type Pose = {
  x: number; y: number; s?: number;
  /** 1 朝右，-1 朝左 */ dir?: number;
  view?: View; face?: Face;
  armF?: Arm; armB?: Arm; handF?: HandKind; handB?: HandKind;
  /** 0～1，>0.5 闭眼 */ blink?: number;
  look?: Pt;
  /** 单膝跪地（够地上的东西用，配合 kneelPose 的 IK） */ kneel?: boolean;
  prop?: Prop;
  shadow?: boolean;
  colors?: Partial<PresenterColors>;
};

const UA = 100, FA = 92;
/** 肩、肘、手腕的位置（人物局部坐标） */
export function armJoints(pose: Pose, which: "F" | "B") {
  const view = pose.view || "q";
  const sh: Pt = view === "front" ? [which === "F" ? 46 : -46, -384] : which === "F" ? [40, -384] : [-36, -386];
  const rest = view === "front" ? (which === "F" ? { a1: 1.36, a2: 1.5 } : { a1: 1.78, a2: 1.64 }) : which === "F" ? { a1: 1.3, a2: 1.52 } : { a1: 1.86, a2: 1.7 };
  const arm = pose[which === "F" ? "armF" : "armB"] || rest;
  const el: Pt = [sh[0] + Math.cos(arm.a1) * UA, sh[1] + Math.sin(arm.a1) * UA];
  const ha: Pt = [el[0] + Math.cos(arm.a2) * FA, el[1] + Math.sin(arm.a2) * FA];
  return { sh, el, ha, a2: arm.a2 };
}
/** 人物局部坐标 → 画面坐标（不含镜头） */
export function toScreen(pose: Pose, p: Pt): Pt {
  const s = pose.s ?? 1, d = pose.dir ?? 1;
  return [pose.x + p[0] * s * d, pose.y + p[1] * s];
}

/**
 * 四指手套（三指 + 拇指），从手腕 (x,y) 沿角度 a 画。
 * kind：open 张开、flat 并拢（推东西）、point 伸食指、grip 握拳。side ±1 是拇指那一侧；k 是缩放（特写里 2.3～2.6）。
 * 先描所有部件的线、再填色：一条外轮廓包住手掌和手指，指缝用细线。
 */
export function drawHand(ctx: Ctx, x: number, y: number, a: number, kind: HandKind = "open", side = 1, k = 1, skin: string = PAL.skin) {
  const parts: Pt[][] = [], seps: Pt[][] = [];
  const E = (cx: number, cy: number, rx: number, ry: number, rot = 0) => parts.push(ellipse(cx, cy, rx, ry, 18, 0, TAU, rot));
  E(12, 0, 15, 13.5);
  if (kind === "open") {
    [-0.62, 0, 0.62].forEach((r) => E(12 + Math.cos(r) * 25, Math.sin(r) * 25, 12, 5, r));
    E(4, -15 * side, 10, 5, -1.35 * side);
  } else if (kind === "flat") {
    [-10, 0, 10].forEach((dy, i) => E(34 + (i === 1 ? 3 : 0), dy, 13, 4.8));
    E(10, -15 * side, 9, 5, -0.9 * side);
    seps.push([[24, -5], [40, -5]], [[24, 5], [40, 5]]);
  } else if (kind === "point") {
    E(38, -5 * side, 19, 4.8); E(25, 5 * side, 7, 6); E(20, 11 * side, 6, 5.5); E(8, -14 * side, 8.5, 5, -1.0 * side);
  } else {
    E(26, -8, 6.5, 6.5); E(28, 1, 6.5, 6.5); E(25, 10, 6, 6); E(12, -14 * side, 9, 5.5, -0.4 * side);
    seps.push([[22, -3.5], [30, -3.5]], [[22, 5.5], [29, 5.5]]);
  }
  const P = parts.map((p) => xform(p, x, y, a, k));
  ctx.save(); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 6 * k; ctx.lineJoin = "round";
  for (const p of P) { path(ctx, p); ctx.stroke(); }
  const o = reg(77, 0.6);
  ctx.fillStyle = skin;
  for (const p of P) { path(ctx, move(p, o[0] * 0.5, o[1] * 0.5)); ctx.fill(); }
  ctx.lineWidth = 2.4 * k; ctx.lineCap = "round";
  for (const s2 of seps) { const q = xform(s2, x, y, a, k); ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); ctx.lineTo(q[1][0], q[1][1]); ctx.stroke(); }
  ctx.restore();
}

type J = ReturnType<typeof armJoints>;
function sleeve(ctx: Ctx, J: J, seed: number, col: string, colD: string) {
  const P = spline([J.sh, [(J.sh[0] + J.el[0]) / 2, (J.sh[1] + J.el[1]) / 2], J.el, [(J.el[0] + J.ha[0]) / 2, (J.el[1] + J.ha[1]) / 2], J.ha], false, 6);
  ink(ctx, P, 26, { seed, taper: false, wob: 0.08 });
  const o = reg(seed, 1);
  ink(ctx, move(P, o[0] * 0.6, o[1] * 0.6), 17, { seed: seed + 1, taper: false, wob: 0.05, color: col });
  const a = J.a2, cx = J.ha[0] - Math.cos(a) * 8, cy = J.ha[1] - Math.sin(a) * 8;
  ink(ctx, [[cx + Math.cos(a + 1.57) * 12, cy + Math.sin(a + 1.57) * 12], [cx - Math.cos(a + 1.57) * 12, cy - Math.sin(a + 1.57) * 12]], 3, { seed: seed + 2, taper: false, color: colD });
}
function drawArm(ctx: Ctx, pose: Pose, C: PresenterColors, which: "F" | "B", seed: number) {
  const Jn = armJoints(pose, which);
  const prop = pose.prop && (pose.prop.hand || "F") === which ? pose.prop : null;
  if (prop && prop.behind) drawProp(ctx, prop, Jn);
  sleeve(ctx, Jn, seed, C.top, C.topD);
  const hk = pose[which === "F" ? "handF" : "handB"] || "open";
  drawHand(ctx, Jn.ha[0], Jn.ha[1], Jn.a2, hk, which === "F" ? -1 : 1, 1, C.skin);
  if (prop && !prop.behind) drawProp(ctx, prop, Jn);
  return Jn;
}

/** 讲解员（高领毛衣 + 窄腿裤 + 波波头 + 发带）。t 是镜头内秒数 */
export function drawPresenter(ctx: Ctx, pose: Pose) {
  const C: PresenterColors = { ...PRESENTER_DEFAULT, ...(pose.colors || {}) };
  const view = pose.view || "q", face = pose.face || "neutral";
  ctx.save(); ctx.translate(pose.x, pose.y); ctx.scale((pose.s ?? 1) * (pose.dir ?? 1), pose.s ?? 1);
  if (pose.shadow !== false) { ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.ellipse(6, 2, 86, 10, 0, 0, TAU); ctx.fill(); ctx.restore(); }
  const front = view === "front" || view === "back";
  if (pose.kneel) { drawKneelLegs(ctx, C); ctx.translate(0, 150); }
  if (view !== "back") drawArm(ctx, pose, C, "B", 70);
  const legs: Pt[][] = pose.kneel ? [] : front
    ? [[[-44, -286], [-2, -286], [-8, -26], [-34, -26]], [[2, -286], [44, -286], [34, -26], [8, -26]]]
    : [[[-40, -286], [4, -286], [-4, -26], [-30, -26]], [[-2, -286], [44, -286], [34, -26], [10, -26]]];
  legs.forEach((L, i) => {
    const ax = (L[2][0] + L[3][0]) / 2;
    shape(ctx, rect(ax - 7, -30, 14, 18), { fill: C.skin, line: 0, seed: 40 + i, grain: 0 });
    shape(ctx, L, { fill: C.legs, line: 3.8, seed: 42 + i, grain: 0.3, breaks: 0.15, shade: i === 1 && !front ? [{ pts: [[26, -290], [60, -290], [60, 0], [22, 0]], color: C.legsD, alpha: 0.7 }] : null });
    const sh = front ? ellipse(ax, -7, 17, 8, 16) : spline([[ax - 16, -12], [ax + 6, -15], [ax + 28, -6], [ax + 24, 0], [ax - 16, 0]], true, 4);
    shape(ctx, sh, { fill: PAL.ink, line: 0, off: [0, 0], grain: 0 });
  });
  const torso = spline([[-52, -380], [-40, -398], [40, -398], [52, -380], [44, -310], [46, -282], [-44, -282], [-46, -310]], true, 6);
  shape(ctx, torso, { fill: C.top, line: 4.2, seed: 50, grain: 0.35, breaks: 0.2,
    shade: view === "back" || front ? null : [{ pts: [[22, -400], [70, -400], [70, -270], [26, -270]], color: C.topD, alpha: 0.5 }] });
  shape(ctx, rrect(-45, -298, 91, 14, 5), { fill: C.belt, line: 2.8, seed: 51, grain: 0.2, breaks: 0.3 });
  shape(ctx, rrect(-20, -424, 42, 30, 10), { fill: C.top, line: 3.4, seed: 52, grain: 0.3, breaks: 0.2 });
  for (let i = 0; i < 3; i++) ink(ctx, [[-16, -418 + i * 9], [18, -418 + i * 9]], 2, { seed: 53 + i, color: C.topD, taper: false });
  drawHead(ctx, pose, C, view, face);
  if (view === "back") drawArm(ctx, pose, C, "B", 70);
  drawArm(ctx, pose, C, "F", 60);
  ctx.restore();
}

function drawKneelLegs(ctx: Ctx, C: PresenterColors) {
  const leg = (P: Pt[], seed: number, col: string) => {
    ink(ctx, P, 44, { seed, taper: false, wob: 0.05 });
    const o = reg(seed, 1);
    ink(ctx, move(P, o[0] * 0.6, o[1] * 0.6), 35, { seed: seed + 1, taper: false, wob: 0.04, color: col });
  };
  leg([[-16, -128], [-20, -24], [-96, -20]], 44, C.legsD);
  shape(ctx, spline([[-150, -30], [-100, -38], [-92, -6], [-150, -4]], true, 4), { fill: PAL.ink, line: 0, off: [0, 0], grain: 0 });
  leg([[18, -128], [96, -134], [100, -30]], 46, C.legs);
  shape(ctx, spline([[84, -18], [110, -22], [140, -8], [136, 0], [84, 0]], true, 4), { fill: PAL.ink, line: 0, off: [0, 0], grain: 0 });
}
function drawHead(ctx: Ctx, pose: Pose, C: PresenterColors, view: View, face: Face) {
  const blink = pose.blink ?? 0, look = pose.look || [0, 0];
  if (view === "front" || view === "back") {
    const bob = spline([[-64, -524], [0, -566], [64, -524], [70, -454], [92, -432], [70, -426], [0, -440], [-70, -426], [-92, -432], [-70, -454]], true, 6);
    shape(ctx, bob, { fill: C.hair, line: 0, seed: 60, grain: 0.3 });
    if (view === "back") {
      shape(ctx, spline([[-66, -520], [0, -568], [66, -520], [70, -440], [0, -418], [-70, -440]], true, 6), { fill: C.hair, line: 0, seed: 61, grain: 0.3 });
      ink(ctx, spline([[-60, -528], [-20, -560], [26, -560], [62, -528]], false, 6), 10, { color: C.band, seed: 63, taper: false });
      return;
    }
    shape(ctx, ellipse(0, -478, 54, 64, 36), { fill: C.skin, line: 4, seed: 61, grain: 0.15, breaks: 0.25 });
    shape(ctx, spline([[-58, -500], [-44, -548], [16, -560], [60, -508], [30, -518], [-6, -510], [-32, -518]], true, 6), { fill: C.hair, line: 0, seed: 62, grain: 0.3 });
    ink(ctx, spline([[-58, -516], [-20, -552], [26, -552], [60, -516]], false, 6), 10, { color: C.band, seed: 63, taper: false });
    [-21, 21].forEach((x, i) => eye(ctx, x + look[0], -484 + look[1], face, blink, i));
    ink(ctx, spline([[2, -482], [-7, -458], [5, -455]], false, 4), 3.4, { seed: 64 });
    mouth(ctx, 0, -436, face);
    cheeks(ctx, [[-34, -458], [34, -458]]);
    return;
  }
  // 3/4 和侧面（朝 +x）：一条轮廓从额头下来、伸到鼻尖再折回，鼻子不单独画
  const hairQ = spline([[-8, -566], [-54, -546], [-74, -500], [-72, -452], [-90, -432], [-74, -424], [-50, -440], [-36, -490], [-8, -514], [28, -516], [54, -512], [60, -530], [34, -560]], true, 6);
  shape(ctx, hairQ, { fill: C.hair, line: 0, seed: 65, grain: 0.3 });
  const side = view === "side";
  const chain: Pt[] = side
    ? [[48, -490], [46, -512], [30, -540], [-8, -552], [-46, -536], [-60, -496], [-56, -454], [-36, -424], [-4, -410], [24, -412], [40, -424], [44, -442], [50, -458]]
    : [[52, -488], [50, -512], [34, -538], [-6, -552], [-44, -536], [-60, -496], [-56, -454], [-38, -424], [-8, -410], [22, -412], [38, -424], [44, -442], [52, -458]];
  const tip: Pt = side ? [94, -470] : [88, -470];
  shape(ctx, [...spline(chain, false, 6), tip], { fill: C.skin, line: 4, seed: 66, grain: 0.15, breaks: 0.12 });
  shape(ctx, spline([[-44, -522], [-12, -562], [40, -552], [58, -522], [40, -514], [8, -512], [-20, -506]], true, 6), { fill: C.hair, line: 0, seed: 68, grain: 0.3 });
  ink(ctx, spline([[-54, -512], [-24, -552], [22, -560], [52, -536]], false, 6), 10, { color: C.band, seed: 69, taper: false });
  const E: Pt[] = side ? [[30, -492]] : [[6, -490], [38, -493]];
  E.forEach(([x, y], i) => eye(ctx, x + look[0], y + look[1], face, blink, i, i === 1 ? 0.78 : 1));
  mouth(ctx, side ? 32 : 28, -432, face);
  cheeks(ctx, side ? [[2, -458]] : [[-14, -458]]);
}
function eye(ctx: Ctx, x: number, y: number, face: Face, blink: number, i: number, sx = 1) {
  if (face === "happy" || blink > 0.5 || (face === "wink" && i === 0)) {
    const up = face === "happy" || face === "wink";
    ink(ctx, up ? [[x - 8 * sx, y + 3], [x, y - 5], [x + 8 * sx, y + 3]] : [[x - 8 * sx, y], [x + 8 * sx, y]], 4, { seed: 80 + i, taper: false });
  } else {
    const r = face === "wow" ? 8.5 : 6.8;
    shape(ctx, ellipse(x, y, r * 0.8 * sx, r * 1.3, 14), { fill: PAL.ink, line: 0, grain: 0, off: [0, 0] });
    shape(ctx, ellipse(x + 1.5, y - 3.5, 2.2, 2.6, 8), { fill: PAL.white, line: 0, grain: 0, off: [0, 0] });
  }
  const by = face === "wow" ? y - 25 : face === "focus" ? y - 14 : y - 19, tilt = face === "focus" ? (i ? -3 : 3) : 0;
  ink(ctx, [[x - 9 * sx, by + tilt], [x + 9 * sx, by - tilt - 2]], 3.4, { seed: 90 + i, taper: true });
}
function mouth(ctx: Ctx, x: number, y: number, face: Face) {
  if (face === "happy") shape(ctx, spline([[x - 16, y - 6], [x + 12, y - 8], [x + 4, y + 11], [x - 10, y + 9]], true, 6), { fill: PAL.coralD, line: 3.2, seed: 95, grain: 0, breaks: 0 });
  else if (face === "wow") shape(ctx, ellipse(x - 2, y + 2, 7, 10, 16), { fill: PAL.coralD, line: 3.2, seed: 96, grain: 0, breaks: 0 });
  else if (face === "focus") { ink(ctx, [[x - 12, y], [x + 8, y - 2]], 3.4, { seed: 97 }); shape(ctx, ellipse(x + 8, y + 4, 5.5, 4.5, 10), { fill: PAL.coralL, line: 2.4, seed: 98, grain: 0, breaks: 0 }); }
  else if (face === "wink") ink(ctx, spline([[x - 16, y - 4], [x - 3, y + 6], [x + 11, y - 6]], false, 5), 3.6, { seed: 99 });
  else ink(ctx, spline([[x - 12, y - 2], [x - 1, y + 4], [x + 9, y - 3]], false, 5), 3.4, { seed: 100 });
}
function cheeks(ctx: Ctx, pts: Pt[]) {
  pts.forEach(([x, y], i) => shape(ctx, ellipse(x, y, 11, 7.5, 14), { fill: PAL.pink, line: 0, grain: 0, seed: 101 + i, alpha: 0.85 }));
}
function drawProp(ctx: Ctx, prop: Prop, Jn: J) {
  const [hx, hy] = Jn.ha;
  if (prop.kind === "phone") {
    ctx.save(); ctx.translate(hx + (prop.dx ?? 16), hy + (prop.dy ?? -30)); ctx.rotate(prop.rot ?? -0.2);
    shape(ctx, rrect(-26, -46, 52, 92, 10), { fill: PAL.ink, line: 0, seed: 130, grain: 0.1, off: [0, 0] });
    shape(ctx, rrect(-20, -38, 40, 70, 5), { fill: prop.screen || PAL.white, line: 0, seed: 131, grain: 0, off: [0, 0] });
    shape(ctx, ellipse(0, -8, 11, 11, 16), { fill: PAL.coral, line: 2, seed: 132, grain: 0 });
    ctx.restore();
  } else if (prop.kind === "dock") {
    drawDock(ctx, hx + (prop.dx ?? 0), hy + (prop.dy ?? 0), prop.s ?? 0.8, prop.rot ?? 0);
  } else {
    const pts: Pt[] = [];
    for (let i = 0; i <= 60; i++) { const u = i / 60; pts.push([hx + 14 + Math.sin(u * 13) * 16 * u, hy + 8 + u * (prop.len ?? 110)]); }
    ink(ctx, pts, 6, { seed: 133, taper: false });
    shape(ctx, rrect(pts[60][0] - 11, pts[60][1], 22, 28, 5), { fill: PAL.white, line: 3, seed: 134 });
  }
}

/**
 * 跪姿 + 两段骨骼 IK：让并拢的双手停在给定的画面点上（东西被推着走时手跟着走，不拉长站姿的胳膊）。
 * x, fy：人物位置和地面高度；handF / handB：两只手要放的画面点。
 */
export function kneelPose(x: number, fy: number, s: number, handF: Pt, handB: Pt, face: Face = "neutral", extra: Partial<Pose> = {}): Pose {
  const pose: Pose = { x, y: fy, s, dir: 1, view: "q", kneel: true, face, handF: "flat", handB: "flat", ...extra };
  const ik = (which: "F" | "B", target: Pt): Arm => {
    const sh = armJoints({ ...pose, armF: { a1: 0, a2: 0 }, armB: { a1: 0, a2: 0 } }, which).sh;
    const sx = x + sh[0] * s, sy = fy + (sh[1] + 150) * s;
    const dx = (target[0] - sx) / s, dy = (target[1] - sy) / s, d = Math.min(Math.hypot(dx, dy), 190), base = Math.atan2(dy, dx);
    const a = Math.acos(clamp((UA * UA + d * d - FA * FA) / (2 * UA * d), -1, 1));
    const a1 = base - a, el = [Math.cos(a1) * UA, Math.sin(a1) * UA];
    const hyp = Math.hypot(dx, dy) || 1;
    const a2 = Math.atan2((dy * d) / hyp - el[1], (dx * d) / hyp - el[0]);
    return { a1, a2 };
  };
  pose.armF = ik("F", handF);
  pose.armB = ik("B", handB);
  return pose;
}

/**
 * 站姿（或跪姿）的手够到画面点 target：两段骨骼 IK 算出 {a1, a2}，填进 pose.armF / armB。
 * 手里拿东西（瓶子、手机、工具）要放到某处时用它，不要猜角度；够不到时胳膊伸直指向 target。
 * bend：肘往哪边弯（1 或 -1，默认 1 = 肘朝下）。
 */
export function reachArm(pose: Pose, which: "F" | "B", target: Pt, bend = 1): Arm {
  const s = pose.s ?? 1, d0 = pose.dir ?? 1;
  const sh = armJoints({ ...pose, armF: { a1: 0, a2: 0 }, armB: { a1: 0, a2: 0 } }, which).sh;
  const ky = pose.kneel ? 150 : 0;
  const sx = pose.x + sh[0] * s * d0, sy = pose.y + (sh[1] + ky) * s;
  const dx = (target[0] - sx) / (s * d0), dy = (target[1] - sy) / s;
  const hyp = Math.hypot(dx, dy) || 1, d = Math.min(hyp, UA + FA - 1), base = Math.atan2(dy, dx);
  const a = Math.acos(clamp((UA * UA + d * d - FA * FA) / (2 * UA * d), -1, 1)) * bend * (dx >= 0 ? -1 : 1);
  const a1 = base - a, el = [Math.cos(a1) * UA, Math.sin(a1) * UA];
  return { a1, a2: Math.atan2((dy * d) / hyp - el[1], (dx * d) / hyp - el[0]) };
}

/** 眨眼：u 落在 ts 里任何一个时刻后 0.13 秒内返回 1 */
export const blinkAt = (u: number, ts: number[]) => (ts.some((b) => u > b && u < b + 0.13) ? 1 : 0);

// ---------------------------------------------------------------- 充电座（收音机式楔形）
export function drawDock(ctx: Ctx, x: number, y: number, s = 1, rot = 0, o: { face?: string; light?: boolean } = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  shape(ctx, spline([[-70, 0], [-62, -104], [-40, -118], [40, -118], [62, -104], [70, 0]], true, 5), { fill: PAL.white, line: 4, seed: 140, grain: 0.25,
    shade: [{ pts: [[30, -120], [80, -120], [80, 0], [44, 0]], color: PAL.paperD }] });
  shape(ctx, rrect(-42, -94, 84, 44, 10), { fill: o.face || PAL.teal, line: 3.2, seed: 141, grain: 0.2 });
  for (let i = 0; i < 4; i++) ink(ctx, [[-30, -84 + i * 8], [30, -84 + i * 8]], 2.2, { seed: 142 + i, color: PAL.tealDD, taper: false });
  shape(ctx, rect(-30, -20, 16, 20), { fill: PAL.chrome, line: 2.5, seed: 146, grain: 0 });
  shape(ctx, rect(14, -20, 16, 20), { fill: PAL.chrome, line: 2.5, seed: 147, grain: 0 });
  if (o.light) shape(ctx, ellipse(0, -34, 6, 6, 10), { fill: PAL.coral, line: 2, seed: 148, grain: 0 });
  ctx.restore();
}

// ---------------------------------------------------------------- 圆形机器人（示范产品）
export type RobotColors = { product: string; productD: string; trim: string; light: string };
export type RobotOpts = {
  /** side：侧上方 3/4 视角，(0,0) 是落地中心；top：俯视，(0,0) 是圆心 */ view?: "side" | "top";
  s?: number; light?: number; press?: number;
  /** 边刷转角（用 twos(t)*5 让它在双帧上转） */ brush?: number;
  /** 俯视时的朝向 */ ang?: number;
  btn?: string; colors?: Partial<RobotColors>;
};
export function drawRobot(ctx: Ctx, x: number, y: number, o: RobotOpts = {}) {
  const s = o.s ?? 1, view = o.view || "side";
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const C = o.colors || {};
  const top = C.product || PAL.teal, topD = C.productD || PAL.tealD, trim = C.trim || PAL.white, lightC = C.light || PAL.coral;
  const L = o.light ?? 1;
  if (view === "top") {
    ctx.rotate(o.ang ?? 0);
    const R = 120;
    [-1, 1].forEach((sx, i) => {
      const bx = 82, by = sx * 70;
      for (let k = 0; k < 3; k++) { const a = (o.brush ?? 0) * sx + (k * TAU) / 3; ink(ctx, [[bx, by], [bx + Math.cos(a) * 44, by + Math.sin(a) * 44]], 3.2, { seed: 150 + k + i * 3, taper: true }); }
    });
    shape(ctx, ellipse(0, 0, R, R, 60), { fill: trim, line: 4.5, seed: 153, grain: 0.2 });
    shape(ctx, ellipse(-6, 0, R * 0.84, R * 0.84, 60), { fill: top, line: 3.5, seed: 154, grain: 0.3, shade: [{ pts: ellipse(-26, 16, R * 0.84, R * 0.84, 40), color: topD, alpha: 0.35 }] });
    ink(ctx, ellipse(0, 0, R + 10, R + 10, 30, -1.1, 1.1), 6, { seed: 155, color: PAL.ink, taper: true });
    ink(ctx, ellipse(-10, 0, 44, 44, 40), 3, { closed: true, seed: 156, color: topD, breaks: 0.3 });
    shape(ctx, ellipse(-10, 0, 30, 30, 30), { fill: trim, line: 3.5, seed: 157, grain: 0.1 });
    ink(ctx, ellipse(-10, 0, 13, 13, 24, 0.7, TAU - 0.7), 3, { seed: 158 });
    ink(ctx, [[-10, 0], [6, 0]], 3, { seed: 159, taper: false });
    shape(ctx, ellipse(84, 0, 11, 11, 16), { fill: L > 0.5 ? lightC : PAL.inkSoft, line: 3, seed: 160, grain: 0 });
    ctx.restore();
    return;
  }
  const R = 130, H = 56, ry = 40;
  ctx.save(); ctx.globalAlpha = 0.2; ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.ellipse(8, 4, R * 1.05, ry * 0.7, 0, 0, TAU); ctx.fill(); ctx.restore();
  [-1, 1].forEach((sx, i) => {
    const bx = sx * 78, by = 10;
    for (let k = 0; k < 3; k++) { const a = (o.brush ?? 0) * sx + (k * TAU) / 3; ink(ctx, [[bx, by], [bx + Math.cos(a) * 40, by + Math.sin(a) * 12]], 3, { seed: 170 + k + i * 3, taper: true }); }
  });
  const side: Pt[] = [[-R, -H], [R, -H], ...ellipse(0, 0, R, ry, 40, 0, Math.PI)];
  shape(ctx, side, { fill: trim, line: 4.5, seed: 175, grain: 0.25, shade: [{ pts: [[R * 0.45, -H - 10], [R + 12, -H - 10], [R + 12, 50], [R * 0.45, 50]], color: PAL.paperD, alpha: 0.9 }] });
  ink(ctx, ellipse(0, -H * 0.42, R, ry, 40, 0.05, Math.PI - 0.05), 7, { color: PAL.chromeD, seed: 176, taper: false, wob: 0.1 });
  shape(ctx, ellipse(0, -H, R, ry, 60), { fill: top, line: 4.5, seed: 177, grain: 0.3, shade: [{ pts: ellipse(22, -H + 10, R, ry, 40), color: topD, alpha: 0.4 }] });
  ink(ctx, ellipse(-6, -H - 2, R * 0.6, ry * 0.6, 40), 3, { closed: true, color: topD, seed: 178, breaks: 0.35 });
  const pr = o.press ?? 0;
  shape(ctx, ellipse(-6, -H - 4 + pr * 5, 34, 13 - pr * 3, 30), { fill: o.btn || trim, line: 3.5, seed: 179, grain: 0.1 });
  ink(ctx, ellipse(-6, -H - 4 + pr * 5, 11, 5, 24, -Math.PI / 2 + 0.7, Math.PI * 1.5 - 0.7), 2.6, { seed: 180 });
  ink(ctx, [[-6, -H - 12 + pr * 5], [-6, -H - 4 + pr * 5]], 2.6, { seed: 182, taper: false });
  shape(ctx, ellipse(34, -H * 0.62 + ry * 0.88, 11, 9, 16), { fill: L > 0.5 ? lightC : PAL.inkSoft, line: 3, seed: 181, grain: 0 });
  if (L > 0.5) shape(ctx, ellipse(31, -H * 0.62 + ry * 0.88 - 3, 3, 2.4, 8), { fill: PAL.white, line: 0, grain: 0, off: [0, 0] });
  ctx.restore();
}
/** 侧视机器人开始键在画面上的位置（局部 → 画面，s 是缩放） */
export const robotButton = (x: number, y: number, s: number): Pt => [x - 6 * s, y - 60 * s];
