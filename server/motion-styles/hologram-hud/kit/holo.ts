// 全息线框引擎：读线框模型（顶点 / 边 / 四边面），负责透视投影、转台、扫描生长和擦除、局部拆开、零件自转、
// 实心全息面（菲涅尔 + 隔行纹）、景深雾、两级辉光。Canvas 2D，确定性：画面只由传入的参数决定。
import { clamp, TAU } from "./ease";

export type Vec3 = [number, number, number];

/** 零件里能单独动的刚体（外壳、内件、转子……） */
export type WirePiece = {
  id: string;
  /** 顶点，扁平 [x0,y0,z0, x1,y1,z1, …]（米，y 向上） */
  v: ArrayLike<number>;
  /** 边：顶点下标两两一对 */
  e: ArrayLike<number>;
  /** 可选四边面：4 个下标一组（实心全息时的半透明面） */
  q?: ArrayLike<number>;
  /** explode = 1 时的位移（沿装配方向） */
  explode?: Vec3 | number[];
  /** 自转轴（转子、风扇）：c 轴上一点，d 方向 */
  axis?: { c: Vec3 | number[]; d: Vec3 | number[] };
  /** 内件：拆开之前不显示（电芯、定子） */
  internal?: boolean;
  /** 拆开时整体发白（让数字成立的那个零件） */
  hot?: boolean;
  /** false：不算进目标框（长油管、线缆） */
  box?: boolean;
};
/** 零件：一次标注锁定的对象 */
export type WirePart = {
  id: string;
  /** 热点：引线和落版标记落在这里（在零件表面上） */
  anchor: Vec3 | number[];
  /** 可选：特写 / 放大镜看的点（默认 = anchor） */
  center?: Vec3 | number[];
  /** 落版编号牌在圈的左（-1）还是右（1） */
  tagDir?: number;
  pieces: WirePiece[];
};
export type WireModelJSON = { name?: string; parts: WirePart[] };

type PreparedPiece = Omit<WirePiece, "v" | "e" | "q" | "explode"> & {
  v: Float32Array; e: Uint32Array; q: Uint32Array; explode: number[]; part: string; n: number;
};
type PreparedPart = Omit<WirePart, "pieces" | "anchor"> & { anchor: number[]; pieces: PreparedPiece[] };
export type WireModel = {
  name: string;
  parts: PreparedPart[];
  byId: Record<string, PreparedPart>;
  ymin: number;
  ymax: number;
  scale?: number;
};

/** 把 JSON 模型变成引擎用的数组（会复制，不改原对象） */
export function prepModel(j: WireModelJSON): WireModel {
  let ymin = 1e9, ymax = -1e9;
  const parts: PreparedPart[] = j.parts.map((P) => ({
    ...P,
    anchor: [...P.anchor],
    center: P.center ? [...P.center] : undefined,
    pieces: P.pieces.map((C) => {
      const v = Float32Array.from(C.v);
      for (let i = 1; i < v.length; i += 3) { ymin = Math.min(ymin, v[i]); ymax = Math.max(ymax, v[i]); }
      return {
        ...C, v, e: Uint32Array.from(C.e), q: Uint32Array.from(C.q || []),
        explode: [...(C.explode || [0, 0, 0])], part: P.id, n: v.length / 3,
        axis: C.axis ? { c: [...C.axis.c], d: [...C.axis.d] } : undefined,
      } as PreparedPiece;
    }),
  }));
  return { name: j.name || "MODEL", parts, byId: Object.fromEntries(parts.map((P) => [P.id, P])), ymin, ymax };
}

/** 合并几个模型（零件 id 不能重名） */
export function mergeModels(...ms: (WireModel | WireModelJSON)[]): WireModel {
  const parts: WirePart[] = [];
  for (const m of ms) for (const P of m.parts) parts.push({ ...P, pieces: P.pieces.map((C) => ({ ...C })) } as WirePart);
  return prepModel({ name: ms[0]?.name, parts });
}

/**
 * 归一化：缩放到统一的"舞台尺寸"（包围盒对角线 = diag，默认 2.3117 ≈ 一辆自行车），x/z 居中、落地 y = 0。
 * 锚点、中心、拆开位移、自转轴一起缩放。镜头参数因此可以跨物体复用。会改动传入的模型并返回它。
 */
