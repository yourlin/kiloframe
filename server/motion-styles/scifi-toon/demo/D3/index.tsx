// D3 马克杯世界：漩涡转场接进来，两人从门里吐出来（世界标签逐字打出）→ 搭档尖叫特写，关键字上镜头抖动 → 硬切天才冷脸特写，一个字，眨一下眼
import React from "react";
import {
  ToonShot, ToonCanvas, cam, portal, genius, sidekick, geniusPose, sidekickPose,
  mugWorld, umbrella, table, mugGuy, glassGuy, straw, swirlWipe, worldTag, popOpen, popClose,
  spit, talk, blinkAt, seg, q, Line,
} from "../../kit/scifi-toon";

const LINES: Line[] = [
  { from: 2.0, to: 4.3, who: "side" },
  { from: 5.0, to: 5.5, who: "genius" },
];
const SHAKE = 3.2;

const draw = (t: number) => {
  const tq = q(t);
  if (t < 1.9) {
    cam(960, 560, 1.0);
    mugWorld(t);
    umbrella(1420, 760, 0.9, "#3fb5a8"); table(1420, 900, 1.1);
    mugGuy(1230, 900, 0.75, t, { sip: 1, look: [0.5, 0], col: "#f3ecff" });
    glassGuy(1560, 752, 0.55, t, { level: 0.9 }); straw([1225, 818], [1552, 700]);
    umbrella(160, 740, 0.7, "#ffd23c");
    mugGuy(1780, 880, 0.6, t, { look: [-0.8, 0], col: "#d8f0ff", lid: 0.3 });
    portal(380, 560, 170, t, { open: t < 1.4 ? popOpen(t) : popClose(t - 1.4) });
    const v = spit(geniusPose(t, { x: 820, y: 1000, face: 1, holdR: "remote", armR: { h: [60, 80], bend: 40 }, holdL: "mug", armL: { h: [-10, 120], bend: -30 }, look: [0.7, 0] }), tq, 0.55, 0.95, [380, 560], 90);
    const gq = spit(sidekickPose(t, { x: 560, y: 1010, look: [0.8, -0.1], nerv: 1 }), tq, 0.7, 1.1, [380, 560], 80);
    if (gq) sidekick(gq);
    if (v) genius(v);
  } else if (t < 4.6) {
    // 尖叫特写：关键字上抖 0.5 秒，眼睛和嘴同时放大
    const hit = t > SHAKE;
    cam(560, 680, 2.2, 0, hit && t < SHAKE + 0.5 ? 10 : 0);
    mugWorld(t);
    const m = talk(t, LINES, "side", 2);
    sidekick(sidekickPose(t, {
      x: 560, y: 1010, look: [0.2, -0.1], nerv: 1.3, eyeS: hit ? 1.35 : 1.2, pupil: 2.2, sweat: t * 1.6,
      mouth: { o: Math.min(1, m.o * 1.35), w: m.w * 1.1, sm: -1 }, armR: { h: [130, -60], bend: -20 }, armL: { h: [-40, -110], bend: 30 },
      brow: 1.4, mouthS: hit ? 1.9 : 1.5,
    }));
  } else {
    // 冷脸：眼皮更低，只说一个字
    cam(840, 445, 2.35);
    mugWorld(t);
    genius(geniusPose(t, { x: 820, y: 1000, face: 1, holdR: "remote", armR: { h: [70, 40], bend: 40 }, holdL: "mug", armL: { h: [-10, 120], bend: -30 }, look: [0, 0], lid: 0.56, blink: blinkAt(tq, [4.75], 0.09) }, LINES, "genius"));
  }
  swirlWipe(t, 0, 0.2);
  worldTag(t, 0.62, "DIMENSION M-2", "COFFEE DRINKS YOU", { bg: "#ff8a3d" });
};

const D3: React.FC = () => (
  <ToonShot>
    <ToonCanvas draw={draw} />
  </ToonShot>
);
export default D3;
