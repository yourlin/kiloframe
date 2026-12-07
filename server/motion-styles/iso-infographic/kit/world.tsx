// 世界部件：底座、站台、方块、台阶、圆柱、管道、箭头、堆叠层、剖切、路线、小人……
// 都放在 <IsoScene> 里使用；坐标是世界单位（x 右下、y 左下、z 上）。
import React from "react";
import { IsoEngine, V2, V3, along, pstr } from "./engine";
import { EASE, EIGHTH, EnterSpec, TIMING, part, prog, solidMotion } from "./motion";
import { QueueCtx, SolidMotionProps, definePrimitive, walk, withMotion } from "./scene";
import { ColorInput, INK, PAL, PAPER, Tri, mix, hex, toTri, tri } from "./theme";

// =====================================================================
// 底座与站台
// =====================================================================
export type Stratum = { h: number; color: ColorInput };
export type PlinthProps = {
  /** 左后角 */
  x: number;
  y: number;
  /** 尺寸（世界单位） */
  w: number;
  d: number;
  /** 顶面高度，默认 0（物体从 z = 顶面 开始摆） */
  z?: number;
  /** 从上到下的剖面分层，默认：米色面层 + 两层土 */
  strata?: Stratum[];
  /** 投影，默认开 */
  shadow?: boolean;
  /** 底座升起（秒）：从下方 4 个单位处升到位，第一帧就可见（不会空画面） */
  rise?: { at?: number; dur?: number; from?: number };
  keep?: boolean;
};
export const STRATA = {
  cream: [{ h: 0.5, color: PAL.cream }, { h: 0.9, color: PAL.soil }, { h: 0.6, color: tri("#6A432A") }] as Stratum[],
  grass: [{ h: 0.45, color: PAL.green }, { h: 0.9, color: PAL.soil }, { h: 0.6, color: tri("#6A432A") }] as Stratum[],
  tech: [{ h: 0.45, color: PAL.cream }, { h: 0.8, color: PAL.slate }, { h: 0.5, color: PAL.slateDark }] as Stratum[],
  paper: [{ h: 0.5, color: PAL.cream }, { h: 0.7, color: tri("#D9C8A9") }] as Stratum[],
};
/** 漂浮底座：顶面 + 侧面剖面分层 + 柔和投影。每个镜头的“沙盘” */
export const Plinth = definePrimitive<PlinthProps>("Plinth", (p, { iso, t }) => {
  const strata = p.strata ?? STRATA.cream;
  const total = strata.reduce((a, s) => a + s.h, 0);
  const r = p.rise ? 1 - prog(t, p.rise.at ?? 0, p.rise.dur ?? 0.9, EASE.out) : 0;
  const z = (p.z ?? 0) - r * (p.rise?.from ?? 4);
  const k0 = iso.keep;
  if (p.keep) iso.keep = true;
  if (p.shadow !== false) {
    const zz = z - total - 2, o = 1.2;
    const sp = [iso.L(p.x + o, p.y + o, zz), iso.L(p.x + p.w + o, p.y + o, zz), iso.L(p.x + p.w + o, p.y + p.d + o, zz), iso.L(p.x + o, p.y + p.d + o, zz)];
    const fid = iso.nid("sh");
    const blur = Math.min(40, Math.max(6, iso.cam.k * 0.8));
    iso.defs.push(
      <filter key={fid} id={fid} x="-40%" y="-40%" width="180%" height="180%" colorInterpolationFilters="sRGB">
        <feGaussianBlur stdDeviation={blur} />
      </filter>,
    );
    iso.add(-1e9, <polygon key={iso.key()} points={pstr(sp)} fill="rgba(46,37,34,.13)" filter={`url(#${fid})`} />, -1);
  }
  let zz = z;
  strata.forEach((s) => {
    zz -= s.h;
    iso.box(p.x, p.y, zz, p.w, p.d, s.h, s.color, { layer: 0 });
  });
  iso.keep = k0;
});

export type PlateProps = {
  x: number;
  y: number;
  w: number;
  d: number;
  z?: number;
  /** 板厚，默认 0.3 */
  h?: number;
  color?: ColorInput;
  /** 墨线虚线框（让站台在全景里找得到），默认开 */
  outline?: boolean;
  /** 虚线框画出进度的起始时间（秒），不给就直接画好 */
  at?: number;
} & SolidMotionProps;
/** 站台：浅米色薄板 + 墨线虚线框。一个流程步骤放在一块站台上 */
export const Plate = definePrimitive<PlateProps>("Plate", (p, ctx) => {
  const z = p.z ?? 0, h = p.h ?? 0.3;
  withMotion(ctx, p, [p.x + p.w / 2, p.y + p.d / 2, z], (ox, oy, oz) => {
    const x = p.x + ox, y = p.y + oy, zz = z + oz;
    const a = p.at === undefined ? 1 : prog(ctx.t, p.at, 0.6, EASE.out);
    const i = 0.28, top = zz + h;
    // 虚线框作为板的贴花画在顶面上（和板一起排序，不会被板盖住）
    const decal = p.outline === false || a <= 0 ? undefined : (e: IsoEngine) => {
      const pts = [[x + i, y + i], [x + p.w - i, y + i], [x + p.w - i, y + p.d - i], [x + i, y + p.d - i], [x + i, y + i]].map((q) => e.L(q[0], q[1], top));
      return <polyline points={pstr(partialScreen(pts as V2[], a))} fill="none" stroke={e.col(INK)} strokeWidth={2} strokeDasharray="9 7" strokeLinejoin="round" />;
    };
    ctx.iso.box(x, y, zz, p.w, p.d, h, p.color ?? PAL.cream, { decal });
  });
});