export function normalizeModel(m: WireModel, diag = 2.3117): WireModel {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const P of m.parts) for (const C of P.pieces) for (let i = 0; i < C.v.length; i += 3) for (let k = 0; k < 3; k++) {
    mn[k] = Math.min(mn[k], C.v[i + k]); mx[k] = Math.max(mx[k], C.v[i + k]);
  }
  const s = diag / Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
  const o = [(mn[0] + mx[0]) / 2, mn[1], (mn[2] + mx[2]) / 2];
  const T = (p: number[]) => [(p[0] - o[0]) * s, (p[1] - o[1]) * s, (p[2] - o[2]) * s];
  for (const P of m.parts) {
    P.anchor = T(P.anchor);
    if (P.center) P.center = T(P.center as number[]);
    for (const C of P.pieces) {
      for (let i = 0; i < C.v.length; i += 3) {
        C.v[i] = (C.v[i] - o[0]) * s; C.v[i + 1] = (C.v[i + 1] - o[1]) * s; C.v[i + 2] = (C.v[i + 2] - o[2]) * s;
      }
      C.explode = C.explode.map((x) => x * s);
      if (C.axis) C.axis = { c: T(C.axis.c as number[]), d: C.axis.d };
    }
  }
  m.ymin = 0; m.ymax = (mx[1] - mn[1]) * s; m.scale = s;
  return m;
}

/**
 * 轨道相机。yaw 绕 y 轴（弧度，0 = 从 +z 看），pitch 俯角（正值从上往下看），dist 距离，fov 竖直视角（弧度，默认 0.6），
 * cx / cy：target 落在屏幕上的像素位置（让主体偏到一边给文字让位），roll 画面旋转。
 */
export type HoloCam = {
  target: Vec3 | number[];
  yaw: number;
  pitch: number;
  dist: number;
  fov?: number;
  cx?: number;
  cy?: number;
  roll?: number;
};
export type Project = (x: number, y: number, z: number, out: Float32Array | number[]) => Float32Array | number[];

export function makeCamera(cam: HoloCam, W: number, H: number) {
  const T = cam.target, { yaw, pitch, dist } = cam;
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const eye = [T[0] + dist * sy * cp, T[1] + dist * sp, T[2] + dist * cy * cp];
  let f = [T[0] - eye[0], T[1] - eye[1], T[2] - eye[2]];
  const fl = Math.hypot(f[0], f[1], f[2]); f = f.map((x) => x / fl);
  let r = [-f[2], 0, f[0]];
  const rl = Math.hypot(r[0], r[1], r[2]); r = r.map((x) => x / rl);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const foc = H / 2 / Math.tan((cam.fov || 0.6) / 2);
  const cx = cam.cx ?? W / 2, cyy = cam.cy ?? H / 2, roll = cam.roll || 0, cr = Math.cos(roll), sr = Math.sin(roll);
  const project: Project = (x, y, z, out) => {
    const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
    const zc = dx * f[0] + dy * f[1] + dz * f[2];
    const xc = dx * r[0] + dy * r[1] + dz * r[2], yc = dx * u[0] + dy * u[1] + dz * u[2];
    const k = foc / Math.max(zc, 0.02);
    const X = xc * k, Y = -yc * k;
    out[0] = cx + X * cr - Y * sr; out[1] = cyy + X * sr + Y * cr; out[2] = zc;
    return out;
  };
  return { project, eye, f, dist, foc };
}

