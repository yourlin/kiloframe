// 示范 3（宣传类 / 光就是时钟）：固定的 3/4 全景，相机只缓慢推近，天色从白天走到黄昏再到夜。
// 小船从码头出海；黄昏起窗户按空间顺序每半拍亮一盏，灯柱接着亮；入夜后灯塔点亮，光束一圈 12 拍扫过全岛，扫到的房子闪一下。
import React from "react";
import { useVideoConfig } from "remotion";
import {
  BEAT, Beam, Boat, Buoy, camKeys, Dock, dockEnd, Flowers, Gulls, House, houseTop, isoCam, IslandShot, IslandStage,
  Lighthouse, LIGHTHOUSE_LAMP_Y, LampPost, lerp, Mill, ping, placeAt, seg, skyKeys, Smoke, ss, TAU, Tree, useIslandTime, village,
} from "../../kit/lowpoly-island";

const V = village(0);
const DUSK = 3.6; // 第一盏窗
const IGNITE = 5.6; // 灯塔点亮
const OMEGA = TAU / (12 * BEAT); // 光束一圈 12 拍
const PHI0 = -0.6;
const END = dockEnd(V.dock.from, V.dock.angle);
// 小船向画面里侧驶去（横穿画面，不朝镜头）
const FAR: [number, number] = [END[0] + 3.6, END[1] + 4.0];
const CHIMNEY = [0, 2, 5];

const D3: React.FC = () => {
  const T = useIslandTime();
  const { width: W, height: H } = useVideoConfig();
  const t = T.t;
  const cam = camKeys(t, [
    [0, placeAt(isoCam({ az: 222, el: 31, fh: 12.5 }), [0, 0.6, 0], 0.3, -0.32, W, H)],
    [7, placeAt(isoCam({ az: 214, el: 27, fh: 13.5, hz: [0.03, 0.4] }), [0, 0.6, 0], 0.12, -0.3, W, H)],
  ], (u) => ss(u));
  const sk = skyKeys(t, [[0, "day"], [2.2, "golden"], [3.4, "golden"], [4.3, "dusk"], [4.9, "twilight"], [5.5, "night"]]);
  const phi = PHI0 + OMEGA * Math.max(0, t - IGNITE);
  // 小船：0.3 s 起离开码头，沿直线驶向远处
  const u = ss(seg(t, 0.3, 7.5));
  const bx = lerp(END[0], FAR[0], u);
  const bz = lerp(END[1], FAR[1], u);
  const yaw = Math.atan2(FAR[1] - END[1], FAR[0] - END[0]);
  const night = sk.night;
  return (
    <IslandShot>
      <IslandStage cam={cam} sky={sk} cells={V.cells}>
        {V.trees.map((tr, i) => (
          <Tree key={i} pos={tr.pos} kind={tr.kind} seed={tr.seed} scale={0.95 + (tr.seed % 3) * 0.08} />
        ))}
        {V.houses.map((h, j) => {
          const ang = (h.k * TAU) / 12;
          const hit = IGNITE + (((ang - PHI0) % TAU) + TAU) % TAU / OMEGA;
          return (
            <House
              key={j}
              pos={h.pos}
              rotY={h.rotY}
              floors={h.floors}
              idx={h.idx}
              chimney={CHIMNEY.includes(j)}
              lit={ss(seg(t, DUSK + j * (BEAT / 2) - 0.05, DUSK + j * (BEAT / 2) + 0.12))}
              flash={ping(t, hit, 3.2)}
              light={j % 2 === 0}
            />
          );
        })}
        {CHIMNEY.map((j) => {
          const h = V.houses[j];
          const c = Math.cos(h.rotY);
          const s = Math.sin(h.rotY);
          return (
            <Smoke key={j} seed={j} on={1 - ss(seg(t, 4.2, 5.4))} from={[h.pos[0] + 0.22 * c + 0.15 * s, h.pos[1] + houseTop(h.floors) - 0.05, h.pos[2] - 0.22 * s + 0.15 * c]} />
          );
        })}
        <Mill pos={V.mill.pos} rotY={V.mill.rotY} spinFrom={0} spin={1.6 - 0.9 * ss(seg(t, 4.2, 5.4))} />
        <Dock from={V.dock.from} angle={V.dock.angle} />
        {V.lamps.map((p, i) => (
          <LampPost key={i} pos={p} lit={ss(seg(t, DUSK + 4.5 * BEAT + i * 0.05, DUSK + 4.5 * BEAT + 0.15 + i * 0.05))} />
        ))}
        <Flowers spots={V.flowers} />
        <Lighthouse pos={V.center} ignite={IGNITE} />
        <Beam origin={[V.center[0], V.center[1] + 0.14 + LIGHTHOUSE_LAMP_Y, V.center[2]]} phi={phi} amt={t >= IGNITE ? Math.min(1.4, 1 + 2.2 * Math.exp(-(t - IGNITE) * 3)) * ss(seg(t, IGNITE, IGNITE + 0.12)) : 0} />
        <Boat x={bx} z={bz} yaw={yaw} lamp={ss(seg(night, 0.3, 0.9))} />
        <Buoy x={5} z={-3.5} />
        {night < 0.4 ? <Gulls center={[0, 0]} /> : null}
      </IslandStage>
    </IslandShot>
  );
};
export default D3;
