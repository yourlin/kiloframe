// 会呼吸的群演道具（布景就是角色）：b = 呼吸相位 −1..1（正 = 拉长），全部同相。
// 原点 = 底部中心（挂着的东西 = 挂钩处）。这些是示范用的家居群演，换题材时照这个写法画新的。
import { P } from "./theme";
import { TAU } from "./lib";
import { Toon, Pt, arc, ell, rect, rr, ribbon, spline } from "./toon";
import { pieEye, mouth, shoe, hose, breathe, EyeType, MouthType, Leg } from "./parts";

type Face = { lx?: number; ly?: number; eyes?: EyeType; mouth?: MouthType; t?: number };

/** 闹钟：钟面是脸、两只铃是帽子；ring 0..1 响铃时整只抖跳 */
export function clockProp(T: Toon, x: number, y: number, k = 1, b = 0, o: Face & { ring?: number } = {}) {
  const t = o.t || 0, ring = o.ring || 0, jit = ring ? Math.sin(t * 120) * 5 * ring : 0;
  T.push(); T.translate(x, y); T.scale(k); T.translate(jit, -Math.abs(Math.sin(t * 30)) * 16 * ring); T.rotate(jit * 0.01); breathe(T, b);
  shoe(T, -40, 0, -1, 0.6); shoe(T, 40, 0, 1, 0.6);
  hose(T, [-26, -24], [-40, -8], 3, 9); hose(T, [26, -24], [40, -8], -3, 9);
  for (const s of [-1, 1]) { T.push(); T.translate(s * 52, -146); T.rotate(s * (0.5 + (ring ? Math.sin(t * 90 + s) * 0.15 : 0))); T.shape(arc(0, 10, 34, 34, Math.PI, TAU, 18), { fill: P.dmid }); T.shape(ell(0, -26, 6, 6, 12), { fill: P.dark }); T.pop(); }
  T.line([[0, -150], [0, -176]], T.lw * 1.4); T.shape(ell(0, -180, 8, 8, 14), { fill: P.dark });
  T.shape(ell(0, -86, 72, 72, 60), { fill: P.dmid });
  T.shape(ell(0, -86, 58, 58, 56), { fill: P.white, shade: () => { for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; T.line([[Math.cos(a) * 49, -86 + Math.sin(a) * 49], [Math.cos(a) * 55, -86 + Math.sin(a) * 55]], T.lw * (i % 3 ? 0.5 : 0.9), { boil: 0.3 }); } } });
  pieEye(T, -17, -104, 12, 17, { lx: o.lx ?? 0, ly: o.ly ?? 0, type: o.eyes, lwk: 0.7 }); pieEye(T, 17, -104, 12, 17, { lx: o.lx ?? 0, ly: o.ly ?? 0, type: o.eyes, lwk: 0.7 });
  const hA = (7 / 12) * TAU - Math.PI / 2;
  T.line([[0, -80], [Math.cos(hA) * 30, -80 + Math.sin(hA) * 30]], T.lw * 1.1); T.line([[0, -80], [0, -124]], T.lw * 0.7);
  T.shape(ell(0, -80, 5, 5, 10), { fill: P.ink });
  mouth(T, 6, -58, 26, o.mouth || "smile", { open: 0.7 });
  T.pop();
}

/** 烤面包机：镀铬用硬边高光色带（不是渐变）、两道槽、侧拉杆、格栅嘴；toast = 面包弹起高度 */
export function toasterProp(T: Toon, x: number, y: number, k = 1, b = 0, o: Face & { lever?: number; toast?: number; lid?: number } = {}) {
  T.push(); T.translate(x, y); T.scale(k); breathe(T, b, 0.05);
  T.shape(rr(-70, -10, 30, 12, 5), { fill: P.ink }); T.shape(rr(40, -10, 30, 12, 5), { fill: P.ink });
  if (o.toast) T.shape(rr(-50, -126 - o.toast, 36, 40, 10), { fill: P.pale });
  T.shape(rr(-78, -118, 156, 112, 34), {
    fill: P.light, shade: () => {
      const f = (x0: number, w: number, c: string) => T.fillLocal(rect(x0, -130, w, 140), c);
      f(-60, 14, P.white); f(-40, 6, P.white); f(34, 22, P.mid); f(58, 30, P.dmid);
    },
  });
  T.shape(rr(-54, -126, 44, 12, 6), { fill: P.ink }); T.shape(rr(10, -126, 44, 12, 6), { fill: P.ink });
  T.shape(rr(76, -92 + (o.lever ?? 0) * 50, 22, 12, 4), { fill: P.dark }); T.line([[78, -96], [78, -30]], T.lw * 0.7);
  pieEye(T, -24, -72, 14, 20, { lx: o.lx ?? 0, ly: o.ly ?? 0, type: o.eyes, lwk: 0.7, lidCol: P.light, lid: o.lid || 0 });
  pieEye(T, 10, -72, 14, 20, { lx: o.lx ?? 0, ly: o.ly ?? 0, type: o.eyes, lwk: 0.7, lidCol: P.light, lid: o.lid || 0 });
  T.shape(rr(-36, -44, 58, 22, 10), { fill: P.ink, shade: () => { for (const dx of [-22, -8, 6]) T.fillLocal(rect(dx, -42, 6, 18), P.dmid); } });
  T.pop();
}