export type HoloDrawOpts = {
  /** 主色相（0~360） */
  hue?: number;
  /** 转台角（弧度，绕 y 轴，中心 spinC） */
  spin?: number;
  spinC?: Vec3 | number[];
  /** 扫描生长：只画世界高度 y 以下，前沿 band（米）发白，截断处打白点 */
  scan?: { y: number; band?: number } | null;
  /** 扫描擦除（收尾）：只留 y 以下 */
  scanDown?: { y: number } | null;
  /** 拆开进度 { 零件或刚体 id: 0~1 } */
  explode?: Record<string, number>;
  /** 自转 { 刚体 id: 弧度 }，绕 piece.axis */
  angle?: Record<string, number>;
  /** 实心全息 0~1 */
  solid?: number;
  /** 光波：世界高度 y 附近 ±w 的边和面加亮 */
  wave?: { y: number; w: number } | null;
  /** 聚焦零件：其余零件压暗到 dim（默认 0.25） */
  focus?: string | null;
  dim?: number;
  /** { 零件 id: 0~1 }：> 0.5 时整个零件发白 */
  flash?: Record<string, number>;
  /** 唯一彩色例外 { 刚体 id: '#hex' }：只给品牌标志 */
  keep?: Record<string, string>;
  /** 线宽（像素，默认 1.35 × u） */
  lineWidth?: number;
  /** 整体亮度 */
  gain?: number;
  /** 辉光强度（默认 1） */
  glow?: number;
  /** 整体透明度 */
  alpha?: number;
  /** 只画这些零件 */
  only?: string[];
  /** 隔行纹滚动偏移（像素），一般给帧号 */
  scanOffset?: number;
};
export type HoloInfo = {
  /** 每个零件静止姿态的屏幕外接框 [x0,y0,x1,y1]（不含内件和 box:false 的刚体） */
  bbox: Record<string, [number, number, number, number]>;
  /** 每个零件的热点屏幕坐标 [x, y, 深度] */
  anchor: Record<string, [number, number, number]>;
  project: Project;
};

const mk = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
};

/** 线框绘制器：持有离屏层（线框层、两级辉光、实心面层），一个画布建一个，反复用 */
export class Holo {
  W: number; H: number; u: number;
  L: HTMLCanvasElement; G1: HTMLCanvasElement; G2: HTMLCanvasElement; F: HTMLCanvasElement;
  scanPat: CanvasPattern | null;
  tmp = new Float32Array(3);
  constructor(W = 1920, H = 1080) {
    this.W = W; this.H = H; this.u = Math.min(W, H) / 1080;
    this.L = mk(W, H);
    this.G1 = mk(W / 4, H / 4); this.G2 = mk(W / 8, H / 8);
    this.F = mk(W, H);
    const pc = mk(1, 4), pg = pc.getContext("2d")!;
    pg.fillStyle = "rgba(0,0,0,1)"; pg.fillRect(0, 0, 1, 2); pg.fillStyle = "rgba(0,0,0,0.38)"; pg.fillRect(0, 2, 1, 2);
    this.scanPat = this.F.getContext("2d")!.createPattern(pc, "repeat");
  }

