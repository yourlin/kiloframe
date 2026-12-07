// 画路径的小工具：都返回 SVG path 字符串（纸面单位，y 向下），直接放进 Seg.parts。
type Pt = [number, number];
const f = (v: number) => +v.toFixed(2);

/** 过一串点的平滑曲线（Catmull-Rom → 三次贝塞尔），含开头的 M */
export const smooth = (pts: Pt[]) => {
  let d = `M ${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += ` C ${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
};

/** 只要曲线段（不带 M，接在别的路径后面用；当前点须是 pts[0]） */
export const smoothTail = (pts: Pt[]) => smooth(pts).replace(/^M [^C]*/, "");

/** 圆：从角度 a0（度，0 = 右，90 = 下）出发绕一整圈回到起点；cw = 顺时针（屏幕上） */
export const circle = (cx: number, cy: number, r: number, a0 = 180, cw = true) => {
  const n = 4, step = ((cw ? 1 : -1) * Math.PI) / 2, k = (4 / 3) * Math.tan(Math.PI / 8) * r;
  const a = (a0 * Math.PI) / 180;
  const p = (ang: number): Pt => [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
  const tg = (ang: number): Pt => [-Math.sin(ang) * (cw ? 1 : -1), Math.cos(ang) * (cw ? 1 : -1)];
  let d = `M ${f(p(a)[0])},${f(p(a)[1])}`;
  for (let i = 0; i < n; i++) {
    const s = a + i * step, e = s + step, ps = p(s), pe = p(e), ts = tg(s), te = tg(e);
    d += ` C ${f(ps[0] + ts[0] * k)},${f(ps[1] + ts[1] * k)} ${f(pe[0] - te[0] * k)},${f(pe[1] - te[1] * k)} ${f(pe[0])},${f(pe[1])}`;
  }
  return d;
};

/** 闭着的眼睑（‿），n 根睫毛朝下：从 (x0, y) 画到 (x1, y)，dip = 下弯深度。原版的眼睛就这样画最好认 */
export const lid = (x0: number, x1: number, y0: number, dip: number, n: number) => {
  const N = n * 2 + 2, dir = Math.sign(x1 - x0);
  let d = `M ${x0},${y0}`, prev: Pt = [x0, y0];
  for (let i = 1; i <= N; i++) {
    const u = i / N, p: Pt = [x0 + (x1 - x0) * u, y0 + dip * 4 * u * (1 - u)];
    d += ` Q ${f((prev[0] + p[0]) / 2)},${f((prev[1] + p[1]) / 2 + dip * 0.08)} ${f(p[0])},${f(p[1])}`;
    if (i % 2 === 0 && i < N) d += ` L ${f(p[0] - dir * 2.5)},${f(p[1] + 7)} L ${f(p[0])},${f(p[1])}`;
    prev = p;
  }
  return d;
};

/** 线变曲线图：一组数 → 平滑折线。x0 起点、width 总宽、y0 基线（值 0 的位置）、scale = 每单位值多少纸面单位（向上为正） */
export const graphPath = (values: number[], o: { x0: number; width: number; y0: number; scale: number }) =>
  smooth(values.map((v, i): Pt => [o.x0 + (o.width * i) / Math.max(1, values.length - 1), o.y0 - v * o.scale]));

/** 心跳：在 [x0, x0+width] 的水平线上放 beats 个尖峰 */
export const heartbeat = (x0: number, y0: number, width: number, beats: number, amp = 60) => {
  let d = `M ${x0},${y0}`;
  const w = width / beats;
  for (let i = 0; i < beats; i++) {
    const b = x0 + i * w;
    d += ` L ${f(b + w * 0.35)},${y0} L ${f(b + w * 0.42)},${f(y0 + amp * 0.25)} L ${f(b + w * 0.5)},${f(y0 - amp)} L ${f(b + w * 0.58)},${f(y0 + amp * 0.45)} L ${f(b + w * 0.65)},${y0} L ${f(b + w)},${y0}`;
  }
  return d;
};

/** 反转只含 M + C 的路径（原路"收线"回去用：重描旧线是合法的，只会略加粗） */
export const reverseC = (d: string) => {
  const nums = d.replace(/[MC]/g, " ").trim().split(/[\s,]+/).map(Number);
  const pts: Pt[] = [];
  for (let i = 0; i < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  const r = pts.slice().reverse();
  let out = `M ${r[0][0]},${r[0][1]}`;
  for (let i = 1; i + 2 < r.length + 0; i += 3) out += ` C ${r[i][0]},${r[i][1]} ${r[i + 1][0]},${r[i + 1][1]} ${r[i + 2][0]},${r[i + 2][1]}`;
  return out;
};
