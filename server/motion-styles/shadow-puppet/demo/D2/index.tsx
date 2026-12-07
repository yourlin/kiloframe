// D2 灾难：十盏灯全亮（十个太阳），镜头从太阳摇下到大地，再横摇 1.55 倍扫过整片焦土：
// 河被揭走、树冠揭下只剩焦枝、裂纹由细变宽烧穿地面条、火焰皮件插在杆上按 12 fps 抖动，热浪扭曲。
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { PuppetShot, ShadowScreen, Lamp, Cam3, drawLand, drawSun, place, flicker, lerp, eio, E, seg, clampCam } from '../../kit/shadow-puppet';

const SUNS: [number, number, number][] = [[1450, 190, 0], [820, 150, 1], [1080, 105, 2], [1260, 290, 3], [1640, 110, 0], [1830, 250, 1], [960, 300, 2], [1180, 460, 3], [1560, 400, 1], [1750, 520, 2]];

export default function D2() {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const lamps: Lamp[] = SUNS.map(([x, y], k) => [x, y - 10, flicker(t, k), 0.95]);
  // 先摇下（太阳 → 大地），再横摇
  const down = E(t, 0.6, 2.4), pan = eio(seg(t, 1.6, 5.4));
  const cam = clampCam([lerp(1150, lerp(1480, 470, pan), down), lerp(260, lerp(760, 720, pan), down), lerp(1.6, 1.55, down)] as Cam3, width, height);
  const burn = E(t, 0.4, 4.6);
  return (
    <PuppetShot>
      <ShadowScreen
        cam={cam}
        lamps={lamps}
        bloom={0.48}
        haze={3.2 * E(t, 0, 1.6)}
        draw={(g, C, { k }) => {
          drawLand(g, C, { burn, flames: E(t, 1.2, 2.4), t, river: 1 - E(t, 0.6, 2.2), canopy: 1 - E(t, 2.6, 3.5), canopyLift: E(t, 2.6, 3.5), bare: t > 3.05 ? 1 : 0 });
          SUNS.forEach(([x, y, v], s) => {
            drawSun(g, place(C, x, y + Math.sin(t * 0.8 + s) * 4, 0.95), { v, rot: t * 0.05 * (s % 2 ? 1 : -1) + s });
          });
          void k;
        }}
      />
    </PuppetShot>
  );
}
