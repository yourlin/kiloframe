// D3 英雄登场：武将偶碎步急上 → 小跳 → 下蹲 → 锣点上亮相定住（5 帧急推）→ 抬头望日 → 慢慢开弓（特写手、弓、脸）
// → 放箭，镜头沿箭甩到太阳 → 射中：那盏灯 0.35 秒内闪灭，金乌坠落、放大、变虚、消散。
import React, { useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import {
  PuppetShot, ShadowScreen, Lamp, Cam3, drawLand, drawSun, drawCrow, drawArcher, drawRods, archerNock, aimAt, mixPose,
  ARCHER_POSES, ARCHER_LEG, ArcherPose, groundY, place, flicker, lampSnuff, tremor, makeSwing, plumeBend, crashZoom, liftOff,
  lerp, seg, eo, E, back, clamp, clampCam, scaleOf, Vec2, DYE,
} from '../../kit/shadow-puppet';

const SUNS: [number, number, number][] = [[1450, 190, 0], [820, 150, 1], [1080, 105, 2], [1260, 290, 3], [1640, 110, 0], [1830, 250, 1], [960, 300, 2], [1180, 460, 3], [1560, 400, 1], [1750, 520, 2]];
const TARGET = 6;                      // 射哪一个太阳
const HX = 560, HY = groundY(560) - ARCHER_LEG + 10;
const T = { run1: 0.55, hop: 0.62, liang: 1.15, look: 1.7, ready: 2.2, draw0: 2.5, draw1: 3.8, rel: 4.1, hit: 4.4 };
const P = ARCHER_POSES;
const READY: ArcherPose = { ...P.liang, head: -0.42, bowT: [70, -40], drawT: [8, 70], hB: -0.3, legF: -0.26, legB: 0.22, rot: -0.03 };
const tgt: Vec2 = [SUNS[TARGET][0], SUNS[TARGET][1]];
const base = { x: HX, y: HY };

// 身体的表演（不含翎子惯性和手颤）
function act(t: number): ArcherPose {
  if (t < T.run1) {                                     // 碎步急上
    const u = t / T.run1, ph = t * 10.5;
    return { ...P.stride, x: lerp(120, HX - 50, u), y: HY - Math.abs(Math.sin(ph)) * 7, legF: -0.12 + 0.4 * Math.sin(ph), legB: 0.1 - 0.4 * Math.sin(ph), rot: 0.1 + 0.02 * Math.sin(ph * 2), drawT: [-50 + 18 * Math.sin(ph), 88], bowT: [66, 72 - 8 * Math.sin(ph)] };
  }
  if (t < T.hop + 0.35) {                               // 小跳
    const u = seg(t, T.run1, T.hop + 0.35);
    const p = mixPose({ ...P.stride, x: HX - 50, y: HY }, { ...P.stride, x: HX - 6, y: HY, legF: -0.5, legB: 0.1, rot: 0.02 }, u);
    return { ...p, y: p.y - Math.sin(u * Math.PI) * 38 };
  }
  if (t < T.liang) {                                    // 落地蹲 → 亮相（过冲）
    const crouch: ArcherPose = { ...READY, x: HX, y: HY + 10, rot: 0.12, head: 0.05, bowT: [50, 60], drawT: [0, 90], legF: -0.3, legB: 0.3 };
    return mixPose(mixPose({ ...P.stride, x: HX - 6, y: HY }, crouch, E(t, T.hop + 0.35, T.hop + 0.45)), { ...P.liang, ...base }, back(seg(t, T.liang - 0.15, T.liang), 1.4));
  }
  if (t < T.ready) return mixPose({ ...P.liang, ...base }, { ...P.liang, ...base, head: -0.46 }, E(t, T.look, T.look + 0.5));
  if (t < T.draw0) return mixPose({ ...P.liang, ...base, head: -0.46 }, { ...READY, ...base }, E(t, T.ready, T.draw0));
  if (t < T.rel) return mixPose({ ...READY, ...base, arrow: true }, aimAt(HX, HY, tgt, 1), E(t, T.draw0, T.draw1));
  const loose: ArcherPose = { ...P.draw, ...base, draw: 0, arrow: false, drawT: [-58, -34], bendF: -1, bowT: aimAt(HX, HY, tgt).bowT };
  return mixPose(aimAt(HX, HY, tgt, 1), loose, eo(seg(t, T.rel, T.rel + 0.1)));
}

export default function D3() {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const swing = useMemo(() => makeSwing((s) => { const p = act(s); return { a: p.rot + p.head, x: p.x }; }, 6.5), []);
  const pose = (s: number): ArcherPose => {
    const p = act(s), [f, l] = swing(s);
    const tens = s > T.draw1 - 0.3 && s < T.rel ? 1.8 : 1, tr = tremor(s, tens);
    return { ...p, x: p.x + tr.dx, y: p.y + tr.dy, rot: p.rot + tr.rot, legF: p.legF + l, legB: p.legB + l * 0.9, feat: plumeBend(f) };
  };
  const hp = pose(t);
  const lamps: Lamp[] = SUNS.map(([x, y], k) => [x, y - 10, flicker(t, k) * (k === TARGET ? lampSnuff(t, T.hit + 0.05) : 1), 0.95]);
  // 镜头：跟拍 1.15 → 锣点 5 帧急推到 1.95 → 开弓特写 2.35 → 沿箭甩到太阳
  const c = crashZoom(t, T.liang);
  const whip = E(t, T.rel + 0.02, T.rel + 0.26);
  let cam: Cam3 = t < T.liang ? [lerp(620, 780, eo(seg(t, 0, T.liang))), 610, 1.15] : [lerp(780, 640, c), lerp(610, 470, c), lerp(1.15, 1.95, c)];
  if (t >= T.draw0 - 0.3) {
    const u = E(t, T.draw0 - 0.3, T.draw0 + 0.4);
    const close: Cam3 = [lerp(640, 700, u), lerp(470, 450, u), lerp(1.95, lerp(2.35, 2.55, E(t, T.draw0, T.rel)), u)];
    cam = [lerp(close[0], tgt[0] - 60, whip), lerp(close[1], tgt[1] + 30, whip), lerp(close[2], 2.1, whip)];
  }
  cam = clampCam(cam, width, height);
  const nock0 = archerNock(pose(T.rel - 1 / 48));
  return (
    <PuppetShot>
      <ShadowScreen
        cam={cam}
        lamps={lamps}
        bloom={0.48}
        haze={2.4}
        draw={(g, C, { k }) => {
          drawLand(g, C, { burn: 1, flames: 1, t, river: 0, canopy: 0, bare: 1 });
          SUNS.forEach(([x, y, v], s) => {
            const M = place(C, x + (s === TARGET && t > T.hit ? Math.sin(seg(t, T.hit, T.hit + 0.12) * 30) * 6 * (1 - seg(t, T.hit, T.hit + 0.12)) : 0), y + Math.sin(t * 0.8 + s) * 4, 0.95);
            if (s !== TARGET || t < T.hit) { drawSun(g, M, { v, rot: t * 0.05 * (s % 2 ? 1 : -1) + s }); return; }
            const L = liftOff(t, T.hit + 0.08, 0.87);       // 被射中：盘离幕
            if (L.alpha <= 0.01) return;
            drawSun(g, place(C, x, y + L.dy, 0.95 * L.scale), { v, rot: s, blur: L.blur * k, alpha: L.alpha, noCrow: true });
          });
          // 飞行中的箭（带三道残影）
          if (t >= T.rel && t <= T.hit) {
            const u = (t - T.rel) / (T.hit - T.rel), a = Math.atan2(tgt[1] - nock0[1], tgt[0] - nock0[0]);
            for (let gh = 0; gh < 4; gh++) {
              const uu = clamp(u - gh * 0.06), x = lerp(nock0[0], tgt[0], uu), y = lerp(nock0[1], tgt[1], uu) - Math.sin(uu * Math.PI) * 18;
              g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = gh ? 0.25 / gh : 1;
              g.setTransform(C[0] * Math.cos(a), C[0] * Math.sin(a), -C[0] * Math.sin(a), C[0] * Math.cos(a), C[0] * x + C[4], C[3] * y + C[5]);
              g.strokeStyle = '#4a2612'; g.lineWidth = 3.2; g.beginPath(); g.moveTo(-150, 0); g.lineTo(0, 0); g.stroke();
              g.fillStyle = DYE.ink; g.beginPath(); g.moveTo(12, 0); g.lineTo(-2, -5); g.lineTo(-2, 5); g.closePath(); g.fill();
              g.fillStyle = DYE.red; g.beginPath(); g.moveTo(-150, 0); g.lineTo(-128, -6); g.lineTo(-122, 0); g.lineTo(-128, 6); g.closePath(); g.fill(); g.restore();
            }
          }
          // 弓箭手 + 三根操纵杆
          const r = drawArcher(g, C, hp);
          const kk = scaleOf(C);
          drawRods(g, r.rods, r.rods.map((q, j) => [q[0] - (140 - j * 40) * kk, q[1] + 700 * kk] as Vec2), 2.4 * kk, 0.7);
          // 坠落的金乌：翻滚、放大、变虚、消散
          if (t > T.hit && t < T.hit + 1.4) {
            const u = t - T.hit, w = seg(t, T.hit + 0.15, T.hit + 1.3);
            const cx = tgt[0] - u * 60, cy = tgt[1] + 60 * u + 520 * u * u, rot = -u * 3.2, sc = 1.1 * (1 + w * 1.1);
            drawCrow(g, [C[0] * sc * Math.cos(rot), C[3] * sc * Math.sin(rot), -C[0] * sc * Math.sin(rot), C[3] * sc * Math.cos(rot), C[0] * cx + C[4], C[3] * cy + C[5]], w * 24 * k, 1 - w * w * w);
          }
        }}
      />
    </PuppetShot>
  );
}
