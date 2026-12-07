# HD-2D · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/hd-2d/`。
   - `kit.json` 里 `stepped: true`：这个画风的角色/世界按步进帧播放（不是每帧都变），拼镜时不用再自己做。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。

## 每镜怎么拼

- 布景是**命令式 three.js**，写在一个**模块级**的 `build()` 函数里，返回 `{ scene, update }`（类型 `World`）。`HD2DStage` 只在挂载时调一次 `build()`，之后每帧调 `update(ctx)`，再走后期链画到画布上。**不用 R3F 的 JSX 场景树，不用 `useFrame`**——这是和其他 3D 画风（如 film-3d-product）最大的区别，不要混用写法。
- 每镜一个组件，`build()` 写在组件外（模块作用域），`update` 只按 `ctx.t` 设置一切，不要在 `update` 里保存跨帧状态。
- 字幕用 `<HDCaptions items={captionsOf("NN")} />`，常驻只换字。
- 组件从 `../../kit/hd-2d` 引入：`import { … } from "../../kit/hd-2d";`。
- **不放任何声音组件。**
- 图层顺序（`HD2DShot` 内部依次叠）：
  1. `HD2DStage`（3D 布景 + 后期）
  2. 界面（`DialogBox` / `TitleCard` / `ChapterCard`）
  3. `FadeBlack`
  4. `HDCaptions`（最上层）
  - 章节卡（`ChapterCard`）是整屏的，可以单独成一镜，不放 `HD2DStage`。

```tsx
import React from "react";
import * as THREE from "three";
import {
  HD2DShot, HD2DStage, HDCaptions, World, KEYS, lightRig, mats, mesh, house, lampPost, makeChar, carriedLight,
  track, stepFrame, fitFov, seg, ss,
} from "../../kit/hd-2d";
import { captionsOf } from "../../slate/captions";

const build = (): World => {                       // 模块级函数：只在挂载时调用一次
  const scene = new THREE.Scene();
  const rig = lightRig(scene, KEYS.nightHarbor);   // 雾 + 天空 + 星星 + 投影月光 + 半球补光
  const MM = mats();
  scene.add(mesh(new THREE.BoxGeometry(30, 0.4, 14).translate(0, -0.2, 0), MM.cobble));
  scene.add(house({ x: -4, z: -5, w: 6, d: 5, h: 4.5, door: 1.2 }));
  const lamp = lampPost(1.5, -1.6);
  scene.add(lamp.g);
  const hero = makeChar("hero");                   // 像素人物立牌
  scene.add(hero.root);
  const light = carriedLight(scene, { intensity: 3, dist: 10, decay: 2, halo2: 0 });
  const camP = track([[0, [-2, 5.5, 10]], [8, [2, 5, 9]]]);
  const camL = track([[0, [-1, 0.8, 0]], [8, [2, 0.8, 0]]]);
  const focus = new THREE.Vector3();
  return {
    scene,
    update({ t, cam, post, aspect }) {             // 只按 t 设置一切
      cam.position.set(...camP(t));
      cam.fov = fitFov(30, aspect);
      cam.lookAt(new THREE.Vector3(...camL(t)));
      rig.update(t);
      lamp.update(t);
      const x = -3 + ss(seg(t, 0.5, 7.5)) * 6;
      hero.root.position.set(x, 0, 0);
      hero.frame(stepFrame(t, ["w0", "w1", "w2", "w3"], 9));
      hero.face(cam);
      light.place(hero, "w0", cam, t, 1);
      post.focus = cam.position.distanceTo(focus.set(x, 0.7, 0));
      post.aper = 300;
    },
  };
};

const Scene: React.FC = () => (
  <HD2DShot>
    <HD2DStage build={build} />
    <HDCaptions items={captionsOf("03")} />
  </HD2DShot>
);
export default Scene;
```

## 风格规则 → 组件

