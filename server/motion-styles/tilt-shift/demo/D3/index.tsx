// 示范 3（讲解类：在系统里找到一个细节）：一条连续的机位，不切。
// 0～2.5 s 08:00 大堵车，×40：正上方俯拍、缓慢旋转。2.3～4.0 s 俯冲（对数高度，视线先落到目标上），同时倍率 ×40 → ×1，世界的卡顿消失。
// 4.0～7 s 真实速度：机位压到红车车头旁，车头是虚化前景，清晰带收窄到斑马线上的一家鸭子；母鸭先跳上路沿，最后一只小鸭第一次没跳上去。
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  TiltShiftStage, Town, Fleet, People, Duck, buildTown, makeLanes, simulate, sampleSim, carsFromSim, sidewalkPeople, crowdPeople,
  makeTimeLapse, rampRate, sunElevAt, clockOf, topDown, blendCam, diveCam, lerp, seg, ss, clamp, TimeLapseClock, TS, CURB, CamSpec,
} from "../../kit/tilt-shift";

const T0 = 2.3, T1 = 4.0; // 俯冲和降速
const ZX = 68.4; // 斑马线（主大道 X=0 和 Z=60 路口南侧）
const HOPS = [4.55, 5.15, 5.6, 6.0, 6.3, 6.7]; // 母鸭、小鸭 1～3、小鸭 4 失败、成功

export default function D3() {
  const frame = useCurrentFrame(), { fps } = useVideoConfig(), t = frame / fps;
  const town = useMemo(() => buildTown({ seed: 7 }), []);
  const lanes = useMemo(() => makeLanes(town), [town]);
  const TL = useMemo(() => makeTimeLapse({ dur: 7, clock0: clockOf("07:58"), rate: rampRate(40, 1, T0, T1) }), []);
  const sig = useMemo(() => ({ C: 96, off: TL.clockAt(T1) - 60, hero: { X: 0, Z: 60 } }), [TL]); // 鸭子过街时南北向是红灯
  const sim = useMemo(() => simulate(lanes, { t0: TL.clockAt(0), t1: TL.clockAt(7), density: 0.3, signals: sig, seed: 11, warm: 620 }), [lanes, TL, sig]);

  const tq = TL.stepT(t), clock = TL.clockAt(tq);
  // 机位
  const A = topDown([1, 0, 58], 200, 20), B = topDown([6, 0, 66], 172, 52);
  const C: CamSpec = { pos: [4.2, 1.78, 73.0], look: [10.2, 0.16, 69.3], fov: 18 };
  const D: CamSpec = { pos: [4.4, 1.74, 72.8], look: [10.6, 0.16, 69.3], fov: 17.5 };
  const cam = t < T0 ? blendCam(A, B, ss(seg(t, 0, T0))) : t < T1 ? diveCam(B, C, seg(t, T0, T1)) : blendCam(C, D, ss(seg(t, T1, 7)));
  // 鸭子：沿斑马线往东走向路沿（x = 12 起是人行道）
  const ducks = [0, 1, 2, 3, 4].map((i) => {
    const adult = i === 0, gapX = i === 0 ? 0 : 0.55 + (i - 1) * 0.42;
    const hopT = i === 4 ? HOPS[5] : HOPS[i];
    const walkX = 10.2 + 0.42 * clamp(t - 1, 0, 9) - gapX; // 真实速度约 0.4 m/s
    const curbX = 12.15 + (adult ? 0.4 : 0.15);
    let x = Math.min(walkX, 11.75), y = 0, hop = -1;
    if (t >= hopT) { const u = (t - hopT) / 0.55; hop = clamp(u); x = u >= 1 ? curbX + (t - hopT - 0.55) * 0.3 : lerp(x, curbX, ss(seg(u, 0.3, 0.7))); y = u >= 0.7 ? CURB : 0; }
    if (i === 4 && t >= HOPS[4] && t < HOPS[5]) { const u = (t - HOPS[4]) / 0.4; hop = clamp(u); x = 11.75 - 0.08 * Math.sin(clamp(u) * Math.PI); } // 撞到路沿弹回
    return { x, z: ZX + (i % 2 ? 0.18 : -0.12), adult, hop, y, walk: t * 16 + i };
  });
  const follow: [number, number, number] = [ducks[2].x, 0.12, ZX];
  const k = seg(t, T0, T1);
  const band = t < T0 ? { w: 0.06, mix: 0.7 } : t < T1 ? { w: lerp(0.06, 0.035, k), mix: lerp(0.7, 0.35, k), follow } : { w: 0.035, mix: 0.35, follow };
  const aper = t < T0 ? 5000 : lerp(9000, 700, k);
  // 红车（主角）停在斑马线前；车道 x = 6，北行
  const hero = { x: 6.0, z: 74.6, yaw: Math.PI / 2, col: TS.heroRed, hero: true, brake: true };
  const cars = carsFromSim(sampleSim(sim, clock), [0, 60, 500]).filter((c) => !(Math.abs(c.x - 6) < 1 && c.z > 66 && c.z < 82));
  const people = cam.pos[1] > 20 ? [...sidewalkPeople(town, clock, [0, 60, 220], 1.5), ...crowdPeople(town, 0, 60, clock, 96, sig.off, 1.5)] : [];
  return (
    <AbsoluteFill>
      <TiltShiftStage cam={cam} elev={sunElevAt(clock)} sunAz={200} band={band} aper={aper}>
        <Town town={town} signals={sig} clock={clock} />
        <Fleet cars={[hero, ...cars]} />
        <People people={people} />
        {ducks.map((d, i) => <Duck key={i} x={d.x} z={d.z} y={d.y} adult={d.adult} hop={d.hop} walk={d.walk} />)}
      </TiltShiftStage>
      <TimeLapseClock clock={clock} rate={TL.rate(t)} />
    </AbsoluteFill>
  );
}
