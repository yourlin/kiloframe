// 示范 D3：正午第二扇窗里骑士一步一格地赶路、鸽子飞过；光带移到第三扇（午后金黄），
// 镜头顺着光束摇到地面，俯拍石板上的彩色光斑，缠斗在光斑里上演（交锋落在拍点上）。
import React from 'react';
import {
  GlassStage, SceneState, makeWindow, SUN, mixSun, clouds, key, ss, seg, lerp,
  useGlassTime,
} from '../../kit/stained-glass';
import * as eastWindow from '../D1/props/eastWindow';

const W = makeWindow(4, true);

export default function D3() {
  const { t } = useGlassTime();
  const LX = W.LX;
  const mv = ss(seg(t, 1.6, 2.4));
  const sun = mixSun(SUN.noon, SUN.afternoon, mv);
  const sunU = lerp(LX[1], LX[2], mv);
  // 光斑随太阳西沉越拉越长
  const sz = key(t, [[0, SUN.noon.sz], [1.6, SUN.noon.sz], [3.2, 1.05, ss], [6, 1.6]]);
  const top = t >= 3.2;
  const cam = key<number[]>(t, [[0, [LX[1], 200, 1.3]], [1.6, [LX[1], 190, 1.36]], [2.4, [LX[2], 220, 1.3]], [3.2, [LX[2] - 120, 1180, 0.8]]]) as [number, number, number];
  const beats = [3.75, 4.5, 5.25];
  const state: SceneState = {
    ...sun, sz, sunI: sun.sunI * clouds(t + 12), sunU, cam, time: t + 12,
    lancets: [eastWindow.paneI(t, -1, -1), eastWindow.paneII(t, -1.1, 1.9, [0.2, 2.2]), eastWindow.paneIII(t, beats), eastWindow.paneIV()],
    floorMode: top ? 2 : 1, floor: { camD: 2600, eyeH: 320 },
    inscription: [['东 窗 之 龙', 64, 0, 1]], gild: 0.85,
  };
  if (top) {
    const z = key(t, [[3.2, 1.3], [6, 1.12]]), zc = key<number[]>(t, [[3.2, [60, 780]], [6, [100, 900]]]);
    Object.assign(state, { topCam: [zc[0], zc[1], z], pm: [-900, 150, 1500, 2300], pmBlur: 2, patchK: 3.0, amb: 0.2, vign: 0.5, bloom: 0.65, thr: 0.45 });
  }
  return <GlassStage state={state} win={W} />;
}
