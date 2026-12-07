// 手持摄像机：关键帧（位置 / 朝向 / 俯仰 / 视场角 / 对焦 / 光圈 / 高度 / 恐惧）+ 步态、呼吸、手抖。
// 步态按走过的路程算相位（0.72 m 一步）：站着不动时没有步态，只剩呼吸和手抖；屏住呼吸的区间里全部冻结。
import { clamp, Key, monotone, track2, vnoise } from "./util";

export type CamScript = {
  /** 位置 [[秒, [x, z]], …]（米；-z 往北走） */
  pos: Key<[number, number]>[];
  /** 朝向（弧度）：0 = 朝北，+π/2 = 朝西（左转），−π/2 = 朝东 */
  yaw: Key<number>[];
  /** 俯仰（弧度）：平视 −0.05；低头看鞋 ≈ −1.2；看告示 −0.1 */
  pitch: Key<number>[];
  /** 水平视场角（度），默认 52；推变焦到 27 */
  fov?: Key<number>[];
  /** 对焦距离（米）：AF 找焦 = 来回拉（虚 → 实 → 滑 → 实）；虚焦要往"近"拉 */
  focus?: Key<number>[];
  /** 光圈（景深强度），默认 3；长焦时 ×5 = 14 */
  aper?: Key<number>[];
  /** 摄像机高度偏移（米），读告示时蹲低 −0.16，让镜头和纸面平行 */
  height?: Key<number>[];
  /** 恐惧 0～1：手抖幅度跟着它，默认 0.15 */
  fear?: Key<number>[];
  /** 屏住呼吸的区间 [[起, 止], …]：所有手持晃动冻结 */
  hold?: [number, number][];
};

export type CamPose = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** 垂直视场角（度，4:3） */
  vfov: number;
  hfov: number;
  focus: number;
  aper: number;
  fear: number;
  /** 鞋的位置（低头时入画） */
  shoes: { x: number; z: number; yaw: number; phase: number; amp: number } | null;
};

const STRIDE = 0.72;
const nz = (t: number, f: number, s: number) => vnoise(t * f + s * 17.3) - 0.5;

/** 把镜头脚本编译成 pose(t)。在 useMemo 里调用一次 */
export function makeCamera(sc: CamScript) {
  const POS = track2(sc.pos);
  const YAW = monotone(sc.yaw);
  const PITCH = monotone(sc.pitch);
  const FOV = monotone(sc.fov ?? [[0, 52]]);
  const FOCUS = monotone(sc.focus ?? [[0, 2.5]]);
  const APER = monotone(sc.aper ?? [[0, 3]]);
  const CAMH = monotone(sc.height ?? [[0, 0]]);
  const FEAR = monotone(sc.fear ?? [[0, 0.15]]);
  const holds = sc.hold ?? [];
  const tEnd = Math.max(...sc.pos.map((k) => k[0]), ...sc.yaw.map((k) => k[0]), 1) + 2;
  const DT = 1 / 240;
  const NS = Math.ceil(tEnd / DT) + 2;
  const DIST = new Float32Array(NS);
  for (let k = 1; k < NS; k++) {
    const a = POS((k - 1) * DT);
    const b = POS(k * DT);
    DIST[k] = DIST[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const distAt = (t: number) => {
    const f = clamp(t / DT, 0, NS - 1.001);
    const i = Math.floor(f);
    return DIST[i] + (DIST[i + 1] - DIST[i]) * (f - i);
  };
  const speedAt = (t: number) => (distAt(t + 0.15) - distAt(t - 0.15)) / 0.3;
  const holdAt = (t: number) => {
    let h = 1;
    for (const [a, b] of holds) h = Math.min(h, 1 - Math.min(clamp((t - (a - 0.12)) / 0.1), 1 - clamp((t - (b + 0.3)) / 0.35)));
    return h;
  };

  return (t: number): CamPose => {
    const [x0, z0] = POS(t);
    let yaw = YAW(t);
    let pitch = PITCH(t);
    const sp = speedAt(t);
    const amp = clamp(sp / 1.25);
    const ph = (distAt(t) / STRIDE) * Math.PI;
    const fear = FEAR(t);
    const hold = holdAt(t);
    let y = 1.56 + CAMH(t);
    y += 0.032 * amp * (Math.abs(Math.sin(ph)) - 0.6);
    const sway = 0.018 * amp * Math.sin(ph);
    const br = Math.sin(t * Math.PI * 2 * 0.27);
    pitch += (nz(t, 1.1, 1) * 0.016 + nz(t, 3.7, 2) * 0.005 * (1 + 2 * fear) + nz(t, 9.5, 3) * 0.0022 * fear + br * 0.006) * hold;
    yaw += (nz(t, 0.9, 4) * 0.018 + nz(t, 3.3, 5) * 0.005 * (1 + 2 * fear) + 0.011 * amp * Math.sin(ph)) * hold;
    const roll = (nz(t, 0.6, 6) * 0.035 + 0.014 * amp * Math.sin(ph) + nz(t, 7, 7) * 0.003 * fear) * hold + 0.012;
    y += br * 0.006 * hold;
    const down = clamp(-pitch - 0.4, 0, 1);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const reach = down * 0.22;
    const hfov = FOV(t);
    const vfov = (2 * Math.atan(Math.tan((hfov * Math.PI) / 360) / (4 / 3)) * 180) / Math.PI;
    return {
      x: x0 + rx * sway * hold + fx * reach,
      y: y - down * 0.16,
      z: z0 + rz * sway * hold + fz * reach,
      yaw,
      pitch,
      roll,
      vfov,
      hfov,
      focus: FOCUS(t),
      aper: APER(t),
      fear,
      shoes: pitch < -0.55 ? { x: x0, z: z0, yaw: YAW(t), phase: ph, amp } : null,
    };
  };
}
