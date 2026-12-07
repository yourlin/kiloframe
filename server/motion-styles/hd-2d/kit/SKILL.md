# HD-2D 组件库（hd-2d）：组件清单和接口

全部从 `../../kit/hd-2d` 导入（镜头在 `src/scenes/NN/index.tsx`）。

布景是**命令式 three.js**，写在一个模块级的 `build()` 函数里，返回 `{ scene, update }`。`HD2DStage` 只在挂载时调一次 `build()`，之后每帧调 `update(ctx)`，再走后期链画到画布上。不用 R3F 的 JSX 场景树，不用 `useFrame`。

## 1. 一个镜头的标准写法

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
  scene.add(mesh(new THREE.BoxGeometry(30, 0.4, 14).translate(0, -0.2, 0), MM.cobble));   // 地面（顶面在 y=0）
  scene.add(house({ x: -4, z: -5, w: 6, d: 5, h: 4.5, door: 1.2 }), house({ x: 4, z: -5, w: 5, d: 5, h: 5, wall: "wall3", roof: "roof2" }));
  const lamp = lampPost(1.5, -1.6);
  scene.add(lamp.g);
  const hero = makeChar("hero");                   // 像素人物立牌
  scene.add(hero.root);
  const light = carriedLight(scene, { intensity: 3, dist: 10, decay: 2, halo2: 0 });   // 提灯 + 冷色前补光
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
      const walking = t > 0.5 && t < 7.5;
      const x = -3 + ss(seg(t, 0.5, 7.5)) * 6;
      const fr = walking ? stepFrame(t, ["w0", "w1", "w2", "w3"], 9) : "idle0";
      hero.root.position.set(x, 0, 0);
      hero.frame(fr);
      hero.face(cam);
      light.place(hero, fr, cam, t, 1);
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

**图层顺序**：`HD2DShot` 里依次放 `HD2DStage`、界面（`DialogBox` / `TitleCard` / `ChapterCard`）、`FadeBlack`，最上层放 `HDCaptions`。章节卡是整屏的，可以单独成一镜（不放 `HD2DStage`）。

## 2. 舞台和后期

| 接口 | 说明 |
|---|---|
| `HD2DStage` `{ build: () => World; tilt?: boolean = false; ssaa?: number = 1.5; offset?: number = 0 }` | 铺满画面的 3D 布景加后期。`tilt` 开移轴；`ssaa` 是内部超采样倍数；`offset` 是时间偏移（秒），`ctx.t = frame/fps + offset` |
| `World` `{ scene: THREE.Scene; update: (ctx: FrameCtx) => void; dispose?: () => void }` | `build()` 的返回值 |
| `FrameCtx` | `t` 秒、`frame`、`fps`、`dur` 镜头总秒数、`width`、`height`、`aspect`、`portrait`；`cam` 是共享的 `PerspectiveCamera`（fov 32，near 0.3，far 2000），每帧自己设 position、fov、lookAt；`post` 是这一帧的后期参数（`PostParams`，已重置成默认值） |
| `PostParams` | `focus` 米；`aper` 像素·米；`maxCoc` 像素（默认 22，移轴时至少 24）；`tiltAmt` 17、`tiltC` 0.45、`tiltW` 0.075、`tiltF` 0.3；`tiltTarget: Vector3 \| null`（设了就自动投影，算出 `tiltC`）；`bloom {strength .55, radius .75, threshold .85}`；`vig {amt .62, warm .1, contrast .2, sat 1.05, fade 1}`（fade 是整体亮度，0 = 全黑）；`exposure` 1.15 |
| `makePost(gl, w, h, {ssaa, msaa})` | 后期链本身（`HD2DStage` 内部用），一般不直接调用 |

## 3. 布景搭建（build.ts）

