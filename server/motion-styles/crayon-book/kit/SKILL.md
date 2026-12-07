---
name: kit-crayon-book
description: 「蜡笔儿童绘本」Remotion 组件库的组件清单和接口。做片时在 src/kit/crayon-book/，统一从 "../../kit/crayon-book" 导入。
---

# 蜡笔绘本组件库（crayon-book）

全部从 `../../kit/crayon-book` 导入。画面只由 `useCurrentFrame()` 决定；随机都用带种子的 `hash` / `mulberry`。

## 1. 一个镜头的标准写法

```tsx
import React from "react";
import { CrayonPage, Layer, Wash, Grass, ChildHouse, Kid, FaceBall, HandText, PageWords,
  useShotTime, camPath, alt2, K } from "../../kit/crayon-book";
import { captionsOf } from "../../slate/captions";

export default function S03() {
  const T = useShotTime();                       // T.t 连续秒；T.t12 / T.d() 按 12 fps 步进
  const cam = camPath(T.t, [                     // 镜头在一大张纸上移动（世界坐标）
    [0, { x: 1600, y: 900, s: 0.6 }],            // 整页（世界 3200×1800 时 s=0.6 正好一屏）
    [2.5, { x: 2100, y: 650, s: 1.05 }],         // 推向主角
  ]);
  return (
    <>
      <CrayonPage camera={cam}>
        {/* 图层从下到上：水彩（可选）→ 背景层 → 角色层 */}
        <Layer boil={0.6}>                       {/* 背景：线 0.6 倍抖动，涂色组件自带 boil=0 */}
          <Grass x0={-60} x1={3260} y={1618} bottom={1860} />
          <ChildHouse x={1100} y={1640} lineDraw={T.d(0.2, 1.4)} fillDraw={T.d(1.0, 2.4)} />
        </Layer>
        <Layer>                                  {/* 角色和字：全抖 */}
          <FaceBall x={2450} y={560} r={240} look={[-0.6, 0.5]} bags mouth="flat" />
          <Kid x={1600} y={1020} h={260} pose="wave" alt={alt2(T.t12, 0.5) as 0 | 1} />
          <HandText text="第一章" x={140} y={260} size={150} weight={900} reveal={T.d(0.3, 1.2)} />
        </Layer>
      </CrayonPage>
      <PageWords captions={captionsOf("03")} />  {/* 字幕永远在最上面，屏幕坐标 */}
    </>
  );
}
```

- **坐标**：`CrayonPage` 的 children 用世界坐标（"页面像素"）。镜头 `{x, y, s}`：画面中心对准世界的 (x, y)，`s=1` 时世界 1 单位 = 1080p 的 1 像素（竖屏按短边 1080 算）。默认镜头 `{x:960, y:540, s:1}`，世界 1920×1080 正好一屏。
- **线宽和行距**都按 1080p 屏幕像素写，镜头推近时只按 `s^0.45` 轻微变粗（孩子每帧重新画一张画，笔不会跟着放大）。
- **所有蜡笔东西必须放在 `<Layer>` 里**：Layer 上挂着"蜡附着"滤镜，没有它就是平涂矢量色块。
- **同一层里后画的盖住先画的**（`Knock` 垫白纸）。要防染的蜡笔层放在 `Wash` 上面。

## 2. 组件清单

### 页面和图层

| 组件 | 参数 | 说明 |
|---|---|---|
| `CrayonPage` | `camera?: Camera`、`vignette?: number`（0..1，默认 1）、`emboss?: number`（默认 1）、`id?: string`（默认 "p"） | 一页纸：暖白纸 `#f4efe3`、跟着纸走的纸纹、左上来光压纹、低频斑驳、暖暗角。同一画面有两页（翻页、桌上的书）时每页给不同的 `id` |
| `Layer` | `boil?: number`（默认 1）、`opacity?`、`dx?`、`dy?`、`flat?` | 一层蜡笔，按纸纹附着。`boil` 乘到层里所有笔上：角色 1，背景 0.6。`dx/dy` 平移层里的画（纸纹不动） |
| `BoilScale` | `amp: number` | 把里面的抖动整体乘一个倍数（故事安静下来 0.5） |
| `Wash` | `bands: WashBand[]`、`color?`（默认群青 `WASH.ultramarine`）、`strength?`、`x0?`、`x1?` | 水彩：宽带子扫过去。`WashBand = {y0, y1, from, to, dir?: 1 \| -1, seed?}`（秒）。放在要防染的 Layer 下面 |
| `CrayonDefs` | — | 内部用（滤镜定义） |

