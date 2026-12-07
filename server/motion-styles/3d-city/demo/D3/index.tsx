// 示范 D3（俯视定场）：环绕镜头对准一座地标塔，带景深和轻微推进，建立城市的整体感；没有路线、没有 HUD，纯氛围定场镜。
import React from "react";
import { generateCity, birdCam, CityStage, CityEffects, CityGround, CityBuildings, CityLamps, Dust, CityCaptions, useShotTime } from "../../kit/city-3d";
import { captionsOf } from "../../slate/captions";

const CITY = generateCity({ seed: 20261103 });
// 内置第一座地标塔大致在 (-2.5, -2.5) × pitch
const LANDMARK: [number, number, number] = [-2.5 * CITY.pitch, 70, -2.5 * CITY.pitch];

export default function D3() {
  const T = useShotTime();
  const cam = birdCam(T.f, {
    fps: T.fps, seconds: T.dur,
    keys: [
      { p: 0, az: -36, el: 16, dist: 230, target: LANDMARK },
      { p: 1, az: -24, el: 20, dist: 190, target: LANDMARK },
    ],
  });
  return (
    <>
      <CityStage camera={cam} shadows fogNear={120} fogFar={620} warmIntensity={0.38}>
        <CityGround city={CITY} />
        <CityBuildings city={CITY} />
        <CityLamps city={CITY} />
        <Dust count={180} center={LANDMARK} box={[160, 60, 160]} speed={0.1} />
        <CityEffects bloom dof focusDistance={200} focusRange={110} bokehScale={2.8} vignette grain={0.07} />
      </CityStage>
      <CityCaptions captions={captionsOf("D3")} />
    </>
  );
}