| 函数 | 说明 |
|---|---|
| `mats()` | 缓存的像素材质 `{ plank, plankDark, beam, wall, wall2, wall3, roof, roof2, roof3, cobble, stone }`，类型 `MatName` |
| `mat(canvas, {rough?, color?, em?, emCol?, emI?})` | 画布 → `MeshStandardMaterial`，`userData.tile` = 这张贴图覆盖几米 |
| `mesh(geo, mat, {cast?, recv?, swap?})` | 按世界坐标铺 UV 的网格，像素密度一致，默认投影、受影 |
| `box(w, h, d, mat)` | 底面在 y=0 的盒子 |
| `house({x, z, y?, w, d, h, rh?, wall?, roof?, door?, chimney?, ry?, windows?, upper?, side?, winMat?})` | 木筋房。`windows` 是前墙（+z）窗的 `[x, y]` 列表；`upper` 二楼窗；`side` 侧墙窗 `[z, y, ±1]`；`winMat` 传 `windowMat(0)` 可以单独控制亮灯（改 `emissiveIntensity`，0～2.2） |
| `windowMat(lit = 2.2)` / `windowQuad(w, h, mat?)` | 自发光像素窗 |
| `crate(s)`、`barrel(r, h)` | 木箱、木桶 |
| `fire(size, {seed?, i?})` | 像素火（6 帧，每秒 10 帧）。每帧 `f.userData.update(t, cam, 大小倍数)` |
| `lampPost(x, z, {h?, col?, intensity? = 12, seed?, shadow?})` → `{ g, L, lamp, gl, update(t, level?) }` | 街灯，带闪烁 |
| `brazier(x, z, {intensity? = 16, shadow? = true})` → `{ g, L, update(t, cam, level?) }` | 火盆：像素火、投影点光源、光晕 |
| `ridge(wM, hM, col, seed, {ppm?})` | 远山剪影立牌 |
| `billboard(tex, wM, hM, {ax?, ay?, em?, emCol?, emI?, shadow?, color?})` | 受光、投镂空影子的立牌（锚点在底边中点） |
| `glow(col, size, i?)` | 加色光晕精灵，`material.opacity` 控制亮度。每个光源都配一个 |
| `blob(r, a?)` | 地面接触影 |
| `capSpriteLight(material, cap = 1.35)` | 立牌受光上限 |

## 4. 像素和贴图（pixel.ts）

- `PX(w, h)`：像素画布。方法有 `set`、`get`、`rect`、`fill(f)`、`ellipse`、`poly`、`line`、`outline(k, tint)`（selout 描边），`done()` 返回 canvas。
- `ramp(cols, dz)` → `(v, x, y) => RGB`：色阶加 Bayer 抖动。
- `texOf(canvas, {repeat?, mip?})`：最近邻贴图。
- `PPM = 24`：每米像素数。
- 表面贴图（参数是像素宽高）：`woodPlanks`、`cobbles`、`rock`、`plaster`（`beams` 设木筋）、`shingles`（`snow` 积雪）、`ground`。
- `radialTex(key, stops)`：径向渐变贴图。

## 5. 气氛（fx.ts、rigs.ts）

| 函数 | 说明 |
|---|---|
| `KEYS.nightHarbor / nightForest / storm / dusk / noonSnow / dawn` | 光调：雾、天空三色、主光、半球补光、星星数，以及建议的曝光、泛光、暗角 |
| `lightRig(scene, key, {shadowR?, moonDir?})` → `{ sky, stars, moon, hemi, fog, update(t, amb?) }` | 一次搭好光调。`amb` 是环境亮度倍数：闪电时调大，全黑那一拍调小，为了看清楚可以抬到 2～2.5 |
| `carriedLight(scene, {col?, intensity?, dist?, decay?, fillCol?, fillI?, halo?, haloA?, halo2?})` → `.place(char, 姿势名, cam, t, lit, {flip?, flare?, fill?})` | 随身的灯。点光源放在这一帧的提灯位置、往镜头挪 0.45 m，再加前方 2 m 的冷色补光 |
| `sky({top, mid, hor, moonDir, moonCol})` | 天空穹顶（`lightRig` 已经建好） |
| `stars(n, seed)` | 星星 |
| `sea(size, {ppm?, deep?, shallow?, crest?})` → `{ mesh, setLights([{p, c, i}]), update(t, cam, fog) }` | 像素海；`u.calm` 风平浪静 0～1，`u.bright` 倒影亮度 |
| `particles(n, fn(i, t, o), {soft?})` | 确定性粒子：`fn` 往 `o` 里填 `x, y, z, a, s, r, g, b`。每帧 `.userData.update(t)` |
| `dust(n, box6, {col?, alpha?, size?, drift?})`、`embers(n, x, y, z)`、`fireflies(n, box6)` | 现成的粒子。`box6` 是 `[x0, y0, z0, x1, y1, z1]` |
| `rain(n, box6, {opacity?, speed?, len?})` | 斜雨，每帧 `.userData.update(t, [风x, 0])` |
| `beamCard(len, w0, w1, col, {k?, fall?})` | 光带卡片。每帧 `const side = b.userData.aim(起点, 方向, cam)`，再设 `uniforms.k.value = 亮度 * side ** 1.5` |
| `lighthouse(x, y, z, {headland?})` → `.update(t, cam, lh, beam?, speed? = .55, phase?)` | 灯塔：塔身、灯室、两道旋转光带、大光晕 |
| `sailboat()`、`farShips(spots, seaY)`、`foamStrip(x0, z0, x1, z1, y)` | 港口道具 |
| `forestKit(seed)` → `{ tree(x, z, r, h, {canopy?, cs?, ch?}), scatter(canvas, wM, hM, n, place), groundPlane(GW, GD, GZ, {path?}), canopyTex, barkM, R }` | 林地套件 |
| `bark`、`canopy`、`fern`、`grassTuft`、`mushroom`、`forestGround`、`treeline`、`pathZ` | 林地的像素美术 |
| `harborSet()` / `forestSet()` | 示范布景（夜港、夜林），附带 `ambient(t, cam, …)` 每帧更新。只当起点 |