### 基本笔

| 组件 | 主要参数 | 说明 |
|---|---|---|
| `CrayonLine` | `pts: Pt[]`、`col?`（默认 ink）、`w?`（屏幕 px，默认 6）、`p?`（笔压，默认 0.8）、`draw?`（0..1）、`seed?`、`wob?`、`taper?`（默认 0.25）、`streak?`、`closed?`、`boil?` | 一笔线：两端收细、手抖 1.7 px、宽度 ±15%、1~2 条细纹。线宽：角色 7、建筑 8、精细物件 4~5 |
| `CrayonFill` | `poly: Pt[]`、`col?`、`p?`（默认 0.62）、`ang?`（弧度，默认 0.62）、`gap?`（默认 10.5）、`w?`（默认 11）、`over?`（出界，默认 7）、`draw?`、`cross?`、`crossP?`（默认 0.7）、`crossAng?`、`seed?`、`boil?` | 涂色：之字形来回排线，每趟笔压 0.72~1.14×，出界 0~7 px。大面积 `cross crossP={0.4~0.5}`。背景涂色传 `boil={0}` |
| `Dab` | `x, y, r`、`col?`、`p?`、`sq?`（压扁）、`seed?`、`draw?` | 小面积打圈涂满：腮红、眼珠、花心、白蜡小点 |
| `Knock` | `poly` | 垫白纸：把同层里先画的线和色擦掉 |
| `Part` | `poly`、`fill?: Omit<CrayonFillProps,"poly">`、`line?: Omit<CrayonLineProps,"pts">`、`knock?`（默认 true） | 一个部件 = 垫白纸 → 涂色 → 描边。角色从后往前摆 Part |
| `HandText` | `text, x, y`（基线）、`size?`（默认 56）、`weight?`（默认 700）、`col?`、`align?`、`reveal?`（逐字 0..1）、`seed?`、`track?`、`tilt?`、`p?` | 蜡笔字：每字歪 ±2°、上下错 ±2.5%、每 2 帧微抖、逐字写出。字体 Noto Sans CJK SC |

### 道具和角色（`lineDraw` / `fillDraw` 是画出进度，默认 1）

