# 复古半调案卷 · Remotion 实现层

这是本画风在 Remotion 里的实现层，风格规则以 SKILL.md 为准。

## 动手前

1. 读做片手册 `core-director/SKILL.md（手册上一级目录）` 的**第 4 节**（画面写法）。
2. 读组件库清单和接口：`kit/SKILL.md`，写镜头前要读完。
   - 组件库在 `kit/`，做片时位于 `src/kit/halftone-dossier/`；素材在 `public/halftone-dossier/`（组件自己引用，不用管）。
3. 示范镜头 `demo/D1～D3/index.tsx` 只用来学写法，不要照搬题材和构图（D1 是嫌疑人档案照 + 巨型网点编号的罪状卡，D2/D3 另两种构图）。

## 单位和时间

- 位置 x、y 都是画面像素，按 1080p 写；`useBox()` 给出 `{W, H, u, portrait, left, headY, subject, captionY}`，`u = 短边/1080`，自己算坐标时乘 `u`（`At` 和道具组件内部已经乘了 u；`Txt`、`PopText` 的 `size` 是实际像素，要自己乘 u）。
- 所有 `at`/`start`/`from` 都是秒，相对所在的 `<Sequence>`；`useT()` 取当前秒。

## 每镜怎么拼

- 组件从 `../../kit/halftone-dossier` 引入。
- 图层顺序固定：`DossierShot`（根，放滤镜 + 最上层盖 `Paper`/`Grain`）› 若干 `<Sequence>`（每个里面一个 `Page` 画面 + 不跟相机动的 `Layer`：HUD、闪光、字幕）› 最上层 `Layer`（`DotWipe`/`FadeTo` 转场）。
- 字幕：有旁白用 `DossierCaptions`（框常驻只换字），单卡结论用 `CaptionBar`（0.4 秒弹入后停到本镜结束）。
- **不放任何声音组件。**

```tsx
import React from "react";
import { Sequence, useVideoConfig } from "remotion";
import { C, DossierShot, Page, Layer, CaseHud, DotWipe, Halftone, radial, PopText, CaptionBar, Stamp, useBox } from "../../kit/halftone-dossier";

const Card1: React.FC = () => {
  const B = useBox();
  return (
    <>
      <Page bg={C.paper} shakes={[[2.0, 16, 0.3]]} pulse={0.5}>
        <Halftone color={C.yellow} f={radial(1500 * B.u, 520 * B.u, 700 * B.u, 1.0)} angle={15} maxK={0.68} />
        <PopText text="标题四字" x={B.left} y={B.headY} size={150 * B.u} at={0.05} shadow={{ fill: C.pink, dx: 8, dy: 8 }} />
        <Stamp text="属实" x={1450 * B.u} y={640 * B.u} at={2.0} rot={-8} />
        <CaptionBar text="一句话，【关键词】高亮。" at={1.0} />
      </Page>
      <Layer><CaseHud caseNo="案卷 No.2026-X-001" section="第 1 条" title="标题四字" date="2026.09" /></Layer>
    </>
  );
};

export default function Shot() {
  const { fps } = useVideoConfig();
  return (
    <DossierShot>
      <Sequence durationInFrames={3 * fps}><Card1 /></Sequence>
      <Sequence from={3 * fps}>{/* 下一张卡 */}</Sequence>
      <Layer><DotWipe at={3} color={C.yellow} /></Layer>
    </DossierShot>
  );
}
```

## 风格规则 → 组件

### 明暗与网点

| 风格规则（见 SKILL.md） | 实现 |
|---|---|
| 明暗全用网点大小表现，不用渐变 | `Halftone`（一层网点，一条 path）：`color`、`f: Density`（密度场）、`step`、`angle`、`maxK`；第二层起加 `multiply` |
| 密度场的几种常见形态 | `radial(cx, cy, R, pw)`（中心最大）、`edge(cx, cy, R, pw)`（边缘挤）、`rampY`/`rampX`（线性）、`flat(v)`（均匀）、`scaleD`/`maxD`（叠加组合） |
| 网点填充的巨型编号 | `HalftoneNumeral`：平涂底 + 裁进字形的深色网点 |