// =====================================================================
// 几何体
// =====================================================================
export type BlockDetail = "none" | "windows" | "rack" | "vents" | "stripe";
export type BlockProps = {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  color: ColorInput;
  /** 面上的细节：windows 窗格、rack 机柜指示灯、vents 百叶、stripe 腰线 */
  detail?: BlockDetail;
  /** 细节颜色（窗户 / 指示灯） */
  detailColor?: string;
  /** 指示灯是否闪烁（rack 用，按帧确定） */
  blink?: boolean;
} & SolidMotionProps;

function decalFor(p: BlockProps, x: number, y: number, z: number, t: number) {
  if (!p.detail || p.detail === "none") return undefined;
  const { w, d, h } = p;
  return (iso: IsoEngine) => {
    const els: React.ReactNode[] = [];
    const quadY = (u0: number, u1: number, v0: number, v1: number, c: string) => {
      // +y 面（左前面）：沿 x 方向 u，沿 z 方向 v
      const Y = y + d + 0.002;
      els.push(<polygon key={iso.key()} points={pstr([iso.L(x + u0, Y, z + v0), iso.L(x + u1, Y, z + v0), iso.L(x + u1, Y, z + v1), iso.L(x + u0, Y, z + v1)])} fill={iso.col(c)} />);
    };
    const quadX = (u0: number, u1: number, v0: number, v1: number, c: string) => {
      const X = x + w + 0.002;
      els.push(<polygon key={iso.key()} points={pstr([iso.L(X, y + u0, z + v0), iso.L(X, y + u1, z + v0), iso.L(X, y + u1, z + v1), iso.L(X, y + u0, z + v1)])} fill={iso.col(c)} />);
    };
    const base = toTri(p.color);
    if (p.detail === "windows") {
      const c = p.detailColor ?? hex(mix(base[2], "#2E3A4C", 0.45));
      const rows = Math.max(1, Math.floor(h / 0.9)), colsY = Math.max(1, Math.floor(w / 0.8)), colsX = Math.max(1, Math.floor(d / 0.8));
      for (let r = 0; r < rows; r++) {
        const v0 = 0.3 + r * (h - 0.4) / rows, v1 = v0 + (h - 0.4) / rows * 0.55;
        for (let i = 0; i < colsY; i++) { const u0 = 0.2 + i * (w - 0.3) / colsY; quadY(u0, u0 + (w - 0.3) / colsY * 0.6, v0, v1, c); }
        for (let i = 0; i < colsX; i++) { const u0 = 0.2 + i * (d - 0.3) / colsX; quadX(u0, u0 + (d - 0.3) / colsX * 0.6, v0, v1, c); }
      }
    } else if (p.detail === "rack") {
      const slots = Math.max(2, Math.floor(h / 0.32));
      const face = hex(mix(base[1], "#1C1820", 0.35));
      for (let s = 0; s < slots; s++) {
        const v0 = 0.12 + s * (h - 0.24) / slots, v1 = v0 + (h - 0.24) / slots * 0.72;
        quadY(0.1, w - 0.1, v0, v1, face);
        const on = !p.blink || Math.sin(t * 9 + s * 2.3 + x * 1.7) > -0.2;
        quadY(w - 0.32, w - 0.18, v0 + 0.06, v1 - 0.06, on ? p.detailColor ?? "#7FD6A4" : face);
      }
    } else if (p.detail === "vents") {
      const n = Math.max(2, Math.floor(h / 0.25));
      const c = hex(mix(base[2], "#231A2C", 0.25));
      for (let s = 0; s < n; s++) { const v0 = 0.2 + s * (h - 0.4) / n; quadX(0.15, d - 0.15, v0, v0 + 0.06, c); quadY(0.15, w - 0.15, v0, v0 + 0.06, c); }
    } else if (p.detail === "stripe") {
      const c = p.detailColor ?? "#CF5140";
      quadY(0, w, h * 0.62, h * 0.72, c);
      quadX(0, d, h * 0.62, h * 0.72, c);
    }
    return <g>{els}</g>;
  };
}
/** 方块：建筑、机柜、货箱、柱状数据……一切轴对齐立体物的基本单元 */
export const Block = definePrimitive<BlockProps>("Block", (p, ctx) => {
  const z = p.z ?? 0;
  withMotion(ctx, p, [p.x + p.w / 2, p.y + p.d / 2, z], (ox, oy, oz) => {
    ctx.iso.box(p.x + ox, p.y + oy, z + oz, p.w, p.d, p.h, p.color, { decal: decalFor(p, p.x + ox, p.y + oy, z + oz, ctx.t) });
  });
});

