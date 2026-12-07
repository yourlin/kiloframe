# 活体实机录屏 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/living-screencast/`。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法（三支合起来覆盖全部组件），不要照搬软件界面和文案。
4. 本画风没有图片素材：界面全部重绘、像素角色全部代码画，没有生图环节，不配 `gen.md`。

## 每镜怎么拼

- 每镜一个组件，用 `<ScreencastStage cam world sprites hud>` 包住，图层固定三层：`world`（桌面、窗口、界面，**写成函数** `() => (...)`，主题揭开时会用两套配色各画一遍，部件内部自己 `usePalette()` 取色）→ `sprites`（角色、光标、像素道具，跟镜头一起变换）→ `hud`（字幕、章节胶囊、按键提示、快进标签、聚光、转场，屏幕坐标也用世界单位，不跟镜头）。
- 先定窗口和面板的 `Box`（如 `WIN`、用 `appLayout(WIN, {sidebar, pane})` 推出 `main`/`sidebar`/`pane`），再从这些盒子算出每个部件和角色的位置（`promptParts`/`menuItemBox`/`fileRowBox`/`topOf`/`pointIn` 等），部件和角色共用同一套盒子，不要手写像素坐标。
- 角色表演写成 `Seg[]` 分段表演表（`stand`/`walk`/`jump`/`hide`），交给 `<Actor track={TRACK} t={t} />`；打字节奏用 `typingTimes`/`typedAt` 模拟人手敲键，不要匀速。
- 相机用 `camTrack(start, moves)` 定义一串位移/缩放关键帧，自带轻微漂移；光标轨迹用 `CursorTrack`（`show`/`moves`/`clicks`）。
- 字幕用 `<ScreencastCaptions captions={captionsOf("NN")} />` 放进 `hud`。
- 坐标约定：世界坐标 1 单位 = 1080p 下 1 像素，横屏世界 1920×1080、竖屏 1080×1920（由 `useShot()` 返回 `W`/`H`/`u`/`portrait`），`ScreencastStage` 负责乘 `u` 和镜头变换。

## 不要用

- 不要在 `world` 外直接摆界面部件（主题切换靠 `world` 整块重画两套配色实现，拆到外面会漏切）。
- 不要手写部件和角色的像素坐标，一律用配套的位置函数从 `Box` 推出，保证角色永远精确站在元素上沿、光标永远精确点在元素里。
- 不要用真实软件截图或 Logo 替代重绘的界面——本画风卖点正是"界面全部重绘、怎么缩放都清晰"。
- 字幕区、`ChapterPill` 固定位置，不要和角色跳跃轨迹重叠。
