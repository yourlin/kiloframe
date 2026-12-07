---
name: remotion-art-deco
description: 「装饰艺术」画风的 Remotion 组件库接口清单（库名 art-deco）。暖黑漆面、分带金属金线、喷枪体块、放射线/阶梯拱/扇形母题、标题牌、高瘦数字、徽章表盘时钟、灯泡招牌、针孔相机、门扇转场、简化装饰风人物。
---

# 装饰艺术组件库（art-deco）接口

做片时在 `src/kit/art-deco/`，镜头里 `import { … } from "../../kit/art-deco";`。
**全部组件都是 SVG 元素**，必须放在 `<DecoShot>` 里面（它是一块和画面同大的 `<svg>`，坐标就是画面像素 0..W × 0..H）。
线宽、字号这类数字是按 1080 高写的，镜头里乘 `u = H / 1080`（`useShotTime().u`）。

## 1. 镜头外壳和时间

| 接口 | 说明 |
|---|---|
| `DecoShot({ground?: "lacquer"\|"night"\|"none", horizon?: number, vignette?: number, grain?: number, children})` | 镜头外壳。lacquer 暖黑漆面（默认），night 夜空 → 地平线祖母绿（horizon 是地平线 y 占画面高的比例，默认 0.9），vignette 暗角（默认 0.55），grain 胶片颗粒（默认 0.05） |
| `useShotTime()` | `{f, t, fps, W, H, dur, u, portrait, s(秒)→帧, lin(a,b), p(a,b) 平滑进度, on(a), pulse(a,len)}`，t 是镜头内秒数 |
| 缓动 `ss eio eo ei back settle`、`seg(t,a,b)`、`clamp lerp mix rgba`、`onTwos(t)`、`mulberry(seed)`、`hash(n)` | `eio` = easeInOutCubic（门、表针、条幅），`back` = easeOutBack 1.7（两翼、扇形弹出），`settle` = 机械停稳（eio + 3% 小回摆），`onTwos` 把秒数量化到 12 fps（角色一拍二） |
| `C` | 调色板：`ink black night horizon gold0 gold1 gold2 goldHi ivory ivoryD emerald emeraldD emeraldL burg burgD burgL plum plumL skin skinD skinL bulb bulbCore` |
| `FONT_CJK` | `"Noto Sans CJK SC"` 字体栈 |

## 2. 金和线

| 接口 | 说明 |
|---|---|
| `GLine({pts: Pt[] \| string, w?=2.4, part?=1, closed?, glow?=0, double?=0, sheen?=0.38, alpha?=1, color?, bb?, cap?})` | **招牌金线**：暗刻线底（宽 w+1.6）+ 金渐变线 + 发丝高光。`part` 0→1 描出；`glow` 0..1 暖金辉光；`double` 平行双线间距 px；`sheen` 亮带位置（-0.2→1.2 动起来 = 扫光）；`color` 任意 hex = 唯一的颜色 |
| `Rules({x0,y0,x1,y1,n?=3,gap?=6,w?=1.6, …GLine})` | n 条平行金线（柱子凹槽、横带） |
| `Airbrush({pts, base?, dark?, light?, dir?=-2.3, rim?=0, rimColor?, box?, radial?, alpha?})` | **喷枪体块**：硬边 + 沿光向渐变（亮 = 混白 .38，暗 = 混黑 .62），`rim` 亮侧金边 px；`radial=[cx,cy,r]` 改成径向（球、灯罩） |
| `GoldShape({pts, color?, halo?, trail?, glints?, lw?, part?, sheen?})` | **任意形状的装饰艺术画法**：喷枪金（或 `color`）填色 + 金线描边，`halo` 放射光环 + 光晕，`trail` 速度线拖尾 `{ang,len,n,spread,w}`，`glints` 闪光数 |
| `GoldText({text,x,y,size?,weight?=300,align?,track?,sheen?,sy?,sx?,shadow?,fill?,alpha?,baseline?})` | Noto Sans CJK SC 金渐变字 + 刻印阴影（中文） |
| `GoldGradient({id, box?, sheen?, hot?, tint?})`、`goldStops()`、`BlurFilter({id,std})`、`useUid()` | 自己写 SVG 时用的金渐变、模糊滤镜、唯一 id |

## 3. 母题