export type StepsProps = {
  x: number;
  y: number;
  z?: number;
  /** 台阶数 */
  n: number;
  /** 每级沿 axis 方向的长度 */
  run?: number;
  /** 台阶宽（垂直于 axis） */
  width?: number;
  /** 每级升高；也可以给 heights 自定义每级高度（做柱状图台阶） */
  rise?: number;
  heights?: number[];
  /** 台阶排列方向：x 向右下、y 向左下；dir = -1 反过来（-y = 向右上、-x = 向左上）。
   *  越往前越高会挡住后面的台阶，柱状图请用 axis "y" + dir -1（从左下往右上升高） */
  axis?: "x" | "y";
  dir?: 1 | -1;
  /** 级与级之间的缝（世界单位），做柱状图时给 0.1–0.2 */
  spacing?: number;
  color: ColorInput;
  /** 每级单独的颜色（例如当前一级用 subject） */
  colors?: (ColorInput | undefined)[];
  /** 入场：各级依次长高（rise），间隔 stagger 秒（默认八分音符） */
  enter?: EnterSpec;
  stagger?: number;
  keep?: boolean;
  /** 只保留第 i 级的颜色（focus + context），其它照常受 desat 影响 */
  keepIndex?: number;
};
/** 台阶：一级比一级高，表示阶段、增长、等级 */
export const Steps = definePrimitive<StepsProps>("Steps", (p, ctx) => {
  const z = p.z ?? 0, run = p.run ?? 1.2, wd = p.width ?? 2.4, axis = p.axis ?? "x", dir = p.dir ?? 1, sp = p.spacing ?? 0;
  for (let i = 0; i < p.n; i++) {
    const h = p.heights?.[i] ?? (p.rise ?? 0.6) * (i + 1);
    // 第 i 级沿 axis 的起点：dir = 1 向正方向排，dir = -1 向负方向排（x, y 始终是第 0 级的左后角）
    const off = dir > 0 ? i * (run + sp) : -i * (run + sp);
    const x = axis === "x" ? p.x + off : p.x, y = axis === "y" ? p.y + off : p.y;
    const w = axis === "x" ? run : wd, d = axis === "y" ? run : wd;
    const enter = p.enter ? { mode: "rise" as const, ...p.enter, at: p.enter.at + i * (p.stagger ?? EIGHTH) } : undefined;
    withMotion(ctx, { enter, keep: p.keep || p.keepIndex === i }, [x + w / 2, y + d / 2, z], (ox, oy, oz) => {
      ctx.iso.box(x + ox, y + oy, z + oz, w, d, h, p.colors?.[i] ?? p.color);
    });
  }
});

export type CylinderProps = {
  /** 底面圆心（竖立）或起始端圆心（横躺） */
  x: number;
  y: number;
  z?: number;
  r: number;
  /** 竖立时为高度，横躺时为长度 */
  h: number;
  color: ColorInput;
  axis?: "z" | "x" | "y";
  /** 顶面单独上色（例如储罐液面） */
  topColor?: string;
  /** 边数，默认 36 */
  n?: number;
} & SolidMotionProps;
/** 圆柱：储罐、冷却塔、硬币堆、硅锭、横躺的滚筒 */
export const Cylinder = definePrimitive<CylinderProps>("Cylinder", (p, ctx) => {
  const z = p.z ?? 0, axis = p.axis ?? "z";
  const anchor: V3 = axis === "z" ? [p.x, p.y, z] : axis === "x" ? [p.x + p.h / 2, p.y, z - p.r] : [p.x, p.y + p.h / 2, z - p.r];
  withMotion(ctx, p, anchor, (ox, oy, oz) => {
    if (axis === "z") ctx.iso.cyl(p.x + ox, p.y + oy, z + oz, p.r, p.h, p.color, { n: p.n, topColor: p.topColor });
    else ctx.iso.cylH(p.x + ox, p.y + oy, z + oz, p.r, p.h, p.color, { axis, n: p.n ?? 24, capColor: p.topColor });
  });
});

export type ConeProps = { x: number; y: number; z?: number; r: number; h: number; color: ColorInput; n?: number } & SolidMotionProps;
/** 圆锥 / 棱锥（n=4 就是金字塔），树冠、沙堆 */
export const Cone = definePrimitive<ConeProps>("Cone", (p, ctx) => {
  const z = p.z ?? 0;
  withMotion(ctx, p, [p.x, p.y, z], (ox, oy, oz) => ctx.iso.cone(p.x + ox, p.y + oy, z + oz, p.r, p.h, p.color, { n: p.n }));
});

export type SphereProps = { x: number; y: number; z: number; r: number; color: ColorInput } & SolidMotionProps;
/** 球：平涂圆盘 + 亮帽 + 暗月牙（数据包、果实、行星） */
export const Sphere = definePrimitive<SphereProps>("Sphere", (p, ctx) => {
  withMotion(ctx, p, [p.x, p.y, p.z - p.r], (ox, oy, oz) => ctx.iso.sphere(p.x + ox, p.y + oy, p.z + oz, p.r, p.color));
});

export type PrismProps = { points: V2[]; z?: number; h: number; color: ColorInput; topColor?: string } & SolidMotionProps;
/** 任意脚印多边形竖直挤出（L 形楼、六边形塔……） */
export const Prism = definePrimitive<PrismProps>("Prism", (p, ctx) => {
  const z = p.z ?? 0;
  const cx = p.points.reduce((a, q) => a + q[0], 0) / p.points.length, cy = p.points.reduce((a, q) => a + q[1], 0) / p.points.length;
  withMotion(ctx, p, [cx, cy, z], (ox, oy, oz) => ctx.iso.prism(p.points.map((q) => [q[0] + ox, q[1] + oy]), z + oz, p.h, p.color, { topColor: p.topColor }));
});