/** 盐瓶 / 胡椒瓶（跳舞搭档）：pepper = 深色那只；legL/legR 可踢腿 */
export function shakerProp(T: Toon, x: number, y: number, k = 1, b = 0, o: Face & { pepper?: boolean; lean?: number; legL?: Leg; legR?: Leg } = {}) {
  const dark = o.pepper, body = dark ? P.dmid : P.white;
  T.push(); T.translate(x, y); T.scale(k); T.rotate(o.lean || 0); breathe(T, b, 0.07);
  const L = o.legL || { x: -12, y: 0 }, R = o.legR || { x: 12, y: 0 };
  hose(T, [-9, -18], [L.x, L.y - 4], 2, 7); hose(T, [9, -18], [R.x, R.y - 4], -2, 7); shoe(T, L.x - 3, L.y, -1, 0.45); shoe(T, R.x + 3, R.y, 1, 0.45);
  T.shape(spline([[-22, -18], [-26, -60], [-20, -96], [20, -96], [26, -60], [22, -18]], true, 6), { fill: body, shade: () => T.fillLocal(rect(8, -110, 30, 110), dark ? P.dark : P.pale) });
  T.shape(arc(0, -96, 22, 22, Math.PI, TAU, 16), { fill: P.light });
  for (const [dx, dy] of [[-8, -106], [0, -110], [8, -106]]) T.shape(ell(dx, dy, 2.4, 2.4, 8), { fill: P.ink, stroke: false, boil: 0 });
  pieEye(T, -8, -68, 7, 10, { lwk: 0.6, type: o.eyes, lx: o.lx ?? 0 }); pieEye(T, 8, -68, 7, 10, { lwk: 0.6, type: o.eyes, lx: o.lx ?? 0 });
  mouth(T, 0, -46, 16, o.mouth || "smile");
  T.pop();
}

/** 单只盘子（可当木琴台阶）：press 被踩下 0..1，rot 倾斜 */
export function plateProp(T: Toon, x: number, y: number, k = 1, o: { press?: number; rot?: number } = {}) {
  T.push(); T.translate(x, y + (o.press || 0) * 9); T.scale(k); T.rotate(o.rot || 0);
  T.shape([...arc(0, -8, 62, 13, 0, Math.PI, 16), ...arc(0, 0, 62, 13, Math.PI, 0, 16)], { fill: P.pale });
  T.shape(ell(0, -8, 62, 13, 40), { fill: P.white, shade: () => T.line(arc(0, -8, 44, 8, 0, TAU, 24), T.lw * 0.5, { line: P.mid }) });
  T.pop();
}

/** 挂着的锅 / 平底锅 / 长柄勺（原点 = 挂钩；swing = 摆角，随拍 ±0.07） */
export function hangingProp(T: Toon, x: number, y: number, k = 1, kind: "pot" | "pan" | "ladle" = "pot", swing = 0) {
  T.push(); T.translate(x, y); T.scale(k); T.shape(ell(0, 0, 6, 6, 12), { fill: P.dark }); T.rotate(swing);
  if (kind === "pot") {
    T.line([[0, 0], [0, 26]], T.lw * 0.8);
    T.shape(rr(-9, 20, 18, 70, 8), { fill: P.dark });
    T.shape(spline([[-58, 92], [58, 92], [54, 168], [30, 180], [-30, 180], [-54, 168]], true, 5), { fill: P.mid, shade: () => T.fillLocal(rect(-40, 80, 16, 110), P.light) });
    T.shape(ell(0, 92, 58, 10, 30), { fill: P.dark });
  } else if (kind === "pan") {
    T.shape(rr(-8, 4, 16, 90, 8), { fill: P.dark });
    T.shape(ell(0, 150, 62, 62, 48), { fill: P.dark, shade: () => T.fillLocal(ell(-8, 142, 44, 44, 36), P.dmid) });
  } else {
    T.shape(ribbon([[0, 6], [0, 150]], 10, 10), { fill: P.light });
    T.shape(arc(0, 150, 34, 30, 0, Math.PI, 16), { fill: P.light, shade: () => T.fillLocal(rect(8, 140, 30, 50), P.mid) });
  }
  T.pop();
}