| 接口 | 说明 |
|---|---|
| `Sunburst({cx,cy,rays?=48,r0?,r1?,rot?,mode?: "lines"\|"wedges"\|"both",w?,alpha?,part?,a0?,a1?,colorA?,sheen?,glow?})` | 放射线：lines 尖头金射线（长短相间，短 = 0.72），wedges 明暗楔形；`part` 从中心长出；`a0..a1` 只画一段（如半圆 π..2π） |
| `ArchFrame({cx,base,w,h,rings?=3,gap?=14,steps?=3,crown?: "round"\|"point"\|"flat",part?,fill?,burst?,glow?,lw?})` | 阶梯拱门框（外圈 lw×1.3，内圈 lw×0.8）+ 拱心半圆放射线 |
| `archOpening(cx,base,w,h,rings,gap,steps,crown)` | 拱洞内轮廓点列（当裁切窗口、填色） |
| `Fan({cx,cy,r,a0?,a1?,ribs?=9,open?=1,fill?,line?,rot?,ring?})` | 扇形（默认上半圆），`open` 0→1 打开 |
| `FishScale({x,y,w,h,r,stroke?,fillA?,fillB?,lw?})` | 鱼鳞纹（后一行压前一行 + 内弧） |
| `Chevrons({x0,x1,y,n?,h?,w?,rows?,gap?,color?,part?})` | 人字纹带 |
| `Sparkle({x,y,r,rot?,alpha?,color?,glow?})` | 四角星闪光 |
| `SpeedLines({x,y,ang,n?,len?,spread?,w?,color?,alpha?,seed?})` | 卡桑德尔速度线（ang = 拖尾方向） |
| `Glow({x,y,r,color?,a?,sy?})` | 柔和光池 |
| `Beam({x,y,ang,len,wid,a?,color?})` | 探照灯光束 |
| `Vignette({a?})`、`DecoGround({top?,bot?,vig?,night?,horizon?})` | 暗角、漆面底 / 夜空底 |
| 几何：`Pt`、`toD(pts,closed)`、`polyPart`、`offsetPoly`、`arcPts(cx,cy,r,a0,a1,n,ry)`、`rectPts`、`starPts(cx,cy,r,k,rot,n)`、`stepArchPts`、`plaquePts(cx,cy,w,h,step)`、`octPts`、`bbox` | 点列工具 |

## 4. 字、数字、仪表

| 接口 | 说明 |
|---|---|
| `DecoLetters({text,x,y,size,align?,track?=0.28,sy?,sx?,w?,draw?=1,overlap?=0.6,inline?,glow?,sheen?,color?,alpha?})` | **几何单线金线字**（A–Z、0–9、`. , : - / ! % + · &`）。size = 字高 px，y = 垂直中心；`draw` 0→1 逐字描金；`inline` 内嵌双线 |
| `DecoText({text,x,y,size,align?,track?,weight?,sheen?,sy?,alpha?,draw?,glow?,color?,cjk?})` | 一段金字：拉丁大写和数字自动用单线字（字高 = size × 0.72，weight ≥500 粗线），含中文时用 Noto Sans CJK SC 金字。`track` 是额外字距 px |
| `canDraw(text)`、`measureDecoLetters(text,size,track)`、`textWidth(text,size,{track,weight})`、`layoutGlyphs` | 能不能用单线字、量宽度 |
| `TitleBar({text,cx,cy,p?,out?,size?=76,track?=6,sub?,subSize?,wings?,pad?,sheen?,fillBar?,weight?=500})` | **金色阶梯标题牌**。`p` 0→1：中线从点长出（0–.35）→ 牌子上下展开（.22–.6, eio）→ 字从中线升起（.42–.85）→ 两翼和扇弹出（.62–1, back）+ 闪光；`out` 0→1 倒着收回。入场一般 1.2～1.6 秒 |
| `DecoDigits({text,x,y,size,align?,rules?,sheen?,sy?=1.45,alpha?,draw?,color?})` | 高瘦数字 + 上下双细线 |
| `YearBadge({year,cx,cy,r,p?,sheen?,rays?})` | 菱形年份徽章（上两位 / 线 / 下两位） |
| `FloorMedallion({label,cx,cy,r,sub?,lit?,draw?,alpha?})` | 楼层 / 章节徽章：放射短线 + 双金圈 + 阶梯冠饰 + 数字 + 小字，`lit` 背后暖光 |
| `Dial({cx,cy,r,value,labels?,needleColor?,frame?,ticks?,alpha?,lit?})` | 半圆表盘，value 0..1 |
| `ClockFace({cx,cy,r,h?,m?,s?,lit?,roman?,alpha?,sheen?,face?})` | 八角表圈时钟，罗马数字用单线字 |
| `DecoCaptions({captions: {text,from,to}[], t, open?=0.5, size?})` | **字幕牌**：漆黑条 + 阶梯端头 + 双金线，象牙色 600 字。镜头开头从中线展开一次，之后框常驻只换字。`captions` 直接用 `captionsOf("NN")`，t = 镜头内秒 |

