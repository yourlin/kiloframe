// 示范 1（宣传类片头）：两个镜头，硬切在拍点上。
// ① 0～3.4 s 黎明 06:00，×4：高位斜俯大全景缓慢平移，清晰带跟着一辆红车，车灯拖出长曝光光轨，红灯停、1.6 s 绿灯起步。
// ② 3.4～6 s 日出，×240：越过屋顶斜看一块楼顶霓虹招牌，字母每个十六分音符（0.125 s）亮一个，下方路牌标签。
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  TiltShiftStage, Town, Fleet, Trails, People, NeonSign, buildTown, makeLanes, simulate, sampleSim, carsFromSim, simTrails, sidewalkPeople,
  makeTimeLapse, constRate, sunElevAt, oblique, monotone, lerp, seg, eio, TimeLapseClock, SignTag, TS, CarPut, Ribbon,
} from "../../kit/tilt-shift";

const CUT = 3.4;

export default function D1() {
  const frame = useCurrentFrame(), { fps } = useVideoConfig(), t = frame / fps;
  const town = useMemo(() => buildTown({ seed: 7 }), []);
  const lanes = useMemo(() => makeLanes(town), [town]);
  // 两个时间窗：各有自己的起始时钟和倍率
  const A = useMemo(() => makeTimeLapse({ dur: CUT, clock0: 0, rate: constRate(4) }), []);
  const B = useMemo(() => makeTimeLapse({ dur: 6 - CUT, clock0: 20 * 60, rate: constRate(240) }), []);
  const sigA = useMemo(() => ({ C: 96, off: A.clockAt(1.6) - 48, hero: { X: 0, Z: 0 } }), [A]); // 东西向 1.6 s 转绿
  const simA = useMemo(() => simulate(lanes, { t0: A.clockAt(0), t1: A.clockAt(CUT), density: 0.012, signals: sigA, seed: 3 }), [lanes, A, sigA]);
  const simB = useMemo(() => simulate(lanes, { t0: B.clockAt(0), t1: B.clockAt(6 - CUT), density: 0.02, signals: { C: 96, off: 0 }, seed: 4, dt: 0.5 }), [lanes, B]);
  // 招牌所在楼：主大道西侧、面朝大道的中高层
  const signLot = useMemo(() => {
    const c = town.lots.filter((b) => b.x1 > -18 && b.x1 < -14 && b.z0 > -170 && b.z1 < -14 && b.h > 13 && b.h < 34 && b.z1 - b.z0 > 9);
    return c.sort((a, b) => b.z1 - b.z0 - (a.z1 - a.z0))[0] ?? { x0: -40, x1: -16, z0: -40, z1: -24, h: 20 };
  }, [town]);

  if (t < CUT) {
    const tq = A.stepT(t), clock = A.clockAt(tq);
    // 主角红车：沿主街 Z=0 向西（z = -2），停在路口 (0,0) 的停止线前，1.6 s 绿灯起步
    const stopX = 16.4;
    const xs = monotone([[0, 110], [0.7, stopX + 30], [1.1, stopX], [1.6, stopX], [2.2, stopX - 24], [3.4, stopX - 170]]);
    const hx = xs(tq);
    const hero: CarPut = { x: hx, z: -2, yaw: Math.PI, col: TS.heroRed, hero: true, brake: tq > 0.8 && tq < 1.6 };
    const pts: [number, number][] = [], back: [number, number][] = [];
    for (let k = 0; k < 14; k++) { const x = xs(Math.max(0, tq - 1.6 + (k * 1.6) / 13)); pts.push([x - 2.1, -2.45]); back.push([x + 2.1, -1.55]); }
    const trail: Ribbon[] = [{ pts, kind: "head", I: 2.4 * 1.8, w: 0.9 }, { pts: back, kind: "tail", I: 2.6 * 1.8, w: 0.8 }];
    const cam = oblique([lerp(52, 38, eio(seg(t, 0, CUT))), 0, lerp(4, 2, seg(t, 0, CUT))], 250, 53, -4, 29);
    return (
      <AbsoluteFill style={{ background: "#0b1633" }}>
        <TiltShiftStage cam={cam} elev={sunElevAt(clock)} sunAz={72} band={{ w: 0.06, amp: 26, mix: 0.5, follow: [hx, 0, -2] }} aper={6000} shadowSpan={330}>
          <Town town={town} signals={sigA} clock={clock} />
          <Fleet cars={[hero, ...carsFromSim(sampleSim(simA, clock), [40, 0, 400])]} />
          <Trails ribbons={[...trail, ...simTrails(simA, clock, 1.3, 1.8)]} />
          <People people={sidewalkPeople(town, clock, [40, 0, 160], 0.25)} />
        </TiltShiftStage>
        <TimeLapseClock clock={clock} rate={A.rate(t)} opacity={seg(t, 0.35, 0.9)} />
      </AbsoluteFill>
    );
  }
  const u = t - CUT, tq = B.stepT(u), clock = B.clockAt(tq);
  const sx = signLot.x1 - 3, sy = signLot.h + 0.7, sz = (signLot.z0 + signLot.z1) / 2;
  const look: [number, number, number] = [sx, sy + 4, sz];
  const k = seg(u, 0, 6 - CUT);
  const cam = { pos: [look[0] + 40 - 6 * k, look[1] + 26, look[2] - 6 - 6 * k] as [number, number, number], look, fov: 29 };
  const lit = (u - 0.15) / 0.125 + 1; // 每个十六分音符（0.125 s）亮一个字母
  return (
    <AbsoluteFill style={{ background: "#0b1633" }}>
      <TiltShiftStage cam={cam} elev={sunElevAt(clock)} sunAz={88} band={{ w: 0.075, amp: 30, mix: 0.5 }} aper={3000} shadowSpan={240}>
        <Town town={town} clock={clock} />
        <Fleet cars={carsFromSim(sampleSim(simB, clock), [sx, sz, 300])} />
        <People people={sidewalkPeople(town, clock, [sx, sz, 140], 0.4)} />
        <NeonSign lines={["TOY TOWN", "RUSH HOUR"]} lit={u < 0.15 ? 0 : lit} position={[sx, sy, sz]} rotY={Math.PI / 2} h={2.6} />
      </TiltShiftStage>
      <TimeLapseClock clock={clock} rate={B.rate(u)} />
      <SignTag text="A  TILT-SHIFT  MINIATURE" from={CUT + 1.5} to={6.2} />
    </AbsoluteFill>
  );
}
