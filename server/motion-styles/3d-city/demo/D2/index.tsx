// 示范 D2（俯视环绕 + POI）：无人机式缓慢环绕城市，一条青色路线被画出来，路线经过两个预设站点时弹出信息卡。
import React, { useMemo } from "react";
import {
  generateCity, buildRoute, birdCam, CityStage, CityEffects, CityGround, CityBuildings, CityLamps,
  RouteTube, PoiCards, CityCaptions, useShotTime, routePointAt, type PoiAnchor,
} from "../../kit/city-3d";
import { captionsOf } from "../../slate/captions";

const NODES: [number, number][] = [[-5, 2], [-5, -1], [-1, -1], [-1, -3.5], [2, -3.5]];
const CITY = generateCity({ seed: 20261102, routeNodes: NODES });
const ROUTE = buildRoute(NODES);

// 路线揭示用线性进度（方便示范里直接反解"这个 u 对应第几帧"；正式做片时可以换缓动，用二分法反解）
const REVEAL_START = 0.5, REVEAL_SECONDS_FRAC = 0.8; // 占镜头总时长的比例，见下方按 T.dur 换算

const POIS: { id: string; u: number; name: string; tag: string; distance: string }[] = [
  { id: "p1", u: 0.3, name: "星澜广场站", tag: "网点", distance: "1.2 km" },
  { id: "p2", u: 0.75, name: "滨河配送中心", tag: "仓库", distance: "2.6 km" },
];

export default function D2() {
  const T = useShotTime();
  const cam = birdCam(T.f, {
    fps: T.fps, seconds: T.dur,
    keys: [
      { p: 0, az: -58, el: 22, dist: 300, target: [-180, 8, 30] },
      { p: 0.5, az: -10, el: 40, dist: 400, target: [-40, 10, -60] },
      { p: 1, az: 26, el: 48, dist: 460, target: [60, 10, -110] },
    ],
  });
  const revealSeconds = T.dur * REVEAL_SECONDS_FRAC;
  const progress = Math.min(1, Math.max(0, (T.t - REVEAL_START) / revealSeconds));
  const anchors: PoiAnchor[] = useMemo(
    () => POIS.map((p) => {
      const pt = routePointAt(ROUTE, p.u);
      return {
        poi: { id: p.id, name: p.name, tag: p.tag, distance: p.distance },
        point: [pt.x, pt.y + 1.2, pt.z],
        // 线性进度的反解：progress(t) = u  =>  t = REVEAL_START + u*revealSeconds
        appearFrame: Math.round((REVEAL_START + p.u * revealSeconds) * T.fps),
      };
    }),
    [T.fps, revealSeconds],
  );
  return (
    <>
      <CityStage camera={cam} shadows fogNear={160} fogFar={760}>
        <CityGround city={CITY} />
        <CityBuildings city={CITY} />
        <CityLamps city={CITY} />
        <RouteTube route={ROUTE} progress={progress} />
        <CityEffects bloom dof focusDistance={cam.position[1] * 2.2} focusRange={140} vignette />
      </CityStage>
      <PoiCards anchors={anchors} camera={cam} frame={T.f} fps={T.fps} />
      <CityCaptions captions={captionsOf("D2")} />
    </>
  );
}
