# 积木玩具 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。这里只讲：用组件库里的哪个组件实现哪条规则、每镜怎么拼、import 路径、哪些不要用、示范镜头在哪。

## 0. 动手前

- 先读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
- 组件库在 `kit/`，做片时在 `src/kit/brick-toy/`。镜头里：`import { … } from "../../kit/brick-toy";`
- 素材在 `kit-public/brick-toy/`（`walnut.webp`、`walnut-rough.webp`：胡桃木桌面的贴图和粗糙度图），做片时自动落在 `public/brick-toy/`，由 `BrickStage` 的 `desk` 自己加载，**不用手动引用**；这两张是桌面材质纹理，不是产品/角色素材，不配 AI 生图。
- **组件清单、参数和标准写法在 `kit/SKILL.md`，写镜头前读完。**
- 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法：D1 宣传片头（卡位+片名）、D2 讲解（拉焦+搭高+倒塌）、D3 高潮（暗房间特写+点火）。
- 3D 用显卡渲染，单帧比 2D 慢：一镜控制在几百块积木以内，火焰/烟按默认数量就够。

## 1. 每镜怎么拼

图层顺序固定：`BrickStage`（3D：桌面、灯、角色、积木、特效）→ 2D 叠层（`BrickCaptions`/`BrickTitle`/`BrickIcon`/`EndDim`）。一个镜头一个 `<BrickStage>`；同一镜里换机位（剪辑）就按时间返回不同的 `<BrickStage>`（demo/D3 的写法）。

```tsx
import React from "react";
import { BrickStage, BrickFigure, Brick, flyIn, stepT, POSES, BrickCaptions } from "../../kit/brick-toy";
import { captionsOf } from "../../slate/captions";

export default function Shot() {
  const t = 0; // useCurrentFrame()/fps
  const st = stepT(t); // 积木和角色量化到 12fps
  const fly = flyIn(st, { from: [10, 3, 0], to: [0, 0, 0], land: 1.2 });
  return (
    <>
      <BrickStage camera={{ pos: [20, 16, 24], look: [0, 2, 0], fov: 32, focus: [0, 2, 0], aperture: 800 }} room="studio" span={32}>
        <BrickFigure position={[0, 0, 0]} pose={POSES.proud} />
        {fly.visible && <Brick w={2} d={2} color="red" position={fly.pos} rotation={[0, fly.rotY, 0]} />}
      </BrickStage>
      <BrickCaptions lines={captionsOf("01")} />
    </>
  );
}
```

- 角色/积木的运动用 `stepT(t)` 量化到 12fps（拍二）；相机、对焦、火焰、飞行物用原始 `t`，保持平滑——**相机也步进会显得卡**。
- 对焦永远在角色头部或正在放的那块积木上（`camera.focus`）。

## 2. 风格规则 → 组件

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 真实桌面、玩具尺度 | `<BrickStage desk deskTint room="studio"\|"dusk"\|"warm"\|"night">`；长度单位 = 一个凸点间距（8 mm），`BRICK`/`PLATE`/`METER` 常量 |
| 亮面 ABS 塑料、柔光箱矩形高光 | `plastic(color, opts)`；舞台自带中性影棚（暗灰房间 + 几块柔光板）、左上暖白主光、三个柔光箱、右后冷色补光 |
| 定格节奏（角色/积木 12fps，相机 24fps+） | `stepT(t)` 量化；相机/对焦/火焰/飞行物用原始 `t` |
| 积木零件：方砖/板/圆砖/锥头/楔形/屋顶 | `Brick`/`Plate`/`RoundBrick`/`ConeBrick`/`SlopeBrick`/`RoofBrick`/`BrickStack`；自拼特殊零件用 `brickGeo`/`roundGeo`/`coneGeo`/`slopeGeo`/`roofGeo` + `plastic` |
| 积木小人 | `<BrickFigure position rotY pose suit trim visor buttons antenna pack />`；现成姿态 `POSES.{stand,proud,alarm,sad,carry,cheer,wave,think}`；`walkPose`/`walk`/`blinkAt` |
| 积木沿弧线飞来卡位 | `flyIn(t, {from, to, land, fly?, lift?, spin?, before?})`；`figureHands` 给出手部世界坐标当 `from` |
| 倒塌 | `collapse({bodies, pivot, side?, ground?, gravity?, restitution?, seed?})` → `at(k,秒)`/`rest(k)`；`centerToBase` 把质心换成零件底面中心 |
| 相机抖动 | `shake(t, t0, dur, amp)` 加到相机位置上 |
| 火、烟都是积木 | `<BrickFlame nozzle thrust t count? length? radius? dir? light? />`、`<BrickSmoke center age count? spread? color? />` |
| 真实道具、积木布景 | `Teapot`/`Mug`/`Books`/`Pencil`（真实尺寸道具）；`Baseplate`/`HazardStrip`/`BrickMoon`/`PartsPile`/`ContactShadow` |
| 字幕、片名 | `<BrickCaptions lines={[{text,from,to,speaker?}]} />`（底部深色圆角胶囊）、`<BrickTitle title sub? from to />`（12fps 步进弹出）、`<BrickIcon />`、`<EndDim from>` |
| 不用积木品牌名字/标志/人仔轮廓 | 角色一律用 `BrickFigure` 拼出来，凸点上不写字 |

## 3. 不要用

- 不要让相机、对焦、火焰、飞行物也量化到 12fps——只有角色和静止积木的摆位该量化。
- 不要用真实积木品牌的名字、logo 或人仔轮廓；角色只用 `BrickFigure` 拼。
- 一镜控制在几百块积木以内，避免渲染超时。
- 大底板保持哑光（`plastic` 的 `matte`），否则会反出一片彩色。

## 跨镜转场

本画风的 kit 没有自带转场演示组件，跨镜转场用平台通用转场（`fade`/`dipWhite`/`cut` 等）。镜头组件不要自己做转场；`BrickCaptions` 在最后一句说完后自己消失。