export type ShapeProps = {
  /** 2D 轮廓（局部单位） */
  points: V2[];
  /** 放置平面：xy 平躺、xz 立着面朝左前（+y）、yz 立着面朝右前（+x） */
  plane?: "xy" | "xz" | "yz";
  /** 轮廓原点在世界里的位置 */
  origin: V3;
  /** 挤出厚度 */
  depth?: number;
  color: ColorInput;
} & SolidMotionProps;
/** 任意 2D 轮廓 → 三色调等距立体（图标、符号、Logo 形状的替代品） */
export const Shape = definePrimitive<ShapeProps>("Shape", (p, ctx) => {
  withMotion(ctx, p, p.origin, (ox, oy, oz) => ctx.iso.extrude(p.points, p.plane ?? "xz", [p.origin[0] + ox, p.origin[1] + oy, p.origin[2] + oz], p.depth ?? 0.5, p.color));
});

// =====================================================================
// 管道与箭头
// =====================================================================
export type PipeProps = {
  /** 轴对齐折线（每段只沿 x、y 或 z 走），世界坐标，管道中心线 */
  path: V3[];
  r?: number;
  color?: ColorInput;
  /** 管内流动的小球：at 开始，speed 每秒走多少单位，count 个，color 颜色 */
  flow?: { at?: number; speed?: number; count?: number; color?: ColorInput; r?: number; until?: number };
  /** 管道从头到尾“长出来”（秒） */
  grow?: { at: number; dur?: number };
  keep?: boolean;
};
/** 管道：沿轴对齐折线的圆管，转角处有接头；可选流动小球（数据、液体、电流） */
export const Pipe = definePrimitive<PipeProps>("Pipe", (p, ctx) => {
  const { iso, t } = ctx;
  const r = p.r ?? 0.22, col = p.color ?? PAL.stone;
  const k0 = iso.keep;
  if (p.keep) iso.keep = true;
  const lens = p.path.slice(1).map((q, i) => Math.hypot(q[0] - p.path[i][0], q[1] - p.path[i][1], q[2] - p.path[i][2]));
  const total = lens.reduce((a, b) => a + b, 0);
  const g = p.grow ? prog(t, p.grow.at, p.grow.dur ?? 0.9, EASE.inOut) : 1;
  let budget = total * g;
  for (let i = 0; i < lens.length && budget > 0; i++) {
    const a = p.path[i], b = p.path[i + 1], L = Math.min(lens[i], budget);
    budget -= lens[i];
    const dir: V3 = [(b[0] - a[0]) / lens[i], (b[1] - a[1]) / lens[i], (b[2] - a[2]) / lens[i]];
    const ax = Math.abs(dir[0]) > 0.5 ? 0 : Math.abs(dir[1]) > 0.5 ? 1 : 2;
    // 切成短段（≤1.4 单位），深度排序更稳
    const pieces = Math.max(1, Math.ceil(L / 1.4));
    for (let k = 0; k < pieces; k++) {
      const s0 = (L * k) / pieces, s1 = (L * (k + 1)) / pieces, len = s1 - s0;
      const lo = a[ax] + Math.min(dir[ax] * s0, dir[ax] * s1);
      if (ax === 0) iso.cylH(lo, a[1], a[2], r, len, col, { axis: "x", n: 18 });
      else if (ax === 1) iso.cylH(a[0], lo, a[2], r, len, col, { axis: "y", n: 18 });
      else iso.cyl(a[0], a[1], lo, r, len, col, { n: 18 });
    }
    if (i > 0) iso.sphere(a[0], a[1], a[2], r * 1.2, col);
  }
  if (p.flow && g >= 1) {
    const f = p.flow, at = f.at ?? 0;
    if (t >= at && (f.until === undefined || t < f.until)) {
      const n = f.count ?? 4, sp = f.speed ?? 3, rr = f.r ?? r * 0.9;
      for (let i = 0; i < n; i++) {
        const s = ((t - at) * sp + (i * total) / n) % total;
        const q = along(p.path, s / total);
        iso.sphere(q[0], q[1], q[2] + r * 0.2, rr, f.color ?? PAL.red);
      }
    }
  }
  iso.keep = k0;
});

export type IsoArrowProps = {
  /** 起点、终点（地面上的 x,y） */
  from: V2;
  to: V2;
  /** 箭头所在高度（默认 0.02，贴地） */
  z?: number;
  /** 杆宽、箭头宽、箭头长（世界单位） */
  width?: number;
  headWidth?: number;
  headLength?: number;
  /** 厚度（挤出高度） */
  thickness?: number;
  color?: ColorInput;
  /** 从起点“长”到终点（秒） */
  grow?: { at: number; dur?: number };
  /** 立起来：箭头在竖直面内，from/to 表示 (水平位置, 高度)，沿 x（plane 'xz'）或 y（'yz'） */
  upright?: { plane: "xz" | "yz"; at: number };
  keep?: boolean;
};
/** 等距箭头：贴地的粗箭头（流向、因果），或立起来的箭头（增长、上升） */
export const IsoArrow = definePrimitive<IsoArrowProps>("IsoArrow", (p, ctx) => {
  const { iso, t } = ctx;
  const g = p.grow ? prog(t, p.grow.at, p.grow.dur ?? 0.6, EASE.out) : 1;
  if (g <= 0) return;
  const wd = p.width ?? 0.5, hw = p.headWidth ?? wd * 2.4, hl = p.headLength ?? wd * 2.2, th = p.thickness ?? 0.18;
  const dx = p.to[0] - p.from[0], dy = p.to[1] - p.from[1];
  const L = Math.hypot(dx, dy) * g;
  if (L < 1e-3) return;
  const head = Math.min(hl, L * 0.6), shaft = L - head;
  const outline: V2[] = [[0, -wd / 2], [shaft, -wd / 2], [shaft, -hw / 2], [L, 0], [shaft, hw / 2], [shaft, wd / 2], [0, wd / 2]];
  const ang = Math.atan2(dy, dx);
  const k0 = iso.keep;
  if (p.keep) iso.keep = true;
  if (p.upright) {
    // 竖直箭头：from/to 是竖直面里的 (水平坐标, 高度)；xz 面位于 y = upright.at，yz 面位于 x = upright.at
    const pts = outline.map(([u, v]) => [p.from[0] + u * Math.cos(ang) - v * Math.sin(ang), p.from[1] + u * Math.sin(ang) + v * Math.cos(ang)]);
    const origin: V3 = p.upright.plane === "xz" ? [0, p.upright.at, 0] : [p.upright.at, 0, 0];
    iso.extrude(pts, p.upright.plane, origin, th, p.color ?? PAL.red);
  } else {
    iso.push({ x: p.from[0], y: p.from[1], z: p.z ?? 0.02, rot: ang });
    iso.prism(outline, 0, th, p.color ?? PAL.red);
    iso.pop();
  }
  iso.keep = k0;
});