### 像素角色立在立体场景中

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 平面像素角色，立在立体场景中 | `makeChar("hero" \| "elder")` 返回 `Char`：`root` 放进场景、`frame(姿势名)` 切帧、`face(cam, flip?)` 自动转向镜头（billboard）、`lanternPos`、`shadowBlob`。角色尺寸固定 34×50 像素（`SPX = 1/30` 米/像素），姿势名见 `HERO_POSES`/`ELDER_POSES`（待机/走路/举灯/跪下等） |
| 布景本身也是像素贴图 | `mats()`（缓存材质 `plank/plankDark/beam/wall/wall2/wall3/roof/roof2/roof3/cobble/stone`）+ `mesh(geo, mat)` 按世界坐标铺 UV；`house()` 搭木筋房（`windows`/`upper`/`side` 控制开窗与亮灯） |

### 高位俯视 + 移轴焦带

| 风格规则 | 实现 |
|---|---|
| 高处俯视，移轴焦带像桌面模型 | `HD2DStage` 的 `tilt?: boolean`（开移轴）；`post.focus`/`post.aper`/`PostParams.maxCoc`/`tiltAmt`/`tiltC`/`tiltW`/`tiltF`/`tiltTarget` 控制景深与移轴强度，每帧在 `update` 里按相机与焦点距离设置 `post.focus` |
| 竖屏视野 | `fitFov(fov, aspect, keep=.62)`，不要自己手算 FOV |

### 光与影

| 风格规则 | 实现 |
|---|---|
| 灯火给人物投下影子，冷色环境光对比暖色小光源 | `lightRig(scene, KEYS.xxx)` 一次搭好光调（`KEYS.nightHarbor/nightForest/storm/dusk/noonSnow/dawn`，各自带雾/天空三色/主光/半球补光/星星数的建议值）；`carriedLight()` 做随身灯（点光源 + 冷色前补光），`.place(char, 姿势名, cam, t, lit)` 跟手部位置走 |
| 灯闪烁、火光 | `lampPost`/`brazier`（带闪烁的街灯/火盆）、`fire(size)`（像素火精灵，6 帧/秒 10）、`glow()`（光晕精灵） |

### 气氛与粒子

| 风格规则 | 实现 |
|---|---|
| 雾气、泛光 | `lightRig` 自带雾；泛光在 `PostParams.bloom {strength, radius, threshold}` |
| 环境细节（尘埃、虫火、雨、远帆） | `dust`/`embers`/`fireflies`/`rain`（都是确定性粒子，`particles(n, fn, opts)` 自己加新种类）；`sea()`（像素海，带倒影与光源响应）、`sailboat`/`farShips`/`lighthouse` |
| 林地场景 | `forestKit(seed)` 套件（`tree`/`scatter`/`groundPlane`），或直接用现成 `forestSet()`/`harborSet()` 当起点 |

### 界面与对话

| 风格规则 | 实现 |
|---|---|
| 游戏对话框 | `DialogBox`（`name/text/from/to/speak?`，字在配音时长的 92% 内打完） |
| 分章节叙事 | `ChapterCard`（整屏：径向深蓝底 + 金色标签 + 章节名 + 一粒火星），单独一镜 |
| 片名卡 | `TitleCard`（压暗 + 金色渐变大字 + 标语） |
| 旁白字幕 | `HDCaptions`（常驻条，`items` 用 `captionsOf("NN")`） |
| 黑场转场 | `FadeBlack`（`cuts: [时刻, 淡出秒, 淡入秒][]`） |

## 竖屏

- `fitFov` 的 `keep` 参数、`HDCaptions`、`DialogBox` 都已经适配竖屏，不用另写分支。

## 不要用 / 常见坑

- 不要用 R3F 的 `<mesh>` JSX 或 `useFrame`——这个 kit 是纯命令式 three.js，场景在 `build()` 里一次性搭好，`update(ctx)` 只负责按时间改属性。
- `build()` 必须是模块级函数（写在组件定义外面），只在挂载时调用一次；不要把它定义在组件内部，否则每次渲染都会重建场景。
- 不要手动算透视和曝光，光调统一用 `KEYS.*` + `lightRig`，自己需要新光调时参考现有 key 的结构加，而不是裸写 three.js 灯光。
- `mulberry`（确定性随机数）只应在 `build()` 里用来生成固定摆位，不要在 `update()` 里每帧重新生成，否则画面会抖动。
- 不放声音组件。
