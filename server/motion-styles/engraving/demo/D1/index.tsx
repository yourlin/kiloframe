// D1 · 片头：铜版上的第一刀 → 揭版 → 拉远，蜜蜂刻成，版面标题刻出（7 秒，讲解类博物图版的开场）
import React, { useCallback, useMemo } from "react";
import {
  B, PlateCanvas, View, borderInk, camPath, drawCopperScene, drawPeel, guideOf, applyCam, sheet,
  plateTitle, printVignette, seg, tipOf, wide, EASE,
} from "../../kit/engraving";
import { buildBee } from "./subjects/bee";

const T = { lift: 2.0, peel: [2.5, 3.2] as [number, number], title: 6.25 };

const D1: React.FC = () => {
  const film = useMemo(() => {
    const bee = buildBee({ x: 960, y: 606, s: 1 });
    const ink = bee.ink;
    ink.schedule("ol0", -2.6, 4.2, { conc: 1 });           // 第一条长线：开场时已经刻了三分之一，相机跟着刀尖
    ink.schedule("ol", 2.6, 4.6, { conc: 16 });
    ink.schedule("h1", 3.3, 5.5, { conc: 70 });
    ink.schedule("h2", 4.4, 6.2, { conc: 70 });
    ink.schedule("h3", 5.0, 6.9, { conc: 90 });
    ink.build();
    const guide = guideOf(ink, ["ol", "ol0"]);
    const frame = new B.Ink(); borderInk(frame, [100, 72, 1820, 1008]); frame.schedule("main", 3.0, 5.6, { conc: 1.2 }); frame.build();
    const follow = (t: number) => { const tp = tipOf(ink, "ol0", Math.min(t, T.lift)); return { cx: tp.x + 20, cy: tp.y + 30, z: 4.2 * (1 - 0.03 * Math.min(t, 3)), rot: -0.05 + 0.012 * Math.min(t, 3) }; };
    const path = camPath([[T.peel[1], follow(T.peel[1])], [6.2, wide({ sw: 1920, sh: 1080 })]]);
    const cam = (t: number) => (t <= T.peel[1] ? follow(t) : path(t));
    return { ink, guide, frame, cam };
  }, []);

  const draw = useCallback((ctx: CanvasRenderingContext2D, v: View) => {
    const { t } = v, cam = film.cam(t);
    const paper = (pre: number[] | null = null, inkOnly = false) => {
      applyCam(ctx, v, cam, pre);
      if (!inkOnly) sheet(ctx, v);
      film.ink.draw(ctx, t);
      film.frame.draw(ctx, t);
      if (!inkOnly) plateTitle(ctx, v, t, "THE HONEYBEE.", "Apis mellifera", T.title);
    };
    const copper = () => drawCopperScene(ctx, v, cam, { ink: film.ink, tCut: Math.min(t, T.lift + 0.001), guide: film.guide, burin: { group: "ol0", lift: EASE.smooth(seg(t, T.lift, T.lift + 0.35)) } });
    if (t < T.peel[0]) copper();
    else if (t < T.peel[1]) drawPeel(ctx, v, seg(t, T.peel[0], T.peel[1]), { copper, paper: () => paper(), paperInk: (M) => paper(M, true) });
    else paper();
    if (t >= T.peel[0]) printVignette(ctx, v);
  }, [film]);

  return <PlateCanvas draw={draw} />;
};
export default D1;
