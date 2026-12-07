// D2 · 栈桥上交接提灯（中高 3/4、几乎不动）：长者用点火棒点亮提灯，两人的影子甩到木板上，对话框打字；
// 黑场切到夜林：高位 3/4 横移跟拍，相机略领先，主角提灯沿小径走，近景蕨类糊成暗影。
import React from "react";
import { Sequence, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HD2DShot, HD2DStage, DialogBox, FadeBlack, harborSet, forestSet, track, monotone, stepFrame, fitFov, World } from "../../kit/hd-2d";

const CUT = 4.55; // 切到夜林的时刻（秒）
const LIGHT = 0.8; // 提灯点亮的时刻

const buildPier = (): World => {
  const H = harborSet();
  const W0 = H.W0;
  const camP = track([[0, [W0.x + 1.3, 5.6, 9.6]], [CUT, [W0.x + 1.0, 5.3, 9.0]]]);
  const camL = track([[0, [W0.x + 0.7, 0.75, 0.1]], [CUT, [W0.x + 0.6, 0.78, 0.18]]]);
  const KX = W0.x + 0.85;
  const focusPt = new THREE.Vector3(W0.x + 0.4, 0.8, W0.z);
  return {
    scene: H.scene,
    update({ t, cam, post, aspect }) {
      cam.position.set(...camP(t));
      cam.fov = fitFov(30, aspect);
      cam.lookAt(new THREE.Vector3(...camL(t)));
      H.LH.update(t, cam, 0, 0);
      H.ambient(t, cam, 0);
      // 人物调度：姿势是数据，换姿势直接切
      const blink8 = Math.floor(t * 8);
      let wf = "emptyLow";
      let kf = "idle0";
      if (t < LIGHT - 0.5) wf = "emptyLow";
      else if (t < LIGHT) [wf, kf] = ["upE", "taper"]; // 举起空灯
      else if (t < LIGHT + 1.1) [wf, kf] = ["up", "taper"]; // 点亮
      else {
        wf = blink8 % 29 === 3 ? "blink" : stepFrame(t, ["idle0", "idle1"], 1.4);
        kf = t < LIGHT + 1.6 ? "give" : blink8 % 24 === 0 ? "blink" : stepFrame(t, ["idle0", "idle1"], 1.5);
      }
      H.hero.root.position.set(W0.x, 0, W0.z);
      H.hero.frame(wf);
      H.hero.face(cam);
      H.elder.root.position.set(KX, 0, W0.z - 0.05);
      H.elder.frame(kf);
      H.elder.face(cam, true);
      const lit = t < LIGHT ? 0 : Math.min(1, (t - LIGHT) / 0.25);
      const flare = t > LIGHT && t < LIGHT + 0.5 ? 1 - (t - LIGHT) / 0.5 : 0;
      H.carried.place(H.hero, wf, cam, t, lit, { flare, fill: 1.8 });
      H.tip.material.opacity = kf === "taper" ? 0.9 : 0;
      H.tip.position.set(KX - 16 / 30, (50 - 19) / 30, W0.z);
      post.focus = cam.position.distanceTo(focusPt);
      post.aper = 300;
    },
  };
};

const buildForest = (): World => {
  const F = forestSet();
  const T0 = 0;
  const SPEED = 1.15;
  const X0 = -6.2;
  const wxAt = (t: number) => X0 + SPEED * (t - T0);
  const lookX = monotone([[0, wxAt(0) + 2.4], [3, wxAt(3) + 1.1], [7.3, wxAt(7.3) + 0.9], [10, 3.95]]);
  const fp = new THREE.Vector3();
  return {
    scene: F.scene,
    update({ t, cam, post, aspect }) {
      const wx = wxAt(t);
      const wz = F.pathZ(wx) * 0.9;
      const lx = lookX(t);
      cam.fov = fitFov(30, aspect);
      cam.position.set(lx + 0.7, 6.3, wz * 0.2 + 12.2);
      cam.lookAt(lx, 0.75, wz * 0.3 - 0.2);
      const fr = stepFrame(t, ["w0", "w1", "w2", "w3"], 9);
      F.hero.root.position.set(wx, 0, wz);
      F.hero.frame(fr);
      F.hero.face(cam);
      F.carried.place(F.hero, fr, cam, t, 1);
      F.ambient(t, cam);
      post.exposure = 1.2;
      post.bloom.strength = 0.6;
      post.bloom.threshold = 0.8;
      post.vig.amt = 0.72;
      post.vig.warm = 0;
      post.focus = cam.position.distanceTo(fp.set(wx, 0.7, wz));
      post.aper = 380;
      post.maxCoc = 24;
    },
  };
};

const D2: React.FC = () => {
  const { fps } = useVideoConfig();
  const cut = Math.round(CUT * fps);
  return (
    <HD2DShot>
      <Sequence durationInFrames={cut} layout="absolute-fill">
        <HD2DStage build={buildPier} tilt={false} />
        <DialogBox name="守灯老人" text="拿着这最后一簇火。护好它，别让风抢走。" from={1.4} to={CUT - 0.1} textStart={1.6} speak={2.2} />
      </Sequence>
      <Sequence from={cut} layout="absolute-fill">
        <HD2DStage build={buildForest} tilt={false} />
      </Sequence>
      <FadeBlack cuts={[[CUT, 0.3, 0.5]]} />
    </HD2DShot>
  );
};
export default D2;
