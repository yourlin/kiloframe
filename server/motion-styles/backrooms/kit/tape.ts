// 磁带事件：开机滚入、灯闪（短暂全黑 + 自动曝光滞后提亮）、跟踪撕裂、REC 熄灭，以及自动白平衡漂移、AGC 噪点。
// 镜头之间的"剪辑"只发生在磁带断的地方：开机、撕裂、REC 熄灭。
import { clamp, env, hash, lerp, seg, ss } from "./util";

export type TapeEvents = {
  /** 磁带画面滚入的时刻（秒）。之前全黑；滚入 0.5 s，AWB 从偏蓝摆到偏黄用 1.8 s。不写 = 镜头开头已经在录 */
  rollIn?: number;
  /** REC 熄灭的时刻：画面冻结、撕一下、0.22 s 后黑 */
  recOff?: number;
  /** 灯闪：每个时刻一次约 0.1 s 的全黑（原片一次"闪三下"间隔 0.5 s） */
  flicks?: number[];
  /** 跟踪撕裂区间 [[起, 止], …]（原片 0.65 s）：之后同一构图，只有 OSD 变了 = 时间被拿走 */
  tears?: [number, number][];
  /** 白平衡额外偏移区间（信号灯亮起时偏红一点）：[[起, 止]] */
  awbShift?: [number, number][];
  /** 底噪增益（AGC），默认 0.045 */
  gain?: number;
};

export type TapeState = {
  /** 画面用的时间（REC 熄灭后冻结） */
  tv: number;
  /** 全局灯光亮度（灯闪） */
  g: number;
  /** VHS 参数 */
  tint: [number, number, number];
  expo: number;
  gain: number;
  track: number;
  roll: number;
  off: number;
  /** 噪声帧号（磁带 30 帧/秒） */
  noiseFrame: number;
  /** OSD 是否显示、REC 是否在录 */
  osdOn: boolean;
  rec: boolean;
};

export function lightGlobal(t: number, flicks: number[]) {
  let g = 1;
  flicks.forEach((f, i) => {
    if (t > f - 0.03 && t < f + 0.1 + i * 0.02) g = 0.025;
    else if (t >= f + 0.1 + i * 0.02 && t < f + 0.2) g = Math.min(g, 0.55 + 0.45 * seg(t, f + 0.1, f + 0.2));
  });
  return g;
}

/** 算这一帧的磁带状态。fear 0～1 会略微抬高噪点 */
export function tapeAt(t: number, ev: TapeEvents, fear = 0.2, zoomed = 0): TapeState {
  const flicks = ev.flicks ?? [];
  const recOff = ev.recOff ?? Infinity;
  const tv = Math.min(t, recOff + 0.02);
  const g = lightGlobal(tv, flicks);
  // 自动曝光：变暗后滞后提亮（0.45 s 指数记忆）
  let sm = 0;
  let w = 0;
  for (let k = 0; k < 40; k++) {
    const d = k * 0.03;
    const e = Math.exp(-d / 0.45);
    sm += (1 - lightGlobal(tv - d, flicks)) * e;
    w += e;
  }
  const dm = sm / w;
  const rollIn = ev.rollIn ?? -10;
  const awb = ss(seg(t, rollIn, rollIn + 1.8));
  let shift = 0;
  for (const [a, b] of ev.awbShift ?? []) shift = Math.max(shift, ss(seg(tv, a, b)));
  const tint: [number, number, number] = [
    lerp(0.78, 1.0, awb) * (1 - 0.025 * shift),
    lerp(0.92, 1.0, awb),
    lerp(1.45, 0.95, awb) * (1 + 0.04 * Math.sin(t * 0.31)) * (1 + 0.05 * shift),
  ];
  const expo = (1 + 0.45 * dm) * (0.97 + 0.03 * Math.sin(t * 0.47));
  const gain = (ev.gain ?? 0.045) + 0.08 * dm + 0.02 * zoomed + 0.01 * fear;
  let track = 0;
  let roll = 0;
  if (t < rollIn + 0.5) {
    const k = 1 - seg(t, rollIn, rollIn + 0.5);
    track = k;
    roll = k * k * 0.4;
  }
  for (const [a, b] of ev.tears ?? []) {
    track = Math.max(track, env(t, a, b, 0.08, 0.25));
    if (t > a && t < b) roll = (hash(Math.floor(t * 30) * 0.7) - 0.5) * 0.12 * (1 - seg(t, b - 0.2, b));
  }
  if (t > recOff) track = Math.max(track, seg(t, recOff, recOff + 0.15));
  const off = t < rollIn ? 1 : t > recOff + 0.22 ? 1 : 0;
  return {
    tv,
    g,
    tint,
    expo,
    gain,
    track: clamp(track),
    roll,
    off,
    noiseFrame: Math.floor(t * 30),
    osdOn: t >= rollIn && t <= recOff + 0.22,
    rec: t >= rollIn && t < recOff,
  };
}

type LightLike = { x: number; z: number };
/** lightK 小工具：t0～t1 之间有东西从头顶经过，主走廊（x 附近 ±2.6 m）的灯沿 z 从 zFrom 到 zTo 一盏盏被挡住 */
export const overheadPass = (t0: number, t1: number, zFrom: number, zTo: number, x = 0.1) => (L: LightLike, t: number) => {
  if (t <= t0 || t >= t1 || Math.abs(L.x - x) >= 2.6) return 1;
  const zc = lerp(zFrom, zTo, seg(t, t0, t1));
  return 1 - 0.85 * Math.exp(-((L.z - zc) ** 2) / 1.2);
};
/** lightK 小工具：从 from 秒起，(x, z) 处的那一盏灯灭掉 */
export const killLight = (x: number, z: number, from: number) => (L: LightLike, t: number) =>
  t > from && Math.abs(L.x - x) < 0.5 && Math.abs(L.z - z) < 0.7 ? 0 : 1;
/** 把几个 lightK 相乘 */
export const allLights = (...fs: ((L: LightLike, t: number) => number)[]) => (L: LightLike, t: number) => fs.reduce((k, f) => k * f(L, t), 1);
