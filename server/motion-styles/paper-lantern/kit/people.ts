// 人物剪影：关键点 + Catmull-Rom 平滑轮廓（点的第三个值 1 = 尖角）。面朝右；身高 1 时的坐标，s = 实际身高（米）。
// 人物没有脸、只有剪影；关节零件（手臂）单独做一张 Sheet，锚点放在肩上，只转角度。
import { Pen } from "./pen";
import { limb } from "./art";

type Pt = [number, number, number?];

/** 过点的平滑闭合曲线 */
export function spline(x: Pen, s: number, pts: Pt[], closed = true, k = 1 / 6) {
  const n = pts.length;
  const P = (i: number) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  x.beginPath(); x.moveTo(pts[0][0] * s, pts[0][1] * s);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const c1 = p1[2] ? p1 : [p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k];
    const c2 = p2[2] ? p2 : [p2[0] - (p3[0] - p1[0]) * k, p2[1] - (p3[1] - p1[1]) * k];
    x.bezierCurveTo(c1[0] * s, c1[1] * s, c2[0] * s, c2[1] * s, p2[0] * s, p2[1] * s);
  }
  if (closed) x.closePath();
}
const fill = (x: Pen, s: number, pts: Pt[]) => { spline(x, s, pts); x.fill(); };
const shift = (pts: Pt[], dx: number, dy: number): Pt[] => pts.map((p) => [p[0] + dx, p[1] + dy, p[2]]);

// —— 年轻人（低马尾） ——
const Y_HEAD: Pt[] = [[0, 1], [0.04, 0.99], [0.062, 0.965], [0.066, 0.945], [0.08, 0.922, 1], [0.067, 0.912], [0.07, 0.9], [0.064, 0.893], [0.066, 0.885], [0.058, 0.872], [0.035, 0.862], [0.03, 0.845]];
const Y_BACKHEAD: Pt[] = [[-0.055, 0.845], [-0.058, 0.862], [-0.075, 0.85], [-0.1, 0.8], [-0.105, 0.74, 1], [-0.085, 0.8], [-0.07, 0.87], [-0.072, 0.925], [-0.055, 0.975], [-0.03, 0.995]];
const Y_TORSO_F: Pt[] = [[0.035, 0.82], [0.058, 0.8], [0.078, 0.752], [0.074, 0.712], [0.055, 0.668], [0.046, 0.612], [0.054, 0.552], [0.06, 0.5]];
const Y_TORSO_B: Pt[] = [[-0.075, 0.5], [-0.062, 0.58], [-0.046, 0.64], [-0.056, 0.72], [-0.058, 0.79]];
/** 站着的年轻人，原点 = 两脚中间的地面 */
export function youthStand(x: Pen, s: number) {
  fill(x, s, [...Y_HEAD, ...Y_TORSO_F, [0.056, 0.42], [0.05, 0.3], [0.046, 0.18], [0.04, 0.06], [0.1, 0.022], [0.106, 0, 1], [-0.035, 0, 1], [-0.042, 0.04], [-0.03, 0.1], [-0.046, 0.2], [-0.036, 0.3], [-0.05, 0.42], ...Y_TORSO_B, ...Y_BACKHEAD]);
}
/** 坐着的年轻人，原点 = 坐点 */
export function youthSit(x: Pen, s: number) {
  fill(x, s, [...shift([...Y_HEAD, ...Y_TORSO_F], 0, -0.5), [0.15, 0.03], [0.25, 0.032], [0.275, 0.005], [0.265, -0.12], [0.258, -0.22], [0.322, -0.248], [0.326, -0.262, 1], [0.212, -0.262, 1], [0.21, -0.22], [0.21, -0.1], [0.215, -0.03], [0.1, -0.036], [-0.05, -0.03],
    ...shift([...Y_TORSO_B, ...Y_BACKHEAD], 0, -0.5)]);
}
/** 年轻人站姿的肩（相对原点，乘 s）；坐姿再减 .5 */
export const YOUTH_SHOULDER: [number, number] = [0.0, 0.775];