/** 窗户 + 会呼吸的窗帘（b 让帘子鼓起/收拢） */
export function windowProp(T: Toon, x: number, y: number, k = 1, b = 0) {
  T.push(); T.translate(x, y); T.scale(k);
  T.shape(rect(-120, -260, 240, 220), { fill: P.pale, shade: () => { T.fillLocal(ell(60, -200, 40, 18, 20), P.white); T.fillLocal(ell(-40, -180, 50, 16, 20), P.white); } });
  T.line([[0, -260], [0, -40]], T.lw * 1.6); T.line([[-120, -150], [120, -150]], T.lw * 1.6);
  T.shape(rect(-140, -46, 280, 18), { fill: P.dmid });
  for (const s of [-1, 1]) {
    const bil = b * 10;
    const c: Pt[] = [[s * 150, -290], [s * 70, -290], [s * (62 - bil), -210], [s * (96 - bil), -130], [s * (88 - bil * 1.4), -40], [s * 150, -40]];
    T.shape(spline(c, true, 6), { fill: P.white, shade: () => { for (const d of [0, 1, 2]) T.line([[s * (84 + d * 18), -280], [s * (94 + d * 16 - bil * 0.5), -60]], T.lw * 0.5, { line: P.mid }); } });
  }
  T.shape(rr(-170, -304, 340, 18, 9), { fill: P.dark });
  T.pop();
}

/** 水龙头：柱身上是眼睛、鹅颈是长鼻子、两只十字阀门像耳朵；drip = 水滴下落量 */
export function faucetProp(T: Toon, x: number, y: number, k = 1, b = 0, o: Face & { drip?: number; spin?: number } = {}) {
  T.push(); T.translate(x, y); T.scale(k); breathe(T, b, 0.05);
  T.shape(rr(-34, -18, 68, 20, 8), { fill: P.mid });
  for (const s of [-1, 1]) { T.push(); T.translate(s * 52, -78); T.rotate((o.spin || 0) * s); T.shape(rr(-6, -20, 12, 40, 5), { fill: P.light }); T.shape(rr(-20, -6, 40, 12, 5), { fill: P.light }); T.shape(ell(0, 0, 7, 7, 12), { fill: P.dmid }); T.pop(); T.line([[s * 26, -74], [s * 44, -76]], T.lw * 1.6); }
  T.shape(rr(-28, -150, 56, 136, 22), { fill: P.light, shade: () => { T.fillLocal(rect(-18, -160, 10, 160), P.white); T.fillLocal(rect(12, -160, 16, 160), P.mid); } });
  pieEye(T, -11, -118, 10, 14, { lx: o.lx ?? 0, ly: o.ly ?? 0.4, type: o.eyes, lwk: 0.7 }); pieEye(T, 11, -118, 10, 14, { lx: o.lx ?? 0, ly: o.ly ?? 0.4, type: o.eyes, lwk: 0.7 });
  const neck = spline([[0, -150], [10, -196], [60, -214], [104, -196], [118, -156]], false, 8);
  const P2 = T.shape(neck, { closed: false, stroke: false }), g = T.g, zk = T.zoom();
  g.setTransform(1, 0, 0, 1, 0, 0); g.lineCap = "round"; g.strokeStyle = P.ink; g.lineWidth = 26 * zk + T.lw * 2 * T.u; g.stroke(P2); g.strokeStyle = P.light; g.lineWidth = 26 * zk; g.stroke(P2); g.strokeStyle = P.white; g.lineWidth = 6 * zk; g.stroke(P2);
  T.shape(rr(106, -160, 24, 16, 6), { fill: P.mid });
  mouth(T, 0, -92, 22, o.mouth || "smile");
  if (o.drip != null) { const dy = o.drip; T.shape(spline([[118, -150 + dy], [124, -138 + dy], [118, -132 + dy], [112, -138 + dy]], true, 5), { fill: P.white, lw: T.lw * 0.6 }); }
  T.pop();
}

