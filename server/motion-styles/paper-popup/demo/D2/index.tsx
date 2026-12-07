// 示范 D2（宣传）：书桌上的立体书翻开，封面立成背景，小镇由后往前弹起，闪光升起，章节吊牌落下报出活动名。
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import {
  PopupShot, PopupStage, PopupBook, SPREAD, Popper, HangingCard, PaperParticles, ChapterSign,
  ART, art, popDelay, camTrack, LIGHTS, mixLights, eio, seg,
} from '../../kit/paper-popup';

const OPEN0 = 0.4, OPEN1 = 2.6, RISE = OPEN1 - 0.3;
const cam = camTrack([
  [0, 0.3, 0.32, 0.95, -0.02, 0.06, 0.16, 32, 3.0],
  [2.4, 0.08, 0.3, 0.78, 0.0, 0.08, 0.12, 30, 2.8],
  [4.5, 0.0, 0.16, 0.6, 0.0, 0.08, 0.1, 30, 2.2],
  [7, -0.02, 0.12, 0.54, -0.02, 0.07, 0.1, 30, 2.2],
]);

export default function D2() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps;
  const open = eio(seg(t, OPEN0, OPEN1));
  const L = mixLights(LIGHTS.room, LIGHTS.day, seg(t, OPEN0 + 0.4, OPEN1 + 1.5));
  const P = (key: string, make: () => ReturnType<typeof ART.hill>, x: number, z: number, extra: Record<string, number> = {}) => (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <Popper key={key} item={art(key, make)} x={x} z={z} rise={RISE + popDelay(z) * 0.6} {...extra} />
  );
  return (
    <PopupShot>
      <PopupStage camera={cam(t)} lights={L} room={{ mug: true, pencil: true }} post={{ bloom: 0.22 + seg(t, OPEN0, OPEN0 + 1) * (1 - seg(t, OPEN1 + 0.5, OPEN1 + 2)) * 0.15 }}>
        <PopupBook open={open} spread={SPREAD.meadow()} cover={{ title: ['小镇', '图书节'], tagline: '纸上的周末' }}
          backdrop={<>
            <HangingCard item={art('cloud1', () => ART.cloud(0.06, 1))} x={-0.12} y={0.205} drop={RISE + 0.5} threads={[-0.009, 0.012]} />
            <HangingCard item={art('cloud2', () => ART.cloud(0.05, 2))} x={0.13} y={0.225} drop={RISE + 0.7} threads={[-0.008, 0.01]} />
          </>}>
          {P('hill-a', () => ART.hill(0.24, 0.075, '#b5e39a', '#93cc78', 11, { bumps: 2 }), -0.12, 0.014)}
          {P('hill-b', () => ART.hill(0.26, 0.085, '#a9dd8c', '#88c46c', 12, { bumps: 3 }), 0.09, 0.016)}
          {P('hill-c', () => ART.hill(0.2, 0.05, '#8fd06e', '#6fb553', 13, { bumps: 2, dots: ['#fff', '#ffe066'] }), -0.15, 0.045)}
          {P('tree-a', () => ART.lolliTree(0.065, '#5cbf4a', '#3f9934', 21), -0.03, 0.058, { sway: 0.03 })}
          {P('pine-a', () => ART.pine(0.07, '#3f9f5a', '#2e7c45', 23), 0.175, 0.06, { sway: 0.02 })}
          {P('house', () => ART.mushHouse(0.078), -0.11, 0.085)}
          {P('house2', () => ART.mushHouse(0.06), 0.1, 0.09)}
          {P('sign', () => ART.sign(0.04, '图书节'), 0.0, 0.118)}
          {P('fence', () => ART.fence(0.06, 0.016), -0.05, 0.1)}
          {[0, 1, 2, 3, 4, 5, 6].map((i) => P(`flower${i}`, () => ART.flower(0.018, ['#ff7aa8', '#ffd23f', '#ffffff', '#b58cff'][i % 4], i), -0.17 + i * 0.055, 0.21 + (i % 2) * 0.02, { sway: 0.08 }))}
          <PaperParticles kind="sparkle" at={[0, 0.005, 0.15]} t0={OPEN0 + 0.6} dur={2.8} />
        </PopupBook>
      </PopupStage>
      <ChapterSign t0={4.2} t1={6.6} ribbon="本周六开幕" title="小镇图书节" sub="翻开一本书，走进一座城" />
    </PopupShot>
  );
}
