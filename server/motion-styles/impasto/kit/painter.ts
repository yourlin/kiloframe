// 一帧的绘制清单：按顺序放画板（薄底色 + 笔触）和每帧重画的动态笔触，交给 <ImpastoShot layers> 渲染。
// 对应旧引擎的 plate() / flush()。画板用 usePlate() 只建一次。
import { Strokes, RGB } from "./engine";
import { Affine, ID, TR, mul, seg } from "./math";
import { Ref, paintRef, PaintOpts } from "./plate";

/** 相机：场景里的中心点 (x,y)、缩放（输出像素 / 场景单位）、转角（弧度） */
export interface Cam {
  x: number;
  y: number;
  zoom: number;
  rot?: number;
}
/** 永远不重新铺色 */
export const NEVER = 1e6;

export interface DrawOpts {
  /** 画板局部 → 场景的仿射 */
  M?: Affine;
  cam?: Cam;
  /** 镜头内时间（秒） */
  t?: number;
  /** 1 = 灰色世界（同一笔触的亮度），0 = 原色 */
  grey?: number;
  /** 开始重新铺成彩色的时间（秒），每笔再加自己的 rev；NEVER = 一直灰 */
  reveal?: number;
  /** 每笔重新铺色用多久（秒，默认 0.2） */
  revDur?: number;
  /** 刮刀覆盖：从这个时间开始一笔笔铺上（每笔再加自己的 app） */
  appear?: number;
  /** 每笔铺上用多久（秒，默认 0.15） */
  appDur?: number;
  alpha?: number;
  /** 颜料厚度倍数（雨 0.4） */
  hgt?: number;
  /** 湿度：镜面高光强度系数（默认 0.3） */
  wet?: number;
  widMul?: number;
  /** 颜料用尽的断丝 0～1（人物、伞 0～0.25 保持实心；默认 1） */
  run?: number;
  /** 灰色世界的色偏（默认偏冷 [.96,.99,1.04]） */
  tint?: RGB;
}
export interface UnderOpts {
  M?: Affine;
  cam?: Cam;
  t?: number;
  grey?: number;
  reveal?: number;
  alpha?: number;
  tint?: RGB;
  /** 底色的重新铺色从点 (x,y) 以每秒 speed 单位扩散 */
  revC?: [number, number, number];
}
export type Layer =
  | { kind: "strokes"; data: Float32Array; o: DrawOpts }
  | { kind: "under"; tex: HTMLCanvasElement; w: number; h: number; o: UnderOpts };

/** 画好的画板：笔触 + 薄底色 */
export interface Plate {
  data: Float32Array;
  under: HTMLCanvasElement;
  w: number;
  h: number;
  /** 底色相对笔触的原点偏移（一般 0） */
  ox: number;
  oy: number;
}

/** 参考图 + 笔触 → 画板（底色是参考图模糊 blur 像素） */
export function makePlate(ref: Ref, strokes: Strokes, { ox = 0, oy = 0, blur = 1.5 }: { ox?: number; oy?: number; blur?: number } = {}): Plate {
  const src = ref.ctx.canvas;
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const x = c.getContext("2d") as CanvasRenderingContext2D;
  x.filter = `blur(${blur}px)`;
  x.drawImage(src, 0, 0);
  return { data: strokes.data().slice(), under: c, w: ref.w, h: ref.h, ox, oy };
}
/** 画参考图并铺成笔触：draw(R) 里用 R.fill/line/text/tint 画，extra(st, R) 里可以手放笔（倒影等） */
export function buildPlate(w: number, h: number, scale: number, draw: (R: Ref) => void, opts: PaintOpts & { extra?: (st: Strokes, R: Ref) => void } = {}): Plate {
  const R = new Ref(w, h, scale);
  draw(R);
  const st = paintRef(R, opts);
  if (opts.extra) opts.extra(st, R);
  return makePlate(R, st);
}

export class Painter {
  layers: Layer[] = [];
  /** 动态笔触的暂存（人物、雨、飘带），flush() 时作为一层画出 */
  dyn = new Strokes(4096);
  W: number;
  H: number;
  constructor(W: number, H: number) {
    this.W = W;
    this.H = H;
  }
  /** 屏幕相机：场景单位 = 输出像素 */
  get screen(): Cam {
    return { x: this.W / 2, y: this.H / 2, zoom: 1 };
  }
  /** 画一块画板（先薄底色，再笔触）。o.appear 给了就是刮刀覆盖进场，底色在后 45% 才出 */
  plate(pl: Plate, o: DrawOpts & { revC?: [number, number, number]; noUnder?: boolean } = {}) {
    const t = o.t ?? 0;
    const M = o.M || ID;
    const Mu = mul(M, TR(-pl.ox, -pl.oy));
    const appDur = o.appDur ?? 0.5;
    const inTrans = o.appear !== undefined && t < o.appear + appDur;
    const ua = o.appear === undefined ? 1 : seg(t, o.appear + appDur * 0.55, o.appear + appDur);
    if (!o.noUnder && ua > 0) this.layers.push({ kind: "under", tex: pl.under, w: pl.w, h: pl.h, o: { M: Mu, cam: o.cam, t, grey: o.grey, reveal: o.reveal, alpha: (o.alpha ?? 1) * ua, tint: o.tint, revC: o.revC } });
    this.layers.push({ kind: "strokes", data: pl.data, o: { ...o, M, appear: inTrans ? o.appear : -1e6, appDur: 0.14 } });
    return this;
  }
  /** 把 dyn 里的笔触作为一层画出并清空 */
  flush(o: DrawOpts = {}) {
    if (this.dyn.n) this.layers.push({ kind: "strokes", data: this.dyn.data().slice(), o });
    this.dyn.clear();
    return this;
  }
  /** 直接画一组笔触 */
  strokes(st: Strokes | Float32Array, o: DrawOpts = {}) {
    const data = st instanceof Strokes ? st.data().slice() : st;
    if (data.length) this.layers.push({ kind: "strokes", data, o });
    return this;
  }
}

/** 横屏（1920×1080）设计的相机换到当前画幅：缩放按"盖满"换算，中心夹在画板里面（不露画布）。plateW/H 是画板（场景）大小 */
export function adaptCam(cam: Cam, W: number, H: number, plateW: number, plateH: number): Cam {
  const zoom = cam.zoom * Math.max(W / 1920, H / 1080);
  const z = Math.max(zoom, W / plateW, H / plateH);
  const ex = W / 2 / z;
  const ey = H / 2 / z;
  const x = Math.min(plateW - ex - 2, Math.max(ex + 2, cam.x));
  const y = Math.min(plateH - ey - 2, Math.max(ey + 2, cam.y));
  return { x, y, zoom: z, rot: cam.rot };
}
