// 示范 D1（故事 / 讲解）：海面跨页。五层波浪由后往前弹起、左右错动，小船载着纸人驶过，纸飞机绕船飞，鲸鱼冒出来喷彩纸。
import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import {
  PopupShot, PopupStage, PopupBook, SPREAD, Popper, PaperBoat, PaperKid, PaperPlane, PaperWhale, PaperParticles, SpeechBubble,
  ART, art, popDelay, camTrack, projectStage, whaleSpoutY, LIGHTS, SPREADS, back, seg, ss, lerp, blinkAt,
} from '../../kit/paper-popup';

const WZ = [0.03, 0.075, 0.115, 0.175, 0.235];
const WH = [0.03, 0.026, 0.022, 0.016, 0.012];
// 旧示范片第三章的机位和时间（镜头内 0 秒 = 原片 77 秒）
const cam = camTrack([
  [0, -0.06, 0.1, 0.44, -0.06, 0.035, 0.13, 30, 2.2],
  [0.5, -0.05, 0.1, 0.44, -0.05, 0.035, 0.13, 30, 2.2],
  [2.0, -0.02, 0.1, 0.46, -0.01, 0.04, 0.1, 30, 2.2],
  [3.4, -0.012, 0.102, 0.47, -0.005, 0.05, 0.095, 30, 2.2],
  [4.8, 0.0, 0.11, 0.5, 0.0, 0.09, 0.08, 30, 2.0],
  [6, 0.03, 0.105, 0.47, 0.03, 0.06, 0.11, 30, 2.1],
]);

export default function D1() {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = f / fps;
  const c = cam(t);
  const bx = lerp(-0.13, 0.11, seg(t, -2.4, 10));
  const by = -0.006 + Math.sin(t * 2.3) * 0.0015;
  const roll = Math.sin(t * 1.9) * 0.06;
  const wy = lerp(-0.06, 0.006, back(seg(t, 1.2, 1.9), 1.4)) - ss(seg(t, 4.3, 5.2)) * 0.05;
  const spout: [number, number, number] = [-0.007, wy + whaleSpoutY(), 0.052];
  const head = projectStage(c, width, height, [bx + 0.008, by + 0.019 + 0.036, 0.1395]);
  return (
    <PopupShot>
      <PopupStage camera={c} lights={LIGHTS.day} room={{ mug: true }}>
        <PopupBook open={1} spread={SPREAD.sea()}>
          <Popper item={art('island-l', () => ART.island(0.07))} x={0.15} z={0.016} rise={0.1 + popDelay(0.016) * 0.4} />
          <Popper item={art('island-s', () => ART.island(0.045))} x={-0.17} z={0.014} rise={0.1 + popDelay(0.014) * 0.4} />
          {WZ.map((z, k) => (
            <Popper key={k} z={z} x={0} dir={1}
              item={art(`wave${k}`, () => ART.waveStrip(0.5, WH[k], SPREADS.sea.waves[k], SPREADS.sea.wavesDark[k], 60 + k, 16))}
              rise={0.1 + popDelay(z) * 0.4}
              offset={[Math.sin(t * 1.7 + k * 1.3) * 0.008 * (k % 2 ? -1 : 1), Math.sin(t * 2.3 + k) * 0.0012]} />
          ))}
          <PaperWhale position={[0, wy, 0.052]} happy={t > 2.2} roll={Math.sin(t * 2) * 0.03} />
          <PaperParticles kind="confetti" at={spout} t0={2.0} dur={1.6} />
          {/* 纸飞机绕着小船飞（每秒 1.3 弧度） */}
          <PaperPlane position={[bx + Math.cos((t + 77) * 1.3) * 0.035, 0.055 + Math.sin(t * 2.1) * 0.006, 0.135 + Math.sin((t + 77) * 1.3) * 0.02]} yaw={-(t + 77) * 1.3 - Math.PI / 2} roll={-0.35} blink={blinkAt(t, 1.1)} />
          <PaperBoat position={[bx, by, 0.14]} roll={roll}>
            <PaperKid position={[0.008, 0.019, -0.0005]} pose={{ armL: 1.6, armR: 0.3, eyes: t > 2.2 ? 'wide' : 'open', mouth: t > 2.2 ? 'open' : 'smile', blink: blinkAt(t) }} shadow={false} />
          </PaperBoat>
        </PopupBook>
      </PopupStage>
      <SpeechBubble at={head} t0={3.6} t1={5.6} text="哇，彩色的喷泉！" cps={14} />
    </PopupShot>
  );
}