| 组件 | 主要参数 | 说明 |
|---|---|---|
| `ChildHouse` | `x, y`（山墙底边中点）、`sc?`（1 = 山墙宽 400、总高约 730）、`wall?`、`roof?`、`windowLit?`（0..1 窗户涂亮）、`flip?` | 孩子式透视：山墙正面 + 斜侧墙 + 大屋顶 + 烟囱 + 门 + 阁楼圆窗。屋脊 y ≈ `y − 590·sc`（山墙顶）到 `y − 630·sc`（右端） |
| `RoundTree` | `x, y`（树干底）、`sc?`、`crown?`、`fruit?: string \| null`、`seed?` | 圆树：扇贝树冠 + 红果子，总高约 530·sc |
| `Grass` | `x0, x1, y`（顶边）、`bottom?`、`col?`、`tufts?`、`flowers?`、`seed?` | 一大片草地 + 草丛 + 小花 |
| `Flower` / `Cloud` | `x, y …` | 小花 / 扇贝云（白蜡涂、天蓝轮廓，水彩下显形） |
| `DoodleFace` | `x, y, size`（两眼半距）、`look?: [dx, dy]`、`lids?`（0..1，≥0.95 睡着）、`lidCol?`、`mouth?: "smile"\|"flat"\|"o"\|"grin"\|"frown"`、`cheeks?`、`cheekCol?`、`bags?`（黑眼圈）、`big?`（物件的大眼睛） | 孩子画的脸。物件长脸用 `big` |
| `FaceBall` | `x, y, r`、`col?`、`spots?`（斑点色，null 不画）、`rays?`（太阳光芒）+ DoodleFace 的参数 | 大圆脸：月亮、太阳、星球、皮球 |
| `Kid` | `x, y`（脚底）、`h?`（默认 260，头身比 2.6）、`pose?: "stand"\|"armsUp"\|"wave"\|"point"\|"hold"\|"cheer"`、`alt?: 0\|1`、`hair?`、`hairStyle?: "bob"\|"pigtails"\|"short"`、`outfit?`、`skin?`、`shoes?`、`clip?`（星星发夹颜色，null 不戴）、`face?` | 正面小孩。换姿势就是换画，不做中间帧；重复动作用 `alt={alt2(T.t12, 0.5)}` 两张交替 |
| `Sheep` | `x, y`（脚底）、`sc?`、`flip?`、`head?`、`eyes?: "open"\|"sleep"` | 小羊：白羊毛团 + 紫脑袋，宽约 200·sc |
| `CrayonStarShape` | `x, y, r`、`col?`、`rot?`、`outline?` | 一颗蜡笔星星 |
| `WaxStars` | `x, y, w, h`（区域）、`n?`（默认 120）、`avoid?`（圆 `[cx,cy,r]` 或矩形 `[x,y,w,h]`）、`seed?`、`col?`（默认白蜡） | 白蜡星星：第一帧就在，水彩刷过才显形 |
| `Ladder` | `x, y`（底中）、`h`、`rungs`（已画出几格，可带小数）、`rail?`、`n?`（默认 8）、`w?`、`lean?` | 一格一格画出来的梯子（"世界在主角前面画出来"） |
| `CrayonArrow` | `from, to: Pt`、`bend?`、`col?`、`w?`、`draw?` | 手画箭头：一笔弯线 + 两笔箭头 |

### 书

| 组件 | 参数 | 说明 |
|---|---|---|
| `PageTurn` | `progress`（0..1，内部 inOut）、`front`、`back`（各一个 CrayonPage，id 不同）、`dir?: "left"\|"right"` | 翻页：当前页绕书脊转过去，背面空白纸，下一页上有影子。约 0.9~1.2 秒 |
| `BookOnDesk` | `zoom`（0 = 页面铺满，1 = 桌上的书）、`children`（右页）、`left?`（左页）、`desk?`、`crayons?: string[]` | 拉出到桌上一本打开的书，旁边散着蜡笔；桌面的暗角和台灯光从 0 渐入。右页的 CrayonPage 传 `vignette={1 - zoom}`，左页 `vignette={0}` |

### 字幕

| 组件 | 参数 | 说明 |
|---|---|---|
| `PageWords` | `captions: {text, from, to}[]`（秒，可直接传 `captionsOf("NN")`）、`size?`（默认 54）、`col?`、`writeIn?`（默认 0.35）、`bottom?` | 书上印的字：底部居中，撕边空白纸补丁常驻，换句只换字，0.35 秒从左写到右。超过 80% 画宽自动折成两行 |

### 时间和工具

| 名称 | 说明 |
|---|---|
| `useShotTime()` | `{f, fps, t, t12, s(sec), p(a,b,ease?), d(a,b,ease?), dur}`。`p` 连续（镜头、水彩、闪烁），`d` 按 12 fps 步进（线、涂色、字、角色） |
| `camPath(t, [[秒, Camera], …], ease?)` | 镜头路径，默认 `EASE.inOut`；缩放按对数插值 |
| `alt2(t12, period)` | 两张关键画交替：返回 0/1 |
| `EASE` | `linear`、`inOut`、`inOutQuad`、`out`、`in` |
| `K`、`WASH`、`PAPER`、`LINE_W`、`BOIL_AMT`、`FONT` | 一盒蜡笔、水彩、纸色、线宽、抖动倍数、字体 |
| 形状 | `ellipse`、`handCircle`（手画圆，首尾错开）、`bez`、`smooth`、`curve`、`xf`（平移旋转缩放）、`tube`（肢体管）、`starPts`、`rect`、`scallop`（扇贝边团）、`lerp2` |
| `hash`、`vnoise`、`mulberry`、`clamp`、`lerp` | 确定性随机和插值 |

`type Pt = [number, number]`；`type Camera = { x: number; y: number; s: number }`。