## 6. 人物（chars.ts）

- `makeChar(kind: "hero" | "elder", { cols?: Partial<CharColors>; poses?: Record<string, HeroPose | ElderPose>; cap?: number })`，返回 `Char`：
  - `root`：放到场景里，设 position；
  - `frame(姿势名)`：切到这一帧；
  - `face(cam, flip?)`：转向相机，flip 朝左；
  - `lanternPos(姿势名, flip?)`：这一帧提灯在世界里的位置，Vector3；
  - `shadowBlob`：脚下的接触影。
- 尺寸：34×50 像素，`SPX = 1/30` 米/像素。
- **hero 姿势**：
  - 待机 `idle0`、`idle1`、`blink`；
  - 走路 `w0~w3`；空手走 `bw0~bw3`，空手站 `bare0`、`bare1`；
  - 灯举在前面 `fwd`、`fwd1`；空灯 `empty`、`emptyLow`；
  - 举灯 `upE`（空）、`up`、`up1`；倾倒 `pour`、`pourEnd`；
  - 跪下护灯 `kneel`、`kneelDim`、`kneelOut`、`kneelOpen`；
  - 风中走 `g0~g3`，风中灯暗 `gDim`。
- **HeroPose 的参数**：`step` 0~3、`bob`、`arm` 取 `"low"`、`"fwd"`、`"up"`、`"hug"`、`"pour"`、`"none"`，还有 `kneel`、`lit` 0~1（火苗大小）、`blink`、`closed`、`look`、`hem`（下摆被风吹）、`scarf`。
- **elder 姿势**：`idle0`、`idle1`、`blink`、`taper`（伸出点火棒）、`give`（伸手递出）、`look`、`look1`（抬头）、`wave0`、`wave1`（挥手）。
- **换服色**：`makeChar("hero", { cols: { cloak: CLOAKS.teal } })`。`CLOAKS` 里有 `crimson`、`teal`、`violet`、`ochre`、`forest`；`DEFAULT_COLORS` 列出了全部部位。

## 7. 界面（ui.tsx）

| 组件 | 参数 |
|---|---|
| `HD2DShot` | 镜头外框：黑底加字体 |
| `ChapterCard` `{ label; title; out?; ember? = true; italic?; labelAt? = .5; titleAt? = 1.5 }` | 整屏章节卡。径向深蓝底、宽字距金色标签、饰线、章节名、一粒火星 |
| `DialogBox` `{ name; text; from; to; speak?; textStart? }` | 对话框，时间都是秒。`speak` 是配音时长，字在它的 92% 内打完 |
| `HDCaptions` `{ items: {text, from, to}[]; lead? = .15 }` | 旁白字幕带，常驻，只换字。`items` 用 `captionsOf("NN")` |
| `TitleCard` `{ title; tagline?; from? = 0; out?; dim? = .5; latin? }` | 片名卡：压暗、金色渐变大字、饰线、标语（晚 1.7 s） |
| `Ornament` `{ cx; y; w; a?; u? }` | 金色饰线（像素坐标） |
| `FadeBlack` `{ cuts?: [时刻, 淡出秒, 淡入秒][]; head?; tail? }` | 黑场 |
| `UI`、`FONT`、`useUnit()` | 界面颜色、字体；尺寸单位（按短边，1 = 1080p 里的 1 像素） |

## 8. 时间和数学（math.ts）

| 函数 | 说明 |
|---|---|
| `clamp`、`seg(t, a, b)`、`ss`、`eio`、`eo`、`lerp` | 基础插值和缓动 |
| `track(keys)`、`monotone(keys)` | 单调三次插值，不过冲 |
| `stepFrame(t, names, fps)` | 步进帧 |
| `flick(t, seed)` | 火苗闪烁 |
| `failCurve(t, a, b)` | 灯熄灭：闪两下后灭（级与级之间约 2 帧过渡） |
| `burst(t, t0, tau = .22)` | 点燃时的爆闪 |
| `stagger(t, i, t0, gap = .7, dur = .5)` | 一盏接一盏亮 |
| `flashCurve(t, [[t0, k]…])` | 闪电 |
| `fitFov(fov, aspect, keep = .62)` | 竖屏视野 |
| `mulberry(seed)`、`h2`、`vn2`、`fbm`、`bayer` | 确定性随机数和噪声。`mulberry` 只在 `build` 里用 |