// =====================================================================
// 堆叠层
// =====================================================================
export type StackLayer = { h: number; color: ColorInput; /** 层名（自动加侧面标注） */ label?: string };
export type LayerStackProps = {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  /** 从下到上 */
  layers: StackLayer[];
  /** 层间距，默认 0.25 */
  gap?: number;
  /** 0..1：层与层拉开（爆炸图），可以给数字或时间段 */
  explode?: number | { at: number; dur?: number; amount?: number };
  /** 入场：各层从上方依次落下 */
  enter?: EnterSpec;
  stagger?: number;
  /** 标注从第几秒开始依次出现（需要 label） */
  labelsAt?: number;
  /** 标注朝向：1 右、-1 左 */
  labelDir?: 1 | -1;
  /** 只保留第 i 层颜色（配合场景 desat） */
  keepIndex?: number;
  keep?: boolean;
};
/** 堆叠层：软件栈、地层、芯片膜层、组织结构——像切开的蛋糕看分层 */
export const LayerStack = definePrimitive<LayerStackProps>("LayerStack", (p, ctx) => {
  const z0 = p.z ?? 0, gap = p.gap ?? 0.25;
  const ex = typeof p.explode === "number" ? p.explode : p.explode ? prog(ctx.t, p.explode.at, p.explode.dur ?? 0.8, EASE.inOut) * (p.explode.amount ?? 1) : 0;
  let z = z0;
  p.layers.forEach((L, i) => {
    const zi = z + i * ex * 1.2;
    const enter = p.enter ? { mode: "drop" as const, ...p.enter, at: p.enter.at + i * (p.stagger ?? EIGHTH) } : undefined;
    withMotion(ctx, { enter, keep: p.keep || p.keepIndex === i }, [p.x + p.w / 2, p.y + p.d / 2, zi], (ox, oy, oz) => {
      ctx.iso.box(p.x + ox, p.y + oy, zi + oz, p.w, p.d, L.h, L.color);
    });
    if (L.label && p.labelsAt !== undefined) {
      const at = p.labelsAt + i * (p.stagger ?? EIGHTH) * 1.5;
      const dir = p.labelDir ?? 1;
      const anchor: V3 = dir > 0 ? [p.x + p.w, p.y + p.d * 0.5, zi + L.h / 2] : [p.x + p.w * 0.5, p.y + p.d, zi + L.h / 2];
      const [sx, sy] = ctx.iso.P(...anchor);
      ctx.overlay(<SideTag key={`ls-${i}`} sx={sx} sy={sy} text={L.label} dir={dir} at={at} t={ctx.t} chip={toTri(L.color)} />);
    }
    z = zi + L.h + gap;
  });
});
/** 堆叠层侧面的小标签：短横引线 + 小方块图例 + 文字 */
const SideTag: React.FC<{ sx: number; sy: number; text: string; dir: number; at: number; t: number; chip: Tri }> = ({ sx, sy, text, dir, at, t, chip }) => {
  const a = prog(t, at, TIMING.pin);
  if (a <= 0) return null;
  const l = part(a, 0, 0.5, EASE.out), tx = part(a, 0.35, 1, EASE.out);
  const len = 70, x1 = sx + dir * len * l;
  const cs = 9, qx = sx + dir * (len + 16), qy = sy;
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
      <circle cx={sx} cy={sy} r={5} fill={PAPER} stroke={INK} strokeWidth={2} />
      <line x1={sx + dir * 5} y1={sy} x2={x1} y2={sy} stroke={INK} strokeWidth={2} />
      <g opacity={tx}>
        <polygon points={`${qx},${qy - cs} ${qx + cs * 0.866},${qy - cs / 2} ${qx},${qy} ${qx - cs * 0.866},${qy - cs / 2}`} fill={chip[0]} />
        <polygon points={`${qx - cs * 0.866},${qy - cs / 2} ${qx},${qy} ${qx},${qy + cs} ${qx - cs * 0.866},${qy + cs / 2}`} fill={chip[1]} />
        <polygon points={`${qx + cs * 0.866},${qy - cs / 2} ${qx},${qy} ${qx},${qy + cs} ${qx + cs * 0.866},${qy + cs / 2}`} fill={chip[2]} />
        <text x={qx + dir * 18} y={qy + 12} textAnchor={dir > 0 ? "start" : "end"} fontFamily='"Noto Sans CJK SC", sans-serif' fontWeight={700} fontSize={34} fill={INK} stroke="rgba(251,244,230,.94)" strokeWidth={8} strokeLinejoin="round" paintOrder="stroke">
          {text}
        </text>
      </g>
    </svg>
  );
};

