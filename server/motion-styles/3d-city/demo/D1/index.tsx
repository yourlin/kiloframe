// 示范 D1（追车过弯）：相机贴车后跟拍，驶过一个左转；路面车道线随车点亮，导航 HUD 提示下一个转弯、速度、到达时间。
import React from "react";
import {
  generateCity, buildRoute, chaseCam, CityStage, CityEffects, CityGround, CityBuildings, CityLamps,
  RouteRibbon, Vehicle, TailTrail, Traffic, Dust, NavHud, CityCaptions, useShotTime,
} from "../../kit/city-3d";
import { captionsOf } from "../../slate/captions";

// 街道坐标（格数）：先直行，再左转
const NODES: [number, number][] = [[0, -3.2], [0, -0.4], [2.4, -0.4]];
const CITY = generateCity({ seed: 20261101, routeNodes: NODES });
const ROUTE = buildRoute(NODES);

export default function D1() {
  const T = useShotTime();
  const cam = chaseCam(T.f, { fps: T.fps, route: ROUTE, seconds: T.dur, back: 10.5, height: 5.2, ahead: 19 });
  const turn = ROUTE.turns[0];
  const turnDistM = Math.max(0, turn.dist - cam.u * ROUTE.length);
  return (
    <>
      <CityStage camera={cam} shadows={false} fogNear={90} fogFar={520}>
        <CityGround city={CITY} />
        <CityBuildings city={CITY} shadows={false} />
        <CityLamps city={CITY} />
        <Traffic city={CITY} density={0.8} />
        <RouteRibbon route={ROUTE} carU={cam.u} />
        <Vehicle state={{ position: cam.carPos, heading: cam.carHeading, curvature: cam.carCurvature, speedN: cam.speedN, distance: cam.carDistance }} />
        <TailTrail route={ROUTE} u={cam.u} />
        <Dust camera={cam} center={[cam.carPos[0], 7, cam.carPos[2]]} box={[34, 14, 34]} count={160} />
        <CityEffects bloom vignette grain={0.06} />
      </CityStage>
      <NavHud
        nav={{
          nextTurn: turnDistM > 2 ? { dir: turn.dir, distance: turnDistM, street: "Rue de la Gare" } : null,
          destStreet: "50 Avenue des Lumières",
          thenDistance: 180,
          thenDir: "straight",
          totalDistance: ROUTE.length,
          remaining: Math.max(0, (1 - cam.u) * ROUTE.length),
          speedKmh: 28 + cam.speedN * 34,
          arrived: cam.u >= 0.995,
        }}
      />
      <CityCaptions captions={captionsOf("D1")} />
    </>
  );
}
