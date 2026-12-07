// 空间布局：一条手写路线（主走廊 + 可选的侧走廊、尽头一扇门和门后小房间）+ 程序化填充的无尽格子间。
// 坐标：米；x 东，z 南（-z = 北 = 主走廊方向）；y 向上。起点在 (0.05, 0)。
// 灯阵每 2.4 m 一盏，主走廊中线和侧走廊中线正好落在灯排上。
import { BR, SignalName } from "./theme";
import { mulberry } from "./util";
import type { NoticeText } from "./textures";

export type Wall = { a: "x" | "z"; c: number; s0: number; s1: number };
export type LightKind = "ok" | "dead" | "flicker" | "dim";
export type Light = { i: number; j: number; x: number; z: number; base: number; col: [number, number, number]; kind: LightKind; ph: number };

/** 墙上的告示。side：贴在主走廊西墙 / 东墙，或门后房间的正对墙（"room"）；z：沿墙位置（米） */
export type NoticeSpec = {
  id: string;
  side: "west" | "east" | "room";
  /** 沿墙位置：主走廊用 z（负数 = 往北），room 用相对门中线的偏移 */
  at: number;
  /** 纸中心离地高度，默认 1.42 m */
  y?: number;
  /** 钉在软木板上（true）还是胶带直接贴墙纸上 */
  board?: boolean;
  /** 纸面歪斜（弧度），默认 ±0.02 */
  tilt?: number;
  text: NoticeText;
  age?: number;
};

export type LayoutOpts = {
  /** 布局随机种子（换种子 = 换一片格子间） */
  seed?: number;
  /** 主走廊长度（米，往北），默认 140 */
  length?: number;
  /** 侧走廊：在主走廊 z 处向东或向西拐出，长 length 米，尽头一扇门 + 信号灯牌，门后一间小房间 */
  side?: { z: number; dir?: "east" | "west"; length?: number; sign?: string; signal?: SignalName; room?: boolean };
  /** 主走廊里的一段灭灯区（z 从 near 到 far，负数），far 之后只剩微光：放剪影的地方 */
  deadZone?: { near: number; far: number };
  /** 程序化填充密度（墙段出现的概率），默认 0.21 */
  fill?: number;
  /** 告示 */
  notices?: NoticeSpec[];
  /** 起点身后的墙（z = 3.2），默认有 */
  backWall?: boolean;
};

export const AW = -1.6; // 主走廊西墙 x
export const AE = 1.8; // 主走廊东墙 x
export const LOX = 0.1; // 灯阵原点
export const LOZ = 1.8;
export const LN = 128; // 灯数据贴图边长
export const LOFF = 64;

export type Layout = {
  walls: Wall[];
  pillars: [number, number][];
  lights: Light[];
  lintel: { x: number; z0: number; z1: number; y0: number } | null;
  door: { x: number; z: number; w: number; h: number; s: number; signal: SignalName; sign: string } | null;
  notices: (NoticeSpec & { x: number; z: number; ry: number })[];
  opts: LayoutOpts;
};

const snapRow = (z: number) => LOZ + BR.lightStep * Math.round((z - LOZ) / BR.lightStep);

