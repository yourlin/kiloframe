// D1 开场：暗场里划火柴点亮第一盏灯 → 镂空片名牌由两根杆托上幕布、定住、揭下 → 景片现出，九盏灯接连亮起，幕布越来越白。
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import {
  PuppetShot, ShadowScreen, Lamp, Cam3, drawLand, drawSun, drawFrame, drawAudience, drawRods, plaque, place, setT, drawPiece,
  lampFlare, matchGlow, flicker, onCloth, clamp, lerp, eio, eo, seg, E, Vec2,
} from '../../kit/shadow-puppet';

// 十个太阳 = 十盏灯的位置（幕布坐标）；[0] 是开场第一盏
const SUNS: [number, number, number][] = [[1450, 190, 0], [820, 150, 1], [1080, 105, 2], [1260, 290, 3], [1640, 110, 0], [1830, 250, 1], [960, 300, 2], [1180, 460, 3], [1560, 400, 1], [1750, 520, 2]];
const T = { match: 0.45, on: 0.7, titleIn: 1.1, titleSet: 2.1, titleOut: 3.3, land: 3.2, sun0: 3.6, flares: [3.95, 4.25, 4.5, 4.7, 4.85, 4.97, 5.07, 5.15, 5.22] };
const TITLE = [
  { text: '后羿射日', size: 150, y: -40, ls: 30 },
  { text: '一 出 皮 影 戏', size: 46, y: 118, ls: 10, weight: 700 },
];

const lampI = (k: number, t: number) => {
  if (k === 0) return t < T.on ? matchGlow(t, T.match, T.on) : lampFlare(t, T.on, 0.45, 0.35) * flicker(t, 0);
  return lampFlare(t, T.flares[k - 1]) * flicker(t, k);
};

export default function D1() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const lamps: Lamp[] = SUNS.map(([x, y], k) => [x, y - 10, lampI(k, t), 0.95]);
  const n = lamps.reduce((a, l) => a + l[2], 0);
  const cam: Cam3 = [960, lerp(560, 540, E(t, 3.6, 5.4)), t < 3.6 ? lerp(0.72, 0.8, eio(seg(t, 0, 3.6))) : lerp(0.8, 1.0, E(t, 3.6, 5.6))];
  return (
    <PuppetShot>
      <ShadowScreen
        cam={cam}
        lamps={lamps}
        bloom={t < T.on + 0.3 ? 0.5 : 0.28 + 0.2 * clamp((n - 1) / 9)}
        draw={(g, C, { k }) => {
          // 景片：片名揭下时一起现出
          if (t >= T.land) { g.save(); g.globalAlpha = eo(seg(t, T.land, T.land + 0.6)); drawLand(g, C, { t }); g.restore(); }
          // 太阳：每盏灯亮起时按上幕布
          SUNS.forEach(([x, y, v], s) => {
            const ta = s === 0 ? T.sun0 : T.flares[s - 1];
            if (t < ta) return;
            const L = onCloth(t, ta);
            const sc = 0.95 * L.scale, dy = Math.sin(t * 0.8 + s) * 4;
            drawSun(g, place(C, x, y + dy, sc), { v, rot: t * 0.05 * (s % 2 ? 1 : -1) + s, blur: L.blur * k, alpha: L.alpha });
          });
          // 片名牌：两根杆从下面托上来，定住，揭下离幕
          if (t >= T.titleIn && t < T.titleOut + 0.9) {
            const up = eo(seg(t, T.titleIn, T.titleSet)), off = seg(t, T.titleOut, T.titleOut + 0.8);
            const sc = 1.18 * (1 + off * off * off * 0.7), y = lerp(1300, 500, up) - off * 30;
            const P = plaque(1180, 380, TITLE, '皮影');
            g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 1 - off * off * off; if (off > 0) g.filter = `blur(${off * 30 * k}px)`;
            setT(g, place(C, 960, y, sc)); drawPiece(g, P); g.restore();
            if (off < 0.3) {
              const r: Vec2[] = [[-450, 180], [450, 180]].map(([a, b]) => [C[0] * (960 + a) + C[4], C[3] * (y + b) + C[5]] as Vec2);
              drawRods(g, r, r.map((q) => [q[0] - 60 * k, q[1] + 900] as Vec2), 2.4 * k, 0.6);
            }
          }
        }}
        front={(g, C) => {
          if (cam[2] < 1.02) drawFrame(g, C, clamp(n, 0, 3) / 1.5);
          drawAudience(g, 1 - E(t, 4.2, 5.4), t);
        }}
      />
    </PuppetShot>
  );
}
