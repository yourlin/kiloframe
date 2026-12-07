// 剪纸画笔：和 Canvas2D 一样的画法（米制、原点在纸中心、y 向上），记录成 SVG 图元。
// destination-out（镂空）记成 cut：它会挖掉此前画过的所有内容，和画布的效果一致。
import { TAU } from "./theme";

export type Grad = {
  kind: "radial" | "linear";
  /** radial: [cx, cy, r]；linear: [x0, y0, x1, y1]（都已变换到纸面坐标） */
  geo: number[];
  stops: [number, string][];
  addColorStop: (p: number, c: string) => void;
};
export type Paint = string | Grad;

export type Op =
  | { t: "fill"; d: string; paint: Paint; alpha: number; cut: boolean; clip?: string; rule?: "evenodd" }
  | {
      t: "stroke"; d: string; paint: Paint; alpha: number; cut: boolean; clip?: string;
      width: number; cap: "butt" | "round" | "square"; dash?: number[];
    }
  | {
      t: "text"; s: string; x: number; y: number; size: number; font: string; weight: number;
      fill: Paint; alpha: number; cut: boolean; clip?: string; rot: number; anchor: "start" | "middle" | "end";
    };

type M = [number, number, number, number, number, number]; // a b c d e f
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const f4 = (v: number) => (Math.round(v * 1e5) / 1e5).toString();

type State = {
  m: M; fillStyle: Paint; strokeStyle: Paint; lineWidth: number; lineCap: "butt" | "round" | "square";
  globalAlpha: number; comp: "source-over" | "destination-out"; dash: number[]; clip?: string;
};

export class Pen {
  ops: Op[] = [];
  private st: State = {
    m: [1, 0, 0, 1, 0, 0], fillStyle: "#000", strokeStyle: "#000", lineWidth: 0.001, lineCap: "butt",
    globalAlpha: 1, comp: "source-over", dash: [],
  };
  private stack: State[] = [];
  private d: string[] = [];
  private cur: [number, number] | null = null;
  private start: [number, number] | null = null;

