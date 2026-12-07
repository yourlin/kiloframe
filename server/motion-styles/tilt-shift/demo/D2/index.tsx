// 示范 2（讲解类：一个系统怎么运转）：两个镜头。
// ① 0～3.2 s 07:12，×24：斜俯慢推一个路口，红灯时人在路角聚集，1.0 s 南北向变绿、人群成群过街，清晰带压在停止线上。
// ② 3.2～6 s 07:39，×6：沿铁路斜看站台，电车车厢一节节"踩着拍子"进站停稳，站台上小人候车。
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  TiltShiftStage, Town, Fleet, People, Train, buildTown, makeLanes, simulate, sampleSim, carsFromSim, sidewalkPeople, crowdPeople,
  makeTimeLapse, constRate, sunElevAt, clockOf, lerp, seg, eio, monotone, mulberry, TimeLapseClock, PEOPLE, Person, TRAIN,
} from "../../kit/tilt-shift";

const CUT = 3.2;
const IX = { X: -90, Z: 60 };

export default function D2() {
  const frame = useCurrentFrame(), { fps } = useVideoConfig(), t = frame / fps;
  const town = useMemo(() => buildTown({ seed: 7 }), []);
  const lanes = useMemo(() => makeLanes(town), [town]);
  const A = useMemo(() => makeTimeLapse({ dur: CUT, clock0: clockOf("07:12"), rate: constRate(24) }), []);
  const B = useMemo(() => makeTimeLapse({ dur: 6 - CUT, clock0: clockOf("07:39") + 25, rate: constRate(6) }), []);
  const sigA = useMemo(() => ({ C: 96, off: A.clockAt(1.0), hero: IX }), [A]); // 1.0 s 南北向转绿
  const simA = useMemo(() => simulate(lanes, { t0: A.clockAt(0), t1: A.clockAt(CUT), density: 0.11, signals: sigA, seed: 5, warm: 500 }), [lanes, A, sigA]);
  const sigB = { C: 96, off: 0 };
  const simB = useMemo(() => simulate(lanes, { t0: B.clockAt(0), t1: B.clockAt(6 - CUT), density: 0.14, signals: sigB, seed: 7, warm: 500 }), [lanes, B]);
  const rail = town.rail!;
  const platform = useMemo(() => {
    const R = mulberry(31), out: Person[] = [];
    for (let i = 0; i < 46; i++) out.push([rail.px0 + 6 + R() * (rail.px1 - rail.px0 - 12), 0, PEOPLE[i % PEOPLE.length], 1, 1.1]);
    return out.map((p, i) => { p[1] = rail.pz0 + 0.5 + mulberry(i + 3)() * 0.7; return p; });
  }, [rail]);

  if (t < CUT) {
    const tq = A.stepT(t), clock = A.clockAt(tq);
    const look: [number, number, number] = [IX.X + 3, 0, IX.Z + 3];
    const k = lerp(1.06, 0.94, eio(seg(t, 0, CUT)));
    const cam = { pos: [look[0] - 52 * k, 128 * k, look[2] + 78 * k] as [number, number, number], look, fov: 27 };
    const people = [...sidewalkPeople(town, clock, [IX.X, IX.Z, 160]), ...crowdPeople(town, IX.X, IX.Z, clock, 96, sigA.off)];
    return (
      <AbsoluteFill>
        <TiltShiftStage cam={cam} elev={sunElevAt(clock)} sunAz={140} aper={7000} shadowSpan={200}>
          <Town town={town} signals={sigA} clock={clock} />
          <Fleet cars={carsFromSim(sampleSim(simA, clock), [IX.X, IX.Z, 400])} />
          <People people={people} />
        </TiltShiftStage>
        <TimeLapseClock clock={clock} rate={A.rate(t)} />
      </AbsoluteFill>
    );
  }
  const u = t - CUT, tq = B.stepT(u), clock = B.clockAt(tq);
  // 车厢经过站台标记的时刻落在拍点上（八分 → 四分 → 二分，最后停稳）
  const stopX = 61, L = TRAIN.carL + TRAIN.gap;
  const head = monotone([[0, stopX - 3 * L - 130], [0.25, stopX - 3 * L - 20], [0.5, stopX - 2 * L], [0.75, stopX - L + 4], [1.25, stopX - 4], [1.75, stopX], [2.8, stopX]])(tq);
  const cx = lerp(-40, 12, eio(seg(u, 0, 6 - CUT)));
  const look: [number, number, number] = [cx, 2, (rail.z + rail.pz0) / 2];
  const cam = { pos: [look[0] - 11, 46, look[2] + 47] as [number, number, number], look, fov: 27 };
  const sway = platform.map(([x, z, c, h, y], i) => [x + Math.sin(tq * 2 + i) * 0.15, z, c, h, y] as Person);
  return (
    <AbsoluteFill>
      <TiltShiftStage cam={cam} elev={sunElevAt(clock)} sunAz={150} aper={7000} band={{ tilt: 0.02 }} shadowSpan={200}>
        <Town town={town} signals={sigB} clock={clock} />
        <Fleet cars={carsFromSim(sampleSim(simB, clock), [cx, rail.z, 300])} />
        <People people={[...sway, ...sidewalkPeople(town, clock, [cx, rail.z + 60, 140])]} />
        <Train head={head} z={rail.z} cars={4} />
      </TiltShiftStage>
      <TimeLapseClock clock={clock} rate={B.rate(u)} />
    </AbsoluteFill>
  );
}
