// D2 · 放大圆框：推到复眼 → 圆框刻出、磨平、放大重刻 → 相机跟着圆框飞到左上槽位 → 标注刻出（6 秒，讲解类的一个知识点）
import React, { useCallback, useMemo } from "react";
import {
  PlateCanvas, View, RoundelSpec, borderInk, B, camPath, rideWithRoundel, roundelAt, drawRoundel, drawLeader,
  roundelLabel, routeLeader, finished, applyCam, sheet, plateTitle, printVignette, seg, wide, Cam,
} from "../../kit/engraving";
import { buildBee } from "../D1/subjects/bee";
import { buildDetail } from "../D1/subjects/details";

const A = { push: [0, 1.1], ring: [1.05, 1.45], burn: [1.1, 1.4], cont: [1.35, 3.5], travel: [1.9, 3.4], name: 3.3 };

const D2: React.FC = () => {
  const film = useMemo(() => {
    const bee = buildBee({ x: 960, y: 606, s: 1 });
    finished(bee.ink);
    const frame = new B.Ink(); borderInk(frame, [100, 72, 1820, 1008]); finished(frame);
    const f = bee.focus.eye, slot = { x: 300, y: 300, r: 120 };
    const spec: RoundelSpec = { from: f, to: slot, ring: A.ring as [number, number], burn: A.burn as [number, number], travel: A.travel as [number, number] };
    // 圆框里是另刻的放大图（局部单位，半径 500），按刻版三遍重刻
    const art = buildDetail("eye"), c0 = A.cont[0], D = A.cont[1] - A.cont[0];
    art.ink.schedule("ol", c0, c0 + 0.5 * D, { conc: 12 });
    art.ink.schedule("h1", c0 + 0.2 * D, c0 + 0.78 * D, { conc: 60 });
    art.ink.schedule("h2", c0 + 0.42 * D, c0 + 0.92 * D, { conc: 60 });
    art.ink.schedule("h3", c0 + 0.5 * D, A.cont[1], { conc: 60 });
    art.ink.schedule("rule", c0 + 0.55 * D, A.cont[1], { conc: 30 });
    art.ink.build();
    const obstacles = ["wings", "thorax", "abdomen"].flatMap((k) => bee.regions[k].polys);
    const wp = routeLeader([f.x, f.y], slot, obstacles, { sw: 1920, sh: 1080 });
    const W = wide({ sw: 1920, sh: 1080 }), start = { x: f.x + 14, y: f.y + 2 }, read: Cam = { cx: 700, cy: 440, z: 1.45, rot: 0 };
    const path = camPath([[0, W], [A.push[1], { cx: f.x + 18, cy: f.y + 4, z: 4.3, rot: 0.012 }], [A.travel[0], { cx: start.x, cy: start.y, z: 4.5, rot: 0.01 }, (x) => x], [A.travel[1] + 0.6, read], [6, read, (x) => x]]);
    const cam = (t: number) => (t >= A.travel[0] && t <= A.travel[1] + 0.6 ? rideWithRoundel(spec, t, start, read) : path(t));
    return { bee, frame, spec, art, wp, cam, f };
  }, []);

  const draw = useCallback((ctx: CanvasRenderingContext2D, v: View) => {
    const { t } = v, cam = film.cam(t);
    applyCam(ctx, v, cam);
    sheet(ctx, v);
    film.bee.ink.draw(ctx, t);
    film.frame.draw(ctx, t);
    plateTitle(ctx, v, t, "THE HONEYBEE.", "Apis mellifera", -5);
    const r = roundelAt(film.spec, t);
    if (r) {
      drawLeader(ctx, [film.f.x, film.f.y], r, { wp: film.wp, num: "1", numP: seg(t, A.travel[1] - 0.3, A.travel[1] + 0.2) });
      drawRoundel(ctx, v, r, (c, k) => film.art.ink.draw(c, t, { wScale: Math.pow(Math.max(1, 0.55 / (k * cam.z)), 0.6) }));
      roundelLabel(ctx, 300, 420, t, { name: "FIG. 1  ·  COMPOUND EYE", latin: "oculus compositus", note: "Some six thousand facets, each one a lens.", at: A.name });
    }
    printVignette(ctx, v);
  }, [film]);

  return <PlateCanvas draw={draw} />;
};
export default D2;
