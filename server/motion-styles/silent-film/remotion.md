# 1920s 默片 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/silent-film/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图。
   - D3 是跟拍 + 常驻字幕条 + 单色层的参照（讲解片用这个配方）。

**本画风是纯程序化墨线版画渲染**：所有场景、道具、人物都用 `InkForm`/`Figure`/布景件在胶片坐标里绘制出来，没有任何图片或视频素材输入；`kit-public/` 为空，不配 `gen.md`。summary 里"真实视频也能转成同款画面"是对这套视觉语言的描述性说法，本 kit 里没有对应的视频转换/rotoscope 功能实现。

## 每镜怎么拼

- 图层顺序固定：`SilentFilm`（里面放 `FilmScene` 或 `Intertitle`）→ `SilentCaptions`（最上层，只在有旁白的讲解片里放）。
- `SilentFilm` 是放映外壳：酒红天鹅绒幕布 + 4:3 圆角片窗 + 印片老化（闪烁、晃动、划痕、颗粒、暗角），由 `look: Look`（强度、sepia、损伤各项倍数）控制；字卡和正常镜头都包在它里面。
- `FilmScene` 是胶片坐标 1440×1080 的 SVG 画布，`SilentFilm` 自动把它缩放进片窗（横屏片窗 x=240/宽1440，竖屏宽 92%）——场景组件只管在胶片坐标里摆位置，不用管输出尺寸。
- 墨线形体全部用 `InkForm`（闭合形状）/`InkStroke`（开放墨线）：灰值 `v` 决定明暗（低于 0.74 自动出 45° 排线，低于 0.4 叠交叉线），`shade` 加背光月牙暗部，`cyl` 给圆柱形（腿/柱子/瓶）加明暗轴。
- 人物用 `Figure`（`x`/`ground`/`u` 一个头高的像素/`side`/`pose`/`costume`），姿势用 `POSES` 预设配合 `poseAt` 关键帧过渡；走路 `walkPose(T.t * 1.6)`、跑 `runPose(T.t * 2.4)` + `pose.lift = runBob(ph)`；`figureJoints` 解出关节坐标给道具定位。
- 跟拍用 `Camera`（画面中心对准的胶片坐标 + zoom）包住场景，视差层用 `Parallax`（`pan` 走过的胶片像素，`speed` 远景 0.35/背景 0.8/前景 1.35）。
- 时间轴统一用 `useShotTime({ sample: 16 })` 取 `T.t`（16 帧/秒手摇采样，闪烁/晃动/颗粒/划痕每个真实输出帧都变，手摇采样只影响动作），所有动作关键帧都基于这个 `t`，不要直接用 `useCurrentFrame()` 的秒数。
- 字幕卡 `Intertitle`（黑底装饰艺术边框，`level 0` 喊叫/`1` 叙述/`2` 温柔）用于无旁白叙事；有旁白的讲解片用常驻 `SilentCaptions`（压在片窗下沿或竖屏台口下方）+ `sentenceCaptions`/`captionPages` 分句。
- 全片最多保留一种颜色：在 `SilentFilm` 的 `colour` 层里，用**同一套 Camera/Parallax**、同一位置，重画一遍那一件东西的彩色版本（`InkForm color="#b8322a"`），灰值主画面不变。

```tsx
import React from "react";
import {
  SilentFilm, FilmScene, Sky, House, Street, Sidewalk, Figure, ContactShadow,
  LOOKS, POSES, poseAt, walkPose, useShotTime, numAt, SilentCaptions, sentenceCaptions,
} from "../../kit/silent-film";
import { captionsOf } from "../../slate/captions";

const HERO = { coat: 0.22, trousers: 0.25, hat: "boater", hatV: 0.9 } as const;

const Shot: React.FC = () => {
  const T = useShotTime({ sample: 16 });
  const x = numAt([[0, 300], [4, 900]], T.t);
  return (
    <>
      <SilentFilm look={LOOKS.narrate}>
        <FilmScene>
          <Sky horizon={700} />
          <House x={200} ground={900} w={700} h={600} shop="TAILOR" />
          <Sidewalk y={880} />
          <Street y0={930} />
          <ContactShadow x={x} y={934} rx={80} />
          <Figure x={x} ground={930} u={70} side={1} pose={walkPose(T.t * 1.6)} costume={HERO} />
        </FilmScene>
      </SilentFilm>
      <SilentCaptions captions={sentenceCaptions(captionsOf("01"))} />
    </>
  );
};
export default Shot;
```

## 风格要点 → 组件

| 风格规则 | 实现 |
|---|---|
| 两侧天鹅绒幕布中的 4:3 圆角片窗 | `SilentFilm`（幕布、片窗几何由 `useGate()` 按输出尺寸算） |
| 墨线加银灰淡彩、45° 排线 | `InkForm` 的 `v`/`hatch`/`cross`/`shade`/`cyl` |
| 胶片闪烁、晃动、划痕、颗粒、暗角 | `Look`/`LOOKS` 预设 + `FilmPrint`（`SilentFilm` 已自动包好） |
| 无对白，字幕卡讲故事 | `Intertitle` + `CardLine`（`level`/`shake`/`gap`），`DecoBorder` 单独用时做画框/片尾 |
| 光圈开合聚焦 | `irisOpen(t, start, dur, x, y)` / `irisClose(t, start, x, y, {...})` |
| 固定机位远景动作 | 布景件 `Sky`/`Hills`/`Street`/`Sidewalk`/`House`/`Window`/`Awning`/`LampPost`/`Crate`/`Ball`/`Tree`/`Table` |
| 全片最多一种颜色 | `SilentFilm.colour`（同位置同镜重画一层保留色相的 `InkForm`） |
| 遮罩镜头（钥匙孔/望远镜） | `MaskShot`，放在 `FilmScene` 最后 |

## 不要用 / 常见坑

- 不要给场景直接写彩色；`FilmScene` 内部只用 `grey(v)` 灰值，彩色只能出现在单独的 `colour` 层里，且全片最多一种颜色。
- 动作关键帧一律基于 `useShotTime` 的 `T.t`（手摇采样秒），不要直接拿 `useCurrentFrame()/fps` 当秒数用，否则动作会比胶片闪烁快，穿帮。
- 侧面人物（`side: ±1`）举手要用 `lift`（斜前上方）避免挡脸；需要露脸的表情/眨眼动作要转成正面 `side={0}`。
- 愣神/双重反应（double take）用两个**同一时间**的关键帧硬切，不要用 `poseAt` 做平滑过渡（那是刻意的噱头，要硬切）。
- 道具用 `Figure` 的 `hold` 回调放在两手之间，位置从 `figureJoints` 算，不要凭空摆坐标。
- 字卡没有进出场动画，直切进直切出；不要给 `Intertitle` 加淡入淡出。
- 本画风没有视频/图片素材输入通道，不要去 `kit-public/` 找贴图或配 `gen.md`——所有质感（纸纹、斑驳、颗粒）都是 `FilmScene`/`FilmPrint` 程序化生成的。
