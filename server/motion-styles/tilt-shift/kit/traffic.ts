// 交通：车道、红绿灯相位、IDM 跟驰预模拟（每个镜头算一次，放进 useMemo）、取样。
// 模拟按"城市时钟"（06:00 起的秒数）走：镜头里用 timeLapse.clockAt(stepT(t)) 取样，车流自然带上延时卡顿。
import { CARCOL } from "./theme";
import { hash, lerp, mulberry } from "./lib";
import type { TownData } from "./town-data";

export type Stop = { s: number; X: number; Z: number; box: [number, number] };
export type Lane = { id: number; axis: "x" | "z"; c: number; dir: 1 | -1; road: number; main: boolean; a0: number; len: number; stops: Stop[] };
export type CarType = "car" | "taxi" | "bus" | "truck";
export type SimCar = { id: number; lane: number; len: number; type: CarType; col: string; hero?: boolean; born: number; dead: number; hist: number[] };
export type Sim = { t0: number; dt: number; N: number; cars: SimCar[]; lanes: Lane[]; signals: Signals };

/** 信号配时：周期 C 秒（默认 96），off 相位偏移；hero 路口偏移为 0，其他路口按哈希错开 12 秒的整数倍 */
export type Signals = { C: number; off: number; hero?: { X: number; Z: number } };
export const ixOff = (sg: Signals, X: number, Z: number) => (sg.hero && sg.hero.X === X && sg.hero.Z === Z ? 0 : Math.floor(hash(X * 7.1 + Z * 3.3) * 8) * 12);
/** 0 绿 1 黄 2 红（ns = 南北向车流） */
export function lightState(sg: Signals, X: number, Z: number, ns: boolean, clock: number) {
  const ph = ((((clock - sg.off - ixOff(sg, X, Z)) % sg.C) + sg.C) % sg.C) / sg.C;
  if (ns) return ph < 0.46 ? 0 : ph < 0.5 ? 1 : 2;
  return ph < 0.5 ? 2 : ph < 0.96 ? 0 : 1;
}
/** 南北向在 clock 时刻转绿的 off 值（让变灯落在某一拍上：off = clockAt(拍点)） */
export const greenAt = (clock: number, ns = true) => (ns ? clock : clock - 48);

export function makeLanes(town: TownData): Lane[] {
  const { av: AV, st: ST, mainAv, mainSt } = town.opts, { ext, avW, stW } = town;
  const lanes: Lane[] = [];
  const add = (axis: "x" | "z", c: number, dir: 1 | -1, road: number, main: boolean) => {
    const lo = axis === "z" ? (town.rail ? town.zTop - 6 : ext.z0 - 120) : ext.x0 - 120, hi = (axis === "z" ? ext.z1 : ext.x1) + 120;
    const a0 = dir > 0 ? lo : hi, len = hi - lo;
    const stops: Stop[] = [];
    for (const cc of axis === "z" ? ST : AV) {
      const half = axis === "z" ? stW(cc) / 2 : avW(cc) / 2;
      const X = axis === "z" ? road : cc, Z = axis === "z" ? cc : road;
      const sl = cc - dir * (half + 4.4);
      const b = [(cc - half - a0) * dir, (cc + half - a0) * dir].sort((p, q) => p - q) as [number, number];
      stops.push({ s: (sl - a0) * dir, X, Z, box: b });
    }
    stops.sort((p, q) => p.s - q.s);
    lanes.push({ id: lanes.length, axis, c, dir, road, main, a0, len, stops });
  };
  for (const X of AV) for (const o of X === mainAv ? [2.5, 6.0] : [2.4]) { add("z", X - o, 1, X, X === mainAv); add("z", X + o, -1, X, X === mainAv); }
  for (const Z of ST) for (const o of Z === mainSt ? [2.0, 5.5] : [2.4]) { add("x", Z + o, 1, Z, Z === mainSt); add("x", Z - o, -1, Z, Z === mainSt); }
  return lanes;
}
export const laneXZ = (L: Lane, s: number): [number, number] => { const a = L.a0 + L.dir * s; return L.axis === "z" ? [L.c, a] : [a, L.c]; };
export const laneYaw = (L: Lane) => (L.axis === "x" ? (L.dir > 0 ? 0 : Math.PI) : L.dir > 0 ? -Math.PI / 2 : Math.PI / 2);

export type SimOpts = {
  /** 模拟的城市时钟范围（06:00 起的秒数）：镜头起点和终点的 clockAt */
  t0: number; t1: number;
  /** 预热秒数（让车先铺满路网，默认 400） */
  warm?: number;
  dt?: number;
  /** 车流密度（每车道每秒新车数，0.02 清晨 ～ 0.3 大堵车；主干道 ×1.7） */
  density: number | ((L: Lane, clock: number) => number);
  signals: Signals;
  seed?: number;
  /** 关掉红绿灯（城外公路） */
  noLights?: boolean;
};