  draw(ctx: CanvasRenderingContext2D, model: WireModel, cam: HoloCam, o: HoloDrawOpts = {}): HoloInfo {
    const { W, H, L } = this, g = L.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    const C = makeCamera(cam, W, H), P = C.project, t3 = this.tmp;
    const hue = o.hue ?? 188, gain = o.gain ?? 1, solid = o.solid || 0;
    const spin = o.spin || 0, cs = Math.cos(spin), sn = Math.sin(spin), sc = o.spinC || [0, 0, 0];
    const scan = o.scan, sy = scan ? scan.y : Infinity, band = scan?.band ?? 0.06;
    const down = o.scanDown, wave = o.wave;
    const info: HoloInfo = { bbox: {}, anchor: {}, project: P };
    const dN = C.dist - 1.1, dF = C.dist + 1.1;
    const LV = 7;
    const paths: Path2D[] = [], hot: Path2D[] = [], fills: Path2D[] = [];
    for (let i = 0; i < LV; i++) { paths.push(new Path2D()); hot.push(new Path2D()); fills.push(new Path2D()); }
    const keepPaths: Record<string, { p: Path2D; f: Path2D }> = {};
    const dots = new Path2D();
    const du = 1.5 * this.u;
    const tr = (x: number, y: number, z: number, out: Float32Array) => {
      const dx = x - sc[0], dz = z - sc[2];
      out[0] = sc[0] + dx * cs + dz * sn; out[1] = y; out[2] = sc[2] - dx * sn + dz * cs;
      return out;
    };
    for (const Pt of model.parts) {
      if (o.only && !o.only.includes(Pt.id)) continue;
      const focusMul = o.focus && o.focus !== Pt.id ? o.dim ?? 0.25 : 1;
      let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
      for (const Pc of Pt.pieces) {
        const k = o.explode ? o.explode[Pc.id] ?? o.explode[Pt.id] ?? 0 : 0;
        const vis = Pc.internal ? clamp(k * 3) : 1;
        if (vis <= 0.001) continue;
        const ang = o.angle ? o.angle[Pc.id] || 0 : 0;
        const ex = Pc.explode[0] * k, ey = Pc.explode[1] * k, ez = Pc.explode[2] * k;
        const n = Pc.n, V = Pc.v;
        const S = new Float32Array(n * 3), Y = new Float32Array(n);
        // 绕任意轴转（Rodrigues）
        let rot: ((x: number, y: number, z: number) => [number, number, number]) | null = null;
        if (ang && Pc.axis) {
          const c0 = Pc.axis.c, dl = Math.hypot(Pc.axis.d[0], Pc.axis.d[1], Pc.axis.d[2]) || 1;
          const kx = Pc.axis.d[0] / dl, ky = Pc.axis.d[1] / dl, kz = Pc.axis.d[2] / dl, ca = Math.cos(ang), sa = Math.sin(ang);
          rot = (x, y, z) => {
            const px = x - c0[0], py = y - c0[1], pz = z - c0[2];
            const dot = kx * px + ky * py + kz * pz;
            const cx_ = ky * pz - kz * py, cy_ = kz * px - kx * pz, cz_ = kx * py - ky * px;
            return [c0[0] + px * ca + cx_ * sa + kx * dot * (1 - ca), c0[1] + py * ca + cy_ * sa + ky * dot * (1 - ca), c0[2] + pz * ca + cz_ * sa + kz * dot * (1 - ca)];
          };
        }
        for (let i = 0; i < n; i++) {
          let x = V[i * 3], y = V[i * 3 + 1], z = V[i * 3 + 2];
          if (rot) [x, y, z] = rot(x, y, z);
          x += ex; y += ey; z += ez;
          Y[i] = y;
          tr(x, y, z, t3); P(t3[0], t3[1], t3[2], t3);
          S[i * 3] = t3[0]; S[i * 3 + 1] = t3[1]; S[i * 3 + 2] = t3[2];
          if (y <= sy && !Pc.internal && Pc.box !== false) {
            let bx = t3[0], by = t3[1];
            if (k) { tr(x - ex, y - ey, z - ez, t3); P(t3[0], t3[1], t3[2], t3); bx = t3[0]; by = t3[1]; }
            if (bx < bx0) bx0 = bx; if (bx > bx1) bx1 = bx; if (by < by0) by0 = by; if (by > by1) by1 = by;
          }
        }
        const keep = o.keep && o.keep[Pc.id];
        let kp: { p: Path2D; f: Path2D } | null = null;
        if (keep) kp = keepPaths[keep] || (keepPaths[keep] = { p: new Path2D(), f: new Path2D() });
        const E = Pc.e, mulA = focusMul * vis * gain;
        for (let j = 0; j < E.length; j += 2) {
          const a = E[j], b = E[j + 1];
          let ya = Y[a], yb = Y[b];
          let x0 = S[a * 3], y0 = S[a * 3 + 1], x1 = S[b * 3], y1 = S[b * 3 + 1];
          const zm = (S[a * 3 + 2] + S[b * 3 + 2]) / 2;
          if (scan) {
            if (ya > sy && yb > sy) continue;
            if (ya > sy || yb > sy) {
              const tc = (sy - ya) / (yb - ya);
              const xi = x0 + (x1 - x0) * tc, yi = y0 + (y1 - y0) * tc;
              if (ya > sy) { x0 = xi; y0 = yi; ya = sy; } else { x1 = xi; y1 = yi; yb = sy; }
              dots.rect(xi - du, yi - du, du * 2, du * 2);
            }
          }
          if (down) {
            if (ya > down.y && yb > down.y) continue;
            if (ya > down.y || yb > down.y) {
              const tc = (down.y - ya) / (yb - ya);
              const xi = x0 + (x1 - x0) * tc, yi = y0 + (y1 - y0) * tc;
              if (ya > down.y) { x0 = xi; y0 = yi; ya = down.y; } else { x1 = xi; y1 = yi; yb = down.y; }
              dots.rect(xi - du, yi - du, du * 2, du * 2);
            }
          }
          const fog = clamp(1 - ((zm - dN) / (dF - dN)) * 0.75, 0.22, 1);
          const lv = Math.min(LV - 1, Math.floor(fog * mulA * LV));
          if (lv < 0 || fog * mulA < 0.03) continue;
          const ymid = (ya + yb) / 2;
          const isHot = (scan && Math.max(ya, yb) > sy - band) || (down && Math.max(ya, yb) > down.y - 0.05) ||
            (Pc.hot && k > 0.02) || (wave && Math.abs(ymid - wave.y) < wave.w) || (o.flash && o.flash[Pt.id] > 0.5);
          const target = kp ? kp.p : isHot ? hot[lv] : paths[lv];
          target.moveTo(x0, y0); target.lineTo(x1, y1);
        }
        if (solid > 0) {
          const Q = Pc.q;
          for (let j = 0; j < Q.length; j += 4) {
            const a = Q[j], b = Q[j + 1], c = Q[j + 2], d = Q[j + 3];
            if (scan && Math.max(Y[a], Y[b], Y[c], Y[d]) > sy) continue;
            if (down && Math.max(Y[a], Y[b], Y[c], Y[d]) > down.y) continue;
            const ax_ = S[a * 3], ay_ = S[a * 3 + 1], bx_ = S[b * 3], by_ = S[b * 3 + 1], cx_ = S[c * 3], cy_ = S[c * 3 + 1], dx_ = S[d * 3], dy_ = S[d * 3 + 1];
            const area = Math.abs((cx_ - ax_) * (dy_ - by_) - (dx_ - bx_) * (cy_ - ay_)) / 2;
            const e1 = Math.hypot(bx_ - ax_, by_ - ay_), e2 = Math.hypot(dx_ - ax_, dy_ - ay_);
            const facing = clamp(area / Math.max(1e-3, e1 * e2));
            let fr = 0.3 + 0.7 * Math.pow(1 - facing, 1.6);
            if (wave) { const ym = (Y[a] + Y[c]) / 2, dw = Math.abs(ym - wave.y); if (dw < wave.w * 2) fr += (1 - dw / (wave.w * 2)) * 0.9; }
            const lv = Math.min(LV - 1, Math.floor(fr * solid * focusMul * vis * gain * LV));
            if (lv < 1) continue;
            const Tf = kp ? kp.f : fills[lv];
            Tf.moveTo(ax_, ay_); Tf.lineTo(bx_, by_); Tf.lineTo(cx_, cy_); Tf.lineTo(dx_, dy_); Tf.closePath();
          }
        }
      }
      if (bx1 > bx0) info.bbox[Pt.id] = [bx0, by0, bx1, by1];
      const an = Pt.anchor; tr(an[0], an[1], an[2], t3); P(t3[0], t3[1], t3[2], t3);
      info.anchor[Pt.id] = [t3[0], t3[1], t3[2]];
    }
    // 画：面 → 线 → 热线 → 交点
    g.globalCompositeOperation = "lighter";
    g.lineCap = "round";
    if (solid > 0) {
      const f = this.F.getContext("2d")!;
      f.globalCompositeOperation = "source-over"; f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, W, H);
      f.globalCompositeOperation = "lighter";
      for (let i = 1; i < LV; i++) { f.fillStyle = `hsla(${hue},90%,${55 + i * 5}%,${0.1 + (i / LV) * 0.6})`; f.fill(fills[i]); }
      if (this.scanPat) {
        f.globalCompositeOperation = "destination-in";
        f.setTransform(1, 0, 0, 1, 0, Math.floor(o.scanOffset || 0) % 4);
        f.fillStyle = this.scanPat; f.fillRect(0, -8, W, H + 16);
        f.setTransform(1, 0, 0, 1, 0, 0);
      }
      f.globalCompositeOperation = "source-over";
      g.drawImage(this.F, 0, 0);
    }
    const lw = o.lineWidth || 1.35 * this.u;
    for (let i = 0; i < LV; i++) {
      const a = (i + 1) / LV;
      g.strokeStyle = `hsla(${hue},100%,${50 + a * 30}%,${0.06 + a * 0.84})`; g.lineWidth = lw * (0.7 + a * 0.5);
      g.stroke(paths[i]);
    }
    for (let i = 0; i < LV; i++) {
      const a = (i + 1) / LV;
      g.strokeStyle = `hsla(${hue},70%,92%,${0.35 + a * 0.65})`; g.lineWidth = lw * 1.3; g.stroke(hot[i]);
    }
    for (const col in keepPaths) { g.fillStyle = col + "30"; g.fill(keepPaths[col].f); g.strokeStyle = col; g.lineWidth = lw * 1.2; g.stroke(keepPaths[col].p); }
    if ((scan && sy < 1e8) || down) { g.fillStyle = `hsla(${hue},60%,96%,1)`; g.fill(dots); }
    g.globalCompositeOperation = "source-over";
    this.composite(ctx, o.glow ?? 1, o.alpha ?? 1);
    return info;
  }

  /** 线框层 + 两级辉光（1/4 分辨率 blur 3px ×0.85，1/8 分辨率 blur 4px ×0.7）加色叠到目标画布 */
  composite(ctx: CanvasRenderingContext2D, glow = 1, alpha = 1) {
    const { L, G1, G2, W, H } = this;
    const g1 = G1.getContext("2d")!, g2 = G2.getContext("2d")!;
    g1.clearRect(0, 0, G1.width, G1.height); g1.filter = "blur(3px)"; g1.drawImage(L, 0, 0, G1.width, G1.height); g1.filter = "none";
    g2.clearRect(0, 0, G2.width, G2.height); g2.filter = "blur(4px)"; g2.drawImage(L, 0, 0, G2.width, G2.height); g2.filter = "none";
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.85 * glow * alpha; ctx.drawImage(G1, 0, 0, W, H);
    ctx.globalAlpha = 0.7 * glow * alpha; ctx.drawImage(G2, 0, 0, W, H);
    ctx.globalAlpha = alpha; ctx.drawImage(L, 0, 0);
    ctx.restore();
  }
}