### 标题与字体

| 风格规则 | 实现 |
|---|---|
| 超大粗标题，套色错位投影 | `PopText`：逐字弹入（下落 `from` px 挤压回弹），`shadow:{fill,dx,dy}` 是错版阴影；`FallText` 是字母逐拍砸下的片头大字 |
| 字体角色 | `role`：`headline`（大标题）/`display`（胖圆数字名字）/`cute`（拟声）/`mono`（案卷号日期）/`sans`（字幕正文），只用 Noto Sans CJK SC 一种字体 |
| 打字机效果 | `TypeOn`（等宽逐字，带闪烁光标） |

### 印章与震动反馈

| 风格规则 | 实现 |
|---|---|
| 橡皮章重重砸下，同时震屏、闪白 | `Stamp`（0.09 秒从 2.6× 砸到 1×，5% 回弹）+ 同秒给 `Page.shakes` 加 `[at, 14~26, 0.3~0.45]` + `Layer` 里放 `<Flash hits={[[at, 0.5, 0.12]]} />` |

### 编号证物、身高尺和线索板

| 风格规则 | 实现 |
|---|---|
| 编号证物、身高尺和线索板 | `HeightChart`（身高尺）、`EvidenceCard`（钉红图钉的证据卡）、`NamePlate`（号牌）、`Folder`（案卷文件夹）、`Redaction`（涂黑条，印上到 lift 秒揭开）、`StickyNote`、`DocWindow` |
| 左上案卷号、右上 REC | `CaseHud`：`caseNo`/`section`/`title`/`date`，标题卡上不放 |

### 粗描边卡通角色

| 风格规则 | 实现 |
|---|---|
| 配粗描边的卡通角色 | `Critter*` 系列（`CritterHead`/`CritterSit`/`CritterRun`/`CritterLoaf`/`CritterCurl`），默认配色 `CAT`（橘猫），表情用 `Face`（`open`/`lookX`/`lookY`/`mouthOpen`/`earL`/`earR`/`happy`/`stripes`/`whiskers`），用 `At` 定位（`boil` 让线条抖动） |
| 常用小道具 | `Heart`/`Bubble`/`Confetti`/`Rays`/`Starburst`/`Paw`/`PawPrint`/`Stars`/`Moon`/`SpeedLines`/`DigitalClock` |

### 转场

| 风格规则 | 实现 |
|---|---|
| 场景切换 | `DotWipe`（网点擦除，在 `at` 时刻全盖住，切场景就切在 `at`），放在最上层 `Layer`；`FadeTo`（片尾淡出到深墨）放结尾 |

## 时间和缓动

`useT()`、`seg(t,a,b)`、`lerp`、`clamp`、`E.out/in/io/back`（`back` 过冲 1.9）、`pop(t,t0,d)`（弹入）、`rise(t,t0,y,from,d)`（从下方升起）、`blinkAt(t,times)`（眨眼）、`squash(a,k)`（落地挤压，配 `At sx={1/sq} sy={sq}`）、`shakeAt`、`beatPulse`。颜色表 `C`（paper/navy/blue/pink/yellow/red/cream/night/orange/ored…）。

## 不要用 / 常见坑

- 不要用渐变表达明暗，一律用 `Halftone` 网点密度场。
- `Page` 的 `shakes`/`zoom`/`pan` 是整屏相机效果，不要在子元素里自己叠加全屏位移。
- 角色线条抖动走 `hd-boil` 滤镜（`At boil` 或 `filter="url(#hd-boil)"`），不要手写随机抖动。
- 不放声音组件。
- `CaseHud` 标题卡（片头）上不放。