/** IDM 跟驰模拟。确定性（种子随机）。返回每辆车每步的位置表 */
export function simulate(lanes: Lane[], o: SimOpts): Sim {
  const dt = o.dt ?? 0.25, t0 = o.t0 - (o.warm ?? 400), N = Math.ceil((o.t1 + 2 - t0) / dt) + 2;
  const R = mulberry(o.seed ?? 1), sg = o.signals;
  const dens = typeof o.density === "number" ? ((L: Lane) => (L.main ? 1.7 : 1) * (o.density as number) * (L.axis === "x" ? 1.1 : 1)) : o.density;
  type Live = SimCar & { s: number; v: number; v0: number; si: number };
  const cars: Live[] = [], Q: Live[][] = lanes.map(() => []);
  for (let k = 0; k < N; k++) {
    const T = t0 + k * dt;
    for (const L of lanes) {
      if (R() < dens(L, T) * dt) {
        const q = Q[L.id], last = q[q.length - 1], r = R();
        const type: CarType = r < 0.05 ? "bus" : r < 0.1 ? "truck" : r < 0.22 ? "taxi" : "car";
        const len = type === "bus" ? 11 : type === "truck" ? 7.5 : 4.4;
        if (!last || last.s - last.len > len + 3) {
          const v0 = (L.main ? 13 : 11) * (0.85 + R() * 0.3) * (type === "bus" ? 0.85 : 1);
          const col = type === "taxi" ? "#f2c230" : type === "bus" ? ["#d8412f", "#2f8a5a", "#2b6cb0"][Math.floor(R() * 3)] : CARCOL[Math.floor(R() * CARCOL.length)];
          const c: Live = { id: cars.length, lane: L.id, s: 0, v: last ? Math.min(v0, last.v) : v0, v0, len, type, col, born: k, dead: -1, hist: [], si: 0 };
          cars.push(c); q.push(c);
        }
      }
    }
    for (const L of lanes) {
      const q = Q[L.id], ns = L.axis === "z";
      for (let i = 0; i < q.length; i++) {
        const c = q[i];
        let gap = 1e9, vl = 0;
        if (i > 0) { const l = q[i - 1]; gap = l.s - l.len - c.s; vl = l.v; }
        while (c.si < L.stops.length && c.s > L.stops[c.si].s + 0.6) c.si++;
        if (!o.noLights) for (let j = c.si; j < Math.min(L.stops.length, c.si + 2); j++) {
          const st = L.stops[j], d = st.s - c.s;
          if (d > 60 || d < -0.5) continue;
          const ls = lightState(sg, st.X, st.Z, ns, T);
          const stop = ls === 2 || (ls === 1 && d > (c.v * c.v) / (2 * 3.5) + 0.5);
          if (stop && d < gap) { gap = Math.max(d, 0.01); vl = 0; }
          if (stop) break;
        }
        const a = 1.6, b = 2.6, s0 = 2.2, Th = 1.1, v = c.v;
        const sStar = s0 + Math.max(0, v * Th + (v * (v - vl)) / (2 * Math.sqrt(a * b)));
        let acc = a * (1 - Math.pow(v / c.v0, 4) - Math.pow(sStar / Math.max(gap, 0.05), 2));
        acc = Math.max(acc, -9);
        c.v = Math.max(0, v + acc * dt);
        c.s += Math.min(c.v * dt, Math.max(0, gap - 0.3));
      }
      for (const c of q) c.hist.push(c.s);
      while (q.length && q[0].s > L.len) { const c = q.shift()!; c.dead = k; }
    }
  }
  for (const c of cars) if (c.dead < 0) c.dead = N - 1;
  // 只留镜头时间范围里活着的车
  const k0 = Math.floor((o.t0 - 5 - t0) / dt);
  const keep = cars.filter((c) => c.born + c.hist.length > k0);
  return { t0, dt, N, cars: keep, lanes, signals: sg };
}

export type CarSample = { car: SimCar; lane: Lane; x: number; z: number; yaw: number; s: number; v: number };
/** 在城市时钟 clock 取样所有车 */
export function sampleSim(S: Sim, clock: number): CarSample[] {
  const out: CarSample[] = [];
  const f = (clock - S.t0) / S.dt, k = Math.floor(f), u = f - k;
  for (const c of S.cars) {
    const i = k - c.born;
    if (i < 0 || i >= c.hist.length - 1) continue;
    const L = S.lanes[c.lane], s = lerp(c.hist[i], c.hist[i + 1], u);
    const [x, z] = laneXZ(L, s - c.len / 2);
    out.push({ car: c, lane: L, x, z, yaw: laneYaw(L), s, v: (c.hist[i + 1] - c.hist[i]) / S.dt });
  }
  return out;
}
/** 某辆车在某时刻的车道位置（光轨用），不在路上时返回 null */
export function carS(S: Sim, c: SimCar, clock: number) {
  const f = (clock - S.t0) / S.dt, k = Math.floor(f), u = f - k, i = k - c.born;
  if (i < 0 || i >= c.hist.length - 1) return null;
  return lerp(c.hist[i], c.hist[i + 1], u);
}
