// 示范 D1：黑暗里一道刀口细的晨光照亮第一扇窗，骑士抬头；拉开到全景，刻字被一道扫光镀金。
import React from 'react';
import {
  GlassStage, SceneState, makeWindow, SUN, DARK, mixSun, clouds, key, ss, seg, lerp, eio,
  useGlassTime, wideCam, INSCRIPTION_Y,
} from '../../kit/stained-glass';
import * as eastWindow from './props/eastWindow';

const W = makeWindow(4, true);

export default function D1() {
  const { t } = useGlassTime();
  const LX = W.LX;
  // 光：0.5 秒刀口细光（宽 18 → 310，斜度 0.45 → 0.06，约 0.75 秒）
  const on = ss(seg(t, 0.5, 1.25));
  const sun = mixSun(DARK, SUN.dawn, ss(seg(t, 0.5, 0.56)));
  const bandW = key(t, [[0, 18], [0.5, 18, ss], [1.25, 310]]);
  const sunU = lerp(LX[0] - 140, LX[0], on);
  const skew = key(t, [[0, 0.45], [0.5, 0.45], [1.4, 0.06]]);
  // 镜头：低机位近景 → 3.0 秒起拉开到全景（2 秒，eio）
  const cam = key<number[]>(t, [[0, [LX[0], 236, 1.32]], [3.0, [LX[0], 214, 1.42]], [5.0, wideCam(W)]]) as [number, number, number];
  // 刻字扫光 4.4～6.0 秒
  const sw = seg(t, 4.4, 6.0);
  const state: SceneState = {
    ...sun, sunI: sun.sunI * clouds(t), roseI: lerp(0, SUN.dawn.roseI, ss(seg(t, 0.6, 1.6))),
    amb: key(t, [[0, 0.03], [0.6, 0.03], [1.8, 0.13]]),
    sunU, bandW, skew, cam, time: t,
    lancets: [eastWindow.paneI(t, 1e9, 2.0), eastWindow.paneII(t, 99, 99), eastWindow.paneIII(t), eastWindow.paneIV()],
    floorMode: 1, floor: { camD: 2600, eyeH: 320 },
    fade: key(t, [[0, 1], [0.35, 1], [0.6, 0]]),
    inscription: [['东 窗 之 龙', 64, 0, 1]],
    gild: key(t, [[0, 0], [4.4, 0], [5.8, 0.85]]),
    sweep: sw > 0 && sw < 1 ? [lerp(-1100, 1100, sw), 380, 1.9 * Math.sin(sw * Math.PI), INSCRIPTION_Y] : undefined,
  };
  return <GlassStage state={state} win={W} />;
}