export function buildLayout(opts: LayoutOpts = {}): Layout {
  const seed = opts.seed ?? 1234;
  const L = opts.length ?? 140;
  const WT = BR.wallT;
  const walls: Wall[] = [];
  const wx = (z: number, x0: number, x1: number) => walls.push({ a: "x", c: z, s0: Math.min(x0, x1), s1: Math.max(x0, x1) });
  const wz = (x: number, z0: number, z1: number) => walls.push({ a: "z", c: x, s0: Math.min(z0, z1), s1: Math.max(z0, z1) });

  const side = opts.side ? { dir: "east" as const, length: 6.2, sign: "EXIT", signal: "red" as SignalName, room: true, ...opts.side } : null;
  const sz = side ? snapRow(side.z) : 0;
  const s = side?.dir === "west" ? -1 : 1;
  const sideX0 = s > 0 ? AE : AW;
  const sideX1 = side ? sideX0 + s * side.length : 0;

  // 必须是实墙的地方：告示所在、侧走廊两侧
  const solid: Record<"west" | "east", [number, number][]> = { west: [], east: [] };
  for (const n of opts.notices ?? []) if (n.side !== "room") solid[n.side].push([n.at - 1.1, n.at + 1.1]);
  const open: Record<"west" | "east", [number, number][]> = { west: [], east: [] };
  if (side) open[s > 0 ? "east" : "west"].push([sz - 1.3, sz + 1.3]);

  // 主走廊两侧：随机长度的墙段和缺口（3～11 m 墙、2.2～3.4 m 缺口），从 z = 3.2 往北；告示处补成实墙，侧走廊处挖开
  const RW = mulberry(seed + 7);
  for (const which of ["west", "east"] as const) {
    const x = which === "west" ? AW : AE;
    let iv: [number, number][] = []; // [北端 z, 南端 z]（a < b）
    let z = 3.2;
    let first = true;
    while (z > -L) {
      const len = first ? 5.8 + RW() * 2 : 3 + RW() * 8;
      first = false;
      iv.push([z - len, z]);
      z -= len + 2.2 + RW() * 1.2;
    }
    iv.push(...solid[which]);
    // 合并
    iv.sort((p, q) => p[0] - q[0]);
    const merged: [number, number][] = [];
    for (const r of iv) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else merged.push([r[0], r[1]]);
    }
    // 挖开
    let out = merged;
    for (const [oa, ob] of open[which]) {
      const next: [number, number][] = [];
      for (const [a, b] of out) {
        if (b <= oa || a >= ob) next.push([a, b]);
        else {
          if (a < oa) next.push([a, oa]);
          if (b > ob) next.push([ob, b]);
        }
      }
      out = next;
    }
    for (const [a, b] of out) if (b - a > 0.3) wz(x, Math.min(b, 3.2), a);
  }
  if (opts.backWall !== false) wx(3.2, AW, AE);

  // 侧走廊 + 门 + 门后房间
  let lintel: Layout["lintel"] = null;
  let door: Layout["door"] = null;
  if (side) {
    const dW = 0.92;
    const dH = 2.1;
    wx(sz + 1.3, sideX0, sideX1);
    wx(sz - 1.3, sideX0, sideX1);
    wz(sideX1, sz + 1.3, sz + dW / 2);
    wz(sideX1, sz - dW / 2, sz - 1.3);
    lintel = { x: sideX1, z0: sz - dW / 2, z1: sz + dW / 2, y0: dH };
    door = { x: sideX1, z: sz, w: dW, h: dH, s, signal: side.signal, sign: side.sign };
    if (side.room) {
      const rx = sideX1 + s * 3.2;
      wz(sideX1, sz + 1.3, sz + 2.6);
      wz(sideX1, sz - 1.3, sz - 2.6);
      wz(rx, sz - 2.6, sz + 2.6);
      wx(sz + 2.6, sideX1, rx);
      wx(sz - 2.6, sideX1, rx);
    }
  }

  // 禁区：程序化填充不许进入（路线和视线）
  const keep: [number, number, number, number][] = [[AW - 0.3, -L - 5, AE + 0.3, 3.5], [-6, -1.5, AW, 1.5]];
  if (side) {
    const xa = Math.min(sideX0, sideX1 + s * 3.6);
    const xb = Math.max(sideX0, sideX1 + s * 3.6);
    keep.push([xa - 0.2, sz - 3, xb + 0.2, sz + 3]);
  }
  const inKeep = (x0: number, z0: number, x1: number, z1: number, m = 0.25) =>
    keep.some(([a, b, c, d]) => x1 > a - m && x0 < c + m && z1 > b - m && z0 < d + m);
  {
    const R = mulberry(seed);
    const p = opts.fill ?? 0.21;
    const GX = (i: number) => 2.4 * i + 1.3;
    const GZ = (j: number) => 2.4 * j + 0.6;
    const jMin = -Math.ceil(L / 2.4) - 2;
    for (let i = -18; i <= 18; i++)
      for (let j = jMin; j <= 2; j++) {
        const x = GX(i);
        const z = GZ(j);
        if (R() < p && !inKeep(x, z - WT, x + 2.4, z + WT)) wx(z, x, x + 2.4);
        if (R() < p && !inKeep(x - WT, z, x + WT, z + 2.4)) wz(x, z, z + 2.4);
      }
  }
  const pillars: [number, number][] = [];
  {
    const R = mulberry(seed + 77);
    for (let i = -18; i <= 18; i++)
      for (let j = -40; j <= 2; j++) {
        const x = 2.4 * i + 1.3;
        const z = 2.4 * j + 0.6;
        if (R() < 0.07 && !inKeep(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 0.5)) pillars.push([x, z]);
      }
    pillars.push([-0.9, -30.6]); // 主走廊里一根柱子：远景层次
  }

  // 灯阵
  const wallHitsRect = (x0: number, z0: number, x1: number, z1: number) =>
    walls.some((w) =>
      w.a === "x"
        ? w.c + WT / 2 > z0 && w.c - WT / 2 < z1 && w.s1 > x0 && w.s0 < x1
        : w.c + WT / 2 > x0 && w.c - WT / 2 < x1 && w.s1 > z0 && w.s0 < z1,
    );
  const lights: Light[] = [];
  {
    const R = mulberry(seed + 99);
    const dz = opts.deadZone;
    for (let i = -LOFF; i < LOFF; i++)
      for (let j = -LOFF; j < LOFF; j++) {
        const x = BR.lightStep * i + LOX;
        const z = BR.lightStep * j + LOZ;
        if (Math.abs(x) > 60 || z > 12 || z < -L - 10) continue;
        if (wallHitsRect(x - 0.32, z - 0.62, x + 0.32, z + 0.62)) continue;
        const r = R();
        const warm = (R() - 0.5) * 0.16;
        const green = R() * 0.07;
        let kind: LightKind = r < 0.035 ? "dead" : r < 0.06 ? "flicker" : "ok";
        if (dz && Math.abs(x - LOX) < 5.5 && z < dz.near && z > dz.far) kind = "dead";
        if (dz && Math.abs(x - LOX) < 5.5 && z <= dz.far) kind = "dim";
        if (Math.abs(x - LOX) < 0.5 && z > -30 && z < 3 && kind !== "ok" && !(dz && z < dz.near)) kind = "ok";
        if (side && door) {
          const along = (x - sideX0) * s;
          if (Math.abs(z - sz) < 0.5 && along > side.length - 4 && along < side.length) kind = "dead"; // 门前两盏灭着：信号灯在暗处发光
          if (Math.abs(z - sz) < 0.5 && ((along > -1 && along < side.length - 4) || (along > side.length && along < side.length + 4))) kind = "ok";
        }
        const base = kind === "dead" ? 0 : kind === "dim" ? 0.12 + R() * 0.08 : 0.85 + R() * 0.3;
        lights.push({ i, j, x, z, base, col: [1 + warm, 1 + green, 0.84 - warm * 0.6], kind, ph: R() * 100 });
      }
  }

  // 告示位置
  const notices = (opts.notices ?? []).map((n) => {
    if (n.side === "west") return { ...n, x: AW + WT / 2, z: n.at, ry: Math.PI / 2 };
    if (n.side === "east") return { ...n, x: AE - WT / 2, z: n.at, ry: -Math.PI / 2 };
    const rx = door ? door.x + door.s * 3.2 : 11.2;
    return { ...n, x: rx - (door?.s ?? 1) * (WT / 2), z: (door?.z ?? 0) + n.at, ry: (door?.s ?? 1) > 0 ? -Math.PI / 2 : Math.PI / 2 };
  });

  return { walls, pillars, lights, lintel, door, notices, opts };
}

/** 侧走廊中线的 z（已对齐灯排）；没有侧走廊时返回 null */
export const sideRowZ = (lay: Layout) => (lay.door ? lay.door.z : null);