/** 扫描面：世界高度 y 处的一圈投影环 + 72 道径向刻度 + 横贯屏幕的光幕和一条亮线 */
export function drawScanPlane(
  ctx: CanvasRenderingContext2D, cam: HoloCam, W: number, H: number, y: number,
  o: { hue?: number; r?: number; c?: number[]; alpha?: number; rot?: number } = {},
) {
  const C = makeCamera(cam, W, H), P = C.project, t = new Float32Array(3), u = Math.min(W, H) / 1080;
  const hue = o.hue ?? 188, R = o.r ?? 0.95, c = o.c || [0, 0, 0], a = o.alpha ?? 1;
  if (a <= 0) return;
  const pts: number[][] = [];
  for (let i = 0; i <= 96; i++) { const th = (i / 96) * TAU; P(c[0] + Math.cos(th) * R, y, c[2] + Math.sin(th) * R, t); pts.push([t[0], t[1]]); }
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
  ctx.fillStyle = `hsla(${hue},90%,60%,${0.07 * a})`; ctx.fill();
  ctx.strokeStyle = `hsla(${hue},80%,85%,${0.75 * a})`; ctx.lineWidth = 1.6 * u; ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < 72; i++) {
    const th = (i / 72) * TAU + (o.rot || 0), r2 = R * (i % 6 ? 1.03 : 1.07);
    P(c[0] + Math.cos(th) * R, y, c[2] + Math.sin(th) * R, t); ctx.moveTo(t[0], t[1]);
    P(c[0] + Math.cos(th) * r2, y, c[2] + Math.sin(th) * r2, t); ctx.lineTo(t[0], t[1]);
  }
  ctx.strokeStyle = `hsla(${hue},80%,80%,${0.5 * a})`; ctx.lineWidth = u; ctx.stroke();
  P(c[0], y, c[2], t); const yy = t[1];
  const gr = ctx.createLinearGradient(0, yy - 60 * u, 0, yy + 60 * u);
  gr.addColorStop(0, `hsla(${hue},90%,60%,0)`); gr.addColorStop(0.5, `hsla(${hue},90%,70%,${0.1 * a})`); gr.addColorStop(1, `hsla(${hue},90%,60%,0)`);
  ctx.fillStyle = gr; ctx.fillRect(0, yy - 60 * u, W, 120 * u);
  const gl = ctx.createLinearGradient(0, 0, W, 0);
  gl.addColorStop(0, `hsla(${hue},90%,80%,0)`); gl.addColorStop(0.5, `hsla(${hue},90%,85%,${0.55 * a})`); gl.addColorStop(1, `hsla(${hue},90%,80%,0)`);
  ctx.fillStyle = gl; ctx.fillRect(0, yy - 0.75 * u, W, 1.5 * u);
  ctx.restore();
}

