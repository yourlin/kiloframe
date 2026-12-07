// D1 · 章节卡 → 夜港大全景：极高极远慢推，移轴清晰带固定在 34% 高度；远处灯塔闪两下后熄灭。
import React from "react";
import { Sequence, useVideoConfig } from "remotion";
import * as THREE from "three";
import { HD2DShot, HD2DStage, ChapterCard, FadeBlack, harborSet, track, failCurve, fitFov, World } from "../../kit/hd-2d";

const CARD = 2.9; // 章节卡时长（秒）

const build = (): World => {
  const H = harborSet({ chars: false });
  const camP = track([[0, [-17, 15, 38]], [4.4, [-15, 13.4, 34.2]]]);
  const camL = track([[0, [14, 5.5, -22]], [4.4, [14.6, 5.35, -23.2]]]);
  return {
    scene: H.scene,
    update({ t, cam, post, aspect }) {
      cam.position.set(...camP(t));
      cam.fov = fitFov(36, aspect);
      cam.lookAt(new THREE.Vector3(...camL(t)));
      const lh = failCurve(t, 1.7, 2.55); // 闪两下后熄灭（0.85 s）
      H.LH.update(t, cam, lh, lh, 0.55, 3.8); // phase：光带起始角度
      H.ambient(t, cam, lh);
      post.focus = 44;
      post.aper = 520;
      post.tiltC = 0.34; // 没有人物：固定清晰带高度
    },
  };
};

const D1: React.FC = () => {
  const { fps } = useVideoConfig();
  return (
    <HD2DShot>
      <Sequence from={Math.round((CARD - 0.1) * fps)} layout="absolute-fill">
        <HD2DStage build={build} tilt={false} />
        <FadeBlack head={0.7} />
      </Sequence>
      <Sequence durationInFrames={Math.round(CARD * fps)} layout="absolute-fill">
        <ChapterCard label="第 一 章" title="守灯人的孙女" labelAt={0.25} titleAt={0.8} out={2.3} />
      </Sequence>
    </HD2DShot>
  );
};
export default D1;