// =====================================================================
// 剖切（cutaway）
// =====================================================================
export type CutawayProps = {
  x: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  /** 外壳颜色 */
  color: ColorInput;
  /** 剖开哪几面：top 顶盖、x 右前墙、y 左前墙。默认 ['top', 'x'] */
  open?: ("top" | "x" | "y")[];
  /** 剖切开始（秒）：虚线 0.3 s → 外壳沿法线滑走 0.35 s → 剖面斜线出现；不给 = 一直关着 */
  at?: number;
  /** 墙厚 */
  wall?: number;
  /** 场景 id（用于斜线填充），和 IsoScene 的 id 一致，默认 "scene" */
  sceneId?: string;
  /** 内部的世界部件 */
  children?: React.ReactNode;
  keep?: boolean;
};
/** 剖切：先画虚线，外壳沿法线滑走并淡出，剩下的墙断面露出斜线剖面，内部可见 */
export const Cutaway = definePrimitive<CutawayProps>("Cutaway", (p, ctx) => {
  const { iso, t } = ctx;
  const z = p.z ?? 0, th = p.wall ?? 0.2, open = p.open ?? ["top", "x"];
  const at = p.at ?? Infinity;
  const cut = prog(t, at, TIMING.cut, EASE.inOut);
  const peel = prog(t, at + TIMING.cut, TIMING.peel, EASE.out);
  const rim = prog(t, at + TIMING.cut + TIMING.peel * 0.6, TIMING.peel * 0.8, EASE.out);
  const hatch = `url(#${p.sceneId ?? "scene"}-hatch)`;
  const k0 = iso.keep;
  if (p.keep) iso.keep = true;
  const { x, y, w, d, h } = p;
  type Bx = [number, number, number, number, number, number];
  // 断面：给某个方块的某些面盖上斜线（0 顶、1 +y、2 +x）
  const sectioned = (b: Bx, faces: number[]) => {
    if (rim <= 0 || !faces.length) return undefined;
    return (e: IsoEngine) => (
      <g opacity={rim}>
        {faces.map((f) => (
          <polygon key={f} points={pstr(boxFace(b, f).map((q) => e.L(q[0], q[1], q[2])))} fill={hatch} stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
        ))}
      </g>
    );
  };
  const oT = open.includes("top"), oX = open.includes("x"), oY = open.includes("y");
  const floor: Bx = [x, y, z, w, d, th];
  const backX: Bx = [x, y, z + th, th, d, h - th];
  const backY: Bx = [x + th, y, z + th, w - th, th, h - th];
  const frontX: Bx = [x + w - th, y + th, z + th, th, d - th, h - th];
  const frontY: Bx = [x + th, y + d - th, z + th, w - th * (oX ? 1 : 2), th, h - th];
  const draw = (b: Bx, faces: number[]) => iso.box(b[0], b[1], b[2], b[3], b[4], b[5], p.color, { decal: sectioned(b, faces) });
  draw(floor, [...(oX ? [2] : []), ...(oY ? [1] : [])]);
  draw(backX, [...(oT ? [0] : []), ...(oY ? [1] : [])]);
  draw(backY, [...(oT ? [0] : []), ...(oX ? [2] : [])]);
  if (!oX) draw(frontX, [...(oT ? [0] : []), ...(oY ? [1] : [])]);
  if (!oY) draw(frontY, [...(oT ? [0] : []), ...(oX ? [2] : [])]);
  // 被剖开的外壳：沿法线滑走 + 淡出（原画风的剖切手法：位移 6 个单位，透明度在 10%–75% 间降到 0）
  const fade = 1 - part(peel, 0.1, 0.75);
  const slide = peel * 6;
  if (peel < 1) {
    if (oX) iso.box(frontX[0] + slide, frontX[1], frontX[2], frontX[3], frontX[4], frontX[5], p.color, { opacity: fade });
    if (oY) iso.box(frontY[0], frontY[1] + slide, frontY[2], frontY[3], frontY[4], frontY[5], p.color, { opacity: fade });
    if (oT) iso.box(x, y, z + h + slide, w, d, th, p.color, { opacity: fade });
  }
  if (!oT) iso.box(x, y, z + h, w, d, th, p.color);
  // 剖切虚线：沿要剖开的外壳边缘画出（在滑走之前）
  if (cut > 0 && peel < 1) {
    const e = 0.02;
    const pts: V3[] = oT
      ? [[x, y + d + e, z + h + th + e], [x + w + e, y + d + e, z + h + th + e], [x + w + e, y, z + h + th + e]]
      : oX
        ? [[x + w + e, y, z + h], [x + w + e, y + d, z + h], [x + w + e, y + d, z]]
        : [[x, y + d + e, z + h], [x + w, y + d + e, z + h], [x + w, y + d + e, z]];
    iso.add(1e6, <CutStroke key={iso.key()} pts={pts.map((q) => iso.P(q[0], q[1], q[2]))} a={cut} fade={1 - peel} />, 3);
  }
  iso.keep = k0;
  // 内部部件：和墙一起排序
  walk(p.children, ctx, []);
});
function boxFace(b: [number, number, number, number, number, number], f: number): V3[] {
  const [x, y, z, w, d, h] = b, X = x + w, Y = y + d, Z = z + h;
  if (f === 0) return [[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]];
  if (f === 1) return [[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]];
  return [[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]];
}
/** 剖切虚线 + 行进中的墨点 */
const CutStroke: React.FC<{ pts: V2[]; a: number; fade: number }> = ({ pts, a, fade }) => {
  const vis = partialScreen(pts, a);
  const head = vis[vis.length - 1];
  return (
    <g opacity={fade}>
      <polyline points={pstr(vis)} fill="none" stroke={INK} strokeWidth={2.5} strokeDasharray="10 7" strokeLinejoin="round" />
      {a < 1 && head ? <circle cx={head[0]} cy={head[1]} r={5} fill={INK} /> : null}
    </g>
  );
};

