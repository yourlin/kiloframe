// D2 穿越：实验室里传送门弹开（镜头抖一下、整屏泛绿）→ 搭档吓得往后蹦，两人被吸进门 → 冲进门的急推 → 全屏漩涡转场
// → 果冻世界：两人从门里吐出来、落地挤压，左上角世界标签逐字打出 → 吧台镜头，独眼店员把一杯"咖啡"滑过来
import React from "react";
import {
  ToonShot, ToonCanvas, cam, lab, portal, genius, sidekick, geniusPose, sidekickPose,
  jelly, jellyCounter, blobby, jellyCup, swirlWipe, worldTag, popOpen, popClose,
  walk, legsWalk, sucked, spit, shakeAt, seg, eo, ei, lerp, q, Line,
} from "../../kit/scifi-toon";

const LINES: Line[] = [{ from: 4.0, to: 4.9, who: "genius" }];
const BURST = 0.15, WIPE = 1.7;

const draw = (t: number) => {
  const tq = q(t);
  if (t < 1.45) {
    cam(960, 540, lerp(1.02, 1.08, seg(t, 0, 1.45)), 0, shakeAt(t, BURST, 14, 0.45));
    lab(t, { green: seg(t, BURST, BURST + 0.2) });
    portal(960, 610, 250, t, { open: t < BURST ? 0 : popOpen(t - BURST) });
    // 搭档吓一跳往后蹦，然后跳进门
    const hop = seg(tq, BURST + 0.05, BURST + 0.45), inAir = hop > 0 && hop < 1;
    let gp = sidekickPose(t, {
      x: 560 - eo(hop) * 60, y: 900 - Math.sin(hop * Math.PI) * 70, nerv: 1, look: [0.7, 0], sweat: t * 1.3, eyeS: 1.15, pupil: 2.6,
      armR: inAir ? { h: [50, -120], bend: 30 } : { h: [-40, 60], bend: 20 }, armL: inAir ? { h: [-50, -120], bend: -30 } : { h: [40, 60], bend: -20 },
    });
    const jump = 1.0;
    if (tq >= jump) {
      const u = seg(tq, jump, jump + 0.3);
      gp = { ...gp, x: lerp(500, 960, u), y: 900 - Math.sin(u * Math.PI) * 180, lean: 0.6, sq: 1.2, armR: { h: [80, -60], bend: 20 }, armL: { h: [60, -80], bend: -20 } };
      gp = sucked(gp, t, jump + 0.15, jump + 0.33, 960, 610);
    }
    // 天才：面无表情地走进门
    let vp = geniusPose(t, { x: 1360, holdR: "remote", armR: { h: [60, 60], bend: 40 }, holdL: "mug", armL: { h: [-10, 120], bend: -30 }, look: [0.4, 0.1] });
    const vIn = 1.1;
    if (tq > vIn - 0.6) { const walking = tq < vIn + 0.1; vp.x = walk(tq, vIn - 0.6, vIn + 0.1, 1360, 1080); [vp.legL, vp.legR] = legsWalk(tq, walking, 18); }
    vp = sucked(vp, t, vIn + 0.1, vIn + 0.33, 960, 610);
    if (tq < vIn + 0.33) genius(vp);
    if (tq < jump + 0.33) sidekick(gp);
  } else if (t < WIPE) {
    // 冲进门的急推（easeIn，0.25 秒推到 7 倍）
    cam(960, 610, lerp(1.08, 7, ei(seg(t, 1.45, WIPE))));
    lab(t, { green: 1 });
    portal(960, 610, 250, t);
  } else if (t < 3.6) {
    cam(960, 560, 1.0);
    jelly(t);
    blobby(1160, 700, 0.95, t, { look: [-0.6, 0.4] });
    jellyCounter(t);
    const close = 3.25;
    portal(300, 330, 150, t, { open: t < close ? popOpen(t - WIPE) : popClose(t - close) });
    const v = spit(geniusPose(t, { x: 720, y: 1010, face: 1, holdR: "remote", armR: { h: [60, 80], bend: 40 }, holdL: "mug", armL: { h: [-10, 120], bend: -30 }, look: [0.6, 0.1] }), tq, 1.9, 2.35, [300, 330], 120);
    const gq = spit(sidekickPose(t, { x: 430, y: 1010, look: [0.3, -0.2], nerv: 1, eyeS: 1.1 }), tq, 2.15, 2.63, [300, 330], 90);
    if (gq) { const w = seg(t, 2.63, 3.83); gq.sq = gq.sq * (1 + Math.sin(w * 40) * 0.06 * (1 - w)); sidekick(gq); }
    if (v) genius(v);
  } else {
    cam(930, 560, 1.18);
    jelly(t);
    const glorp = 4.6, gl = seg(tq, glorp - 0.1, glorp + 0.35);
    blobby(1160, 700, 0.95, t, { look: [-0.7, 0.3], o: Math.sin(gl * Math.PI) });
    jellyCounter(t);
    const su = eo(seg(tq, 4.67, 5.1));
    if (tq >= 4.67) jellyCup(lerp(1040, 830, su), 700, 0.42, t);
    genius(geniusPose(t, { x: 640, y: 1030, face: 1, holdR: "remote", armR: { h: [40, 110], bend: 40 }, holdL: "mug", armL: { h: [60, 60], bend: -30 }, look: [0.8, -0.1], lid: 0.5 }, LINES));
    sidekick(sidekickPose(t, { x: 360, y: 1040, look: [0.8, -0.3], nerv: 0.8, sweat: t, eyeS: 1.08 }));
  }
  swirlWipe(t, WIPE, 0.2);
  if (t >= WIPE) worldTag(t, 2.05, "DIMENSION J-9", "EVERYTHING IS JELLY", { bg: "#ff4f9a" });
};

const D2: React.FC = () => (
  <ToonShot>
    <ToonCanvas draw={draw} />
  </ToonShot>
);
export default D2;