/** 投影台：地面上的同心环（0.7 / 1.05 亮 / 1.12 虚线 / 1.45 / 2.1）+ 120 刻度 + 24 条放射线，跟着相机透视 */
export function drawPad(
  ctx: CanvasRenderingContext2D, cam: HoloCam, W: number, H: number,
  o: { hue?: number; alpha?: number; rot?: number; y?: number; c?: number[]; scale?: number } = {},
) {
  const C = makeCamera(cam, W, H), P = C.project, t = new Float32Array(3), u = Math.min(W, H) / 1080;
  const hue = o.hue ?? 188, a = o.alpha ?? 1, rot = o.rot || 0, y = o.y ?? 0, c = o.c || [0, 0, 0], sk = o.scale ?? 1;
  if (a <= 0) return;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const ring = (R: number, al: number, w = 1, dash = 0) => {
    R *= sk;
    ctx.beginPath();
    for (let i = 0; i <= 128; i++) { const th = (i / 128) * TAU; P(c[0] + Math.cos(th) * R, y, c[2] + Math.sin(th) * R, t); i ? ctx.lineTo(t[0], t[1]) : ctx.moveTo(t[0], t[1]); }
    ctx.setLineDash(dash ? [dash * u, dash * 1.6 * u] : []);
    ctx.strokeStyle = `hsla(${hue},80%,70%,${al * a})`; ctx.lineWidth = w * u; ctx.stroke();
  };
  ring(1.05, 0.55, 1.4); ring(1.12, 0.3, 1, 6); ring(0.7, 0.18, 1); ring(1.45, 0.14, 1); ring(2.1, 0.07, 1);
  ctx.setLineDash([]);
  ctx.beginPath();
  for (let i = 0; i < 120; i++) {
    const th = (i / 120) * TAU + rot, big = i % 10 === 0, r0 = 1.05 * sk, r1 = (big ? 1.2 : 1.1) * sk;
    P(c[0] + Math.cos(th) * r0, y, c[2] + Math.sin(th) * r0, t); ctx.moveTo(t[0], t[1]);
    P(c[0] + Math.cos(th) * r1, y, c[2] + Math.sin(th) * r1, t); ctx.lineTo(t[0], t[1]);
  }
  ctx.strokeStyle = `hsla(${hue},80%,78%,${0.5 * a})`; ctx.lineWidth = u; ctx.stroke();
  for (let i = 0; i < 24; i++) {
    const th = (i / 24) * TAU + rot * 0.25;
    ctx.beginPath();
    P(c[0] + Math.cos(th) * 1.2 * sk, y, c[2] + Math.sin(th) * 1.2 * sk, t); ctx.moveTo(t[0], t[1]);
    P(c[0] + Math.cos(th) * 2.4 * sk, y, c[2] + Math.sin(th) * 2.4 * sk, t); ctx.lineTo(t[0], t[1]);
    ctx.strokeStyle = `hsla(${hue},70%,60%,${0.08 * a})`; ctx.stroke();
  }
  ctx.restore();
}

