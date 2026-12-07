// 示范 D3（讲解）：昼夜交替的拉片机关。纸人走过草地，木棍太阳升起又落下，天空翻板一片片翻成夜晚，月亮吊线落下。
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import {
  PopupShot, PopupStage, PopupBook, SPREAD, PAGES, Popper, StickProp, SkySlats, HangingCard, PaperKid,
  ART, art, camTrack, LIGHTS, mixLights, walkPose, blinkAt, seg, ss, back,
} from '../../kit/paper-popup';

const cam = camTrack([
  [0, -0.09, 0.075, 0.42, -0.07, 0.05, 0.12, 30, 2.4],
  [3.2, -0.02, 0.09, 0.47, -0.01, 0.07, 0.11, 30, 2.2],
  [6, 0.02, 0.12, 0.56, 0.0, 0.09, 0.1, 30, 2.0],
]);

export default function D3() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps;
  const dusk = seg(t, 2.6, 3.6), night = seg(t, 3.6, 4.4);
  const L = mixLights(mixLights(LIGHTS.day, LIGHTS.dusk, dusk), LIGHTS.night, night);
  const sunH = back(seg(t, 0.2, 1.4), 1.4) - ss(seg(t, 2.6, 3.6));
  const w = seg(t, 0.3, 3.3), moving = w > 0 && w < 1;
  const { pose, bounce } = walkPose(w * 0.12, moving);
  return (
    <PopupShot>
      <PopupStage camera={cam(t)} lights={L}>
        <PopupBook open={1} spread={SPREAD.meadow()}
          backdrop={<>
            <SkySlats front={PAGES.meadowSky()} backImg={PAGES.nightSky()} flipAt={3.6} />
            <HangingCard item={art('moon', () => ART.moon(0.018))} x={-0.1} y={0.17} z={0.025} drop={4.5} threads={[0.005]} />
            {[0, 1, 2, 3, 4].map((i) => (
              <HangingCard key={i} item={art(`star${i}`, () => ART.star(0.005 + (i % 3) * 0.0015))} x={-0.02 + i * 0.045} y={0.19 + (i % 2) * 0.04} z={0.02} drop={4.9 + i * 0.12} len={0.25} />
            ))}
          </>}>
          <Popper item={art('hill-a', () => ART.hill(0.24, 0.075, '#b5e39a', '#93cc78', 11, { bumps: 2 }))} x={-0.12} z={0.014} rise={-1} />
          <Popper item={art('hill-b', () => ART.hill(0.26, 0.085, '#a9dd8c', '#88c46c', 12, { bumps: 3 }))} x={0.09} z={0.016} rise={-1} />
          <StickProp item={art('sun', () => ART.sunOnStick(0.02, 0.085))} x={0.06} z={0.008} height={sunH} />
          <Popper item={art('tree-a', () => ART.lolliTree(0.065, '#5cbf4a', '#3f9934', 21))} x={-0.03} z={0.058} rise={-1} sway={0.03} />
          <Popper item={art('house', () => ART.mushHouse(0.078))} x={-0.13} z={0.085} rise={-1} />
          <Popper item={art('bush-a', () => ART.bush(0.07, 0.03, '#4fae4c', '#3a8a3a', 31, '#e8413a'))} x={0.15} z={0.2} rise={-1} />
          <PaperKid position={[-0.1 + w * 0.12, bounce, 0.15]} pose={{ ...pose, eyes: night > 0.5 ? 'wide' : 'open', mouth: night > 0.5 ? 'o' : 'smile', blink: blinkAt(t), look: [0.6, night > 0.5 ? -0.8 : 0] }} />
        </PopupBook>
      </PopupStage>
    </PopupShot>
  );
}