// —— 老人（驼背、发髻） ——
const E_HEAD: Pt[] = [[0.0, 0.955], [0.05, 0.953], [0.083, 0.926], [0.094, 0.9, 1], [0.08, 0.889], [0.084, 0.877], [0.075, 0.862], [0.05, 0.85], [0.045, 0.83]];
const E_TORSO_F: Pt[] = [[0.06, 0.8], [0.085, 0.74], [0.092, 0.66], [0.086, 0.56], [0.093, 0.5, 1], [0.07, 0.49]];
const E_TORSO_B: Pt[] = [[-0.066, 0.48], [-0.088, 0.5, 1], [-0.094, 0.6], [-0.098, 0.7], [-0.075, 0.81], [-0.035, 0.855]];
const E_BACKHEAD: Pt[] = [[-0.03, 0.88], [-0.035, 0.92], [-0.015, 0.952]];
function bun(x: Pen, s: number, dy: number) { x.beginPath(); x.ellipse(-0.035 * s, (0.925 + dy) * s, 0.034 * s, 0.03 * s, -0.4, 0, Math.PI * 2); x.fill(); }
export function elderStand(x: Pen, s: number) {
  fill(x, s, [...E_HEAD, ...E_TORSO_F, [0.074, 0.35], [0.07, 0.06], [0.12, 0.03], [0.126, 0, 1], [-0.042, 0, 1], [-0.047, 0.05], [-0.052, 0.3], ...E_TORSO_B, ...E_BACKHEAD]);
  bun(x, s, 0);
}
export function elderSit(x: Pen, s: number) {
  fill(x, s, [...shift([...E_HEAD, ...E_TORSO_F], 0, -0.48), [0.16, 0.04], [0.26, 0.04], [0.285, 0.01], [0.275, -0.12], [0.27, -0.22], [0.33, -0.25], [0.335, -0.262, 1], [0.215, -0.262, 1], [0.213, -0.22], [0.215, -0.03], [0.1, -0.04], [-0.07, -0.03],
    ...shift([...E_TORSO_B, ...E_BACKHEAD], 0, -0.48)]);
  bun(x, s, -0.48);
}
export const ELDER_SHOULDER: [number, number] = [0.0, 0.77];

/** 小孩（双丸子头），原点 = 地面 */
export function childStand(x: Pen, s: number) {
  fill(x, s, [[0, 0.98], [0.07, 0.96], [0.1, 0.9], [0.115, 0.86, 1], [0.1, 0.845], [0.09, 0.8], [0.05, 0.77], [0.05, 0.74], [0.09, 0.7], [0.1, 0.58], [0.13, 0.4, 1], [0.05, 0.4], [0.05, 0.02], [0.09, 0.0, 1], [0.0, 0, 1], [0.0, 0.38], [-0.03, 0.38], [-0.03, 0, 1], [-0.1, 0, 1], [-0.08, 0.02], [-0.08, 0.4], [-0.13, 0.4, 1], [-0.1, 0.58], [-0.08, 0.7], [-0.04, 0.75], [-0.08, 0.8], [-0.1, 0.9], [-0.07, 0.96]]);
  x.beginPath(); x.circle(-0.07 * s, 0.96 * s, 0.045 * s); x.circle(0.06 * s, 0.985 * s, 0.042 * s); x.fill();
}

/** 手臂：肩在 (0,0)；a 上臂角、b 前臂相对角（弧度）；返回手心位置。单独画在一张以肩为锚点的 Sheet 上 */
export function arm(x: Pen, s: number, a: number, b: number, o: { L1?: number; L2?: number; w?: number; sleeve?: number; cuff?: number; wrist?: number } = {}): [number, number] {
  const L1 = (o.L1 ?? 0.175) * s, L2 = (o.L2 ?? 0.155) * s, w = (o.w ?? 0.046) * s, sl = o.sleeve ?? 1;
  const ex = Math.cos(a) * L1, ey = Math.sin(a) * L1, hx = ex + Math.cos(a + b) * L2, hy = ey + Math.sin(a + b) * L2;
  limb(x, 0, 0, ex, ey, w * 1.25 * sl, w * 0.95 * sl, 0);
  limb(x, ex, ey, hx, hy, w * 0.92 * sl, w * 0.62 * (o.cuff ?? 1), 0);
  x.beginPath(); x.circle(ex, ey, w * 0.47 * sl); x.fill();
  x.beginPath(); x.circle(0, 0, w * 0.62 * sl); x.fill();
  const ha = a + b + (o.wrist || 0), hl = w * 1.35;
  x.save(); x.translate(hx, hy); x.rotate(ha);
  x.beginPath(); x.moveTo(0, w * 0.3); x.quadraticCurveTo(hl * 0.7, w * 0.42, hl, w * 0.08); x.quadraticCurveTo(hl * 1.02, -w * 0.2, hl * 0.7, -w * 0.3); x.lineTo(hl * 0.35, -w * 0.52); x.quadraticCurveTo(hl * 0.2, -w * 0.45, hl * 0.25, -w * 0.28); x.lineTo(0, -w * 0.3); x.closePath(); x.fill();
  x.restore();
  return [hx + Math.cos(ha) * hl * 0.6, hy + Math.sin(ha) * hl * 0.6];
}