/**
 * 任意 2D 闭合路径（米，x 右 y 上）→ 挤出成有厚度的线框体：前后轮廓 + 侧棱 + 侧面四边面 + 中间截面。
 * 返回 JSON 模型（可以和别的模型 mergeModels 合并），能扫描、拆开、实心。
 */
export function modelFromPath(
  pts: number[][],
  o: { depth?: number; id?: string; slices?: number; explode?: number[]; ribEvery?: number; hot?: boolean } = {},
): WireModelJSON {
  const d = o.depth ?? 0.1, id = o.id || "shape", sl = Math.max(2, o.slices ?? 3), n = pts.length;
  const v: number[] = [], e: number[] = [], q: number[] = [];
  for (let k = 0; k < sl; k++) {
    const z = -d / 2 + (d * k) / (sl - 1);
    for (const [x, y] of pts) v.push(x, y, z);
    for (let i = 0; i < n; i++) e.push(k * n + i, k * n + ((i + 1) % n));
  }
  for (let k = 0; k < sl - 1; k++) for (let i = 0; i < n; i++) {
    if (k === 0 || i % (o.ribEvery || 1) === 0) e.push(k * n + i, (k + 1) * n + i);
    q.push(k * n + i, k * n + ((i + 1) % n), (k + 1) * n + ((i + 1) % n), (k + 1) * n + i);
  }
  const cx = pts.reduce((s, p) => s + p[0], 0) / n, cy = pts.reduce((s, p) => s + p[1], 0) / n;
  return { name: id, parts: [{ id, anchor: [cx, cy, d / 2], pieces: [{ id, explode: o.explode || [0, 0, 0], v, e, q, hot: o.hot }] }] };
}
