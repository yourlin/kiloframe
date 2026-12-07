# 纸片立体书 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。这里只讲：用组件库里的哪个组件实现哪条规则、每镜怎么拼、import 路径、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
- 组件库在 `kit/`，做片时在 `src/kit/paper-popup/`。镜头里：`import { … } from "../../kit/paper-popup";`
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法：D1 海面+角色+粒子、D2 开书+弹出+吊牌、D3 拉片机关+昼夜。
- 本画风**没有图片素材**，`kit-public/` 为空：书页画面由 `paintPage`/`SPREAD` 用 Canvas 现画（自动叠纸纹），纸件由 `ART` 库的函数画出来，不贴图片。
- 画面只由 `useCurrentFrame()` 决定，组件内部按"镜头内秒数"算，不读时间、不累计状态。所有 3D 都在 `PopupStage` 唯一的 `ThreeCanvas` 里。

## 1. 每镜怎么拼

图层顺序固定：`PopupShot`（深色底+字体）→ `PopupStage`（3D：书桌、灯、后期）里放 `PopupBook` 和角色 → 2D 层（`ChapterSign`/`SpeechBubble`/`ActionWord`/`Bang`/`TitleCard`）→ `PaperCaptions`（永远最上层）。

```tsx
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { PopupShot, PopupStage, PopupBook, SPREAD, Popper, PaperKid, SpeechBubble, PaperCaptions,
  ART, art, popDelay, camTrack, projectStage, LIGHTS, walkPose, seg } from "../../kit/paper-popup";

const cam = camTrack([
  [0, -0.05, 0.08, 0.46, -0.06, 0.06, 0.1, 30, 2.2],
  [5, 0.02, 0.09, 0.44, 0.01, 0.05, 0.12, 30, 2.3],
]);

export default function Shot() {
  const f = useCurrentFrame(); const { fps, width, height } = useVideoConfig(); const t = f / fps;
  const c = cam(t);
  const w = seg(t, 1, 4); const { pose, bounce } = walkPose(w * 0.12, w > 0 && w < 1);
  return (
    <PopupShot>
      <PopupStage camera={c} lights={LIGHTS.day} room={{ mug: true }}>
        <PopupBook open={1} spread={SPREAD.meadow()}>
          <Popper item={art("hill-1", () => ART.hill(0.24, 0.075, "#b5e39a", "#93cc78", 11))} x={-0.1} z={0.02} rise={0.2 + popDelay(0.02)} />
          <PaperKid position={[-0.1 + w * 0.12, bounce, 0.15]} pose={pose} />
        </PopupBook>
      </PopupStage>
      <SpeechBubble at={projectStage(c, width, height, [0.02, 0.04, 0.15])} t0={4.2} t1={6} text="到啦！" cps={14} />
      <PaperCaptions captions={[{ text: "……", from: 0.3, to: 3 }]} />
    </PopupShot>
  );
}
```

- 坐标用真实米（书页 0.44×0.30，角色高 0.036）；书页坐标系 x∈[-0.22,0.22] 左→右，z∈[0,0.30] 书脊→读者。
- `art()` 的 key 全片唯一（同 key 同图），剪纸第一次用时才生成，不要每帧换参数。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 两个世界同框：真实书桌 + 纸片世界 | `PopupStage` 的 `room: {wood?, lamp?, mug?, pencil?}`；米制坐标（书页/背景板坐标见 kit/SKILL.md 第 2 节） |
| 一切都是平面剪纸卡 | `ART.{hill,lolliTree,pine,bush,flower,mushHouse,door,windowGlow,sunOnStick,cloud,sign,fence,waveStrip,boat,moon,star,island,mushroom,log,fern,sketchTree,sketchHouse,leafBit,bang}`；自画用 `ART.cut(w,h,draw,{border?,ay?})` |
| 纸件绕底边弹起，由后往前 | `Popper`（`rise`/`fold`/`dir`/`sway`）、`popDelay(z, step?)`（由后往前的延迟） |
| 一个跨页一种主色族，翻页换色 | `PopupBook`（`open`/`leaf`/`next`/`cover`/`backdrop`）、`SPREAD.{meadow,forest,sea,seaNight,sketch}`、`PAGES.*`、`paintPage(key, draw)` |
| 虚拟微距相机，硬切不叠化 | `camTrack(keys)`（单调三次插值）、`camCuts(shots)`、`SHOTS.{desk,front,spread,eye,face}`、`projectStage`/`projectWorld`/`fitFov` |
| 看得出是一本书（露边） | 相机退到 `SHOTS.spread`/`SHOTS.front` 这类离目标 ≥0.45 m、抬高 ≥0.1 m 的机位，或近景时让目标偏向页面一侧 |
| 纸件分前中后三排 | 远排 z 0.01～0.05（最先弹起）、中排 z 0.06～0.13（主角/主体）、近排 z 0.2～0.27（花草，最后弹起，不能空着） |
| 角色 | `PaperKid`（`pose: KidPose`、`walkPose`/`hop`/`blinkAt`）；`PaperCrumple`/`PaperPlane`/`PaperWhale`/`PaperBoat` |
| 粒子 | `PaperParticles`（`kind: confetti\|puff\|sparkle\|motes\|stars`） |
| 吊线挂件、翻板、门 | `HangingCard`/`SkySlats`/`Hinged`/`StickProp`/`Thread` |
| 字幕、气泡、章节吊牌、片头片尾 | `PaperCaptions`/`SpeechBubble`/`ChapterSign`/`ActionWord`/`Bang`/`TitleCard` |
| 台灯暖光、手写景深 | `LIGHTS.{day,dusk,night,room,lampOn}`、`mixLights(a,b,k)`；`PopupStage` 的 `post.{maxCoc,bloom,vignette,warm,grain,fade}` |

## 3. 不要用

- 不要用镶负缩放做镜像道具（正反面材质会对调），另画一张。
- 一张纸卡藏不住里面的东西（船、盒子）：用前后两张卡夹中间（参考 `PaperBoat`）。
- 2D 层的锚点每帧用 `projectStage(c, width, height, …)` 现算，`c` 要和传给 `PopupStage` 的同一个。
- 不要贴图片素材；书页画面和纸件一律用 `paintPage`/`ART` 现画。

## 跨镜转场

本画风的 kit 没有自带转场演示组件，跨镜转场用平台通用转场（也可以用 `PopupBook` 自己的翻页 `leaf` 在镜内换场）。镜头组件不要自己做淡入淡出；`PaperCaptions` 在最后一句说完后自己消失。
