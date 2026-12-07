// 示范 D2：推近第一扇窗，骑士分三格举剑（8 fps 阶梯）；光带滑向第二扇窗，第一扇暗下、骑士定格，镜头跟着光平移。
import React from 'react';
import {
  GlassStage, SceneState, makeWindow, SUN, mixSun, clouds, key, ss, seg, lerp,
  useGlassTime, wideCam, INSCRIPTION_Y,
} from '../../kit/stained-glass';
import * as eastWindow from '../D1/props/eastWindow';

const W = makeWindow(4, true);

export default function D2() {
  const { t } = useGlassTime();
  const LX = W.LX;
  // 光带 2.6～3.8 秒从第一扇滑到第二扇，颜色清晨 → 正午
  const mv = ss(seg(t, 2.6, 3.8));
  const sun = mixSun(SUN.dawn, SUN.noon, mv);
  const sunU = lerp(LX[0], LX[1], mv);
  const cam = key<number[]>(t, [
    [0, wideCam(W)], [1.4, [LX[0], 190, 1.28]], [2.6, [LX[0], 180, 1.34]], [4.2, [LX[1], 200, 1.3]], [6, [LX[1], 196, 1.33]],
  ]) as [number, number, number];
  const state: SceneState = {
    ...sun, sunI: sun.sunI * clouds(t + 6), sunU, cam, time: t + 6,
    // 第一扇：1.5 秒举剑（三格），3.5 秒光离开后定格；第二扇：4.8 秒起赶路
    lancets: [eastWindow.paneI(t, 1.5, -1, 2.9), eastWindow.paneII(t, 4.2, 99), eastWindow.paneIII(t), eastWindow.paneIV()],
    floorMode: 1, floor: { camD: 2600, eyeH: 320 },
    inscription: [['东 窗 之 龙', 64, 0, 1]], gild: 0.85,
    sweep: [0, 900, key(t, [[0, 0.9], [1.4, 0.25]]), INSCRIPTION_Y],
  };
  return <GlassStage state={state} win={W} />;
}