// =====================================================================
// 路线与小人
// =====================================================================
export type RouteProps = {
  /** 世界折线 */
  points: V3[];
  /** 画出（秒）：线比故事稍微先走一步 */
  draw?: { at: number; dur?: number };
  /** 虚线是否流动 */
  flowing?: boolean;
  color?: string;
  width?: number;
  /** 线头的小圆点 */
  head?: boolean;
};
/** 路线：墨色虚线，沿途画出，可流动；“什么都不会在没有线引导时移动” */
export const Route = definePrimitive<RouteProps>("Route", (p, ctx) => {
  const { iso, t } = ctx;
  const a = p.draw ? prog(t, p.draw.at, p.draw.dur ?? 1.2, EASE.inOut) : 1;
  if (a <= 0) return;
  const sp = p.points.map((q) => iso.P(q[0], q[1], q[2]));
  const vis = sp.length > 1 ? partialScreen(sp, a) : sp;
  const off = p.flowing === false ? 0 : -t * 30;
  iso.add(
    1e6,
    <g key={iso.key()}>
      <polyline points={pstr(vis)} fill="none" stroke="rgba(251,244,230,.9)" strokeWidth={(p.width ?? 3) + 4} strokeLinecap="round" strokeLinejoin="round" />
      <polyline points={pstr(vis)} fill="none" stroke={p.color ?? INK} strokeWidth={p.width ?? 3} strokeDasharray="12 9" strokeDashoffset={off} strokeLinecap="butt" strokeLinejoin="round" />
      {p.head !== false && a < 1 && vis.length ? <circle cx={vis[vis.length - 1][0]} cy={vis[vis.length - 1][1]} r={6} fill={p.color ?? INK} /> : null}
    </g>,
    2,
  );
});
function partialScreen(pts: V2[], p: number): V2[] {
  if (p >= 1) return pts;
  let L = 0;
  const d: number[] = [];
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); d.push(l); L += l; }
  let rem = L * p;
  const out: V2[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (rem >= d[i - 1]) { out.push(pts[i]); rem -= d[i - 1]; continue; }
    const f = rem / (d[i - 1] || 1);
    out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]);
    break;
  }
  return out;
}

export type TreeProps = {
  x: number;
  y: number;
  z?: number;
  /** round 圆冠树、pine 松树 */
  kind?: "round" | "pine";
  /** 整体大小（默认 1 ≈ 高 2 个单位） */
  size?: number;
  color?: ColorInput;
} & SolidMotionProps;
/** 树：棕色树干 + 圆冠（球）或松树（锥）。点缀底座、做比例尺 */
export const Tree = definePrimitive<TreeProps>("Tree", (p, ctx) => {
  const z = p.z ?? 0, s = p.size ?? 1;
  withMotion(ctx, p, [p.x, p.y, z], (ox, oy, oz) => {
    const { iso } = ctx;
    const x = p.x + ox, y = p.y + oy, zz = z + oz;
    const trunk = tri("#8A5B3A");
    if ((p.kind ?? "round") === "round") {
      iso.cyl(x, y, zz, 0.09 * s, 1.0 * s, trunk, { n: 8 });
      iso.sphere(x, y, zz + 1.35 * s, 0.55 * s, p.color ?? PAL.green);
    } else {
      iso.cyl(x, y, zz, 0.08 * s, 0.4 * s, trunk, { n: 8 });
      iso.cone(x, y, zz + 0.3 * s, 0.55 * s, 1.7 * s, p.color ?? tri("#5E8C4A"), { n: 9 });
    }
  });
});