/** 带盖的罐子（糖罐、饼干罐）：lid 0..1 掀盖 */
export function jarProp(T: Toon, x: number, y: number, k = 1, b = 0, o: { lid?: number } = {}) {
  T.push(); T.translate(x, y); T.scale(k); breathe(T, b, 0.04);
  for (const s of [-1, 1]) T.shape(arc(s * 64, -52, 18, 20, s > 0 ? -Math.PI / 2 : Math.PI / 2, s > 0 ? Math.PI / 2 : Math.PI * 1.5, 12), { closed: false, lw: T.lw * 1.4 });
  T.shape(spline([[-66, -84], [66, -84], [60, -30], [36, -2], [-36, -2], [-60, -30]], true, 6), { fill: P.white, shade: () => { T.line(arc(0, -66, 64, 12, 0, Math.PI, 16), T.lw * 1.4); T.fillLocal(rect(26, -100, 50, 110), P.pale); } });
  const lift = o.lid || 0;
  T.push(); T.translate(0, -lift * 34); T.rotate(-lift * 0.25);
  T.shape(ell(0, -86, 68, 13, 40), { fill: P.white }); T.shape(arc(0, -88, 58, 22, Math.PI, TAU, 16), { fill: P.white }); T.shape(ell(0, -114, 10, 8, 14), { fill: P.dmid });
  T.pop();
  T.pop();
}

/** 示范厨房的群演站位（世界 x，配合 bg.ts 的 kitchenSet，台面线 706） */
export const KITCHEN_POS = { window: 330, clock: 380, cup: 640, jar: 980, salt: 1400, pepper: 1456, toaster: 1900, hooks1: [1080, 1210, 1350], hooks2: [2300, 2430, 2570], faucet: 2660 };
/**
 * 示范厨房的一整排群演：窗帘、挂锅、闹钟、盐和胡椒、烤面包机、水龙头、罐子，全部按同一个呼吸相位动。
 * b = 呼吸相位，beats = 拍数，dance 0..1 = 一起跳舞的程度，amp = 呼吸幅度倍数（高潮 ×3）。
 */
export function kitchenCast(T: Toon, tq: number, b: number, beats: number, o: { dance?: number; amp?: number; look?: number; clockRing?: number; skipJar?: boolean } = {}) {
  const K = KITCHEN_POS, CY = 706, amp = o.amp ?? 1, bb = b * amp, dance = o.dance || 0, bt = beats;
  windowProp(T, K.window, 470, 1, bb);
  const kinds: ("pot" | "pan" | "ladle")[] = ["pot", "pan", "ladle"];
  K.hooks1.forEach((x, i) => hangingProp(T, x, 330, 0.8, kinds[i], bb * 0.07 * (i % 2 ? -1 : 1)));
  K.hooks2.forEach((x, i) => hangingProp(T, x, 330, 0.8, kinds[(i + 1) % 3], bb * 0.07 * (i % 2 ? -1 : 1)));
  const hopY = dance ? (1 - Math.abs(Math.sin(bt * Math.PI))) * -34 * dance : 0;
  clockProp(T, K.clock, CY + 4 + hopY, 0.95, bb, { t: tq, ring: o.clockRing || 0, lx: o.look ?? 0.6, mouth: o.clockRing ? "o" : "smile", eyes: o.clockRing ? "wide" : undefined });
  if (!o.skipJar) jarProp(T, K.jar, CY + 4, 1.12, bb * 0.5);
  const kick = (s: number): Leg | undefined => (dance ? { x: s * 12 + Math.max(0, s * Math.cos(bt * Math.PI)) * 26 * s, y: -Math.max(0, s * Math.cos(bt * Math.PI)) * 30 * dance } : undefined);
  shakerProp(T, K.salt, CY + 4, 0.95, bb, { lx: o.look ?? 0.6, lean: dance ? 0.12 * Math.cos(bt * Math.PI) : 0, legL: kick(-1), legR: kick(1) });
  shakerProp(T, K.pepper, CY + 4, 0.95, -bb, { pepper: true, lx: -(o.look ?? 0.6), lean: dance ? -0.12 * Math.cos(bt * Math.PI) : 0, legL: kick(-1), legR: kick(1) });
  toasterProp(T, K.toaster, CY + 4, 0.9, bb, { lx: -0.6, toast: dance ? Math.max(0, Math.cos(bt * Math.PI * 2)) * 60 * dance : 0 });
  faucetProp(T, K.faucet, CY - 2, 0.9, bb, { drip: (tq * 40) % 40, spin: dance ? bt * Math.PI * 0.5 : 0, ly: 0.3 });
}