  // —— 状态 ——
  get fillStyle() { return this.st.fillStyle; }
  set fillStyle(v: Paint) { this.st.fillStyle = v; }
  get strokeStyle() { return this.st.strokeStyle; }
  set strokeStyle(v: Paint) { this.st.strokeStyle = v; }
  get lineWidth() { return this.st.lineWidth; }
  set lineWidth(v: number) { this.st.lineWidth = v; }
  get lineCap() { return this.st.lineCap; }
  set lineCap(v: "butt" | "round" | "square") { this.st.lineCap = v; }
  get globalAlpha() { return this.st.globalAlpha; }
  set globalAlpha(v: number) { this.st.globalAlpha = v; }
  get globalCompositeOperation() { return this.st.comp; }
  set globalCompositeOperation(v: "source-over" | "destination-out") { this.st.comp = v; }
  setLineDash(v: number[]) { this.st.dash = v; }
  save() { this.stack.push({ ...this.st, dash: [...this.st.dash] }); }
  restore() { const s = this.stack.pop(); if (s) this.st = s; }
  translate(x: number, y: number) { this.st.m = mul(this.st.m, [1, 0, 0, 1, x, y]); }
  rotate(a: number) { const c = Math.cos(a), s = Math.sin(a); this.st.m = mul(this.st.m, [c, s, -s, c, 0, 0]); }
  scale(x: number, y: number) { this.st.m = mul(this.st.m, [x, 0, 0, y, 0, 0]); }
  private tp(x: number, y: number): [number, number] {
    const m = this.st.m;
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }
  private get sc() { const m = this.st.m; return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); }

  // —— 路径 ——
  beginPath() { this.d = []; this.cur = null; this.start = null; }
  moveTo(x: number, y: number) {
    const p = this.tp(x, y);
    this.d.push(`M${f4(p[0])} ${f4(p[1])}`); this.cur = [x, y]; this.start = [x, y];
  }
  lineTo(x: number, y: number) {
    if (!this.cur) return this.moveTo(x, y);
    const p = this.tp(x, y); this.d.push(`L${f4(p[0])} ${f4(p[1])}`); this.cur = [x, y];
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
    if (!this.cur) this.moveTo(cx, cy);
    const c = this.tp(cx, cy), p = this.tp(x, y);
    this.d.push(`Q${f4(c[0])} ${f4(c[1])} ${f4(p[0])} ${f4(p[1])}`); this.cur = [x, y];
  }
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
    if (!this.cur) this.moveTo(c1x, c1y);
    const a = this.tp(c1x, c1y), b = this.tp(c2x, c2y), p = this.tp(x, y);
    this.d.push(`C${f4(a[0])} ${f4(a[1])} ${f4(b[0])} ${f4(b[1])} ${f4(p[0])} ${f4(p[1])}`); this.cur = [x, y];
  }
  closePath() { if (this.start) { this.d.push("Z"); this.cur = this.start; } }
  /** 和画布一样：画布坐标里逆时针为 ccw（这里是 y 向上的米制） */
  ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw = false) {
    let span = a1 - a0;
    if (ccw) { span = -(((a0 - a1) % TAU) + TAU) % TAU; if (span === 0 && a0 !== a1) span = -TAU; }
    else if (span < 0) span = ((span % TAU) + TAU) % TAU;
    if (Math.abs(a1 - a0) >= TAU - 1e-9) span = ccw ? -TAU : TAU;
    const n = Math.max(8, Math.ceil((Math.abs(span) / TAU) * 64));
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i <= n; i++) {
      const a = a0 + (span * i) / n;
      const ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
      const x = cx + ex * cr - ey * sr, y = cy + ex * sr + ey * cr;
      if (i === 0 && this.cur) this.lineTo(x, y);
      else if (i === 0) this.moveTo(x, y);
      else this.lineTo(x, y);
    }
  }
  arc(cx: number, cy: number, r: number, a0: number, a1: number, ccw = false) { this.ellipse(cx, cy, r, r, 0, a0, a1, ccw); }
  /** 开始新的子路径（不清空已有路径） */
  newSub() { this.cur = null; }
  /** 整圆（新子路径） */
  circle(cx: number, cy: number, r: number) { this.cur = null; this.ellipse(cx, cy, r, r, 0, 0, TAU); this.closePath(); }
  rect(x: number, y: number, w: number, h: number) {
    this.cur = null;
    this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath();
  }
  /** 用当前路径做裁切（直到 restore） */
  clip() { this.st.clip = this.d.join(""); }

  // —— 落笔 ——
  fill(rule?: "evenodd") {
    if (!this.d.length) return;
    this.ops.push({ t: "fill", d: this.d.join(""), paint: this.st.fillStyle, alpha: this.st.globalAlpha, cut: this.st.comp === "destination-out", clip: this.st.clip, rule });
  }
  stroke() {
    if (!this.d.length) return;
    this.ops.push({
      t: "stroke", d: this.d.join(""), paint: this.st.strokeStyle, alpha: this.st.globalAlpha,
      cut: this.st.comp === "destination-out", clip: this.st.clip, width: this.st.lineWidth * this.sc,
      cap: this.st.lineCap, dash: this.st.dash.length ? this.st.dash.map((v) => v * this.sc) : undefined,
    });
  }
  fillRect(x: number, y: number, w: number, h: number) {
    const keep = this.d, c = this.cur, s = this.start;
    this.beginPath(); this.rect(x, y, w, h); this.fill();
    this.d = keep; this.cur = c; this.start = s;
  }
  /** 写字（米制）：(x, y) 是字的中心（anchor middle）或左/右端，size 是字高（米） */
  text(s: string, x: number, y: number, size: number, o: { font?: string; weight?: number; fill?: Paint; rot?: number; anchor?: "start" | "middle" | "end" } = {}) {
    const p = this.tp(x, y);
    this.ops.push({
      t: "text", s, x: p[0], y: p[1], size: size * this.sc, font: o.font ?? '"Noto Sans CJK SC", sans-serif',
      weight: o.weight ?? 900, fill: o.fill ?? this.st.fillStyle, alpha: this.st.globalAlpha,
      cut: this.st.comp === "destination-out", clip: this.st.clip, rot: o.rot ?? 0, anchor: o.anchor ?? "middle",
    });
  }
  /** 竖排：从 (x, y) 往下一个字一个字写，gap 是字距倍数 */
  vtext(s: string, x: number, y: number, size: number, o: { font?: string; weight?: number; fill?: Paint; gap?: number } = {}) {
    [...s].forEach((ch, i) => this.text(ch, x, y - i * size * (o.gap ?? 1.08), size, o));
  }
  /** 渐变（坐标按当前变换） */
  createRadialGradient(_x0: number, _y0: number, _r0: number, x1: number, y1: number, r1: number): Grad {
    const p = this.tp(x1, y1);
    const g: Grad = { kind: "radial", geo: [p[0], p[1], r1 * this.sc], stops: [], addColorStop: (q, c) => { g.stops.push([q, c]); } };
    return g;
  }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): Grad {
    const a = this.tp(x0, y0), b = this.tp(x1, y1);
    const g: Grad = { kind: "linear", geo: [a[0], a[1], b[0], b[1]], stops: [], addColorStop: (q, c) => { g.stops.push([q, c]); } };
    return g;
  }
  /** 在 fn 里画的东西都是镂空（挖洞） */
  cut(fn: () => void) {
    this.save(); this.globalCompositeOperation = "destination-out"; this.fillStyle = "#000"; this.strokeStyle = "#000"; fn(); this.restore();
  }
}

/** 画一张纸：draw(p) 里用 Canvas2D 的写法，返回图元 */
export const record = (draw: (p: Pen) => void): Op[] => {
  const p = new Pen();
  draw(p);
  return p.ops;
};