export type PersonProps = {
  x: number;
  y: number;
  z?: number;
  /** 身高（世界单位），默认 1.6 */
  h?: number;
  /** 衣服颜色 */
  color?: ColorInput;
  skin?: string;
  /** 帽子 / 头发：用来区分身份 */
  hat?: "none" | "cap" | "hair" | "helmet";
  hatColor?: string;
  /** 抬手 */
  wave?: boolean;
} & SolidMotionProps;
/** 极简小人（广告牌）：圆头、上窄下宽的两色身体、一笔手臂、帽子或头发，没有五官。按 12 fps 步进 */
export const Person = definePrimitive<PersonProps>("Person", (p, ctx) => {
  const z = p.z ?? 0;
  withMotion(ctx, p, [p.x, p.y, z], (ox, oy, oz) => {
    const { iso } = ctx;
    const body = toTri(p.color ?? PAL.blue), skin = p.skin ?? "#C98B62";
    const step = Math.floor(ctx.t * 12);
    iso.at(p.x + ox, p.y + oy, z + oz, (sx, sy, k) => {
      const h = (p.h ?? 1.6) * k * iso.scale();
      const arm = p.wave ? (step % 2 ? -0.9 : -1.1) : 0.25;
      return (
        <g>
          <ellipse cx={sx} cy={sy} rx={h * 0.2} ry={h * 0.07} fill="rgba(46,37,34,.15)" />
          <rect x={sx - h * 0.12} y={sy - h * 0.3} width={h * 0.09} height={h * 0.3} fill={iso.col("#4A3A36")} />
          <rect x={sx + h * 0.03} y={sy - h * 0.3} width={h * 0.09} height={h * 0.3} fill={iso.col("#3A2D2A")} />
          <polygon points={pstr([[sx - h * 0.2, sy - h * 0.27], [sx - h * 0.12, sy - h * 0.7], [sx + h * 0.12, sy - h * 0.7], [sx + h * 0.2, sy - h * 0.27]])} fill={iso.col(body[1])} />
          <polygon points={pstr([[sx + h * 0.01, sy - h * 0.27], [sx + h * 0.01, sy - h * 0.7], [sx + h * 0.12, sy - h * 0.7], [sx + h * 0.2, sy - h * 0.27]])} fill={iso.col(body[2])} />
          <line x1={sx + h * 0.1} y1={sy - h * 0.64} x2={sx + h * 0.1 + Math.sin(arm) * h * 0.32} y2={sy - h * 0.64 + Math.cos(arm) * h * 0.32} stroke={iso.col(body[2])} strokeWidth={h * 0.075} strokeLinecap="round" />
          <circle cx={sx} cy={sy - h * 0.83} r={h * 0.12} fill={iso.col(skin)} />
          {p.hat === "cap" ? <path d={`M${sx - h * 0.13},${sy - h * 0.86} A${h * 0.13},${h * 0.12} 0 0 1 ${sx + h * 0.13},${sy - h * 0.86} L${sx + h * 0.2},${sy - h * 0.85} Z`} fill={iso.col(p.hatColor ?? "#2E2522")} /> : null}
          {p.hat === "helmet" ? <path d={`M${sx - h * 0.15},${sy - h * 0.84} A${h * 0.15},${h * 0.14} 0 0 1 ${sx + h * 0.15},${sy - h * 0.84} Z`} fill={iso.col(p.hatColor ?? "#E9BE5C")} /> : null}
          {p.hat === "hair" ? <path d={`M${sx - h * 0.12},${sy - h * 0.8} A${h * 0.12},${h * 0.12} 0 0 1 ${sx + h * 0.12},${sy - h * 0.83} L${sx + h * 0.02},${sy - h * 0.9} Z`} fill={iso.col(p.hatColor ?? "#5B3A2A")} /> : null}
        </g>
      );
    }, { r: 0.4 });
  });
});

// =====================================================================
// 组合与自由绘制
// =====================================================================
export type GroupProps = {
  x?: number;
  y?: number;
  z?: number;
  /** 绕 z 轴旋转（弧度），朝向会跟着正确着色 */
  rot?: number;
  scale?: number;
  children?: React.ReactNode;
} & SolidMotionProps;
/** 组：给一组部件统一平移 / 旋转 / 缩放 / 入场（例如一辆车、一台机器整体落下） */
export const Group = definePrimitive<GroupProps>("Group", (p, ctx) => {
  const { iso } = ctx;
  const m = solidMotionFor(ctx, p);
  if (!m) return;
  const k0 = iso.keep;
  if (p.keep) iso.keep = true;
  iso.push({ x: (p.x ?? 0) + m.dx, y: (p.y ?? 0) + m.dy, z: (p.z ?? 0) + m.dz, rot: p.rot ?? 0, s: p.scale ?? 1, sx: m.sx, sy: m.sy, sz: m.sz });
  walk(p.children, ctx, []);
  iso.pop();
  iso.keep = k0;
});
function solidMotionFor(ctx: QueueCtx, p: SolidMotionProps) {
  const m = solidMotion(ctx.t, p.enter, p.exit, p.emph);
  return m.show ? m : null;
}

export type IsoTextProps = {
  text: string;
  x: number;
  y: number;
  z?: number;
  /** xy 平躺在地上、xz 立着面朝左前、yz 立着面朝右前 */
  plane?: "xy" | "xz" | "yz";
  /** 字高（世界单位） */
  size?: number;
  /** 挤出厚度 */
  extrude?: number;
  color?: ColorInput;
  weight?: number;
  /** 数字 / 英文用 Jost */
  latin?: boolean;
  anchor?: "start" | "middle" | "end";
} & SolidMotionProps;
/** 等距立体字：章号、地名、大标题，躺在地上或立在底座上 */
export const IsoText = definePrimitive<IsoTextProps>("IsoText", (p, ctx) => {
  const z = p.z ?? 0;
  withMotion(ctx, p, [p.x, p.y, z], (ox, oy, oz) => {
    ctx.iso.text3(p.text, p.x + ox, p.y + oy, z + oz, { plane: p.plane ?? "xz", size: p.size ?? 2, extrude: p.extrude ?? 0.4, color: p.color ?? PAL.red, weight: p.weight ?? 700, font: p.latin ? "Jost" : undefined, anchor: p.anchor });
  });
});

export type DrawProps = {
  /** 直接调用引擎（iso.box / iso.cyl / iso.line3 …），ctx.t 是秒 */
  fn: (iso: IsoEngine, ctx: QueueCtx) => void;
};
/** 自由绘制：组件不够用时直接调用引擎 API（同样参与深度排序） */
export const Draw = definePrimitive<DrawProps>("Draw", (p, ctx) => p.fn(ctx.iso, ctx));
