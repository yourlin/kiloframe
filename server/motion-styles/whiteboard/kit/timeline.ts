// 时间表：笔按顺序画图形（可以指定"必须在几秒前写完"，引擎自己解出手速）、板擦、笔的姿态。
import { Pt, Shape, Stroke, flat } from "./stroke";
import { clamp, lerp } from "./rand";

export type PenOpts = {
  /** 不画时停在画面外的位置（屏幕坐标，以 1920×1080 为基准；不写就在右下角外） */
  park?: Pt;
  /** 笔长（单位），默认 430 */
  len?: number;
};

export type Seg = { s: Stroke; t0: number; t1: number };

/** 一支悬空的马克笔（没有手） */
export class Pen {
  id: string;
  color: string;
  park: Pt;
  len: number;
  segs: Seg[] = [];
  constructor(id: string, color: string, o: PenOpts = {}) {
    this.id = id;
    this.color = color;
    this.park = o.park ?? [2250, 1300];
    this.len = o.len ?? 430;
  }
}

export type DrawOpts = {
  /** 必须在这个时间（秒）写完：引擎按窗口解出手速，笔在笔画间的抬笔最多占窗口的 35% */
  by?: number;
  /** 不给 by 时的手速（单位/秒），默认 1500；写字 × 0.8 */
  speed?: number;
  /** 抬笔跳转的最短、最长用时（秒），默认 0.035 / 0.3 */
  minGap?: number;
  maxGap?: number;
  /** 统一改色 */
  color?: string;
  /** 不给 by 时整体放慢的倍数 */
  slow?: number;
};

export type Eraser = { path: Stroke; t0: number; t1: number; width: number; strength: number; id: number };

export class Timeline {
  strokes: Stroke[] = [];
  erasers: Eraser[] = [];
  pens: Pen[] = [];
  /** 让笔 pen 从 t 秒开始画 shapes，返回画完的时间。笔正忙时会顺延（这时应该换一支笔或把窗口留够） */
  draw(pen: Pen, shapes: Shape, t: number, o: DrawOpts = {}): number {
    if (!this.pens.includes(pen)) this.pens.push(pen);
    const list = flat(shapes);
    if (!list.length) return t;
    const speed = o.speed ?? 1500, trav = 2600;
    const prev = pen.segs.length ? pen.segs[pen.segs.length - 1] : null;
    if (prev && prev.t1 > t - 0.02) t = Math.max(t, prev.t1 + 0.05);
    const gap = list.map((s, i) =>
      i ? clamp(Math.hypot(s.start[0] - list[i - 1].end[0], s.start[1] - list[i - 1].end[1]) / trav, o.minGap ?? 0.035, o.maxGap ?? 0.3) : 0,
    );
    let durs: number[];
    if (o.by !== undefined) {
      const win = Math.max(0.05, o.by - t);
      const len = list.reduce((a, s) => a + s.len, 0);
      const G = gap.reduce((a, b) => a + b, 0);
      const gs = G > win * 0.35 ? (win * 0.35) / G : 1;
      for (let i = 0; i < gap.length; i++) gap[i] *= gs;
      const avail = win - G * gs;
      durs = list.map((s) => (s.len / len) * avail);
    } else {
      durs = list.map(
        (s) =>
          Math.max(s.kind === "dash" ? 0.02 : s.len < 14 ? 0.05 : 0.09, s.len / (s.kind === "text" || s.kind === "cjk" ? speed * 0.8 : speed)) * (o.slow ?? 1),
      );
    }
    list.forEach((s, i) => {
      if (!s.color || o.color) s.color = o.color ?? pen.color;
      t += gap[i];
      s.t0 = t;
      s.t1 = t + durs[i];
      s.penId = pen.id;
      s.epoch = this.erasers.length;
      this.strokes.push(s);
      pen.segs.push({ s, t0: s.t0, t1: s.t1 });
      t = s.t1;
    });
    return t;
  }
  /** 板擦沿路径匀速擦（width 默认 150，strength 0.9：总会留下 10% 的旧痕），返回擦完的时间 */
  erase(path: Pt[], t: number, dur: number, o: { width?: number; strength?: number } = {}): number {
    const e: Eraser = {
      path: new Stroke(path.flat(), { jitter: 0, w: 1, smooth: 2 }),
      t0: t,
      t1: t + dur,
      width: o.width ?? 150,
      strength: o.strength ?? 0.9,
      id: this.erasers.length,
    };
    this.erasers.push(e);
    return t + dur;
  }
  /** 排完以后调用一次 */
  end() {
    this.strokes.sort((a, b) => a.t0 - b.t0);
    for (const p of this.pens) p.segs.sort((a, b) => a.t0 - b.t0);
    return this;
  }
}

export type PenPose = { x: number; y: number; lift: number; on: boolean };

/**
 * 笔在 t 秒的姿态（世界坐标的笔尖位置、抬起高度 0..1）。null = 停在画面外。
 * 笔画之间间隔 < 0.75 秒：抬笔跳过去（距离越远抬得越高）；更长：先 0.38 秒飞去停靠点，下一笔前 0.42 秒飞回。
 * park 是屏幕坐标，toWorld 把它换成世界坐标。
 */
export function penPose(pen: Pen, t: number, toWorld: (sx: number, sy: number) => Pt): PenPose | null {
  const S = pen.segs;
  if (!S.length) return null;
  const i = S.findIndex((s) => s.t1 >= t);
  if (i >= 0 && t >= S[i].t0) {
    const s = S[i].s;
    const p = s.at(s.prog(t) * s.len);
    return { x: p[0], y: p[1], lift: 0, on: true };
  }
  const a = i < 0 ? S[S.length - 1] : i > 0 ? S[i - 1] : null;
  const b = i < 0 ? null : S[i];
  const IN = 0.42, OUT = 0.38;
  const gap = a && b ? b.t0 - a.t1 : 1e9;
  if (a && b && gap < 0.75) {
    const u = clamp((t - a.t1) / gap), e = u * u * (3 - 2 * u);
    const [ax, ay] = a.s.end, [bx, by] = b.s.start;
    const hop = Math.min(1, Math.hypot(bx - ax, by - ay) / 220 + 0.25);
    return { x: lerp(ax, bx, e), y: lerp(ay, by, e), lift: Math.sin(Math.PI * u) * hop, on: false };
  }
  if (a && t - a.t1 < OUT) {
    const u = (t - a.t1) / OUT, e = u * u;
    const [ax, ay] = a.s.end, [px, py] = toWorld(pen.park[0], pen.park[1]);
    return { x: lerp(ax, px, e), y: lerp(ay, py, e), lift: Math.min(1, u * 3), on: false };
  }
  if (b && b.t0 - t < IN) {
    const u = 1 - (b.t0 - t) / IN, e = 1 - (1 - u) ** 3;
    const [bx, by] = b.s.start, [px, py] = toWorld(pen.park[0], pen.park[1]);
    return { x: lerp(px, bx, e), y: lerp(py, by, e), lift: Math.min(1, (1 - u) * 2.2), on: false };
  }
  return null;
}