## 5. 灯泡招牌

| 接口 | 说明 |
|---|---|
| `buildSign(text, size, {spacing?, track?=0.34})` | 文字 → 灯泡布局（沿单线字笔画每 spacing px 一盏，默认字高 × 0.085），返回 `{letters, width, height, count}`（左上角在 0,0） |
| `BulbSign({sign,x,y,scale?,lit?,channel?,enamel?,color?,bulbR?,haloK?})` | 招牌：金边珐琅槽字 + 灯座 + 暗玻璃 / 亮灯芯 + 灯光晕 + 每个字的大光晕 |
| `litSequence(t, times[], {flash?=0.18, chaseFrom?, chaseSpeed?=14, chaseLen?=5, chaseDim?=0.35})` | 字 i 在 times[i] 秒点亮（1.6 倍过亮，0.18 秒回落），chaseFrom 以后追光 |
| `litAll(v)`、`litOff(t, times[])` | 全亮 / 一盏盏熄灭 |

## 6. 透视、布景、转场、人物

| 接口 | 说明 |
|---|---|
| `makeCam({x,y,z,f,yaw,pitch,roll,W,H,ox,oy})` → `{P(X,Y,Z), scaleAt, f}`、`project(cam, pts3)`、`cardTransform(cam,TL,TR,BL,w,h)` | 针孔相机（x 右 y 上 z 前，米）。`cardTransform` 返回 SVG transform，把 w×h 卡片贴到 3D 四边形上 |
| `PerspectiveFloor({vx,vy,top,rays?,rows?,shift?,light?,dark?})` | 一点透视放射拼花地面，`shift` 往前推 |
| `Stars({t,n?,seed?,maxY?,sparkles?})`、`Skyline({horizon,seed?,n?,maxH?,color?})`、`towerPts(...)` | 星空、阶梯楼群剪影 |
| `TowerFacade({x,y,w,h,cols?,rows?,seed?,lit?,crown?})` | 塔楼立面：竖向金线分列 + 四档亮度窗格，`lit` 亮窗比例 |
| `SectionTower({cx,base,w,floorH,floors,hi?,part?})` | 建筑剖面（楼板金线 + 楼梯折线，`hi` 高亮一层） |
| `Kaleido({cx,cy,n?,rot?,mirror?,render:(i)=>ReactNode})` | 机械万花筒：一瓣复制 n 份绕中心排开、镜像、旋转 |
| `DoorSplit({p, outgoing, children})` | 中缝开门转场：outgoing 是上一场（建议定格在转场开始那一刻），children 是下一场 |
| `DoorsClose({p})` | 两扇青铜门滑进来合拢（只画门扇，盖在当前画面上） |
| `RevolveWipe({p, outgoing, children})` | 旋转门玻璃扇从右扫到左 |
| `DecoDoors({cx,base,w,h,open?,main?,back?})` | 一对装饰门（电梯、入口），`open` 0..1 |
| `DecoFigure({x,y,s,coat?,trousers?,skin?,hair?,hat?: "pillbox"\|"cloche"\|"none",armL?,armR?,walk?,lean?,turn?,facing?,face?: "calm"\|"surprise"\|"smile"\|"closed"\|"back",hold?: "letter"\|"none",buttons?})` | 简化装饰风人物：(x,y) 是脚底，s 身高 px（7 头身），`walk` 走路相位（先 `onTwos`），`turn` 0 正面 → 1 侧身 |

## 7. 最小示例

```tsx
import React from "react";
import { DecoShot, useShotTime, Sunburst, TitleBar, BulbSign, buildSign, litSequence, DecoCaptions, seg } from "../../kit/art-deco";
import { captionsOf } from "../../slate/captions";

const Scene: React.FC = () => {
  const { t, W, H, u } = useShotTime();
  const sign = buildSign("OPEN", H * 0.2);
  return (
    <DecoShot>
      <Sunburst cx={W / 2} cy={H * 0.45} rays={64} r1={W} mode="wedges" part={seg(t, 0, 1)} />
      <BulbSign sign={sign} x={(W - sign.width) / 2} y={H * 0.3} lit={litSequence(t, [0.5, 0.8, 1.1, 1.4], { chaseFrom: 2 })} />
      <TitleBar text="新店开张" cx={W / 2} cy={H * 0.72} size={56 * u} p={seg(t, 1.2, 2.6)} />
      <DecoCaptions captions={captionsOf("01")} t={t} />
    </DecoShot>
  );
};
export default Scene;
```
